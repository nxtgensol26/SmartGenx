import React from 'react';
import Fees from '../admin/Fees';

// The Cashier's home is fee collection. We reuse the existing, battle-tested
// Fee Management screen (student search → collect payment → receipt → history).
// Everything a cashier must NOT touch (teacher/marks/attendance/settings/user
// management) is simply absent from the Cashier sidebar AND blocked server-side
// (requireCashier / requireAdmin), so this stays a safe, focused surface.
export default function CashierDashboard() {
  return <Fees />;
}
