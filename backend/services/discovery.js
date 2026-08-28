/**
 * LAN discovery via mDNS / Bonjour / ZeroConf — docs §9.
 *
 * The Admin Electron app ADVERTISES the service `_smartgenx._tcp` on the local
 * network. Teacher devices (Flutter `multicast_dns`) BROWSE for it and resolve
 * the Admin's current LAN IP automatically — no IP entry, no domain, no port
 * forwarding, no VPN.
 *
 * Requires: npm i bonjour-service
 */
let Bonjour;
try {
  Bonjour = require('bonjour-service').Bonjour;
} catch {
  Bonjour = null; // discovery is optional; the API still works if you know the IP
}

const SERVICE_TYPE = 'smartgenx'; // advertised as _smartgenx._tcp.local

let instance = null;
let published = null;

/**
 * Advertise this Admin server on the LAN.
 * @param {{ port:number, schoolId:string, version?:string }} opts
 */
function advertise({ port, schoolId, version = '1.0.0' }) {
  if (!Bonjour) {
    console.warn('[discovery] bonjour-service not installed — LAN auto-discovery disabled. `npm i bonjour-service`');
    return null;
  }
  if (published) return published;
  instance = new Bonjour();
  published = instance.publish({
    name: `SmartGenX Admin (${schoolId})`,
    type: SERVICE_TYPE,
    port,
    txt: { schoolId, version, role: 'admin' },
  });
  published.on('up', () => console.log(`[discovery] advertising _${SERVICE_TYPE}._tcp on :${port} for school ${schoolId}`));
  published.on('error', (e) => console.error('[discovery] advertise error:', e.message));
  return published;
}

/**
 * Browse for an Admin server on this LAN. Resolves with { host, port, txt }.
 * Used by desktop tooling / tests; the Flutter app uses its own native browser.
 * @param {{ schoolId?:string, timeoutMs?:number }} opts
 */
function findAdmin({ schoolId, timeoutMs = 5000 } = {}) {
  return new Promise((resolve) => {
    if (!Bonjour) return resolve(null);
    const b = new Bonjour();
    const browser = b.find({ type: SERVICE_TYPE });
    const done = (val) => { try { browser.stop(); b.destroy(); } catch {} resolve(val); };
    browser.on('up', (svc) => {
      if (schoolId && svc.txt?.schoolId !== schoolId) return; // prefer my school
      const host = (svc.referer && svc.referer.address) || svc.addresses?.[0] || svc.host;
      done({ host, port: svc.port, txt: svc.txt });
    });
    setTimeout(() => done(null), timeoutMs);
  });
}

function stop() {
  try { if (published) published.stop(); } catch {}
  try { if (instance) instance.destroy(); } catch {}
  published = null; instance = null;
}

module.exports = { advertise, findAdmin, stop, SERVICE_TYPE };
