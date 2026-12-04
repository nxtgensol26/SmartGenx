/**
 * Messaging integration — unit tests for the security-critical, DB-free logic.
 * Run:  node backend/test/messaging.test.js
 *
 * DB/HTTP-dependent acceptance tests (school isolation over the API, auth 401/403,
 * real provider send, live idempotency row-dedupe) require a running backend +
 * database and are documented at the bottom — they are NOT faked here.
 */
const assert = require('node:assert');
const sms = require('../services/smsHorizon');
const messaging = require('../services/messaging');
const { classFilter, classScope, isClassAssigned, isSubjectAssigned } = require('../services/sqlHelpers');

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

console.log('smsHorizon — mobile normalization');
test('10-digit gets country code', () => {
  const r = sms.normalizeMobile('9876543210', '91');
  assert.equal(r.ok, true); assert.equal(r.mobile, '919876543210');
});
test('formatted input is cleaned', () => {
  assert.equal(sms.normalizeMobile('+91 98765-43210').mobile, '919876543210');
});
test('leading-0 local number normalized', () => {
  assert.equal(sms.normalizeMobile('09876543210', '91').mobile, '919876543210');
});
test('empty/invalid rejected with reason, not sent', () => {
  const r = sms.normalizeMobile('');
  assert.equal(r.ok, false); assert.ok(/not available/i.test(r.reason));
});
test('too-short number rejected', () => {
  assert.equal(sms.normalizeMobile('123').ok, false);
});

console.log('smsHorizon — batching (<=500)');
test('1200 recipients -> 500/500/200', () => {
  const batches = sms.chunk(Array.from({ length: 1200 }), sms.MAX_RECIPIENTS);
  assert.deepEqual(batches.map(b => b.length), [500, 500, 200]);
});
test('exactly 500 -> single batch', () => {
  assert.equal(sms.chunk(Array.from({ length: 500 }), 500).length, 1);
});

console.log('smsHorizon — status mapping never fabricates delivery');
test('HTTP ok without provider confirmation => accepted (not delivered)', () => {
  assert.equal(sms._statusFromResponse(true, {}), 'accepted');
});
test('provider failure maps to failed', () => {
  assert.equal(sms._statusFromResponse(true, { status: 'rejected' }), 'failed');
  assert.equal(sms._statusFromResponse(false, {}), 'failed');
});
test('safe error never echoes credentials', () => {
  const e = sms._safeError(401, { error: 'bad key abc' });
  assert.ok(!/abc/.test(e)); assert.ok(/credential/i.test(e));
});

console.log('messaging — API key is never exposed');
test('maskConfig omits apiKey, exposes only last4', () => {
  const cfg = { provider: 'smshorizon', enabled: true, apiBaseUrl: 'https://x/api', apiKey: 'SUPERSECRETKEY9999' };
  const masked = messaging.maskConfig(cfg);
  assert.equal('apiKey' in masked, false);
  assert.equal(masked.apiKeySet, true);
  assert.equal(masked.apiKeyLast4, '9999');
  assert.ok(!JSON.stringify(masked).includes('SUPERSECRETKEY'));
});

console.log('messaging — approved templates only');
test('mapped event resolves to approved template', () => {
  const cfg = { templates: { feeReminder: 'TPL_FEE' } };
  assert.equal(messaging.resolveTemplate(cfg, 'feeReminder'), 'TPL_FEE');
});
test('unmapped event yields null (no arbitrary template)', () => {
  assert.equal(messaging.resolveTemplate({ templates: {} }, 'attendance'), null);
});

console.log('messaging — configuration gate');
test('enabled + key => configured', () => {
  assert.equal(messaging.isConfigured({ provider: 'smshorizon', enabled: true, apiBaseUrl: 'u', apiKey: 'k' }), true);
});
test('disabled => not configured', () => {
  assert.equal(messaging.isConfigured({ provider: 'smshorizon', enabled: false, apiBaseUrl: 'u', apiKey: 'k' }), false);
});
test('missing key => not configured', () => {
  assert.equal(messaging.isConfigured({ provider: 'smshorizon', enabled: true, apiBaseUrl: 'u' }), false);
});

console.log('messaging — idempotency key');
test('stable key from school+event+entity+period', () => {
  assert.equal(
    messaging.idempotencyKey({ schoolId: 'A', eventType: 'feeReminder', entityId: 's1', period: '2026-10' }),
    'A:feeReminder:s1:2026-10');
});
test('no entity and no period => no key (manual/test sends not deduped)', () => {
  assert.equal(messaging.idempotencyKey({ schoolId: 'A', eventType: 'test' }), null);
});

console.log('teacher scope — class and section authorization');
test('class assignment accepts whole class and exact section', () => {
  assert.equal(isClassAssigned(['9'], '9', 'A'), true);
  assert.equal(isClassAssigned(['9-A'], '9', 'A'), true);
});
test('class assignment rejects unassigned class and missing scope', () => {
  assert.equal(isClassAssigned(['9-A'], '9', 'B'), false);
  assert.equal(isClassAssigned([], '9', 'A'), false);
  assert.equal(isClassAssigned(null, '9', 'A'), false);
});
test('classFilter accepts whole-class and exact class-section selectors', () => {
  const whole = classFilter('9', 2);
  assert.equal(whole.clause, "(class=$2 OR (COALESCE(class,'') || '-' || COALESCE(section,''))=$2)");
  assert.deepEqual(whole.params, ['9']);
  assert.equal(whole.next, 3);
  const section = classFilter('9-A', 4);
  assert.deepEqual(section.params, ['9-A']);
  assert.equal(section.next, 5);
});
test('classScope creates dialect-neutral placeholders and params', () => {
  const scope = classScope(['9', '10-A'], 3);
  assert.equal(scope.clause, "(class IN ($3,$4) OR (COALESCE(class,'') || '-' || COALESCE(section,'')) IN ($5,$6))");
  assert.deepEqual(scope.params, ['9', '10-A', '9', '10-A']);
  assert.equal(scope.next, 7);
});

test('subject assignment fails closed and matches assigned subject', () => {
  assert.equal(isSubjectAssigned(['Mathematics'], 'Mathematics'), true);
  assert.equal(isSubjectAssigned(['Mathematics'], 'Science'), false);
  assert.equal(isSubjectAssigned([], 'Mathematics'), false);
  assert.equal(isSubjectAssigned(null, 'Mathematics'), false);
});
console.log(`\nAll ${passed} unit assertions passed.`);
console.log(`
Integration/acceptance tests requiring a live backend + DB (run against the
deployed API with two schools — NOT faked here):
  - school isolation: School B JWT cannot read/write School A /api/messaging/*
  - auth: unauthenticated or non-admin => 401/403 on every /api/messaging route
  - missing/invalid credentials: /test-connection returns ok:false (no fake success)
  - real provider send: /test-send returns provider status (never 'delivered')
  - idempotency: same {school,event,entity,period} inserts once (uq_message_logs_idem)
  - delivery logs: GET /logs scoped to school, never contains apiKey
`);
