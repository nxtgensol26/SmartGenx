/**
 * Centralised, secure multer upload helpers.
 *
 * Rules enforced per upload type:
 *   photo   — JPEG / PNG / WebP, max 2 MB  (student & teacher profile photos)
 *   logo    — JPEG / PNG / WebP, max 2 MB  (school logos)
 *   document— JPEG / PNG / WebP / PDF,     max 5 MB  (homework attachments)
 *
 * Any file whose MIME type is not in the whitelist is rejected before it
 * is written to disk — the file is never saved.
 */

const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

const MB = 1024 * 1024;

// ── Destination helpers ────────────────────────────────────────────────────────
// In the packaged desktop app, backend/ lives inside a read-only app bundle, so
// uploads must go to a writable folder. The Electron host sets SGX_UPLOAD_DIR to
// a per-user path; in dev it falls back to backend/uploads.
const UPLOAD_BASE = process.env.SGX_UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
const dest = (sub) => (_, __, cb) => {
  const dir = path.join(UPLOAD_BASE, sub);
  fs.mkdirSync(dir, { recursive: true });
  cb(null, dir);
};

// Sensitive uploads (Aadhaar cards, birth certificates, etc.) live in a
// SIBLING directory to the public `uploads/` tree — never under it — so an
// unguessable filename isn't the only thing standing between them and the
// public `/uploads` static mount in server.js/server.local.js. The only way
// to read one back is the authenticated GET .../file route.
const SECURE_UPLOAD_BASE = process.env.SGX_SECURE_UPLOAD_DIR || path.join(__dirname, '..', 'secure-uploads');
const secureDest = (sub) => (_, __, cb) => {
  const dir = path.join(SECURE_UPLOAD_BASE, sub);
  fs.mkdirSync(dir, { recursive: true });
  cb(null, dir);
};

// ── Safe filename: strip path traversal, keep extension ───────────────────────
const safeFilename = (_, file, cb) => {
  const ext  = path.extname(file.originalname).toLowerCase();
  const name = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
  cb(null, name);
};

// ── MIME-type whitelists ───────────────────────────────────────────────────────
const IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const DOC_TYPES   = new Set([...IMAGE_TYPES, 'application/pdf']);

const imageFilter = (_, file, cb) => {
  if (IMAGE_TYPES.has(file.mimetype)) return cb(null, true);
  cb(Object.assign(new Error('Only JPEG, PNG and WebP images are allowed.'), { status: 400 }), false);
};

const documentFilter = (_, file, cb) => {
  if (DOC_TYPES.has(file.mimetype)) return cb(null, true);
  cb(Object.assign(new Error('Only JPEG, PNG, WebP images and PDF files are allowed.'), { status: 400 }), false);
};

// ── Named upload instances ─────────────────────────────────────────────────────

/** Student & teacher profile photos */
const uploadPhoto = (subfolder) => multer({
  storage: multer.diskStorage({ destination: dest(subfolder), filename: safeFilename }),
  fileFilter: imageFilter,
  limits: { fileSize: 2 * MB, files: 1 },
});

/** School logos */
const uploadLogo = multer({
  storage: multer.diskStorage({ destination: dest('logos'), filename: safeFilename }),
  fileFilter: imageFilter,
  limits: { fileSize: 2 * MB, files: 1 },
});

/** Generic document attachments — publicly reachable at /uploads/<subfolder>/<file> (homework, etc.) */
const uploadDocument = (subfolder = 'homework') => multer({
  storage: multer.diskStorage({ destination: dest(subfolder), filename: safeFilename }),
  fileFilter: documentFilter,
  limits: { fileSize: 5 * MB, files: 1 },
});

/** Sensitive documents (student Aadhaar/birth certificate/etc.) — stored outside
 *  the public uploads tree; only reachable through an authenticated route. */
const uploadSecureDocument = (subfolder) => multer({
  storage: multer.diskStorage({ destination: secureDest(subfolder), filename: safeFilename }),
  fileFilter: documentFilter,
  limits: { fileSize: 5 * MB, files: 1 },
});

// ── Multer error handler — call in route after upload middleware ───────────────
/**
 * Express error handler specifically for multer errors.
 * Mount AFTER the multer middleware:
 *   router.post('/', upload.single('file'), handleUploadError, handler)
 */
const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg =
      err.code === 'LIMIT_FILE_SIZE' ? 'File is too large.'
      : err.code === 'LIMIT_UNEXPECTED_FILE' ? 'Unexpected file field.'
      : err.message;
    return res.status(400).json({ error: msg });
  }
  if (err && err.status === 400) {
    return res.status(400).json({ error: err.message });
  }
  next(err);
};

module.exports = { uploadPhoto, uploadLogo, uploadDocument, uploadSecureDocument, handleUploadError, SECURE_UPLOAD_BASE };
