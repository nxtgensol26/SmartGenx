export const PLANS = { basic: 0, standard: 1, premium: 2 };

export const PLAN_FEATURES = {
  'fee-reminders':   'premium',
  'template-editor': 'standard',
};

export const getPlan = () => {
  try { return JSON.parse(localStorage.getItem('sgx_user'))?.plan || 'basic'; } catch { return 'basic'; }
};

export const canAccess = (feature) => {
  const userPlan = getPlan();
  const required = PLAN_FEATURES[feature];
  if (!required) return true;
  return PLANS[userPlan] >= PLANS[required];
};

export const PLAN_LABELS = {
  basic:    { label: 'Basic',    color: '#64748b', bg: 'rgba(100,116,139,0.15)' },
  standard: { label: 'Standard', color: '#0891b2', bg: 'rgba(8,145,178,0.15)'  },
  premium:  { label: 'Premium',  color: '#7c3aed', bg: 'rgba(124,58,237,0.15)' },
};
