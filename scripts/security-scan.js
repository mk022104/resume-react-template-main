/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const scanRoots = [path.join(root, 'api'), path.join(root, 'netlify', 'functions')];
const sourceFiles = [];

const collectFiles = (directory) => {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) collectFiles(filePath);
    else if (/\.(cjs|js|mjs)$/.test(entry.name)) sourceFiles.push(filePath);
  }
};

scanRoots.forEach(collectFiles);

const findings = [];
const warnings = [];
const addFinding = (filePath, message) => findings.push(`${path.relative(root, filePath)}: ${message}`);
const addWarning = (filePath, message) => warnings.push(`${path.relative(root, filePath)}: ${message}`);

for (const filePath of sourceFiles) {
  const source = fs.readFileSync(filePath, 'utf8');

  if (/https?:\/\/(?!localhost)/.test(source) && /http:\/\//.test(source)) {
    addFinding(filePath, 'non-local HTTP URL found; use HTTPS for upstream API calls.');
  }

  if (/(?:api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{12,}["']/i.test(source)) {
    addFinding(filePath, 'possible hard-coded credential found; read secrets from process.env.');
  }

  if (/\.json\(\)/.test(source) && !/content-length|maxBody|MAX_BODY|bodyLimit/i.test(source)) {
    addWarning(filePath, 'JSON request parsing has no visible body-size guard; enforce limits at the edge/runtime.');
  }
}

for (const envFile of ['.env', '.env.local', '.env.production']) {
  const envPath = path.join(root, envFile);
  if (fs.existsSync(envPath)) {
    addFinding(envPath, 'environment file exists in the project; keep it out of version control and deployment artifacts.');
  }
}

console.log(`Scanned ${sourceFiles.length} server-side source files.`);
warnings.forEach((warning) => console.warn(`WARN: ${warning}`));

if (findings.length) {
  findings.forEach((finding) => console.error(`FAIL: ${finding}`));
  process.exitCode = 1;
  console.error(`Security scan failed with ${findings.length} finding(s).`);
} else {
  console.log('Static security scan passed. Run npm audit --omit=dev for dependency vulnerabilities.');
}
