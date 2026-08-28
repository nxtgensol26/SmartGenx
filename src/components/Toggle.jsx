import React from 'react';

export default function Toggle({ checked, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`toggle-switch ${checked ? 'bg-brand' : 'bg-bg-border'} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        className={`toggle-thumb ${checked ? 'translate-x-5' : 'translate-x-0'}`}
      />
    </button>
  );
}
