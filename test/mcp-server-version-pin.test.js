const fs = require('fs');
const path = require('path');

const repoPath = path.resolve(__dirname, '..');

const PACKAGE_RUNNERS = new Set(['npx', 'uvx']);
const SHELLS = new Set(['bash', 'sh', 'zsh']);

// name@1.2.3 / @scope/name@1.2.3 のみ許可する（@latest などのタグ・範囲指定・版指定なしは不可）
const PINNED_SPEC = /^(@[^/@\s]+\/)?[^/@\s]+@\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/;
// シェル文字列中の `npx [flags] <package>`。フラグとパッケージは引用符つきでも読む
const SHELL_PACKAGE_RUN = /\b(?:npx|uvx)\s+(?:["']?-[^\s"']*["']?\s+)*["']?([^\s"';|&]+)/g;

/**
 * @param {string} relativePath - Path from the repository root
 * @returns {string} File content
 */
function readText(relativePath) {
  return fs.readFileSync(path.join(repoPath, relativePath), 'utf8');
}

/**
 * @param {string} relativePath - JSON settings file that has `mcpServers`
 * @returns {{ name: string, command: string | undefined, args: string[] }[]} MCP server definitions
 */
function readJsonServers(relativePath) {
  const servers = JSON.parse(readText(relativePath)).mcpServers || {};
  return Object.entries(servers).map(([name, server]) => ({
    name,
    command: server.command,
    args: server.args || [],
  }));
}

/**
 * @param {string} value - Right-hand side of `args = ...` in the Codex TOML config
 * @returns {string[]} Parsed arguments
 */
function parseTomlStringArray(value) {
  try {
    return JSON.parse(value);
  } catch {
    // 複数行の配列などを黙って読み飛ばすと検査が素通りするため、読めない形は失敗させる
    throw new Error(`args は1行の文字列配列で書いてください: ${value}`);
  }
}

/**
 * @param {string} relativePath - Codex TOML config that has `[mcp_servers.<name>]` tables
 * @returns {{ name: string, command: string | undefined, args: string[] }[]} MCP server definitions
 */
function readCodexServers(relativePath) {
  const servers = [];
  let current = null;

  for (const line of readText(relativePath).split('\n')) {
    const table = line.match(/^\s*\[(.+)\]\s*$/);
    if (table) {
      const server = table[1].match(/^mcp_servers\.([A-Za-z0-9_-]+)$/);
      current = server ? { name: server[1], command: undefined, args: [] } : null;
      if (current) {
        servers.push(current);
      }
      continue;
    }
    if (!current) {
      continue;
    }

    const command = line.match(/^\s*command\s*=\s*["']([^"']+)["']/);
    const args = line.match(/^\s*args\s*=\s*(.*?)\s*$/);
    current.command = command ? command[1] : current.command;
    current.args = args ? parseTomlStringArray(args[1]) : current.args;
  }

  return servers;
}

/**
 * @param {string} shellCommand - Shell command line such as the argument of `bash -c`
 * @returns {string[]} Package specs passed to npx / uvx in the command line
 */
function shellPackageSpecs(shellCommand) {
  return [...shellCommand.matchAll(SHELL_PACKAGE_RUN)].map((match) => match[1]);
}

/**
 * @param {{ command: string | undefined, args: string[] }} server - MCP server definition
 * @returns {string[]} Package specs that the server downloads and runs
 */
function packageSpecs(server) {
  if (PACKAGE_RUNNERS.has(server.command)) {
    return server.args.filter((arg) => !arg.startsWith('-')).slice(0, 1);
  }
  if (SHELLS.has(server.command)) {
    return server.args.flatMap(shellPackageSpecs);
  }
  return [];
}

const CONFIG_FILES = [
  ['.codex/config.toml', readCodexServers],
  ['.gemini/settings.json', readJsonServers],
  ['.mcp.json', readJsonServers],
];

describe('MCP server package versions', () => {
  const servers = CONFIG_FILES.flatMap(([file, readServers]) =>
    readServers(file).map((server) => ({
      file,
      server: server.name,
      command: server.command,
      found: packageSpecs(server),
    })),
  );
  const specs = servers.flatMap(({ file, server, found }) => found.map((spec) => ({ file, server, spec })));

  test.each(['pkg@1.2.3', '@scope/pkg@0.0.88', 'dotted.name@1.2.8', 'pkg@2025.4.8', 'pkg@1.0.0-beta.1'])(
    'treats %s as pinned',
    (spec) => {
      expect(PINNED_SPEC.test(spec)).toBe(true);
    },
  );

  test.each(['pkg', 'pkg@latest', '@scope/pkg', '@scope/pkg@next', 'pkg@1', 'pkg@^1.2.3'])(
    'treats %s as not pinned',
    (spec) => {
      expect(PINNED_SPEC.test(spec)).toBe(false);
    },
  );

  test.each([
    ['exec npx --yes @scope/pkg@1.2.3', ['@scope/pkg@1.2.3']],
    ["exec npx --yes '@scope/pkg@latest'", ['@scope/pkg@latest']],
    ['npx "pkg@1.2.3"', ['pkg@1.2.3']],
    [`npx '--yes' "pkg"`, ['pkg']],
    ['uvx pkg@1.0.0; npx -y other', ['pkg@1.0.0', 'other']],
    ['echo no package here', []],
  ])('reads package specs from the shell command: %s', (shellCommand, expected) => {
    expect(shellPackageSpecs(shellCommand)).toEqual(expected);
  });

  test.each(CONFIG_FILES.map(([file]) => file))('finds package-based MCP servers in %s', (file) => {
    expect(specs.filter((entry) => entry.file === file).length).toBeGreaterThan(0);
  });

  test('every npx / uvx MCP server should name exactly one package', () => {
    const unreadable = servers.filter((entry) => PACKAGE_RUNNERS.has(entry.command) && entry.found.length !== 1);
    expect(unreadable).toEqual([]);
  });

  test('package-based MCP servers should be pinned to an exact version', () => {
    expect(specs.filter((entry) => !PINNED_SPEC.test(entry.spec))).toEqual([]);
  });

  test('the same package should use the same version in every config file', () => {
    const specsByPackage = new Map();
    for (const { spec } of specs) {
      const versionAt = spec.lastIndexOf('@');
      const name = versionAt > 0 ? spec.slice(0, versionAt) : spec;
      specsByPackage.set(name, (specsByPackage.get(name) || new Set()).add(spec));
    }

    const mismatched = [...specsByPackage.values()].filter((found) => found.size > 1).map((found) => [...found]);
    expect(mismatched).toEqual([]);
  });
});
