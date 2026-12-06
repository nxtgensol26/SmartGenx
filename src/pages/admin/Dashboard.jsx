import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Trophy, Plus, Edit2, Trash2, X, Check, CalendarDays, BarChart3, TrendingDown, TrendingUp, Wallet, Cake, RefreshCw, IndianRupee, Hourglass, GraduationCap, Briefcase, ClipboardList, Megaphone, Settings as SettingsIcon } from 'lucide-react';
import api from '../../api';
import { formatDayMonth } from '../../utils/date';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

const YEARS  = [2019,2020,2021,2022,2023,2024,2025,2026];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// eduStages default — values are computed from real student data at runtime
const eduStages_DEFAULT = [
  { label:'Primary',    value:0, color:'#6366f1', dot:'#6366f1', range:[1,5]   },
  { label:'Elementary', value:0, color:'#8b5cf6', dot:'#8b5cf6', range:[6,10]  },
  { label:'Preschool',  value:0, color:'#22d3ee', dot:'#22d3ee', range:[0,0]   }, // KG / nursery
];

const RANK_STYLES = [
  { bg:'linear-gradient(135deg,#6366f1,#8b5cf6)', border:'rgba(99,102,241,0.4)',  badge:'#6366f1', label:'1st' },
  { bg:'linear-gradient(135deg,#8b5cf6,#a78bfa)', border:'rgba(139,92,246,0.4)',  badge:'#8b5cf6', label:'2nd' },
  { bg:'linear-gradient(135deg,#22d3ee,#06b6d4)', border:'rgba(34,211,238,0.4)',  badge:'#0891b2', label:'3rd' },
];

function BarChartSmall({ stages }) {
  const max = Math.max(...stages.map(s=>s.value), 1);
  return (
    <div className="flex items-end gap-4 h-28 mt-3">
      {stages.map((s,i) => (
        <div key={i} className="flex flex-col items-center gap-1 flex-1">
          <span style={{fontSize:11,color:'#334155',fontWeight:700}}>{s.value}</span>
          <div className="w-full rounded-t-lg transition-all duration-700"
            style={{height:`${(s.value/max)*100}%`,background:s.color,opacity:0.85}}/>
          <span style={{fontSize:10,color:'#475569',fontWeight:600}}>{s.label}</span>
        </div>
      ))}
    </div>
  );
}

