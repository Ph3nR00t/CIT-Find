const fs = require('fs');
const path = require('path');

let loaded = false;

function parseAndApplyEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

function loadLocalEnv() {
  if (loaded) return;
  loaded = true;
  const roots = [path.resolve(__dirname, '../..'), process.cwd()];
  for (const root of roots) {
    parseAndApplyEnv(path.join(root, '.env.local'));
    parseAndApplyEnv(path.join(root, '.env'));
  }
}

loadLocalEnv();

module.exports = { loadLocalEnv };
