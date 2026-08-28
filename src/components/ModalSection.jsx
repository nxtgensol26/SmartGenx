import React from 'react';

/**
 * Clean, consistent modal section header.
 *
 * Replaces the old multi-colour gradient bands (indigo / green / purple / teal
 * "BASIC INFO", "ASSIGNMENT" …) that read as cheap. One flat, premium pattern:
 * a subtle indigo icon chip + a slate uppercase label on a white card with a
 * hairline divider. Use the same component for every form modal so they match.
 */
export function SectionHead({ icon: Icon, label, hint }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '16px 24px 12px', background: '#ffffff',
      borderBottom: '1px solid #eef1f6',
    }}>
      {Icon && (
        <span style={{
          width: 28, height: 28, borderRadius: 8, flexShrink: 0,
          background: 'rgba(99,102,241,0.10)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={15} color="#6366f1" />
        </span>
      )}
      <span style={{
        fontSize: 11.5, fontWeight: 700, color: '#334155',
        letterSpacing: '0.06em', textTransform: 'uppercase',
      }}>{label}</span>
      {hint && (
        <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 500, marginLeft: 'auto' }}>{hint}</span>
      )}
    </div>
  );
}

export default SectionHead;
