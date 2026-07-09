/** Convert a multer in-memory file to a base64 data URI (or null). */
function fileToDataUri(file) {
  if (!file) return null;
  return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
}

module.exports = { fileToDataUri };