// ── Finance Graph: Fee Income vs Expenses (last 6 months) ─────────────────────
function FinanceGraph({ feeSummary, expenseSummary }) {
  const months = feeSummary.map(m => m.label);
  const feeData = feeSummary.map(m => m.total);
  const expData = expenseSummary.map(m => m.total);
  const maxVal  = Math.max(...feeData, ...expData, 1);

  const fmt = n => {
    if (n >= 100000) return `₹${(n/100000).toFixed(1)}L`;
    if (n >= 1000)   return `₹${(n/1000).toFixed(1)}K`;
    return `₹${n}`;
  };

  const totalFees = feeData.reduce((a,b)=>a+b,0);
  const totalExp  = expData.reduce((a,b)=>a+b,0);
  const net       = totalFees - totalExp;

  return (
    <div>
      {/* Summary strip */}
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:10,marginBottom:16}}>
        {[
          { label:'Fee Income',  val:fmt(totalFees), color:'#16a34a', bg:'rgba(22,163,74,0.1)',  icon:TrendingUp   },
          { label:'Expenses',    val:fmt(totalExp),  color:'#dc2626', bg:'rgba(220,38,38,0.1)',   icon:TrendingDown },
          { label:'Net Balance', val:fmt(Math.abs(net)), color: net>=0?'#0891b2':'#f87171', bg: net>=0?'rgba(8,145,178,0.1)':'rgba(248,113,113,0.1)', icon:Wallet },
        ].map(({label,val,color,bg,icon:Icon})=>(
          <div key={label} style={{background:bg,borderRadius:10,padding:'10px 12px',textAlign:'center'}}>
            <Icon size={14} style={{color,margin:'0 auto 4px'}}/>
            <div style={{fontSize:15,fontWeight:900,color}}>{val}</div>
            <div style={{fontSize:10,color:'#475569',fontWeight:700,letterSpacing:'0.04em'}}>{label.toUpperCase()}</div>
          </div>
        ))}
      </div>

      {/* Bar chart */}
      <div style={{display:'flex',alignItems:'flex-end',gap:8,height:120}}>
        {months.map((label,i) => (
          <div key={i} style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:3}}>
            {/* Two bars side by side */}
            <div style={{display:'flex',alignItems:'flex-end',gap:2,height:96,width:'100%',justifyContent:'center'}}>
              {/* Fee bar */}
              <div title={`Fee: ₹${feeData[i].toLocaleString('en-IN')}`}
                style={{width:'44%',background:'linear-gradient(to top,#16a34a,#4ade80)',borderRadius:'4px 4px 0 0',
                  height:`${maxVal>0?(feeData[i]/maxVal)*96:0}px`,minHeight:feeData[i]>0?4:0,
                  transition:'height 0.5s ease',cursor:'default'}}/>
              {/* Expense bar */}
              <div title={`Expense: ₹${expData[i].toLocaleString('en-IN')}`}
                style={{width:'44%',background:'linear-gradient(to top,#dc2626,#f87171)',borderRadius:'4px 4px 0 0',
                  height:`${maxVal>0?(expData[i]/maxVal)*96:0}px`,minHeight:expData[i]>0?4:0,
                  transition:'height 0.5s ease',cursor:'default'}}/>
            </div>
            <span style={{fontSize:9,color:'#64748b',fontWeight:700,textAlign:'center',whiteSpace:'nowrap',letterSpacing:'0.02em'}}>
              {label.split(' ')[0]}
            </span>
          </div>
        ))}
      </div>
      {/* Legend */}
      <div style={{display:'flex',gap:16,marginTop:10,justifyContent:'center'}}>
        <div style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#334155',fontWeight:600}}>
          <div style={{width:12,height:8,borderRadius:3,background:'linear-gradient(90deg,#16a34a,#4ade80)'}}/>Fee Income
        </div>
        <div style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:'#334155',fontWeight:600}}>
          <div style={{width:12,height:8,borderRadius:3,background:'linear-gradient(90deg,#dc2626,#f87171)'}}/>Expenses
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const user  = getUser();
  const [nowDt] = useState(() => new Date());
  const [selectedYear,  setSelectedYear]  = useState(nowDt.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(nowDt.getMonth());
  const [stats,         setStats]         = useState({ teachers:0, students:0, parents:0, staff:0 });
  const [feeStats,      setFeeStats]      = useState({ collected:0, pending:0, pendingStudents:0, today:0, todayCount:0 });
  const [todayAttendance, setTodayAttendance] = useState({ present:0, total:0 });
  const [recentAdmissions, setRecentAdmissions] = useState(0);
  const [academicYear,  setAcademicYear]  = useState(null);
  const [lastRefresh,   setLastRefresh]   = useState(Date.now());
  const [topStudents,   setTopStudents]   = useState([]);
  const [feeSummary,    setFeeSummary]    = useState(Array.from({length:6},(_,i)=>{const d=new Date(nowDt.getFullYear(),nowDt.getMonth()-5+i);return{label:d.toLocaleString('en-IN',{month:'short'})+' '+d.getFullYear(),total:0};}));
  const [expSummary,    setExpSummary]    = useState(Array.from({length:6},(_,i)=>{const d=new Date(nowDt.getFullYear(),nowDt.getMonth()-5+i);return{label:d.toLocaleString('en-IN',{month:'short'})+' '+d.getFullYear(),total:0};}));
  const [activities,    setActivities]    = useState([]);
  const [birthdays,     setBirthdays]     = useState([]);
  const [eduStages,     setEduStages]     = useState(eduStages_DEFAULT);
  const [editIdx, setEditIdx] = useState(null);
  const [editVal, setEditVal] = useState('');
  const [addVal,  setAddVal]  = useState('');
  const [adding,  setAdding]  = useState(false);
  const [actLoading, setActLoading] = useState(false);

  // Load activities + academic year from DB on mount
  useEffect(() => {
    api.get('/settings/activities').then(r => {
      setActivities(r.data?.activities || []);
    }).catch(() => {
      try { setActivities(JSON.parse(localStorage.getItem('sgx_activities')) || []); } catch { setActivities([]); }
    });
    api.get('/settings/school').then(r => {
      const ay = r.data?.academicYear || r.data?.academic_year;
      if (ay) setAcademicYear(ay);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    Promise.all([
      api.get('/students').catch(()=>({data:[]})),
      api.get('/teachers').catch(()=>({data:[]})),
      api.get('/marks').catch(()=>({data:[]})),
      api.get('/fees').catch(()=>({data:[]})),
      api.get('/expenses/monthly-summary').catch(()=>({data:[]})),
      api.get('/settings/admin-count').catch(()=>({data:{count:0}})),
      api.get('/attendance', { params: { date: todayIso } }).catch(()=>({data:[]})),
    ]).then(([students, teachers, marks, fees, expenses, adminCount, todayAtt]) => {
      // Compute real counts:
      // - parents: unique parent phone numbers across students (1 parent may have multiple kids)
      // - staff:   teachers + admins (section 3)
      const uniqueParents = new Set(
        students.data
          .map(s => s.parentPhone || s.parent_phone)
          .filter(p => p && String(p).trim())
      );
      const attRows = Array.isArray(todayAtt.data) ? todayAtt.data : [];
      setTodayAttendance({
        present: attRows.filter(a => a.status === 'present').length,
        total: attRows.length,
      });
      const sevenDaysAgo = Date.now() - 7 * 86400000;
      setRecentAdmissions(
        students.data.filter(s => {
          const d = s.admissionDate || s.admission_date || s.createdAt || s.created_at;
          return d && new Date(d).getTime() >= sevenDaysAgo;
        }).length
      );
      const adminCnt = adminCount.data?.count || 0;
      setStats({
        students: students.data.length,
        teachers: teachers.data.length,
        parents:  uniqueParents.size,
        staff:    teachers.data.length + adminCnt, // section 3: Total Staff = teachers + admins
      });

      // Compute educational stages from real student class distribution
      const computed = eduStages_DEFAULT.map(stage => {
        const count = students.data.filter(s => {
          const cls = parseInt(s.class);
          if (isNaN(cls)) {
            // Treat KG/Nursery/Pre-school as 'Preschool'
            return stage.label === 'Preschool' && /^(kg|lkg|ukg|nur|pre|pp)/i.test(String(s.class||''));
          }
          return cls >= stage.range[0] && cls <= stage.range[1];
        }).length;
        return { ...stage, value: count };
      });
      setEduStages(computed);

      // Compute upcoming birthdays (next 14 days)
      const today = new Date();
      today.setHours(0,0,0,0);
      const upcoming = students.data
        .filter(s => s.dob || s.date_of_birth)
        .map(s => {
          const dobStr = s.dob || s.date_of_birth;
          const d = new Date(dobStr);
          const next = new Date(today.getFullYear(), d.getMonth(), d.getDate());
          if (next < today) next.setFullYear(today.getFullYear() + 1);
          const days = Math.round((next - today) / 86400000);
          return { name: s.name, class: s.class, dob: dobStr, daysAway: days, nextDate: next };
        })
        .filter(s => s.daysAway <= 14)
        .sort((a, b) => a.daysAway - b.daysAway)
        .slice(0, 8);
      setBirthdays(upcoming);

      // Top students
      if (marks.data.length > 0) {
        const totals = {}, names = {};
        marks.data.forEach(m => {
          const id = m.studentId?._id || m.studentId;
          if (!id) return;
          totals[id] = (totals[id]||0) + (m.marksObtained||0);
          names[id]  = m.studentId?.name || names[id] || 'Student';
        });
        const sorted = Object.entries(totals).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id]) => ({
          name: names[id],
          pct: marks.data.filter(m=>(m.studentId?._id||m.studentId)===id)
            .reduce((acc,m)=>{ const p=m.maxMarks>0?(m.marksObtained/m.maxMarks)*100:0; return acc+p; }, 0)
            / (marks.data.filter(m=>(m.studentId?._id||m.studentId)===id).length||1),
        }));
        setTopStudents(sorted);
      }

      // Financial summary for stat cards (collected / pending / today)
      const allFees = Array.isArray(fees.data) ? fees.data : [];
      const todayStr = new Date().toDateString();
      let collected = 0, pendingTotal = 0, todayTotal = 0, todayCount = 0;
      const pendingStudents = new Set();
      allFees.forEach(f => {
        collected += Number(f.totalPaid) || 0;
        const bal = Number(f.balance) || 0;
        if (bal > 0) { pendingTotal += bal; pendingStudents.add(f.studentId || f.student_id || f.studentName); }
        const receipts = Array.isArray(f.receipts) ? f.receipts : [];
        if (receipts.length) {
          receipts.forEach(r => { if (r.paidOn && new Date(r.paidOn).toDateString() === todayStr) { todayTotal += Number(r.amount) || 0; todayCount++; } });
        } else if ((Number(f.totalPaid) || 0) > 0) {
          const d = f.createdAt || f.created_at;
          if (d && new Date(d).toDateString() === todayStr) { todayTotal += Number(f.totalPaid) || 0; todayCount++; }
        }
      });
      setFeeStats({ collected, pending: pendingTotal, pendingStudents: pendingStudents.size, today: todayTotal, todayCount });

      // Fee monthly summary — build last-6-months from fees data
      if (Array.isArray(fees.data)) {
        const last6 = Array.from({length:6},(_,i)=>{
          const d = new Date(nowDt.getFullYear(), nowDt.getMonth()-5+i);
          const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
          const total = fees.data.filter(f=>f.createdAt?.startsWith(key)||f.created_at?.startsWith(key))
            .reduce((s,f)=>s+Number(f.balance||0),0);
          return { label: d.toLocaleString('en-IN',{month:'short'})+' '+d.getFullYear(), total };
        });
        setFeeSummary(last6);
      }

      if (Array.isArray(expenses.data) && expenses.data.length > 0) {
        setExpSummary(expenses.data);
      }
    });
  }, [lastRefresh, nowDt]);

  const saveActivities = async (arr) => {
    setActivities(arr);
    setActLoading(true);
    try {
      await api.put('/settings/activities', { activities: arr });
    } catch {
      // silently keep in state even if API fails
    } finally { setActLoading(false); }
  };
  const startEdit   = i  => { setEditIdx(i); setEditVal(activities[i]); };
  const confirmEdit = () => { if (!editVal.trim()) return; const arr=[...activities]; arr[editIdx]=editVal.trim(); saveActivities(arr); setEditIdx(null); };
  const deleteActivity = i => saveActivities(activities.filter((_,idx)=>idx!==i));
  const addActivity    = () => { if (!addVal.trim()) return; saveActivities([...activities,addVal.trim()]); setAddVal(''); setAdding(false); };

  // Prefer academic year from DB (set in Settings); fall back to selected year
  const schoolYear = academicYear || `${selectedYear} – ${selectedYear+1}`;

  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const STAT_CONFIG = [
    { key:'students',  label:'Total Students',       value: Number(stats.students||0).toLocaleString('en-IN'), sub:'Active enrolments',                                                        icon:Users,       accent:'#6366f1', chip:'rgba(99,102,241,0.12)' },
    { key:'teachers',  label:'Total Teachers',       value: Number(stats.teachers||0).toLocaleString('en-IN'), sub:'Teaching staff',                                                           icon:GraduationCap,accent:'#0891b2', chip:'rgba(8,145,178,0.12)' },
    { key:'staff',     label:'Total Staff',          value: Number(stats.staff||0).toLocaleString('en-IN'),    sub:'Teachers + admins',                                                        icon:Briefcase,   accent:'#7c3aed', chip:'rgba(124,58,237,0.12)' },
    { key:'attendance',label:"Today's Attendance",   value: todayAttendance.total ? `${todayAttendance.present}/${todayAttendance.total}` : '—', sub: todayAttendance.total ? `${Math.round((todayAttendance.present/todayAttendance.total)*100)}% present` : 'Not marked yet', icon:CalendarDays, accent:'#059669', chip:'rgba(5,150,105,0.12)' },
    { key:'collected', label:'Total Fees Collected', value: inr(feeStats.collected),                           sub:'All time',                                                                 icon:IndianRupee, accent:'#16a34a', chip:'rgba(22,163,74,0.12)' },
    { key:'pending',   label:'Pending Fees',         value: inr(feeStats.pending),                             sub:`${feeStats.pendingStudents} student${feeStats.pendingStudents===1?'':'s'}`, icon:Hourglass,   accent:'#d97706', chip:'rgba(245,158,11,0.14)' },
    { key:'today',     label:"Today's Collections",  value: inr(feeStats.today),                               sub:`${feeStats.todayCount} payment${feeStats.todayCount===1?'':'s'}`,            icon:Wallet,      accent:'#7c3aed', chip:'rgba(124,58,237,0.12)' },
    { key:'admissions',label:'Recent Admissions',    value: Number(recentAdmissions).toLocaleString('en-IN'),  sub:'Last 7 days',                                                              icon:Plus,        accent:'#db2777', chip:'rgba(219,39,119,0.12)' },
  ];

  return (
    <div className="p-6 space-y-6 fade-in">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 style={{fontSize:24,fontWeight:900,color:'#0f172a',letterSpacing:'-0.02em'}}>
            Welcome back, <span style={{background:'linear-gradient(135deg,#6366f1,#8b5cf6)',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent'}}>{user?.name}</span>
          </h1>
          <p style={{fontSize:13,color:'#475569',marginTop:2,fontWeight:600}}>School ID: <span style={{color:'#6366f1',fontWeight:700}}>{user?.schoolId}</span></p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setLastRefresh(Date.now())}
            style={{ display:'flex',alignItems:'center',gap:6,padding:'7px 14px',borderRadius:10,border:'1.5px solid rgba(99,102,241,0.3)',background:'#fff',color:'#3730a3',fontWeight:700,fontSize:12,cursor:'pointer' }}>
            <RefreshCw size={13}/> Refresh
          </button>
          <div className="flex items-center gap-2 px-4 py-2 rounded-xl" style={{background:'rgba(99,102,241,0.1)',border:'1px solid rgba(99,102,241,0.25)'}}>
            <CalendarDays size={14} style={{color:'#6366f1'}}/>
            <span style={{fontSize:13,fontWeight:800,color:'#3730a3'}}>School Year {schoolYear}</span>
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {STAT_CONFIG.map(({key,label,value,sub,icon:Icon,accent,chip})=>(
          <div key={key} className="card cursor-default flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <span style={{fontSize:13,color:'#64748b',fontWeight:600}}>{label}</span>
              <div className="rounded-xl flex items-center justify-center shrink-0" style={{width:44,height:44,background:chip}}>
                <Icon size={20} style={{color:accent}}/>
              </div>
            </div>
            <div style={{fontSize:26,fontWeight:900,color:'#0f172a',lineHeight:1.1,letterSpacing:'-0.02em'}}>{value}</div>
            <div style={{fontSize:12,fontWeight:700,color:accent}}>{sub}</div>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="card">
        <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a', marginBottom: 12 }}>Quick Actions</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Collect Fee',    icon: IndianRupee,    href: '/admin/fees',         color: '#16a34a' },
            { label: 'Add Student',    icon: Users,          href: '/admin/students',     color: '#6366f1' },
            { label: 'Mark Attendance',icon: ClipboardList,  href: '/admin/attendance',   color: '#059669' },
            { label: 'Add Teacher',    icon: GraduationCap,  href: '/admin/teachers',     color: '#0891b2' },
            { label: 'Announcement',   icon: Megaphone,      href: '/admin/announcements',color: '#d97706' },
            { label: 'Settings',       icon: SettingsIcon,   href: '/admin/settings',     color: '#7c3aed' },
          ].map(a => (
            <Link key={a.label} to={a.href} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '14px 8px', borderRadius: 12, border: '1.5px solid #eef0f4', textDecoration: 'none', background: '#fff' }}
              className="card-interactive">
              <div style={{ width: 38, height: 38, borderRadius: 10, background: `${a.color}1f`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <a.icon size={18} style={{ color: a.color }} />
              </div>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#334155', textAlign: 'center' }}>{a.label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Finance Overview (full width) */}
      <div className="card card-glass">
        <div className="flex items-center gap-2 mb-4">
          <Wallet size={16} style={{color:'#6366f1'}}/>
          <span style={{fontWeight:800,fontSize:14,color:'#0f172a',letterSpacing:'-0.01em'}}>Finance Overview</span>
          <span style={{fontSize:11,color:'#64748b',marginLeft:4,fontWeight:600}}>Last 6 months</span>
          <Link to="/admin/expenses" style={{marginLeft:'auto',fontSize:12,fontWeight:700,color:'#6366f1',textDecoration:'none',background:'rgba(99,102,241,0.1)',padding:'4px 12px',borderRadius:8}}>
            View Expenses →
          </Link>
        </div>
        <FinanceGraph feeSummary={feeSummary} expenseSummary={expSummary}/>
      </div>

      {/* Middle Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Calendar Attendance */}
        <div className="card lg:col-span-3 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarDays size={15} style={{color:'#6366f1'}}/>
            <span style={{fontWeight:800,fontSize:13,color:'#0f172a'}}>Calendar Attendance</span>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-1" style={{borderBottom:'1px solid rgba(99,102,241,0.12)'}}>
            {YEARS.map(y=>(
              <button key={y} onClick={()=>setSelectedYear(y)}
                style={{padding:'4px 12px',borderRadius:8,fontSize:12,fontWeight:700,whiteSpace:'nowrap',border:'none',cursor:'pointer',transition:'all 0.2s',
                  background: y===selectedYear?'linear-gradient(135deg,#6366f1,#8b5cf6)':'transparent',
                  color: y===selectedYear?'#fff':'#475569',
                  boxShadow: y===selectedYear?'0 3px 10px rgba(99,102,241,0.4)':'none'}}>
                {y}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {MONTHS.map((m,i)=>(
              <button key={m} onClick={()=>setSelectedMonth(i)}
                style={{padding:'8px',borderRadius:10,fontSize:12,fontWeight:700,cursor:'pointer',border:'none',transition:'all 0.2s',
                  background: i===selectedMonth?'linear-gradient(135deg,#6366f1,#8b5cf6)':'rgba(99,102,241,0.06)',
                  color: i===selectedMonth?'#fff':'#475569',
                  boxShadow: i===selectedMonth?'0 3px 10px rgba(99,102,241,0.35)':'none'}}>
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Educational Stage */}
        <div className="card lg:col-span-2 flex flex-col">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 size={15} style={{color:'#8b5cf6'}}/>
              <span style={{fontWeight:800,fontSize:13,color:'#0f172a'}}>Educational Stage</span>
            </div>
            <span style={{fontSize:10,color:'#475569',fontWeight:600}}>{schoolYear}</span>
          </div>
          <div className="mt-3 space-y-2">
            {eduStages.map((s,i)=>(
              <div key={i} className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full shrink-0" style={{background:s.dot}}/>
                <span style={{fontSize:12,color:'#334155',flex:1,fontWeight:600}}>{s.label} School</span>
                <span style={{fontSize:12,fontWeight:800,color:'#3730a3'}}>{s.value}</span>
              </div>
            ))}
          </div>
          <BarChartSmall stages={eduStages}/>
        </div>
      </div>

      {/* Bottom Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Activities & Events */}
        <div className="card lg:col-span-3">
          <div className="flex items-center justify-between mb-4">
            <span style={{fontWeight:800,fontSize:13,color:'#0f172a'}}>
              Activities &amp; Events
              {actLoading && <span style={{marginLeft:8,fontSize:10,color:'#6366f1',fontWeight:500}}>saving…</span>}
            </span>
            <button onClick={()=>setAdding(v=>!v)}
              style={{display:'flex',alignItems:'center',gap:5,fontSize:12,fontWeight:700,color:'#6366f1',background:'rgba(99,102,241,0.1)',border:'1px solid rgba(99,102,241,0.22)',padding:'4px 12px',borderRadius:8,cursor:'pointer'}}>
              <Plus size={13}/> Add
            </button>
          </div>
          {adding && (
            <div className="flex gap-2 mb-3">
              <input value={addVal} onChange={e=>setAddVal(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addActivity()}
                placeholder="New activity name..." className="input flex-1 py-1.5 text-sm" autoFocus/>
              <button onClick={addActivity} style={{background:'linear-gradient(135deg,#6366f1,#8b5cf6)',color:'#fff',border:'none',borderRadius:8,padding:'4px 10px',cursor:'pointer'}}><Check size={14}/></button>
              <button onClick={()=>setAdding(false)} style={{background:'rgba(239,68,68,0.1)',color:'#f87171',border:'1px solid rgba(239,68,68,0.25)',borderRadius:8,padding:'4px 10px',cursor:'pointer'}}><X size={14}/></button>
            </div>
          )}
          <div className="space-y-2">
            {activities.map((act,i)=>(
              <div key={i} className="flex items-center gap-3 py-2 rounded-lg px-2 group" style={{borderBottom:'1px solid rgba(99,102,241,0.08)'}}>
                {editIdx===i ? (
                  <>
                    <input value={editVal} onChange={e=>setEditVal(e.target.value)} onKeyDown={e=>e.key==='Enter'&&confirmEdit()}
                      className="input flex-1 py-1 text-sm" autoFocus/>
                    <button onClick={confirmEdit} style={{color:'#4ade80',background:'none',border:'none',cursor:'pointer'}}><Check size={14}/></button>
                    <button onClick={()=>setEditIdx(null)} style={{color:'#f87171',background:'none',border:'none',cursor:'pointer'}}><X size={14}/></button>
                  </>
                ) : (
                  <>
                    <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{background:'#6366f1'}}/>
                    <span style={{fontSize:13,color:'#1e293b',flex:1,fontWeight:600}}>{act}</span>
                    <div className="opacity-0 group-hover:opacity-100 flex gap-1 transition-opacity">
                      <button onClick={()=>startEdit(i)} style={{color:'#6366f1',background:'none',border:'none',cursor:'pointer',padding:'2px 4px'}}><Edit2 size={12}/></button>
                      <button onClick={()=>deleteActivity(i)} style={{color:'#f87171',background:'none',border:'none',cursor:'pointer',padding:'2px 4px'}}><Trash2 size={12}/></button>
                    </div>
                  </>
                )}
              </div>
            ))}
            {activities.length===0 && <p style={{fontSize:12,color:'#64748b',textAlign:'center',padding:'16px 0',fontWeight:500}}>No activities yet. Click Add to create one.</p>}
          </div>
        </div>

        {/* Top Students + Birthdays — stacked in one column */}
        <div className="lg:col-span-2 space-y-5">
          <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <Trophy size={15} style={{color:'#f59e0b'}}/>
            <span style={{fontWeight:800,fontSize:13,color:'#0f172a'}}>Top Students</span>
            <span style={{fontSize:10,color:'#64748b',marginLeft:'auto',fontWeight:600}}>From exam results</span>
          </div>
          {topStudents.length===0 ? (
            <div style={{textAlign:'center',padding:'24px 0',color:'#475569',fontSize:12}}>
              <Trophy size={28} style={{color:'#334155',margin:'0 auto 8px'}}/>
              <div style={{fontWeight:700,marginBottom:4,color:'#334155',fontSize:13}}>No exam results yet</div>
              <div style={{fontSize:11,fontWeight:500}}>Top students will appear here once marks are entered</div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {topStudents.map((s,i)=>{
                const rs = RANK_STYLES[i];
                return (
                  <div key={i} className="flex flex-col items-center rounded-xl p-3 gap-2 text-center"
                    style={{background:'rgba(99,102,241,0.08)',border:`1px solid ${rs.border}`}}>
                    <div className="w-10 h-10 rounded-full flex items-center justify-center text-lg font-black text-white"
                      style={{background:rs.bg,boxShadow:`0 4px 12px ${rs.border}`}}>
                      {s.name?.charAt(0)}
                    </div>
                    <div style={{fontSize:11,fontWeight:800,color:'#1e293b',lineHeight:1.3}}>{s.name}</div>
                    <div style={{fontSize:14,fontWeight:900,color:'#0f172a'}}>{s.pct?.toFixed(1)}%</div>
                    <div style={{fontSize:10,fontWeight:800,color:'#fff',background:rs.badge,padding:'2px 10px',borderRadius:99}}>{rs.label}</div>
                  </div>
                );
              })}
            </div>
          )}
          </div>

          {/* Upcoming Birthdays Widget */}
          <div className="card">
            <div className="flex items-center gap-2 mb-3">
              <Cake size={15} style={{color:'#ec4899'}}/>
              <span style={{fontWeight:800,fontSize:13,color:'#0f172a'}}>Upcoming Birthdays</span>
              <span style={{fontSize:10,color:'#64748b',marginLeft:'auto',fontWeight:600}}>Next 14 days</span>
            </div>
            {birthdays.length === 0 ? (
              <div style={{textAlign:'center',padding:'18px 0',color:'#475569',fontSize:12}}>
                <Cake size={26} style={{color:'#cbd5e1',margin:'0 auto 6px'}}/>
                <div style={{fontSize:12,fontWeight:600,color:'#64748b'}}>No upcoming birthdays</div>
              </div>
            ) : (
              <div className="space-y-2">
                {birthdays.map((b, i) => {
                  const isToday    = b.daysAway === 0;
                  const isTomorrow = b.daysAway === 1;
                  const dayLabel = isToday ? 'Today!' : isTomorrow ? 'Tomorrow' : `In ${b.daysAway} days`;
                  return (
                    <div key={i} className="flex items-center gap-3 p-2 rounded-lg" style={{ background: isToday ? 'rgba(236,72,153,0.08)' : 'rgba(99,102,241,0.04)', border: isToday ? '1px solid rgba(236,72,153,0.25)' : '1px solid transparent' }}>
                      <div style={{ width:34,height:34,borderRadius:'50%',background:isToday?'linear-gradient(135deg,#ec4899,#f472b6)':'linear-gradient(135deg,#6366f1,#8b5cf6)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                        <span style={{ color:'#fff',fontWeight:800,fontSize:13 }}>{b.name?.charAt(0)}</span>
                      </div>
                      <div style={{ flex:1,minWidth:0 }}>
                        <div style={{ fontSize:13,fontWeight:700,color:'#1e293b',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis' }}>{b.name}</div>
                        <div style={{ fontSize:10,color:'#64748b' }}>Class {b.class || '—'} · {formatDayMonth(b.dob)}</div>
                      </div>
                      <span style={{ fontSize:10,fontWeight:700,color:isToday?'#ec4899':'#6366f1',background:isToday?'rgba(236,72,153,0.15)':'rgba(99,102,241,0.1)',padding:'3px 9px',borderRadius:99,whiteSpace:'nowrap',flexShrink:0 }}>
                        {dayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
