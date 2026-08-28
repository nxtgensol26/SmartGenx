import React, { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  Check, Zap, Shield, Star, ArrowLeft, Loader2,
  Users, BookOpen, BarChart3, MessageSquare, Bell, FileText,
} from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

// ── Plan definitions ─────────────────────────────────────────────────────────
const PLANS = [
  {
    key:      'starter',
    name:     'Starter',
    icon:     BookOpen,
    color:    '#60a5fa',
    monthly:  29,
    yearly:   290,
    tagline:  'Perfect for small schools getting started',
    features: [
      'Up to 200 students',
      'Student & fee management',
      'Attendance tracking',
      'Homework module',
      'Basic PDF reports',
      'Teacher accounts',
      'Email support',
    ],
    notIncluded: [
      'Custom report templates',
      'WhatsApp / SMS automation',
      'Fee reminder automation',
      'Expense tracking',
    ],
  },
  {
    key:      'standard',
    name:     'Standard',
    icon:     BarChart3,
    color:    '#00FFB2',
    monthly:  59,
    yearly:   590,
    tagline:  'Everything a growing school needs',
    popular:  true,
    features: [
      'Up to 500 students',
      'Everything in Starter',
      'Custom report card templates',
      'Exam & timetable management',
      'Expense tracking',
      'Announcements & messaging',
      'Priority support',
    ],
    notIncluded: [
      'WhatsApp / SMS automation',
      'Fee reminder automation',
    ],
  },
  {
    key:      'premium',
    name:     'Premium',
    icon:     Star,
    color:    '#f59e0b',
    monthly:  99,
    yearly:   990,
    tagline:  'Full power — automation & unlimited scale',
    features: [
      'Unlimited students',
      'Everything in Standard',
      'WhatsApp & SMS automation',
      'Fee reminder automation',
      'Advanced analytics',
      'Dedicated onboarding',
      '24/7 priority support',
    ],
    notIncluded: [],
  },
];

