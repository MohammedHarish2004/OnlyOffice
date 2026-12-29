const fs = require('fs');
const path = require('path');

function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName || 'file')).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
  return base || 'file';
}

/**
 * Returns a unique filename in `dir` by appending ` (1)`, ` (2)`, etc.
 * before the extension if a file with that name already exists on disk.
 */
function getUniqueDiskFileName(dir, desiredName) {
  const clean = sanitizeFileName(desiredName);
  const ext = path.extname(clean);
  const stem = ext ? clean.slice(0, -ext.length) : clean;

  let candidate = clean;
  let counter = 1;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${stem} (${counter})${ext}`;
    counter++;
  }
  return candidate;
}

module.exports = {
  sanitizeFileName,
  getUniqueDiskFileName,
};
