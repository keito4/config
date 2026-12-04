const fs = require('fs');
const path = require('path');

const { evaluateAudit, parseReport, validateAllowlist } = require('../script/npm-audit-gate');

const repoRoot = path.resolve(__dirname, '..');
const TODAY = '2026-12-04';
const TAKT_PATH = 'node_modules/takt/node_modules/cross-spawn';

const advisory = (id, severity = 'critical') => ({
  name: 'cross-spawn',
  severity,
  title: 'cross-spawn: Command injection on Windows when spawning batch files',
  url: `https://github.com/advisories/${id}`,
});

const report = (vulnerabilities) => ({ vulnerabilities });

const exception = (overrides = {}) => ({
  advisory: 'GHSA-ghv9-86vm-4v8m',
  package: 'cross-spawn',
  paths: [TAKT_PATH],
  reviewDate: '2027-01-10',
  tracking: 'https://github.com/keito4/config/issues/1511',
  reason: 'bundled in takt; Windows-only',
  ...overrides,
});

const crossSpawn = (nodes, via = [advisory('GHSA-ghv9-86vm-4v8m')]) => ({
  name: 'cross-spawn',
  severity: 'critical',
  via,
  nodes,
});

describe('npm audit gate', () => {
  test('passes when there is no critical vulnerability', () => {
    const result = evaluateAudit(
      report({ tar: { name: 'tar', severity: 'high', via: [advisory('GHSA-aaaa-bbbb-cccc', 'high')], nodes: ['x'] } }),
      { exceptions: [] },
      TODAY,
    );

    expect(result.blocking).toEqual([]);
    expect(result.excused).toEqual([]);
  });

  test('excuses an allowlisted advisory found only on the allowed path', () => {
    const result = evaluateAudit(
      report({ 'cross-spawn': crossSpawn([TAKT_PATH]) }),
      { exceptions: [exception()] },
      TODAY,
    );

    expect(result.blocking).toEqual([]);
    expect(result.excused).toEqual([
      expect.objectContaining({ package: 'cross-spawn', advisory: 'GHSA-ghv9-86vm-4v8m', reviewDate: '2027-01-10' }),
    ]);
  });

  test('blocks a critical advisory that is not allowlisted', () => {
    const result = evaluateAudit(report({ 'cross-spawn': crossSpawn([TAKT_PATH]) }), { exceptions: [] }, TODAY);

    expect(result.blocking).toEqual([
      expect.objectContaining({ package: 'cross-spawn', advisory: 'GHSA-ghv9-86vm-4v8m', reason: 'not allowlisted' }),
    ]);
  });

  test('blocks when the advisory also affects a path outside the exception', () => {
    const result = evaluateAudit(
      report({ 'cross-spawn': crossSpawn(['node_modules/cross-spawn', TAKT_PATH]) }),
      { exceptions: [exception()] },
      TODAY,
    );

    expect(result.blocking).toEqual([
      expect.objectContaining({ reason: 'outside allowed paths', nodes: ['node_modules/cross-spawn'] }),
    ]);
  });

  test('keeps an exception valid through its review date and blocks after it', () => {
    const vulnerabilities = report({ 'cross-spawn': crossSpawn([TAKT_PATH]) });
    const allowlist = { exceptions: [exception({ reviewDate: '2026-12-04' })] };

    expect(evaluateAudit(vulnerabilities, allowlist, '2026-12-04').blocking).toEqual([]);
    expect(evaluateAudit(vulnerabilities, allowlist, '2026-12-05').blocking).toEqual([
      expect.objectContaining({ reason: 'exception expired on 2026-12-04' }),
    ]);
  });

  test('does not let an exception for one advisory cover another on the same package', () => {
    const result = evaluateAudit(
      report({
        'cross-spawn': crossSpawn([TAKT_PATH], [advisory('GHSA-ghv9-86vm-4v8m'), advisory('GHSA-zzzz-zzzz-zzzz')]),
      }),
      { exceptions: [exception()] },
      TODAY,
    );

    expect(result.blocking).toEqual([expect.objectContaining({ advisory: 'GHSA-zzzz-zzzz-zzzz' })]);
  });

  test('a package that is critical only through a dependency follows that dependency', () => {
    const vulnerabilities = report({
      'cross-spawn': crossSpawn([TAKT_PATH]),
      takt: { name: 'takt', severity: 'critical', via: ['cross-spawn'], nodes: ['node_modules/takt'] },
    });

    expect(evaluateAudit(vulnerabilities, { exceptions: [exception()] }, TODAY).blocking).toEqual([]);
    expect(evaluateAudit(vulnerabilities, { exceptions: [] }, TODAY).blocking).toEqual([
      expect.objectContaining({ package: 'cross-spawn', reason: 'not allowlisted' }),
      expect.objectContaining({ package: 'takt', reason: 'depends on blocked cross-spawn' }),
    ]);
  });

  test('fails closed when npm audit output cannot be trusted', () => {
    expect(() => parseReport('')).toThrow(/npm audit/);
    expect(() => parseReport('not json')).toThrow(/npm audit/);
    expect(() => parseReport(JSON.stringify({ error: { code: 'ENOLOCK' } }))).toThrow(/ENOLOCK/);
    expect(() => parseReport(JSON.stringify({ metadata: {} }))).toThrow(/vulnerabilities/);
    expect(parseReport(JSON.stringify({ vulnerabilities: {} }))).toEqual({ vulnerabilities: {} });
  });

  test('rejects allowlist entries that are missing a deadline or a scope', () => {
    expect(validateAllowlist({ exceptions: [exception()] })).toEqual([]);
    expect(validateAllowlist({ exceptions: [exception({ reviewDate: 'someday' })] })).toEqual([
      expect.stringContaining('reviewDate'),
    ]);
    expect(validateAllowlist({ exceptions: [exception({ paths: [] })] })).toEqual([expect.stringContaining('paths')]);
    expect(validateAllowlist({ exceptions: [exception({ tracking: '' })] })).toEqual([
      expect.stringContaining('tracking'),
    ]);
    expect(validateAllowlist({})).toEqual([expect.stringContaining('exceptions')]);
  });
});

