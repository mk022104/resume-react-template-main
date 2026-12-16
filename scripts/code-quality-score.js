/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const checks = [
  { key: 'lint', label: 'Lint quality', weight: 25, command: ['run', 'lint'] },
  { key: 'tests', label: 'Automated tests', weight: 25, command: ['test', '--', '--watchAll=false', '--runInBand'] },
  { key: 'build', label: 'Production build', weight: 20, command: ['run', 'build'] },
  { key: 'security', label: 'Static security scan', weight: 15, command: ['run', 'security:scan'] },
];

const runCheck = (check) => {
  const result = spawnSync(npmCommand, check.command, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return {
    ...check,
    passed: result.status === 0,
    output: `${result.stdout || ''}${result.stderr || ''}`.trim(),
  };
};

const hygieneChecks = [
  ['README documentation', fs.existsSync(path.join(root, 'README.md'))],
  ['Test coverage configuration', fs.existsSync(path.join(root, 'jest.config.js'))],
  ['Environment template safety', fs.existsSync(path.join(root, '.gitignore'))],
];

const results = checks.map(runCheck);
const hygienePassed = hygieneChecks.filter(([, passed]) => passed).length;
const hygieneScore = Math.round((hygienePassed / hygieneChecks.length) * 100);
const score = Math.round(
  results.reduce((total, check) => total + (check.passed ? check.weight : 0), 0) + hygieneScore * 0.15,
);

console.log('\nApplication code quality score');
console.log('==============================');
console.log(`Overall: ${score}%`);
console.log('');

results.forEach((check) => {
  const state = check.passed ? 'PASS' : 'FAIL';
  const points = check.passed ? check.weight : 0;
  console.log(`${state} ${check.label}: ${points}/${check.weight} points`);
  if (!check.passed && check.output) {
    console.log(check.output.split('\n').slice(-8).map((line) => `  ${line}`).join('\n'));
  }
});

console.log(`INFO Project hygiene: ${hygieneScore}/100 (15% category)`);
hygieneChecks.forEach(([label, passed]) => console.log(`  ${passed ? 'PASS' : 'WARN'} ${label}`));
console.log('');
console.log('Formula: lint 25% + tests 25% + build 20% + security 15% + project hygiene 15%.');
console.log('This is an engineering-health indicator, not a substitute for a human code review.');

if (process.argv.includes('--strict') && score < 80) process.exitCode = 1;
