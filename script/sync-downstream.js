#!/usr/bin/env node
'use strict';

/**
 * Sync config-managed files (templates, .claude assets) into a checked-out
 * downstream repository working tree.
 *
 * Pure file operations only: no git or gh invocations. The GitHub Actions
 * workflow that drives this script is responsible for checkout, commit, and
 * PR creation. This keeps the script fully testable with Jest.
 *
 * Usage:
 *   node script/sync-downstream.js --repo keito4/ohana --target /path/to/checkout [--check]
 */

const fs = require('fs');
const path = require('path');
const { load } = require('js-yaml');

const repoRoot = path.resolve(__dirname, '..');
const DEFAULT_MANIFEST = path.join(repoRoot, '.github', 'sync-downstream.json');

const IGNORED_PATTERNS = [/(^|\/)__pycache__(\/|$)/u, /\.pyc$/u];

/**
 * `.claude/settings.json` はこのリポジトリでは二役を持つ:
 * ホストの `~/.claude/settings.json`（Claude Code がプラグイン導入状態を書き戻す）と、
 * downstream に配る共通ベースライン。前者に属するものを配ると、downstream 側では
 * 25個のプラグインが有効化され、存在しない `agent-deck` を毎セッション叩いて失敗する。
 * 配布時にホスト固有のものだけを落とす。
 */
const SETTINGS_TARGET = '.claude/settings.json';
const HOST_ONLY_SETTINGS_KEYS = ['enabledPlugins', 'extraKnownMarketplaces'];
const HOST_ONLY_HOOK_COMMAND = /^\s*agent-deck\b/u;
const CI_BRANCH_NAMES = new Set(['main', 'master', 'develop', 'pre-production', 'production']);
const FALLBACK_SOURCE = 'templates/workflows/quality-gate-fallback.yml';
const FALLBACK_TARGET = '.github/workflows/quality-gate-fallback.yml';

function validateCiBranches(value) {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.some((branch) => !CI_BRANCH_NAMES.has(branch)) ||
    new Set(value).size !== value.length
  ) {
    throw new Error('manifest: ciBranches must be a non-empty, unique array of supported literal branches');
  }
}

function assertSingleFallbackMapping(files, resolved) {
  const mappings = files.filter((file) => file.target === FALLBACK_TARGET);
  if (mappings.length !== 1 || mappings[0].source !== FALLBACK_SOURCE || resolved.exclude.has(FALLBACK_TARGET)) {
    throw new Error('ciBranches requires exactly one included fallback template mapping');
  }
}

function assertValidYaml(content) {
  try {
    load(content);
  } catch (cause) {
    throw new Error('ciBranches requires valid YAML with exactly one canonical on.pull_request.branches list', {
      cause,
    });
  }
}

const BRANCH_PATTERN = /^ {4}branches: \[[^\n]*\]$/gmu;

// Returns the single on.pull_request block and its offset in content, or throws.
function findPullRequestSection(content) {
  const sections = [...content.matchAll(/^on:\n(?:[ \t].*\n|\n)*/gmu)];
  const pulls = [...(sections[0]?.[0] ?? '').matchAll(/^ {2}pull_request:\n(?: {4}.*\n|\n)*/gmu)];
  if (sections.length !== 1 || pulls.length !== 1 || [...pulls[0][0].matchAll(BRANCH_PATTERN)].length !== 1) {
    throw new Error('ciBranches requires exactly one canonical on.pull_request.branches list');
  }
  return { text: pulls[0][0], offset: sections[0].index + pulls[0].index };
}

// This one template has a repository-specific PR branch policy; other bytes stay literal.
function renderCiBranches(configRoot, files, resolved) {
  if (resolved.ciBranches === undefined) return undefined;
  validateCiBranches(resolved.ciBranches);
  assertSingleFallbackMapping(files, resolved);
  const content = fs.readFileSync(path.join(configRoot, FALLBACK_SOURCE), 'utf8');
  assertValidYaml(content);
  const section = findPullRequestSection(content);
  const rendered = section.text.replace(BRANCH_PATTERN, `    branches: [${resolved.ciBranches.join(', ')}]`);
  return Buffer.from(content.slice(0, section.offset) + rendered + content.slice(section.offset + section.text.length));
}

/**
 * @param {object} hooks - settings.json の hooks（イベント名 -> マッチャ配列）
 * @returns {object} ホスト固有のコマンドを除いた hooks（空になったものは削除）
 */
function pruneHostOnlyHooks(hooks) {
  const pruned = {};
  for (const [event, matchers] of Object.entries(hooks)) {
    const kept = matchers
      .map((matcher) => ({
        ...matcher,
        hooks: (matcher.hooks ?? []).filter((hook) => !HOST_ONLY_HOOK_COMMAND.test(hook.command ?? '')),
      }))
      .filter((matcher) => matcher.hooks.length > 0);
    if (kept.length > 0) {
      pruned[event] = kept;
    }
  }
  return pruned;
}

