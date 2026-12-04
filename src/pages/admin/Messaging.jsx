import React, { useCallback, useEffect, useState } from 'react';
import { Send, Plug, FileText, ListChecks, RefreshCw, CheckCircle2, XCircle, Save } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';

// Friendly labels for the internal event keys the backend exposes.
const EVENT_LABELS = {
  feeReminder: 'Fee Reminder',
  feePaymentConfirmation: 'Fee Payment Confirmation',
  attendance: 'Attendance Notification',
  studentRegistration: 'Student Registration',
  studentNotice: 'Student / Parent Notice',
  examResult: 'Examination / Result',
  examSchedule: 'Exam Schedule',
  examReminder: 'Exam Reminder',
  generalNotice: 'General School Notice',
  holidayNotice: 'Holiday Notice',
  importantAnnouncement: 'Important Announcement',
  meeting: 'Meeting Notification',
  staffNotification: 'Teacher / Staff Notification',
  staffAttendance: 'Staff Attendance',
  test: 'Test Message',
};

const STATUS_COLORS = {
  delivered: 'text-emerald-400', sent: 'text-emerald-400', accepted: 'text-teal-400',
  queued: 'text-slate-400', fallback: 'text-amber-400', failed: 'text-red-400', skipped: 'text-amber-500',
};

