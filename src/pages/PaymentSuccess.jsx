import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { CheckCircle2, Loader2, ArrowRight, School, AlertCircle } from 'lucide-react';
import api from '../api';

const POLL_INTERVAL = 2500; // ms between status checks
const MAX_POLLS    = 20;    // give up after ~50 s

export default function PaymentSuccess() {
  const [params]  = useSearchParams();
  const navigate  = useNavigate();
  const sessionId = params.get('session_id');

  const [status,  setStatus]  = useState('loading'); // 'loading' | 'active' | 'pending' | 'error'
  const [schoolId, setSchoolId] = useState(null);
  const [attempts, setAttempts] = useState(0);

  useEffect(() => {
    if (!sessionId) { setStatus('error'); return; }

    // We don't know the schoolId from sessionId directly without a backend lookup.
    // We stored stripe_session_id in the DB — look it up.
    let timer;

    const poll = async () => {
      try {
        const { data } = await api.get(`/payments/session/${sessionId}`);
        setSchoolId(data.schoolId);
        if (data.paymentStatus === 'active') {
          setStatus('active');
        } else if (attempts >= MAX_POLLS) {
          setStatus('pending'); // webhook may be slow — tell user to wait
        } else {
          setAttempts(a => a + 1);
          timer = setTimeout(poll, POLL_INTERVAL);
        }
      } catch {
        setStatus('error');
      }
    };

    poll();
    return () => clearTimeout(timer);
  }, [sessionId]);

  return (
    <div className="min-h-screen flex items-center justify-center px-6"
      style={{ background: '#0D0D0D' }}>
      <div className="max-w-md w-full text-center">

        {/* ── Loading / Polling ─────────────────────────────────────────── */}
        {status === 'loading' && (
          <div>
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6"
              style={{ background: 'rgba(0,255,178,0.08)', border: '1px solid rgba(0,255,178,0.2)' }}>
              <Loader2 size={28} className="text-brand animate-spin" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Confirming your payment…</h2>
            <p className="text-slate-400 text-sm">
              Please wait while we activate your school account. This usually takes a few seconds.
            </p>
            <div className="mt-6 flex justify-center gap-1">
              {[0,1,2].map(i => (
                <div key={i} className="w-2 h-2 rounded-full animate-bounce"
                  style={{ background: '#00FFB2', animationDelay: `${i * 0.15}s` }} />
              ))}
            </div>
          </div>
        )}

        {/* ── Success ──────────────────────────────────────────────────── */}
        {status === 'active' && (
          <div>
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6"
              style={{ background: 'rgba(0,255,178,0.1)', border: '1px solid rgba(0,255,178,0.3)' }}>
              <CheckCircle2 size={30} className="text-brand" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Payment successful!</h2>
            <p className="text-slate-400 text-sm mb-6">
              Your school account is now active. You can log in immediately.
            </p>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition-all"
              style={{ background: '#00FFB2', color: '#0D0D0D' }}
            >
              <School size={16} />
              Go to Login
              <ArrowRight size={14} />
            </Link>
            {schoolId && (
              <p className="text-xs text-slate-600 mt-4">
                School ID: <span className="font-mono text-slate-400">{schoolId}</span>
              </p>
            )}
          </div>
        )}

        {/* ── Webhook pending (slow) ───────────────────────────────────── */}
        {status === 'pending' && (
          <div>
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6"
              style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
              <Loader2 size={28} style={{ color: '#fbbf24' }} className="animate-spin" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Almost there…</h2>
            <p className="text-slate-400 text-sm mb-4">
              Your payment was received. Account activation is taking a little longer than usual.
              Please check back in a minute, or contact support if it doesn't activate within 5 minutes.
            </p>
            <Link to="/login"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm"
              style={{ background: 'rgba(255,255,255,0.07)', color: '#e2e8f0', border: '1px solid rgba(255,255,255,0.1)' }}>
              Try logging in <ArrowRight size={14} />
            </Link>
          </div>
        )}

        {/* ── Error ────────────────────────────────────────────────────── */}
        {status === 'error' && (
          <div>
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6"
              style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)' }}>
              <AlertCircle size={28} style={{ color: '#f87171' }} />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Something went wrong</h2>
            <p className="text-slate-400 text-sm mb-6">
              We couldn't verify your payment. If you completed payment, please contact
              NxtGenSol support — your payment has been recorded by Stripe.
            </p>
            <Link to="/login"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm"
              style={{ background: 'rgba(255,255,255,0.07)', color: '#e2e8f0', border: '1px solid rgba(255,255,255,0.1)' }}>
              Go to Login <ArrowRight size={14} />
            </Link>
          </div>
        )}

        <p className="text-xs text-slate-700 mt-10">
          Powered by NxtGenSol · Payments secured by Stripe
        </p>
      </div>
    </div>
  );
}
