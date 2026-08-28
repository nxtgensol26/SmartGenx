import React from 'react';
import { Lock } from 'lucide-react';

export default function BlockedPage({ message }) {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[60vh] fade-in">
      <div className="relative mb-6">
        <div className="w-24 h-24 rounded-full bg-red-500/10 flex items-center justify-center animate-pulse">
          <Lock size={44} className="text-red-400" />
        </div>
        <div className="absolute inset-0 rounded-full border-2 border-red-500/20 animate-ping" />
      </div>
      <h2 className="text-2xl font-bold text-slate-200 mb-2">Access Restricted</h2>
      <p className="text-slate-400 text-center max-w-sm">
        {message || 'This page has been disabled by your school admin.'}
      </p>
      <p className="text-slate-500 text-sm mt-2">Please contact your administrator to regain access.</p>
    </div>
  );
}
