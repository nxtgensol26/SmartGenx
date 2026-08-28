import React, { useEffect, useState } from 'react';

const STYLE = `
@keyframes sgx-splash-fade-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes sgx-splash-fade-out { from { opacity: 1; } to { opacity: 0; } }
@keyframes sgx-splash-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
.sgx-splash { position: fixed; inset: 0; z-index: 99999; display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #0b0e1a 0%, #151933 60%, #1e2044 100%); }
.sgx-splash.sgx-splash-out { animation: sgx-splash-fade-out 0.5s ease forwards; }
.sgx-splash-logo { width: 84px; height: 84px; border-radius: 22px; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #6366f1, #8b5cf6); box-shadow: 0 12px 40px rgba(99,102,241,0.45);
  animation: sgx-splash-fade-in 0.6s ease, sgx-splash-pulse 2.2s ease-in-out infinite 0.6s; }
.sgx-splash-title { margin-top: 24px; font-size: 30px; font-weight: 900; letter-spacing: 0.02em; color: #fff;
  font-family: 'Plus Jakarta Sans', sans-serif; animation: sgx-splash-fade-in 0.6s ease 0.15s both; }
.sgx-splash-sub { margin-top: 8px; font-size: 13px; font-weight: 600; letter-spacing: 0.08em; color: #a5b4fc; text-transform: uppercase;
  animation: sgx-splash-fade-in 0.6s ease 0.3s both; }
.sgx-splash-bar { margin-top: 32px; width: 160px; height: 3px; border-radius: 99px; background: rgba(255,255,255,0.1); overflow: hidden;
  animation: sgx-splash-fade-in 0.6s ease 0.4s both; }
.sgx-splash-bar-fill { height: 100%; width: 40%; border-radius: 99px; background: linear-gradient(90deg, #6366f1, #ec4899);
  animation: sgx-splash-loading 1.1s ease-in-out infinite; }
@keyframes sgx-splash-loading { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
`;

// Shown once per app load (section 2): fades in the logo/brand, holds for
// ~2s, then fades out and unmounts so the real app renders underneath.
export default function SplashScreen({ duration = 2200 }) {
  const [visible, setVisible] = useState(true);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const leaveTimer = setTimeout(() => setLeaving(true), duration);
    const hideTimer = setTimeout(() => setVisible(false), duration + 500);
    return () => { clearTimeout(leaveTimer); clearTimeout(hideTimer); };
  }, [duration]);

  if (!visible) return null;

  return (
    <>
      <style>{STYLE}</style>
      <div className={`sgx-splash${leaving ? ' sgx-splash-out' : ''}`}>
        <div className="sgx-splash-logo">
          <span style={{ color: '#fff', fontWeight: 900, fontSize: 30, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>SX</span>
        </div>
        <div className="sgx-splash-title">SMART GENX</div>
        <div className="sgx-splash-sub">Powered By NxtGenSol</div>
        <div className="sgx-splash-bar"><div className="sgx-splash-bar-fill" /></div>
      </div>
    </>
  );
}
