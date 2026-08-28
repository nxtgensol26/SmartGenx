/**
 * Stripe payment routes
 *
 * POST /api/payments/create-checkout-session  — start Stripe Checkout (no auth needed, school just registered)
 * POST /api/payments/webhook                  — Stripe webhook (raw body, registered before json parser in server.js)
 * GET  /api/payments/status/:schoolId         — poll payment status after redirect
 */

const router     = require('express').Router();
const rateLimit  = require('express-rate-limit');
const { db }     = require('../services/dbRouter');

// FIX #8 & #9: rate-limit the unauthenticated polling endpoints
// so school IDs cannot be enumerated rapidly
const pollLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Too many requests. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ── Lazy Stripe client — only initialised when a key is actually configured ───
// This lets the server start and serve all other routes even before Stripe is set up.
let _stripe = null;
const getStripe = () => {
  if (_stripe) return _stripe;
  if (!process.env.STRIPE_SECRET_KEY) return null;
  _stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
  return _stripe;
};

const requireStripe = (res) => {
  const s = getStripe();
  if (!s) {
    res.status(503).json({ error: 'Payment processing is not configured yet. Contact support.' });
    return null;
  }
  return s;
};

// ── Plan catalogue ─────────────────────────────────────────────────────────────
// Price IDs come from your Stripe dashboard — set them in .env
const PLANS = {
  starter: {
    name:    'Starter',
    monthly: process.env.STRIPE_PRICE_STARTER_MONTHLY,
    yearly:  process.env.STRIPE_PRICE_STARTER_YEARLY,
  },
  standard: {
    name:    'Standard',
    monthly: process.env.STRIPE_PRICE_STANDARD_MONTHLY,
    yearly:  process.env.STRIPE_PRICE_STANDARD_YEARLY,
  },
  premium: {
    name:    'Premium',
    monthly: process.env.STRIPE_PRICE_PREMIUM_MONTHLY,
    yearly:  process.env.STRIPE_PRICE_PREMIUM_YEARLY,
  },
};

