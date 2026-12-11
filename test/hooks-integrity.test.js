'use strict';

const fs = require('fs');
const path = require('path');

const hooksDir = path.join(__dirname, '../.claude/hooks');

describe('Claude Code Hooks integrity', () => {
  const EXPECTED_HOOKS = [
    'common.py',
    'block_config_edit.py',
    'block_managed_file_edit.py',
    'block_dangerous_commands.py',
    'block_inline_secrets.py',
    'block_git_no_verify.py',
    'post_commit_adr_reminder.py',
    'post_edit_auto_lint.py',
    'post_git_push_ci.py',
    'post_pr_ai_review.py',
    'post_pr_ci_watch.py',
    'pre_exit_plan_ai_review.py',
    'pre_git_quality_gates.py',
    'prompt_task_reminder.py',
    'stop_test_verification.py',
  ];

  describe('Hook file existence', () => {
    test.each(EXPECTED_HOOKS)('%s should exist', (hookFile) => {
      expect(fs.existsSync(path.join(hooksDir, hookFile))).toBe(true);
    });
  });

  describe('common.py — shared utility library (behavior)', () => {
    const { execFileSync } = require('child_process');

    const python = execFileSync('which', ['python3'], { encoding: 'utf8' }).trim();

    function callCommon(expr, env = {}) {
      const code = `import sys, json; sys.path.insert(0, ${JSON.stringify(hooksDir)}); import common; print(json.dumps(${expr}))`;
      return JSON.parse(
        execFileSync(python, ['-I', '-c', code], { encoding: 'utf8', env: { ...process.env, ...env } }),
      );
    }

    test('extract_pr_url returns url, owner, repo and number, or null', () => {
      expect(callCommon('common.extract_pr_url("created https://github.com/o/r/pull/12 ok")')).toEqual([
        'https://github.com/o/r/pull/12',
        'o',
        'r',
        '12',
      ]);
      expect(callCommon('common.extract_pr_url("no url here")')).toBeNull();
    });

    test('detect_package_manager follows lock files and defaults to npm', () => {
      const contextDir = path.join(__dirname, '../.context');
      fs.mkdirSync(contextDir, { recursive: true });
      const root = fs.mkdtempSync(path.join(contextDir, 'pm-root-'));
      try {
        // The fixture contains only lock files, so a host installation of nr cannot affect detection.
        const detect = () => callCommon(`common.detect_package_manager(${JSON.stringify(root)})`, { PATH: root });
        expect(detect()).toBe('npm');
        for (const [lock, pm] of [
          ['yarn.lock', 'yarn'],
          ['pnpm-lock.yaml', 'pnpm'],
          ['bun.lockb', 'bun'],
        ]) {
          fs.writeFileSync(path.join(root, lock), '');
          expect(detect()).toBe(pm);
        }
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    });

    test('build_run_command builds package manager invocations', () => {
      expect(callCommon('common.build_run_command("pnpm", "test")')).toEqual(['pnpm', 'run', 'test']);
      expect(callCommon('common.build_run_command("ni", "test")')).toEqual(['nr', 'test']);
    });
  });

  // block_dangerous_commands.py and block_inline_secrets.py are covered in
  // test/hooks-command-safety.test.js (kept separate to respect file-length).
  //
  // block_git_no_verify.py, pre_git_quality_gates.py, block_config_edit.py,
  // stop_test_verification.py, and post_commit_adr_reminder.py are covered in
  // test/hooks-lifecycle.test.js (kept separate to respect file-length).

  // block_managed_file_edit.py is covered by behavior tests in
  // test/hooks-block-managed-file-edit-behavior.test.js.
});
