import React from 'react';
import { Lock, Zap, Star, Crown } from 'lucide-react';

const PLAN_INFO = {
  standard: {
    icon: Star,
    color: '#0891b2',
    gradient: 'linear-gradient(135deg,#0891b2,#0e7490)',
    title: 'Standard Plan Required',
    description: 'Upgrade to Standard to unlock this feature.',
    perks: ['Template Editor', 'Custom Report Cards', 'All Basic features'],
  },
  premium: {
    icon: Crown,
    color: '#7c3aed',
    gradient: 'linear-gradient(135deg,#7c3aed,#6d28d9)',
    title: 'Premium Plan Required',
    description: 'Upgrade to Premium to unlock this feature.',
    perks: ['Fee Reminders (SMS/WhatsApp)', 'Automation & Scheduling', 'All Standard features'],
  },
};

export default function UpgradePage({ requiredPlan = 'premium' }) {
  const info = PLAN_INFO[requiredPlan] || PLAN_INFO.premium;
  const Icon = info.icon;

  return (
    <div className="flex items-center justify-center h-full p-8">
      <div className="text-center max-w-sm">
        <div style={{
          width: 72, height: 72, borderRadius: 20, background: info.gradient,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 20px', boxShadow: `0 8px 24px ${info.color}44`,
        }}>
          <Icon size={32} color="#fff" />
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderRadius: 99, background: `${info.color}18`, border: `1px solid ${info.color}33`, marginBottom: 14 }}>
          <Lock size={11} style={{ color: info.color }} />
          <span style={{ fontSize: 11, fontWeight: 700, color: info.color, letterSpacing: '0.04em' }}>
            {requiredPlan.toUpperCase()} PLAN
          </span>
        </div>

        <h2 style={{ fontSize: 20, fontWeight: 800, color: '#1e293b', marginBottom: 8 }}>{info.title}</h2>
        <p style={{ fontSize: 13, color: '#475569', marginBottom: 24 }}>{info.description}</p>

        <div className="card" style={{ textAlign: 'left', marginBottom: 24 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            What you get:
          </div>
          {info.perks.map((perk, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: i < info.perks.length - 1 ? '1px solid rgba(99,102,241,0.08)' : 'none' }}>
              <Zap size={13} style={{ color: info.color, flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: '#334155' }}>{perk}</span>
            </div>
          ))}
        </div>

        <p style={{ fontSize: 12, color: '#94a3b8' }}>
          Contact <span style={{ color: '#6366f1', fontWeight: 600 }}>NxtGenSol</span> to upgrade your plan.
        </p>
      </div>
    </div>
  );
}
