# SmartGenX — Build & Client Handover

Verified working (offline, SQLite): license gate, all 16 routers, JWT auth,
CRUD, sync API, mDNS LAN discovery. Below are the exact commands to produce the
installable artifacts. **The binaries are built on YOUR machine** — they can't be
sent through chat, and the APK needs the Flutter SDK (not installed here).

## A. Windows desktop installer (.exe)  — buildable now on your PC

```bash
# from the project root, one time:
npm install                       # backend + better-sqlite3 + bonjour-service + socket.io
cd desktop
npm install                       # electron + electron-builder (auto-rebuilds better-sqlite3 for Electron's ABI)
npm run dist                      # → desktop/release/SmartGenX-Setup-1.0.0.exe
```

Output: `desktop/release/SmartGenX-Setup-1.0.0.exe` — give this to the client.
It bundles the React build + Express + SQLite; runs fully offline; advertises on
the LAN for teacher devices. (Unsigned → Windows SmartScreen shows "More info →
Run anyway". Add a code-signing cert later to remove that.)

Quick window test without making an installer:
```bash
npm --prefix .. run build         # ensure ../build exists
cd desktop && npm start
```

## B. Teacher APK — Capacitor (reuses the React app; no Flutter/Dart)

The mobile teacher app is the **same React app** wrapped with Capacitor. It auto-
discovers the Admin desktop on the school WiFi (zeroconf → `_smartgenx._tcp`),
points its API at it (`src/mobile/connect.js` → `sgx_api_base`), and the teacher
logs in and works against the Admin LAN server. No URL typing.

Needs Android Studio (Android SDK + JDK) on your machine — one time:
```bash
npm install                       # pulls @capacitor/* + capacitor-zeroconf
npm run build                     # builds the React web bundle (verified ✓)
npx cap add android               # creates the android/ project (first time only)
npm run mobile:sync               # build + copy web assets into android/
npx cap open android              # → Android Studio → Build > Build APK
#   …or headless:
npm run mobile:apk                # → android/app/build/outputs/apk/release/app-release.apk
```
Give `app-release.apk` to teachers (sideload / MDM). It runs on the LAN against
the Admin desktop. Online-first over WiFi today; on-device SQLite mirror for full
offline parity is the next increment (the JS sync client mirrors the Node engine).

## C. License keys (the client's activation model)

Mint a key per school (keep `LICENSE_SECRET` private and identical to the build):
```bash
LICENSE_SECRET="your-vendor-secret" node backend/scripts/make-license.js <schoolId> premium 12 "School Name"
```
Give the key to the client. In the desktop app: log in → License page → paste key
→ Activate. Until activated, data routes return `403 LICENSE_REQUIRED`
(auth/license/health stay open so they can log in and activate offline).

## D. First-run config (.env)
```
DB_DRIVER=sqlite
LICENSE_SECRET=<your-vendor-secret>     # MUST match the key-minting secret
LICENSE_ENFORCE=1
JWT_SECRET=<64 random chars>
SCHOOL_ID=<client school id>
CENTRAL_URL=                            # optional: your Postgres backup server; blank = pure offline
```

## What's done vs remaining (honest)
- DONE & tested: SQLite driver/shim, schema+triggers, license activation, all
  routers offline, sync API, mDNS advertise, Electron host, build config.
- REMAINING before a polished client release: Flutter teacher UI screens + APK,
  signed installer, SQLCipher encryption, device-revocation UI, a live
  Admin↔Central backup test against real Postgres. (Architecture §10 Phases 4–6.)
