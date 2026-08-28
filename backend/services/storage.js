/**
 * File storage abstraction.
 *
 * When Supabase Storage is configured (SUPABASE_URL + SUPABASE_SERVICE_KEY),
 * uploads go to Supabase Storage buckets — durable, CDN-served, and required
 * for serverless hosts (Vercel) where the local disk is ephemeral.
 *
 *   sgx-public  — public bucket: logos, student/teacher photos, homework files
 *   sgx-secure  — private bucket: Aadhaar / birth certificates / CVs (served
 *                 only through short-lived signed URLs)
 *
 * When NOT configured (e.g. local dev without keys), it falls back to writing
 * to the local disk exactly as before — so nothing breaks off-Supabase.
 *
 * SUPABASE_URL is derived from DATABASE_URL when not set explicitly, so in
 * practice you only need to add SUPABASE_SERVICE_KEY.
 */
const path = require('path');
const fs = require('fs');
const axios = require('axios');

const PUBLIC_BUCKET = 'sgx-public';
const SECURE_BUCKET = 'sgx-secure';

// Derive the project URL (https://<ref>.supabase.co) from DATABASE_URL if
// SUPABASE_URL isn't given. Handles both connection styles:
//   direct  → host  db.<ref>.supabase.co
//   pooler  → user  postgres.<ref>@aws-….pooler.supabase.com
function resolveSupabaseUrl() {
  if (process.env.SUPABASE_URL) return process.env.SUPABASE_URL.replace(/\/+$/, '');
  const dburl = process.env.DATABASE_URL || '';
  const direct = /db\.([a-z0-9]{20})\.supabase\.co/i.exec(dburl);
  const pooler = /postgres\.([a-z0-9]{20})[:@]/i.exec(dburl);
  const ref = (direct && direct[1]) || (pooler && pooler[1]);
  return ref ? `https://${ref}.supabase.co` : '';
}

const SUPABASE_URL = resolveSupabaseUrl();
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';

const isConfigured = () => !!(SUPABASE_URL && SERVICE_KEY);

// Local-disk fallback bases (same layout as the old middleware/upload.js).
const DISK_PUBLIC = process.env.SGX_UPLOAD_DIR
  || (process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, '..', 'uploads'));
const DISK_SECURE = process.env.SGX_SECURE_UPLOAD_DIR
  || (process.env.VERCEL ? '/tmp/secure-uploads' : path.join(__dirname, '..', 'secure-uploads'));

function safeName(originalname) {
  const ext = path.extname(originalname || '').toLowerCase();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
}

async function putToSupabase(bucket, objectPath, buffer, mimetype) {
  const url = `${SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`;
  await axios.post(url, buffer, {
    headers: {
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': mimetype || 'application/octet-stream',
      'x-upsert': 'true',
    },
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
    timeout: 20000,
  });
}

function writeToDisk(base, folder, filename, buffer) {
  const dir = path.join(base, folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, filename), buffer);
}

/**
 * Save a public file (from multer memoryStorage: has .buffer/.mimetype/.originalname).
 * Returns just the generated filename — callers keep building "/uploads/<folder>/<name>"
 * paths exactly as before, so DB values and the frontend are unchanged.
 */
async function saveUpload(file, folder) {
  const filename = safeName(file.originalname);
  if (isConfigured()) {
    await putToSupabase(PUBLIC_BUCKET, `${folder}/${filename}`, file.buffer, file.mimetype);
  } else {
    writeToDisk(DISK_PUBLIC, folder, filename, file.buffer);
  }
  return filename;
}

/** Save a private/secure file. Returns the generated filename. */
async function saveSecure(file, folder) {
  const filename = safeName(file.originalname);
  if (isConfigured()) {
    await putToSupabase(SECURE_BUCKET, `${folder}/${filename}`, file.buffer, file.mimetype);
  } else {
    writeToDisk(DISK_SECURE, folder, filename, file.buffer);
  }
  return filename;
}

/** Public CDN URL for a "<folder>/<filename>" object in the public bucket. */
function publicUrl(objectPath) {
  return `${SUPABASE_URL}/storage/v1/object/public/${PUBLIC_BUCKET}/${objectPath}`;
}

/** Short-lived signed URL for a secure object (default 5 min). */
async function signedSecureUrl(objectPath, expiresIn = 300) {
  const url = `${SUPABASE_URL}/storage/v1/object/sign/${SECURE_BUCKET}/${objectPath}`;
  const { data } = await axios.post(url, { expiresIn }, {
    headers: { Authorization: `Bearer ${SERVICE_KEY}` },
    timeout: 15000,
  });
  // data.signedURL is like "/object/sign/sgx-secure/...token=..."
  return `${SUPABASE_URL}/storage/v1${data.signedURL}`;
}

module.exports = {
  isConfigured, saveUpload, saveSecure, publicUrl, signedSecureUrl,
  PUBLIC_BUCKET, SECURE_BUCKET, DISK_PUBLIC, DISK_SECURE,
};