/**
 * @param {string} sourcePath - Posix-style path relative to the config root
 * @param {Buffer} content - Source file content
 * @returns {Buffer} Content to write downstream (unchanged for non-settings files)
 */
function sanitizeForDownstream(sourcePath, content) {
  if (sourcePath !== SETTINGS_TARGET) {
    return content;
  }
  const settings = JSON.parse(content.toString('utf8'));
  for (const key of HOST_ONLY_SETTINGS_KEYS) {
    delete settings[key];
  }
  if (settings.hooks !== undefined) {
    settings.hooks = pruneHostOnlyHooks(settings.hooks);
  }
  return Buffer.from(`${JSON.stringify(settings, null, 2)}\n`);
}

/**
 * @param {string} relativePath - Posix-style path relative to the config root
 * @returns {boolean} Whether the file must never be synced downstream
 */
function isIgnored(relativePath) {
  return IGNORED_PATTERNS.some((pattern) => pattern.test(relativePath));
}

/**
 * @param {string} groupName - Group name used in error messages
 * @param {unknown} entries - Candidate group entry array
 * @throws {Error} When the group is empty or an entry lacks source/target
 */
function validateGroup(groupName, entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error(`manifest: group "${groupName}" must be a non-empty array`);
  }
  for (const entry of entries) {
    if (
      entry === null ||
      typeof entry !== 'object' ||
      typeof entry.source !== 'string' ||
      typeof entry.target !== 'string'
    ) {
      throw new Error(`manifest: group "${groupName}" has an entry without source/target`);
    }
  }
}

/**
 * @param {object} repo - Repo entry with a validated name
 * @param {object} groups - Manifest groups keyed by name
 * @throws {Error} When the repo has no group opt-ins or references an unknown group
 */
function validateRepoGroups(repo, groups) {
  if (!Array.isArray(repo.groups) || repo.groups.length === 0) {
    throw new Error(`manifest: repo ${repo.name} must opt into at least one group`);
  }
  for (const group of repo.groups) {
    if (!Object.hasOwn(groups, group)) {
      throw new Error(`manifest: repo ${repo.name} references unknown group "${group}"`);
    }
  }
}

/**
 * @param {object} repo - Repo entry with a validated name
 * @throws {Error} When the optional "exclude" list is not an array of strings
 */
function validateRepoExclude(repo) {
  if (repo.exclude === undefined) {
    return;
  }
  if (!Array.isArray(repo.exclude) || repo.exclude.some((item) => typeof item !== 'string')) {
    throw new Error(`manifest: repo ${repo.name} "exclude" must be an array of strings`);
  }
}

/**
 * @param {unknown} repo - Candidate repo entry
 * @param {object} groups - Manifest groups keyed by name
 * @throws {Error} When the repo entry is missing/malformed, its name/group opt-ins are
 *   invalid, or its optional "exclude" list is not an array of strings
 */
function validateRepo(repo, groups) {
  if (repo === null || typeof repo !== 'object') {
    throw new Error(`manifest: invalid repo entry: ${JSON.stringify(repo)}`);
  }
  if (typeof repo.name !== 'string' || !/^[\w.-]+\/[\w.-]+$/u.test(repo.name)) {
    throw new Error(`manifest: invalid repo name: ${JSON.stringify(repo.name)}`);
  }
  validateRepoGroups(repo, groups);
  validateRepoExclude(repo);
  if (repo.ciBranches !== undefined) {
    validateCiBranches(repo.ciBranches);
  }
}

/**
 * @param {object} manifest - Parsed manifest object
 * @throws {Error} When the manifest violates the expected schema
 */
function validateManifest(manifest) {
  if (manifest === null || typeof manifest !== 'object') {
    throw new Error('manifest: top-level object is required');
  }
  if (manifest.groups === null || typeof manifest.groups !== 'object' || Array.isArray(manifest.groups)) {
    throw new Error('manifest: "groups" object is required');
  }
  if (!Array.isArray(manifest.repos)) {
    throw new Error('manifest: "repos" array is required');
  }
  for (const [groupName, entries] of Object.entries(manifest.groups)) {
    validateGroup(groupName, entries);
  }
  for (const repo of manifest.repos) {
    validateRepo(repo, manifest.groups);
  }
}

/**
 * @param {string} manifestPath - Absolute path to the manifest JSON file
 * @returns {object} Validated manifest
 */
function loadManifest(manifestPath = DEFAULT_MANIFEST) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  validateManifest(manifest);
  return manifest;
}

/**
 * @param {object} manifest - Validated manifest
 * @param {string} repoName - Downstream repository (owner/name)
 * @returns {{ entries: Array<{source: string, target: string}>, exclude: Set<string>, ciBranches?: string[] }}
 */