export default function AdminMessaging() {
  const [tab, setTab] = useState('gateway');
  const [cfg, setCfg] = useState(null);           // masked config from server
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState({});
  const [apiKey, setApiKey] = useState('');       // only sent if the admin types a new one
  const [templates, setTemplates] = useState({});
  const [busy, setBusy] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testEvent, setTestEvent] = useState('test');
  const [testResult, setTestResult] = useState(null);

  const loadConfig = async () => {
    try {
      const { data } = await api.get('/messaging/config');
      setCfg(data);
      setEvents(data.events || []);
      setForm({
        provider: data.provider === 'disabled' ? 'smshorizon' : data.provider,
        apiBaseUrl: data.apiBaseUrl || '',
        senderId: data.senderId || '',
        authScheme: data.authScheme || 'bearer',
        countryCode: data.countryCode || '91',
        enabled: !!data.enabled,
      });
      setTemplates(data.templates || {});
    } catch { toast.error('Failed to load messaging configuration'); }
  };
  useEffect(() => { loadConfig(); }, []);

  const set = (k) => (e) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const saveConfig = async () => {
    setBusy(true);
    try {
      const payload = { ...form };
      if (apiKey.trim()) payload.apiKey = apiKey.trim();   // only overwrite when a new key is entered
      const { data } = await api.put('/messaging/config', payload);
      setCfg(data.config); setApiKey('');
      toast.success('Configuration saved');
    } catch (e) { toast.error(e.response?.data?.error || 'Save failed'); }
    finally { setBusy(false); }
  };

  const saveTemplates = async () => {
    setBusy(true);
    try {
      await api.put('/messaging/config', { templates });
      toast.success('Template mapping saved');
    } catch (e) { toast.error(e.response?.data?.error || 'Save failed'); }
    finally { setBusy(false); }
  };

  const testConnection = async () => {
    setBusy(true); setTestResult(null);
    try {
      const { data } = await api.post('/messaging/test-connection', {});
      toast.success('Connection OK');
      setTestResult({ ok: true, msg: `Reachable (HTTP ${data.httpStatus ?? 'ok'})` });
    } catch (e) {
      const msg = e.response?.data?.error || 'Connection failed';
      toast.error(msg); setTestResult({ ok: false, msg });
    } finally { setBusy(false); }
  };

  const sendTest = async () => {
    if (!testTo.trim()) return toast.error('Enter a mobile number');
    setBusy(true); setTestResult(null);
    try {
      const { data } = await api.post('/messaging/test-send', { to: testTo.trim(), eventType: testEvent });
      setTestResult({ ok: data.ok, msg: `Status: ${data.status}${data.providerMessageId ? ` · id ${data.providerMessageId}` : ''}${data.reason ? ` · ${data.reason}` : ''}` });
      data.ok ? toast.success(`Provider status: ${data.status}`) : toast.error(data.reason || 'Send failed');
    } catch (e) {
      const msg = e.response?.data?.error || 'Send failed';
      toast.error(msg); setTestResult({ ok: false, msg });
    } finally { setBusy(false); }
  };

  const TABS = [
    { id: 'gateway', label: 'Gateway', icon: Plug },
    { id: 'templates', label: 'Template Mapping', icon: FileText },
    { id: 'logs', label: 'Delivery Logs', icon: ListChecks },
  ];

  return (
    <div className="p-6 space-y-5 fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-200 flex items-center gap-2"><Send size={22} className="text-teal-400" /> Messaging Gateway</h1>
        <p className="text-slate-500 text-sm">SMS Horizon RCS/SMS — configured per school. Credentials are stored securely on the server and never shown in full.</p>
      </div>

      <div className="flex gap-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${tab === id ? 'bg-teal-500/20 text-teal-300 border border-teal-500/40' : 'text-slate-400 hover:text-slate-200 border border-transparent'}`}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === 'gateway' && cfg && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="card space-y-4">
            <h2 className="font-semibold text-slate-200">Provider Configuration</h2>
            <Field label="Provider">
              <select className="input" value={form.provider} onChange={set('provider')}>
                <option value="smshorizon">SMS Horizon</option>
                <option value="disabled">Disabled</option>
              </select>
            </Field>
            <Field label="API Base URL">
              <input className="input" value={form.apiBaseUrl} onChange={set('apiBaseUrl')} placeholder="https://smshorizon.com/api/v2/rcs" />
            </Field>
            <Field label={`API Key${cfg.apiKeySet ? ` (saved •••• ${cfg.apiKeyLast4})` : ''}`}>
              <input className="input" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
                placeholder={cfg.apiKeySet ? 'Enter a new key to replace the saved one' : 'Paste your SMS Horizon API key'} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sender ID (optional)">
                <input className="input" value={form.senderId} onChange={set('senderId')} />
              </Field>
              <Field label="Default Country Code">
                <input className="input" value={form.countryCode} onChange={set('countryCode')} placeholder="91" />
              </Field>
            </div>
            <Field label="Auth Scheme (per SMS Horizon docs)">
              <select className="input" value={form.authScheme} onChange={set('authScheme')}>
                <option value="bearer">Authorization: Bearer</option>
                <option value="apikey-header">API key header</option>
                <option value="query">API key query param</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={!!form.enabled} onChange={set('enabled')} /> Messaging enabled for this school
            </label>
            <div className="flex gap-2 pt-1">
              <button onClick={saveConfig} disabled={busy} className="btn-primary flex items-center gap-2"><Save size={15} /> Save Configuration</button>
              <button onClick={testConnection} disabled={busy} className="px-4 py-2 rounded-lg text-sm border border-slate-600 text-slate-200 hover:bg-slate-700/40 flex items-center gap-2"><Plug size={15} /> Test Connection</button>
            </div>
          </div>

          <div className="card space-y-4">
            <h2 className="font-semibold text-slate-200">Send Test Message</h2>
            <p className="text-xs text-slate-500">Uses the approved template mapped to the chosen event. Reports the provider's real status — it never claims delivery without confirmation.</p>
            <Field label="Mobile Number">
              <input className="input" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="10-digit or full number" />
            </Field>
            <Field label="Event / Template">
              <select className="input" value={testEvent} onChange={(e) => setTestEvent(e.target.value)}>
                {events.map((ev) => <option key={ev} value={ev}>{EVENT_LABELS[ev] || ev}</option>)}
              </select>
            </Field>
            <button onClick={sendTest} disabled={busy} className="btn-primary flex items-center gap-2"><Send size={15} /> Send Test Message</button>
            {testResult && (
              <div className={`flex items-center gap-2 text-sm mt-1 ${testResult.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                {testResult.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />} {testResult.msg}
              </div>
            )}
            {!cfg.configured && (
              <div className="text-amber-400 text-xs">SMS Horizon messaging is not configured/enabled for this school yet.</div>
            )}
          </div>
        </div>
      )}

      {tab === 'templates' && (
        <div className="card space-y-4 max-w-2xl">
          <div>
            <h2 className="font-semibold text-slate-200">Template Mapping</h2>
            <p className="text-xs text-slate-500">Map each SmartGenX event to an <b>approved</b> SMS Horizon template id/name. Only mapped events can send — arbitrary template text is never allowed.</p>
          </div>
          {events.filter((e) => e !== 'test').map((ev) => (
            <div key={ev} className="grid grid-cols-2 gap-3 items-center">
              <label className="text-sm text-slate-300">{EVENT_LABELS[ev] || ev}</label>
              <input className="input" value={templates[ev] || ''} placeholder="APPROVED_TEMPLATE_NAME"
                onChange={(e) => setTemplates((t) => ({ ...t, [ev]: e.target.value }))} />
            </div>
          ))}
          <button onClick={saveTemplates} disabled={busy} className="btn-primary flex items-center gap-2"><Save size={15} /> Save Template Mapping</button>
        </div>
      )}

      {tab === 'logs' && <DeliveryLogs events={events} />}
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div className="space-y-1">
      <label className="text-xs text-slate-400">{label}</label>
      {children}
    </div>
  );
}

function DeliveryLogs({ events }) {
  const [logs, setLogs] = useState([]);
  const [filters, setFilters] = useState({ date: '', event: '', status: '', recipient: '' });
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const { data } = await api.get('/messaging/logs', { params });
      setLogs(data);
    } catch { toast.error('Failed to load delivery logs'); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { load(); }, [load]);

  const f = (k) => (e) => setFilters((s) => ({ ...s, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap gap-3 items-end">
        <Field label="Date"><input type="date" className="input" value={filters.date} onChange={f('date')} /></Field>
        <Field label="Event">
          <select className="input" value={filters.event} onChange={f('event')}>
            <option value="">All events</option>
            {events.map((ev) => <option key={ev} value={ev}>{EVENT_LABELS[ev] || ev}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select className="input" value={filters.status} onChange={f('status')}>
            <option value="">All</option>
            {['queued', 'accepted', 'sent', 'delivered', 'failed', 'fallback', 'skipped'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Recipient"><input className="input" value={filters.recipient} onChange={f('recipient')} placeholder="number contains…" /></Field>
        <button onClick={load} disabled={loading} className="btn-primary flex items-center gap-2"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Apply</button>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-slate-400 text-xs border-b border-slate-700/60">
              {['Time', 'Event', 'Recipient', 'Template', 'Status', 'Provider ID', 'Reference', 'Error'].map((h) =>
                <th key={h} className="text-left font-medium px-3 py-2">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && <tr><td colSpan={8} className="text-center text-slate-500 py-10">No messages logged yet</td></tr>}
            {logs.map((l) => (
              <tr key={l._id || l.id} className="border-b border-slate-800/60 text-slate-300">
                <td className="px-3 py-2 whitespace-nowrap text-xs">{new Date(l.createdAt || l.created_at).toLocaleString()}</td>
                <td className="px-3 py-2">{EVENT_LABELS[l.eventType || l.event_type] || l.eventType || l.event_type || '—'}</td>
                <td className="px-3 py-2 whitespace-nowrap">{l.recipient || '—'}{l.recipientName || l.recipient_name ? <span className="text-slate-500"> · {l.recipientName || l.recipient_name}</span> : null}</td>
                <td className="px-3 py-2 text-xs">{l.template || '—'}</td>
                <td className={`px-3 py-2 font-medium ${STATUS_COLORS[l.status] || 'text-slate-300'}`}>{l.status}</td>
                <td className="px-3 py-2 text-xs">{l.providerMessageId || l.provider_message_id || '—'}</td>
                <td className="px-3 py-2 text-xs">{l.referenceId || l.reference_id || '—'}</td>
                <td className="px-3 py-2 text-xs text-red-400/80">{l.error || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