export default function Pricing() {
  const [params]   = useSearchParams();
  const navigate   = useNavigate();
  const schoolId   = params.get('schoolId');
  const cancelled  = params.get('cancelled') === '1';

  const [billing,  setBilling]  = useState('monthly');
  const [loading,  setLoading]  = useState(null); // plan key being processed

  const handleSelect = async (planKey) => {
    if (!schoolId) {
      // No schoolId — user browsing plans; send them to register first
      navigate('/register');
      return;
    }
    setLoading(planKey);
    try {
      const { data } = await api.post('/payments/create-checkout-session', {
        schoolId,
        plan: planKey,
        billing,
      });
      // Redirect to Stripe Checkout
      window.location.href = data.url;
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not start checkout. Try again.';
      toast.error(msg);
      setLoading(null);
    }
  };

  const yearSaving = (p) => Math.round(100 - (p.yearly / (p.monthly * 12)) * 100);

  return (
    <div className="min-h-screen" style={{ background: '#0D0D0D' }}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-6 pt-12 pb-4">
        {schoolId ? (
          <div className="flex items-center gap-2 mb-8 text-slate-400 text-sm">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ background: 'rgba(0,255,178,0.1)', border: '1px solid rgba(0,255,178,0.2)' }}>
              <Shield size={13} className="text-brand" />
            </div>
            <span>School registered — choose a plan to activate your account</span>
          </div>
        ) : (
          <div className="flex items-center gap-3 mb-8">
            <Link to="/register"
              className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-200 transition-colors">
              <ArrowLeft size={14} /> Back
            </Link>
          </div>
        )}

        {cancelled && (
          <div className="mb-6 rounded-xl px-4 py-3 text-sm flex items-center gap-2"
            style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)', color: '#fbbf24' }}>
            <Bell size={14} />
            Payment was cancelled — your account is still pending. Choose a plan below to activate.
          </div>
        )}

        <div className="text-center mb-10">
          <h1 className="text-4xl font-black text-white mb-3">
            Simple, transparent pricing
          </h1>
          <p className="text-slate-400 text-base max-w-xl mx-auto">
            All plans include a secure admin dashboard, teacher accounts, and full data ownership on your own server.
          </p>
        </div>

        {/* ── Billing toggle ──────────────────────────────────────────────── */}
        <div className="flex items-center justify-center gap-3 mb-10">
          <button
            onClick={() => setBilling('monthly')}
            className="px-4 py-1.5 rounded-full text-sm font-semibold transition-all"
            style={billing === 'monthly'
              ? { background: '#00FFB2', color: '#0D0D0D' }
              : { background: 'rgba(255,255,255,0.06)', color: '#94a3b8' }}
          >
            Monthly
          </button>
          <button
            onClick={() => setBilling('yearly')}
            className="px-4 py-1.5 rounded-full text-sm font-semibold transition-all flex items-center gap-2"
            style={billing === 'yearly'
              ? { background: '#00FFB2', color: '#0D0D0D' }
              : { background: 'rgba(255,255,255,0.06)', color: '#94a3b8' }}
          >
            Yearly
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
              style={billing === 'yearly'
                ? { background: 'rgba(0,0,0,0.2)', color: '#0D0D0D' }
                : { background: 'rgba(0,255,178,0.15)', color: '#00FFB2' }}>
              Save ~17%
            </span>
          </button>
        </div>
      </div>

      {/* ── Plan cards ───────────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-6 pb-16">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLANS.map((plan) => {
            const Icon    = plan.icon;
            const price   = billing === 'yearly' ? plan.yearly : plan.monthly;
            const perMonth = billing === 'yearly' ? Math.round(plan.yearly / 12) : plan.monthly;
            const isLoading = loading === plan.key;

            return (
              <div
                key={plan.key}
                className="relative rounded-2xl flex flex-col transition-all"
                style={{
                  background:  plan.popular ? 'rgba(0,255,178,0.04)' : '#111118',
                  border:      plan.popular ? '1px solid rgba(0,255,178,0.35)' : '1px solid #1e1e30',
                  boxShadow:   plan.popular ? '0 0 40px rgba(0,255,178,0.06)' : 'none',
                }}
              >
                {plan.popular && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                    <span className="px-3 py-1 rounded-full text-[11px] font-bold tracking-wide"
                      style={{ background: '#00FFB2', color: '#0D0D0D' }}>
                      MOST POPULAR
                    </span>
                  </div>
                )}

                <div className="p-6 flex-1">
                  {/* Plan header */}
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                      style={{ background: `${plan.color}15`, border: `1px solid ${plan.color}30` }}>
                      <Icon size={17} style={{ color: plan.color }} />
                    </div>
                    <div>
                      <div className="text-base font-bold text-white">{plan.name}</div>
                      <div className="text-xs text-slate-500">{plan.tagline}</div>
                    </div>
                  </div>

                  {/* Pricing */}
                  <div className="mb-5">
                    <div className="flex items-end gap-1.5">
                      <span className="text-3xl font-black text-white">${perMonth}</span>
                      <span className="text-slate-400 text-sm mb-1">/mo</span>
                    </div>
                    {billing === 'yearly' && (
                      <div className="text-xs text-slate-500 mt-0.5">
                        ${price} billed annually · saves {yearSaving(plan)}%
                      </div>
                    )}
                  </div>

                  {/* Features */}
                  <ul className="space-y-2.5 mb-5">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2.5 text-sm text-slate-300">
                        <Check size={13} className="mt-0.5 shrink-0" style={{ color: plan.color }} />
                        {f}
                      </li>
                    ))}
                    {plan.notIncluded.map((f) => (
                      <li key={f} className="flex items-start gap-2.5 text-sm text-slate-600 line-through">
                        <span className="w-3 h-3 mt-0.5 shrink-0 flex items-center justify-center rounded-full text-slate-700 text-[10px] font-bold">✕</span>
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* CTA */}
                <div className="p-6 pt-0">
                  <button
                    onClick={() => handleSelect(plan.key)}
                    disabled={!!loading}
                    className="w-full py-2.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all"
                    style={plan.popular
                      ? { background: loading ? 'rgba(0,255,178,0.5)' : '#00FFB2', color: '#0D0D0D', cursor: loading ? 'not-allowed' : 'pointer' }
                      : { background: loading ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.07)', color: loading ? '#475569' : '#e2e8f0', border: '1px solid rgba(255,255,255,0.1)', cursor: loading ? 'not-allowed' : 'pointer' }}
                  >
                    {isLoading
                      ? <><Loader2 size={14} className="animate-spin" /> Redirecting to checkout…</>
                      : schoolId
                        ? `Activate with ${plan.name}`
                        : `Get started with ${plan.name}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Trust footer ────────────────────────────────────────────────── */}
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { icon: Shield, title: 'Secure payments',   sub: 'Powered by Stripe — PCI compliant, card data never touches our servers' },
            { icon: Zap,    title: 'Instant activation', sub: 'Your account activates within seconds of successful payment' },
            { icon: Users,  title: 'Your data, your server', sub: 'All school data lives on your own PostgreSQL server — we never store it' },
          ].map(({ icon: Icon, title, sub }) => (
            <div key={title} className="rounded-xl p-4 flex gap-3"
              style={{ background: '#111118', border: '1px solid #1e1e30' }}>
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                style={{ background: 'rgba(0,255,178,0.08)', border: '1px solid rgba(0,255,178,0.15)' }}>
                <Icon size={15} className="text-brand" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-200">{title}</p>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{sub}</p>
              </div>
            </div>
          ))}
        </div>

        <p className="text-center text-xs text-slate-700 mt-8">
          © 2025 NxtGenSol · SmartGenX · All prices in USD
        </p>
      </div>
    </div>
  );
}
