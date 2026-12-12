// OneDrive (Files On-Demand) turns synced files into "cloud" reparse points that Node reports as symbolic
// links; Metro then calls readlink() on them and crashes with EINVAL. This patch makes Metro's file crawler
// treat an unreadable "link" as a regular file. Idempotent; runs on `npm install` (postinstall).
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'node_modules', '@expo', 'metro-file-map', 'build', 'crawlers', 'node', 'index.js');
const MARK = '/* vetpulse-onedrive-patch */';
const from = 'const isSymbolicLink = entry.isSymbolicLink();';
const to = `${MARK} const isSymbolicLink = entry.isSymbolicLink() && (()=>{ try { _fs().readlinkSync(directory + _path().sep + name); return true; } catch { return false; } })();`;

try {
  const src = fs.readFileSync(file, 'utf8');
  if (src.includes(MARK)) console.log('[onedrive-patch] already applied');
  else if (src.includes(from)) { fs.writeFileSync(file, src.replace(from, to)); console.log('[onedrive-patch] applied'); }
  else console.warn('[onedrive-patch] pattern not found — Metro version changed, patch skipped');
} catch (e) {
  console.warn('[onedrive-patch] skipped:', e.message);
}