describe('npm audit gate wiring', () => {
  const read = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');

  test('the repository allowlist is valid and scoped to the takt bundle', () => {
    const allowlist = JSON.parse(read('.npm-audit-allowlist.json'));

    expect(validateAllowlist(allowlist)).toEqual([]);
    expect(allowlist.exceptions).toEqual([
      expect.objectContaining({ advisory: 'GHSA-ghv9-86vm-4v8m', package: 'cross-spawn', paths: [TAKT_PATH] }),
    ]);
  });

  test('the top-level cross-spawn is patched so the exception stays narrow', () => {
    const lock = JSON.parse(read('package-lock.json')).packages;
    const [major, minor] = lock['node_modules/cross-spawn'].version.split('.').map(Number);

    expect(major > 7 || (major === 7 && minor >= 1)).toBe(true);
  });

  test('the security workflow runs the gate instead of a bare npm audit', () => {
    const workflow = read('.github/workflows/security.yml');

    expect(workflow).toContain('run: node script/npm-audit-gate.js');
    expect(workflow).not.toContain('run: npm audit --audit-level=critical');
    expect(workflow).toContain("- '.npm-audit-allowlist.json'");
  });

  test('Trivy ignores the same CVE with a review date', () => {
    const trivyignore = read('.trivyignore');
    const entry = trivyignore.slice(trivyignore.indexOf('# CVE-2026-137199'), trivyignore.indexOf('\nCVE-2026-137199'));

    expect(trivyignore).toMatch(/^CVE-2026-137199$/m);
    expect(entry).toMatch(/^# Review date: \d{4}-\d{2}-\d{2}$/m);
    expect(entry).toContain('https://github.com/keito4/config/issues/1511');
  });
});
