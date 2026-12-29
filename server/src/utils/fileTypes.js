const path = require('path');

const WORD_EXTS = new Set(['.doc', '.docx', '.odt', '.rtf', '.txt']);
const CELL_EXTS = new Set(['.xls', '.xlsx', '.ods', '.csv']);
const SLIDE_EXTS = new Set(['.ppt', '.pptx', '.odp']);
const ONLYOFFICE_PDF_EXTS = new Set(['.pdf']);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp']);
const TEXT_EXTS = new Set(['.txt', '.md', '.json', '.xml', '.csv', '.log', '.js', '.ts', '.html', '.css']);
const VIDEO_EXTS = new Set(['.mp4', '.webm']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg']);

function getExtension(filename) {
  return path.extname(filename || '').toLowerCase();
}

function getOnlyOfficeDocType(ext) {
  const e = ext.toLowerCase();
  if (WORD_EXTS.has(e)) return 'word';
  if (CELL_EXTS.has(e)) return 'cell';
  if (SLIDE_EXTS.has(e)) return 'slide';
  if (ONLYOFFICE_PDF_EXTS.has(e)) return 'word';
  return null;
}

function isOnlyOfficeSupported(ext) {
  return getOnlyOfficeDocType(ext) !== null;
}

function isOnlyOfficeEditable(ext) {
  const e = ext.toLowerCase();
  return ['.docx', '.xlsx', '.pptx', '.odt', '.ods', '.odp', '.txt', '.csv', '.rtf'].includes(e);
}

function getPreviewCategory(ext) {
  const e = ext.toLowerCase();
  if (IMAGE_EXTS.has(e)) return 'image';
  if (e === '.pdf') return 'pdf';
  if (TEXT_EXTS.has(e)) return 'text';
  if (VIDEO_EXTS.has(e)) return 'video';
  if (AUDIO_EXTS.has(e)) return 'audio';
  return null;
}

module.exports = {
  getExtension,
  getOnlyOfficeDocType,
  isOnlyOfficeSupported,
  isOnlyOfficeEditable,
  getPreviewCategory,
};
