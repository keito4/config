#!/usr/bin/env node
'use strict';

// npm audit gate: fail on every critical advisory unless .npm-audit-allowlist.json
// excuses that exact advisory on those exact paths and the review date has not passed.
// npm audit has no ignore mechanism of its own, and overrides cannot reach
// dependencies that a package ships inside its tarball (bundleDependencies).

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const ALLOWLIST_FILE = '.npm-audit-allowlist.json';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const REQUIRED_TEXT_FIELDS = ['advisory', 'package', 'tracking', 'reason'];

/** Parse `npm audit --json`, refusing output that cannot be trusted. */
function parseReport(stdout) {
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new Error('npm audit did not return JSON');
  }
  if (report.error) {
    throw new Error(`npm audit failed: ${report.error.code || report.error.summary || 'unknown error'}`);
  }
  if (!report.vulnerabilities || typeof report.vulnerabilities !== 'object') {
    throw new Error('npm audit output has no vulnerabilities map');
  }
  return report;
}

/** List the problems of one allowlist exception. */
function validateException(entry, index) {
  const problems = REQUIRED_TEXT_FIELDS.filter((field) => typeof entry[field] !== 'string' || entry[field] === '').map(
    (field) => `exceptions[${index}].${field} is required`,
  );
  if (!Array.isArray(entry.paths) || entry.paths.length === 0) {
    problems.push(`exceptions[${index}].paths must list at least one path`);
  }
  if (!DATE_PATTERN.test(entry.reviewDate || '')) {
    problems.push(`exceptions[${index}].reviewDate must be YYYY-MM-DD`);
  }
  return problems;
}

/** List the problems of the allowlist; empty when it is usable. */
function validateAllowlist(allowlist) {
  if (!allowlist || !Array.isArray(allowlist.exceptions)) {
    return ['exceptions must be an array'];
  }
  return allowlist.exceptions.flatMap(validateException);
}

/** Advisories that make a package critical on their own. */
function criticalAdvisories(vulnerability) {
  return vulnerability.via.filter((via) => typeof via === 'object' && via.severity === 'critical');
}

/** Decide whether one critical advisory of a package is excused today. */
function judgeAdvisory(vulnerability, via, exceptions, today) {
  const advisory = via.url.split('/').pop();
  const finding = { package: vulnerability.name, advisory, title: via.title, nodes: vulnerability.nodes };
  const exception = exceptions.find((entry) => entry.advisory === advisory && entry.package === vulnerability.name);

  if (!exception) {
    return { excused: false, finding: { ...finding, reason: 'not allowlisted' } };
  }
  if (exception.reviewDate < today) {
    return { excused: false, finding: { ...finding, reason: `exception expired on ${exception.reviewDate}` } };
  }
  const outside = vulnerability.nodes.filter((node) => !exception.paths.includes(node));
  if (outside.length > 0) {
    return { excused: false, finding: { ...finding, nodes: outside, reason: 'outside allowed paths' } };
  }
  return { excused: true, finding: { ...finding, reviewDate: exception.reviewDate, tracking: exception.tracking } };
}

/** Split the critical findings of a report into blocking and excused. */
function evaluateAudit(report, allowlist, today) {
  const critical = Object.values(report.vulnerabilities).filter((entry) => entry.severity === 'critical');
  const blocking = [];
  const excused = [];
  const blockedPackages = new Set();

  for (const vulnerability of critical) {
    for (const via of criticalAdvisories(vulnerability)) {
      const verdict = judgeAdvisory(vulnerability, via, allowlist.exceptions, today);
      (verdict.excused ? excused : blocking).push(verdict.finding);
      if (!verdict.excused) {
        blockedPackages.add(vulnerability.name);
      }
    }
  }

  // Packages that are critical only because they depend on a critical package.
  for (const vulnerability of critical.filter((entry) => criticalAdvisories(entry).length === 0)) {
    const cause = vulnerability.via.find((via) => typeof via === 'string' && blockedPackages.has(via));
    if (cause) {
      blocking.push({ package: vulnerability.name, nodes: vulnerability.nodes, reason: `depends on blocked ${cause}` });
    }
  }

  return { blocking, excused };
}

/** One line per finding for the job log. */
function describe(finding) {
  const id = finding.advisory ? ` ${finding.advisory}` : '';
  const detail = finding.reason || `allowed until ${finding.reviewDate} (${finding.tracking})`;
  return `- ${finding.package}${id}: ${detail} [${finding.nodes.join(', ')}]`;
}

function main() {
  const allowlist = JSON.parse(fs.readFileSync(path.join(repoRoot, ALLOWLIST_FILE), 'utf8'));
  const problems = validateAllowlist(allowlist);
  if (problems.length > 0) {
    console.error(`${ALLOWLIST_FILE} is invalid:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
    return 2;
  }

  // npm audit exits non-zero whenever it finds anything, so the verdict comes from the report.
  const audit = spawnSync('npm', ['audit', '--json'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const report = parseReport(audit.stdout || '');
  const today = process.env.TODAY || new Date().toISOString().slice(0, 10);
  const { blocking, excused } = evaluateAudit(report, allowlist, today);

  if (excused.length > 0) {
    console.log(`Critical advisories excused by ${ALLOWLIST_FILE}:\n${excused.map(describe).join('\n')}`);
  }
  if (blocking.length > 0) {
    console.error(`Critical advisories blocking this change:\n${blocking.map(describe).join('\n')}`);
    return 1;
  }
  console.log('npm audit gate passed: no unexcused critical advisory.');
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`npm audit gate could not run: ${error.message}`);
    process.exitCode = 2;
  }
}

module.exports = { evaluateAudit, parseReport, validateAllowlist };