function resolveFilesForRepo(manifest, repoName) {
  const repo = manifest.repos.find((entry) => entry.name === repoName);
  if (repo === undefined) {
    throw new Error(`manifest: unknown repo ${repoName}`);
  }
  const entries = repo.groups.flatMap((group) => manifest.groups[group]);
  return { entries, exclude: new Set(repo.exclude ?? []), ciBranches: repo.ciBranches };
}

/**
 * Expand a manifest entry into concrete file pairs. Directory entries are
 * walked recursively; file entries map one-to-one.
 *
 * @param {string} configRoot - Absolute path to the config repository root
 * @param {{source: string, target: string}} entry - Manifest entry
 * @returns {Array<{source: string, target: string}>} Posix-style file pairs
 */
function listSourceFiles(configRoot, entry) {
  const absSource = path.join(configRoot, entry.source);
  if (fs.statSync(absSource).isFile()) {
    return [{ source: entry.source, target: entry.target }];
  }
  return fs
    .readdirSync(absSource, { recursive: true })
    .map((rel) => String(rel).split(path.sep).join('/'))
    .filter((rel) => fs.statSync(path.join(absSource, rel)).isFile())
    .map((rel) => ({
      source: path.posix.join(entry.source, rel),
      target: path.posix.join(entry.target, rel),
    }));
}

/**
 * Sync one source file into the downstream tree and report its outcome.
 *
 * @param {string} configRoot - Absolute path to the config repository root
 * @param {string} targetRoot - Absolute path to the downstream checkout
 * @param {{source: string, target: string}} file - Concrete file pair
 * @param {boolean} check - When true, report differences without writing
 * @param {Buffer | undefined} rendered - Optional validated fallback branch override
 * @returns {'copied' | 'unchanged'}
 */
function syncFile(configRoot, targetRoot, file, check, rendered) {
  const sourceContent =
    rendered ?? sanitizeForDownstream(file.source, fs.readFileSync(path.join(configRoot, file.source)));
  const targetPath = path.join(targetRoot, file.target);
  if (fs.existsSync(targetPath) && sourceContent.equals(fs.readFileSync(targetPath))) {
    return 'unchanged';
  }
  if (!check) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, sourceContent);
  }
  return 'copied';
}

/**
 * Copy resolved files into the downstream working tree.
 *
 * @param {string} configRoot - Absolute path to the config repository root
 * @param {string} targetRoot - Absolute path to the downstream checkout
 * @param {{ entries: Array<{source: string, target: string}>, exclude: Set<string>, ciBranches?: string[] }} resolved
 * @param {{ check?: boolean }} [options] - check: report differences without writing
 * @returns {{ copied: string[], unchanged: string[], excluded: string[] }}
 */
function syncFiles(configRoot, targetRoot, resolved, options = {}) {
  const check = options.check === true;
  const result = { copied: [], unchanged: [], excluded: [] };

  const files = resolved.entries
    .flatMap((entry) => listSourceFiles(configRoot, entry))
    .filter((file) => !isIgnored(file.source));
  const fallbackContent = renderCiBranches(configRoot, files, resolved);

  for (const file of files) {
    if (resolved.exclude.has(file.target)) {
      result.excluded.push(file.target);
    } else {
      const rendered = file.source === FALLBACK_SOURCE && file.target === FALLBACK_TARGET ? fallbackContent : undefined;
      result[syncFile(configRoot, targetRoot, file, check, rendered)].push(file.target);
    }
  }

  return result;
}

/**
 * @param {string[]} argv - CLI arguments (without node and script path)
 * @returns {{ repo?: string, target?: string, manifest?: string, check: boolean }}
 */
function parseArgs(argv) {
  const args = { check: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--check') {
      args.check = true;
    } else if (flag === '--repo' || flag === '--target' || flag === '--manifest') {
      args[flag.slice(2)] = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`unknown argument: ${flag}`);
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.repo === undefined || args.target === undefined) {
    console.error('usage: sync-downstream.js --repo <owner/name> --target <dir> [--check] [--manifest <path>]');
    process.exit(2);
  }

  const manifest = loadManifest(args.manifest ?? DEFAULT_MANIFEST);
  const resolved = resolveFilesForRepo(manifest, args.repo);
  const result = syncFiles(repoRoot, path.resolve(args.target), resolved, { check: args.check });

  const verb = args.check ? 'would sync' : 'synced';
  console.log(
    `${args.repo}: ${verb} ${result.copied.length} file(s), ${result.unchanged.length} unchanged, ${result.excluded.length} excluded`,
  );
  for (const file of result.copied) {
    console.log(`  ${args.check ? 'diff' : 'copy'}: ${file}`);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  isIgnored,
  loadManifest,
  validateManifest,
  resolveFilesForRepo,
  listSourceFiles,
  sanitizeForDownstream,
  syncFiles,
  parseArgs,
};
