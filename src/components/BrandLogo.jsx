import React from 'react';

// ── Centralized SmartGenX branding ────────────────────────────────────────────
// The official logo files live in public/branding/ and are referenced by an
// ABSOLUTE path so they resolve correctly on every route (/, /login,
// /admin/dashboard, …) and every surface (Windows EXE @ localhost, Android
// WebView @ localhost, cloud). Swap the logo later by replacing the two PNGs.
//   variant="icon" → the square SC emblem (transparent) — sidebars, avatars, app.
//   variant="full" → the full logo with wordmark + tagline — login, splash.
export const LOGO_URL = '/branding/smartgenx-logo.png';
export const ICON_URL = '/branding/smartgenx-icon.png';
export const BRAND = { name: 'SmartGenX', tagline: 'Smart Today • GenX Tomorrow', by: 'NxtGenSol' };

export default function BrandLogo({ variant = 'icon', size = 40, height, width, style, alt = 'SmartGenX' }) {
  const src = variant === 'full' ? LOGO_URL : ICON_URL;
  const base = variant === 'full'
    ? { width: width || 'auto', height: height || 'auto', maxWidth: '100%' }
    : { width: width || size, height: height || size };
  return (
    <img src={src} alt={alt} draggable={false}
      style={{ objectFit: 'contain', display: 'block', ...base, ...style }} />
  );
}