// ── POST /api/payments/create-checkout-session ────────────────────────────────
router.post('/create-checkout-session', async (req, res) => {
  try {
    const stripe = requireStripe(res);
    if (!stripe) return;

    const { schoolId, plan, billing } = req.body;

    if (!schoolId || !plan || !billing)
      return res.status(400).json({ error: 'schoolId, plan and billing are required' });

    const planObj = PLANS[plan];
    if (!planObj)
      return res.status(400).json({ error: 'Invalid plan. Choose starter, standard, or premium.' });

    const priceId = billing === 'yearly' ? planObj.yearly : planObj.monthly;
    if (!priceId)
      return res.status(500).json({ error: `Stripe price not configured for ${plan}/${billing}. Contact support.` });

    // School must exist
    const { rows } = await db.query(
      'SELECT school_id, name, email, payment_status FROM schools WHERE school_id=$1',
      [schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'School not found' });
    if (rows[0].payment_status === 'active')
      return res.status(409).json({ error: 'School already has an active subscription' });

    const appUrl = process.env.APP_URL || 'http://localhost:3000';

    const session = await stripe.checkout.sessions.create({
      mode:                 'subscription',
      payment_method_types: ['card'],
      line_items:           [{ price: priceId, quantity: 1 }],
      customer_email:       rows[0].email || undefined,
      client_reference_id:  schoolId,
      metadata:             { schoolId, plan, billing },
      success_url:          `${appUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:           `${appUrl}/pricing?schoolId=${schoolId}&cancelled=1`,
      subscription_data: {
        metadata: { schoolId, plan },
      },
    });

    // Store session id so we can look it up on the success page
    await db.query(
      'UPDATE schools SET stripe_session_id=$1 WHERE school_id=$2',
      [session.id, schoolId]
    );

    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    console.error('[Stripe] create-checkout-session error:', err.message);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
});

// ── POST /api/payments/webhook ────────────────────────────────────────────────
// IMPORTANT: this route receives raw body (mounted separately in server.js).
// Do NOT put express.json() before this handler.
router.post('/webhook', async (req, res) => {
  const stripe = requireStripe(res);
  if (!stripe) return;

  const sig = req.headers['stripe-signature'];

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,                          // raw Buffer
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('[Stripe] Webhook signature error:', err.message);
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  try {
    switch (event.type) {

      // ── Payment succeeded — activate school ────────────────────────────────
      case 'checkout.session.completed': {
        const session = event.data.object;
        const { schoolId, plan, billing } = session.metadata || {};
        if (!schoolId) break;

        const months  = billing === 'yearly' ? 12 : 1;
        const expiry  = new Date();
        expiry.setMonth(expiry.getMonth() + months);

        await db.query(
          `UPDATE schools
           SET is_active=true, payment_status='active', plan=$1,
               subscription_expiry=$2, stripe_customer_id=$3,
               stripe_subscription_id=$4, stripe_session_id=$5
           WHERE school_id=$6`,
          [plan || 'starter', expiry, session.customer, session.subscription, session.id, schoolId]
        );
        console.log(`[Stripe] ✓ School "${schoolId}" activated — plan: ${plan}, billing: ${billing}`);
        break;
      }

      // ── Subscription renewed — extend expiry ───────────────────────────────
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object;
        if (invoice.billing_reason !== 'subscription_cycle') break;

        const sub = await getStripe().subscriptions.retrieve(invoice.subscription);
        const { schoolId, plan } = sub.metadata || {};
        if (!schoolId) break;

        const months = sub.items.data[0]?.price?.recurring?.interval === 'year' ? 12 : 1;
        const expiry = new Date();
        expiry.setMonth(expiry.getMonth() + months);

        await db.query(
          `UPDATE schools SET payment_status='active', subscription_expiry=$1 WHERE school_id=$2`,
          [expiry, schoolId]
        );
        console.log(`[Stripe] ↻ Subscription renewed for "${schoolId}"`);
        break;
      }

      // ── Payment failed ─────────────────────────────────────────────────────
      case 'invoice.payment_failed': {
        const invoice = event.data.object;
        await db.query(
          `UPDATE schools SET payment_status='payment_failed' WHERE stripe_customer_id=$1`,
          [invoice.customer]
        );
        console.warn(`[Stripe] ✗ Payment failed for customer ${invoice.customer}`);
        break;
      }

      // ── Subscription cancelled ─────────────────────────────────────────────
      case 'customer.subscription.deleted': {
        const sub = event.data.object;
        await db.query(
          `UPDATE schools SET is_active=false, payment_status='cancelled' WHERE stripe_subscription_id=$1`,
          [sub.id]
        );
        console.log(`[Stripe] ✗ Subscription cancelled: ${sub.id}`);
        break;
      }

      default:
        break;
    }
  } catch (err) {
    console.error('[Stripe] Webhook handler error:', err.message);
    // Still return 200 so Stripe doesn't retry — we log internally
  }

  res.sendStatus(200);
});

// ── GET /api/payments/status/:schoolId ────────────────────────────────────────
// FIX #8: rate-limited — returns minimal info only (no sensitive details)
router.get('/status/:schoolId', pollLimiter, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT payment_status, plan, is_active, subscription_expiry FROM schools WHERE school_id=$1',
      [req.params.schoolId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'School not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET /api/payments/session/:sessionId ──────────────────────────────────────
// FIX #9: rate-limited — session IDs are unguessable UUIDs from Stripe
// but we rate-limit anyway to prevent scanning
router.get('/session/:sessionId', pollLimiter, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT school_id, payment_status, plan, is_active, subscription_expiry FROM schools WHERE stripe_session_id=$1',
      [req.params.sessionId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Session not found' });
    res.json({
      schoolId:      rows[0].school_id,
      paymentStatus: rows[0].payment_status,
      plan:          rows[0].plan,
      isActive:      rows[0].is_active,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
