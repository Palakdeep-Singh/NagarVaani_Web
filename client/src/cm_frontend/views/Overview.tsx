import React, { useState, useEffect } from 'react';
import { useStore } from '../context/Store';
import { Heatmap } from '../components/Heatmap';
import { getStatusBadgeStyle } from '../utils/helper';
import { getDynamicAISuggestions } from '../services/aiService';
import {
  ShieldAlert, CheckCircle2, Clock, FileText, AlertTriangle,
  TrendingUp, Filter, Download, RefreshCw,
  Info, Activity, Eye, ChevronRight, User, Brain, Search, ArrowUpRight
} from 'lucide-react';
import type { Complaint, DistrictName } from '../types';
import * as liveApi from '../services/liveApi';

const STATUS_ORDER = ['Pending', 'Active', 'Escalated', 'Resolved'];

function StatusPill({ status }: { status: string }) {
  const cls = status === 'Pending' ? 'pending' : status === 'Active' ? 'active' : status === 'Resolved' ? 'resolved' : 'escalated';
  return <span className={`status-pill ${cls}`}>{status}</span>;
}

function PriorityDot({ priority }: { priority: string }) {
  const cls = priority === 'Emergency' ? 'emergency' : priority === 'High' ? 'high' : priority === 'Medium' ? 'medium' : 'low';
  return <span className={`prio-dot ${cls}`}>{priority}</span>;
}

interface StatCardProps {
  label: string; value: string | number; sub?: string; accent: string;
  icon: React.ReactNode; trend?: 'up' | 'down' | 'neutral'; trendLabel?: string;
  good?: boolean; onClick?: () => void; hint?: string;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, sub, accent, icon, trend, trendLabel, good, onClick, hint }) => (
  <div role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} title={hint}
    onClick={onClick} onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    className={`${onClick ? 'cursor-pointer ' : ''}bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-6 hover:shadow-md transition-all relative overflow-hidden group hover:-translate-y-0.5`}>
    {accent === 'red' && <div className="absolute top-0 left-0 w-full h-1 bg-[#DC2626]" />}
    {accent === 'amber' && <div className="absolute top-0 left-0 w-full h-1 bg-[#F59E0B]" />}
    {accent === 'green' && <div className="absolute top-0 left-0 w-full h-1 bg-[#16A34A]" />}
    {accent === 'blue' && <div className="absolute top-0 left-0 w-full h-1 bg-[#2563EB]" />}
    {accent === 'purple' && <div className="absolute top-0 left-0 w-full h-1 bg-[#7C3AED]" />}

    <div className="flex justify-between items-start mb-4">
      <div className={`p-2.5 rounded-xl ${
        accent === 'red' ? 'bg-[#FEF2F2] text-[#DC2626]' : 
        accent === 'amber' ? 'bg-[#FFFBEB] text-[#F59E0B]' :
        accent === 'green' ? 'bg-[#F0FDF4] text-[#16A34A]' :
        accent === 'purple' ? 'bg-[#F3E8FF] text-[#7C3AED]' :
        'bg-[#EFF6FF] text-[#2563EB]'
      }`}>
        {icon}
      </div>
      {trend && trendLabel && (
        <div className={`flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-full ${
          (good ? trend === 'up' : trend !== 'up') ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
        }`}>
          {trend === 'up' ? <TrendingUp size={12} /> : <TrendingUp size={12} style={{ transform: 'scaleY(-1)' }} />}
          {trendLabel}
        </div>
      )}
    </div>
    
    <div>
      <div className="text-[#111827] font-extrabold text-3xl tracking-tight mb-1">{value}</div>
      <div className="text-[#6B7280] text-xs font-semibold uppercase tracking-wider">{label}</div>
      {sub && <div className="text-[#9CA3AF] text-[11px] mt-1.5 font-medium">{sub}</div>}
    </div>
  </div>
);

export const Overview: React.FC = () => {
  const { complaints, activeRole, activeDistrict, activeDepartment, updateComplaintStatus, districtList, refreshLive, connection, showToast } = useStore();
  const [syncing, setSyncing] = useState(false);
  const DISTRICTS: DistrictName[] = districtList.slice(0, 80); // real districts in the current data set
  const [filterDistrict, setFilterDistrict] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterPriority, setFilterPriority] = useState('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [remarkText, setRemarkText] = useState('');
  const [activeSection, setActiveSection] = useState<'complaints' | 'heatmap' | 'citizen'>('complaints');
  const [nlQuery, setNlQuery] = useState('');
  const [nlStatusFeedback, setNlStatusFeedback] = useState<string | null>(null);
  const [citizenRefLookup, setCitizenRefLookup] = useState('');
  const [citizenSearchResult, setCitizenSearchResult] = useState<Complaint | null>(null);
  const [citizenSearchError, setCitizenSearchError] = useState('');

  const isDM = activeRole === 'District Magistrate';
  const isDept = activeRole === 'Department Head';
  const isCM = activeRole === 'Chief Minister';

  // Calculate SLA breach counts (DARPG 21-day limit)
  const getDaysOpen = (dateStr: string) => {
    return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
  };

  // KPIs describe what this role is allowed to see (a DM sees their district, a department head their department)
  const scope = complaints.filter(c => isDM ? c.district === activeDistrict : isDept ? c.department === activeDepartment : true);

  const slaBreachedComplaints = scope.filter(c => c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 21);
  const slaBreachCount = slaBreachedComplaints.length;

  const total = scope.length;
  const pending = scope.filter(c => c.status === 'Pending').length;
  const escalated = scope.filter(c => c.status === 'Escalated').length;
  const active = scope.filter(c => c.status === 'Active').length;
  const resolved = scope.filter(c => c.status === 'Resolved').length;
  const emergency = scope.filter(c => c.priority === 'Emergency' && c.status !== 'Resolved').length;

  const slaBreachPct = total > 0 ? Math.round((slaBreachCount / total) * 100) : 0;
  const slaCompliancePct = total > 0 ? 100 - slaBreachPct : 100;
  const resolutionPct = total > 0 ? Math.round((resolved / total) * 100) : 0;

  // Real week-on-week movement in new grievances (this 7 days vs the 7 before)
  const weekTrend = (() => {
    const now = Date.now();
    const day = 86400000;
    const inRange = (c: Complaint, from: number, to: number) => { const t = new Date(c.dateFiled).getTime(); return t >= now - to * day && t < now - from * day; };
    const cur = scope.filter(c => inRange(c, 0, 7)).length;
    const prev = scope.filter(c => inRange(c, 7, 14)).length;
    if (cur === 0 && prev === 0) return null;
    const pct = prev === 0 ? 100 : Math.round(((cur - prev) / prev) * 100);
    return { cur, prev, pct };
  })();

  // Clicking a KPI card drills into the matching complaints
  const drill = (status: string, priority = 'All') => {
    setNlQuery(''); setFilterDistrict('All'); setFilterStatus(status); setFilterPriority(priority);
    setActiveSection('complaints');
    setTimeout(() => document.getElementById('complaint-list-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  };
  const goSla = () => document.getElementById('sla-tracker')?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  // NL Query parser for live search
  const parseNlQuery = (c: Complaint) => {
    if (!nlQuery.trim()) return true;
    const query = nlQuery.toLowerCase();

    // Check status keyword
    let matchesStatus = true;
    if (query.includes('escalated')) matchesStatus = c.status === 'Escalated';
    else if (query.includes('pending')) matchesStatus = c.status === 'Pending';
    else if (query.includes('active') || query.includes('progress')) matchesStatus = c.status === 'Active';
    else if (query.includes('resolved') || query.includes('closed')) matchesStatus = c.status === 'Resolved';

    // Check district keyword
    let matchesDistrict = true;
    const foundDistrict = DISTRICTS.find(d => query.includes(d.toLowerCase()));
    if (foundDistrict) {
      matchesDistrict = c.district === foundDistrict;
    }

    // Check category keyword
    let matchesCategory = true;
    if (query.includes('infra') || query.includes('road') || query.includes('bridge')) matchesCategory = c.category === 'Civic Infrastructure';
    else if (query.includes('water') || query.includes('sewage') || query.includes('drain')) matchesCategory = c.category === 'Water & Sewage';
    else if (query.includes('power') || query.includes('electricity') || query.includes('light')) matchesCategory = c.category === 'Electricity & Power';
    else if (query.includes('health') || query.includes('hospital')) matchesCategory = c.category === 'Public Health';
    else if (query.includes('school') || query.includes('education')) matchesCategory = c.category === 'Education & Schools';

    // General text match
    const matchesGeneral = c.title.toLowerCase().includes(query) ||
                           c.description.toLowerCase().includes(query) ||
                           c.id.toLowerCase().includes(query);

    return (matchesStatus && matchesDistrict && matchesCategory) || matchesGeneral;
  };

  const filteredComplaints = complaints.filter(c => {
    if (isDM || isDept) {
      return (isDM ? c.district === activeDistrict : c.department === activeDepartment)
        && (filterPriority === 'All' || c.priority === filterPriority)
        && (filterStatus === 'All' || c.status === filterStatus);
    }
    
    // Apply NL filter first if present
    if (nlQuery.trim()) {
      return parseNlQuery(c);
    }

    let pass = true;
    if (filterDistrict !== 'All') pass = pass && c.district === filterDistrict;
    if (filterStatus !== 'All') pass = pass && c.status === filterStatus;
    if (filterPriority !== 'All') pass = pass && c.priority === filterPriority;
    return pass;
  });

  const recent = [...filteredComplaints]
    .sort((a, b) => new Date(b.dateFiled).getTime() - new Date(a.dateFiled).getTime())
    .slice(0, 10);

  const STATUS_COLORS: Record<string, string> = { Pending: '#F59E0B', Active: '#2563EB', Escalated: '#DC2626', Resolved: '#16A34A' };
  const distTotal = filteredComplaints.length;
  const statusDist = STATUS_ORDER.map(s => {
    const count = filteredComplaints.filter(c => c.status === s).length;
    const share = distTotal > 0 ? (count / distTotal) * 100 : 0;
    return { label: s, count, share, pct: share > 0 && share < 1 ? '<1' : String(Math.round(share)), color: STATUS_COLORS[s] };
  });

  const handleStatusUpdate = (id: string, status: string) => {
    updateComplaintStatus(id, status as any, remarkText || 'Status updated from CM Dashboard', currentUser?.username || 'Officer');
    setExpandedId(null);
    setRemarkText('');
  };

  // Escalate directly to Chief Secretary
  const handleEscalateToCS = (complaintId: string) => {
    updateComplaintStatus(
      complaintId,
      'Escalated',
      '🚨 Chief Minister Direct Directive: Transmitted directly to Chief Secretary for instant departmental accountability.',
      'Chief Minister Office'
    );
  };

  const handleExport = () => {
    const rows = filteredComplaints;
    if (rows.length === 0) { showToast('Nothing to export for the current filters.', 'info'); return; }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
    const head = ['Ticket', 'Title', 'Category', 'Department', 'District', 'Priority', 'Status', 'Date Filed', 'Citizen'];
    const body = rows.map(c => [c.id, c.title, c.category, c.department, c.district, c.priority, c.status, c.dateFiled, (c as any).citizenName || ''].map(esc).join(','));
    const blob = new Blob(['\ufeff' + [head.join(','), ...body].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nagarvaani-grievances-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${rows.length.toLocaleString('en-IN')} grievances to CSV.`, 'success');
  };

  const handleForceSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const ok = await refreshLive();
      showToast(ok ? 'Synced with the live grievance database.'
        : !liveApi.getToken() ? 'Not connected: this server does not accept demo accounts. Sign in with a government email account (or enable DASHBOARD_DEMO_LOGIN on the server).'
        : 'The live database did not respond — the server may be waking up. Retry in a few seconds.', ok ? 'success' : 'error');
    } finally { setSyncing(false); }
  };

  const handleViewEmergency = () => {
    setNlQuery('');
    setFilterStatus('All');
    setFilterDistrict('All');
    setFilterPriority('Emergency');
    setActiveSection('complaints');
    showToast(`Showing ${emergency.toLocaleString('en-IN')} unresolved emergency cases.`, 'info');
    setTimeout(() => document.getElementById('complaint-list-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  };

  // Escalate a district's unresolved High/Emergency grievances to the Chief Secretary
  const handleEscalateDistrict = (name: string) => {
    const targets = complaints.filter(c => c.district === name && c.status !== 'Resolved' && c.status !== 'Escalated' && (c.priority === 'Emergency' || c.priority === 'High')).slice(0, 25);
    if (targets.length === 0) { showToast(`No open High/Emergency grievances left to escalate in ${name}.`, 'info'); return; }
    if (!window.confirm(`Escalate ${targets.length} High/Emergency grievance(s) in ${name} to the Chief Secretary?`)) return;
    targets.forEach(c => updateComplaintStatus(c.id, 'Escalated', 'Chief Minister Office: escalated to Chief Secretary from the district risk list.', 'Chief Minister Office', { silent: true }));
    showToast(`${targets.length} grievance(s) in ${name} escalated to the Chief Secretary.`, 'success');
  };

  const handleCitizenLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setCitizenSearchError('');
    setCitizenSearchResult(null);
    if (!citizenRefLookup.trim()) return;

    const found = complaints.find(c => c.id.toLowerCase() === citizenRefLookup.trim().toLowerCase());
    if (found) {
      setCitizenSearchResult(found);
    } else {
      setCitizenSearchError('No record found matching this Reference ID. Please verify and try again.');
    }
  };

  // Dynamic AI Suggestions List
  const [aiSuggestions, setAiSuggestions] = useState<{ rule: string; desc: string }[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  useEffect(() => {
    setLoadingSuggestions(true);
    getDynamicAISuggestions(complaints)
      .then(s => setAiSuggestions(s))
      .catch(err => console.error(err))
      .finally(() => setLoadingSuggestions(false));
  }, [complaints]);

  // SLA count per department (DARPG 21-day limits)
  const departmentsList = [
    { name: 'PWD & Infrastructure', count: complaints.filter(c => c.department === 'PWD & Infrastructure' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 15).length, red: complaints.filter(c => c.department === 'PWD & Infrastructure' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 21).length },
    { name: 'Delhi Jal Board', count: complaints.filter(c => c.department === 'Delhi Jal Board' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 15).length, red: complaints.filter(c => c.department === 'Delhi Jal Board' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 21).length },
    { name: 'Health & Family Welfare', count: complaints.filter(c => c.department === 'Health & Family Welfare' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 15).length, red: complaints.filter(c => c.department === 'Health & Family Welfare' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 21).length },
    { name: 'Power Department', count: complaints.filter(c => c.department === 'Power Department' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 15).length, red: complaints.filter(c => c.department === 'Power Department' && c.status !== 'Resolved' && getDaysOpen(c.dateFiled) > 21).length }
  ];

  // Priority Action List based on Risk Score
  const priorityActionList = DISTRICTS.map(dist => {
    const distComps = complaints.filter(c => c.district === dist);
    const pendingCount = distComps.filter(c => c.status !== 'Resolved').length;
    const criticalCount = distComps.filter(c => c.priority === 'Emergency' || c.priority === 'High').length;
    const score = (pendingCount * 2) + (criticalCount * 5);
    return { name: dist, score, pendingCount };
  }).sort((a, b) => b.score - a.score).slice(0, 5);

  const { currentUser } = useStore();

  return (
    <div className="page-shell fade-in">
      {/* Hero Command Center Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase tracking-widest rounded-md border border-indigo-100">
                {isCM ? 'Executive Dashboard' : isDM ? 'District Monitoring' : 'Department View'}
              </span>
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                LIVE SYSTEM SYNC
              </span>
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <Activity className="text-indigo-600" size={24} />
              Grievance Command Cockpit
            </h1>
            <p className="text-sm text-slate-500 font-medium mt-1">
              {isCM ? 'Statewide monitoring' : isDM ? `${activeDistrict} District Oversight` : `${activeDepartment} Overview`} · Last updated: {new Date().toLocaleTimeString('en-IN')}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={handleExport} className="flex items-center gap-2 px-4 py-2 bg-white border border-[#E5E7EB] text-[#2563EB] rounded-xl text-xs font-bold hover:bg-[#F8FAFC] transition-colors shadow-sm">
              <Download size={14} /> Export Report
            </button>
            <button type="button" onClick={handleForceSync} disabled={syncing} className="flex items-center gap-2 px-4 py-2 bg-[#2563EB] text-white rounded-xl text-xs font-bold hover:bg-[#1D4ED8] transition-colors shadow-sm disabled:opacity-60">
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} /> {syncing ? 'Syncing…' : 'Force Sync'}
            </button>
          </div>
        </div>
      </div>

      {/* Emergency Alert Banner */}
      {emergency > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 sm:p-6 mb-6 flex flex-col sm:flex-row items-start gap-4 sm:gap-6 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 left-0 w-1 h-full bg-rose-500"></div>
          <div className="p-2 bg-white rounded-xl shadow-sm border border-rose-100 text-rose-600 shrink-0">
            <AlertTriangle size={20} className="animate-pulse" />
          </div>
          <div className="flex-1">
            <h3 className="text-rose-800 font-bold text-sm mb-1 flex items-center gap-2">
              CRITICAL ESCALATION ALERT
              <span className="px-2 py-0.5 bg-rose-600 text-white text-[9px] uppercase rounded font-bold tracking-wider animate-pulse">Action Required</span>
            </h3>
            <p className="text-rose-700 text-xs font-medium leading-relaxed">
              <strong>{emergency} emergency grievances</strong> remain unresolved and mandate immediate DM-level intervention within 2 hours.
              Failure to act will trigger auto-escalation to Chief Secretary per Citizen Charter norms.
            </p>
          </div>
          <button type="button" onClick={handleViewEmergency} className="px-4 py-2 bg-rose-600 text-white text-xs font-bold rounded-xl shadow-sm hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0">
            View Emergency Cases
          </button>
        </div>
      )}

      {/* KPI cards — real numbers for this role's scope; click a card to see the matching grievances */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6">
        <StatCard label="Total Volume" value={total.toLocaleString('en-IN')} sub={weekTrend ? `${weekTrend.cur} new in the last 7 days` : 'All grievances in scope'} accent="blue" icon={<FileText size={20} />}
          trend={weekTrend ? (weekTrend.pct >= 0 ? 'up' : 'down') : undefined} trendLabel={weekTrend ? `${weekTrend.pct >= 0 ? '+' : ''}${weekTrend.pct}% wk` : undefined}
          onClick={() => drill('All')} hint="Show all grievances" />
        <StatCard label="Resolution Rate" value={`${resolutionPct}%`} sub={`${resolved.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} resolved`} accent="green" icon={<CheckCircle2 size={20} />}
          good trend={resolutionPct >= 50 ? 'up' : 'down'} trendLabel={resolutionPct >= 50 ? 'On target' : 'Below 50%'}
          onClick={() => drill('Resolved')} hint="Show resolved grievances" />
        <StatCard label="SLA Compliance" value={`${slaCompliancePct}%`} sub={`${slaBreachCount.toLocaleString('en-IN')} open beyond the 21-day limit`} accent="purple" icon={<ShieldAlert size={20} />}
          good trend={slaCompliancePct >= 80 ? 'up' : 'down'} trendLabel={slaCompliancePct >= 80 ? 'Healthy' : 'At risk'}
          onClick={goSla} hint="Jump to the SLA breach tracker" />
        <StatCard label="Emergency" value={emergency.toLocaleString('en-IN')} sub="Unresolved, 2-hour SLA" accent="red" icon={<AlertTriangle size={20} />}
          trend={emergency > 0 ? 'up' : undefined} trendLabel={emergency > 0 ? 'Act now' : undefined}
          onClick={() => drill('All', 'Emergency')} hint="Show unresolved emergency grievances" />
        <StatCard label="Pending Triage" value={pending.toLocaleString('en-IN')} sub="Not yet assigned" accent="amber" icon={<Clock size={20} />}
          onClick={() => drill('Pending')} hint="Show pending grievances" />
        <StatCard label="Active Work" value={active.toLocaleString('en-IN')} sub="In progress" accent="blue" icon={<Activity size={20} />}
          onClick={() => drill('Active')} hint="Show grievances in progress" />
        <StatCard label="Escalated" value={escalated.toLocaleString('en-IN')} sub="Chief Secretary / CM review" accent="amber" icon={<ShieldAlert size={20} />}
          onClick={() => drill('Escalated')} hint="Show escalated grievances" />
        <StatCard label="SLA Breached" value={slaBreachCount.toLocaleString('en-IN')} sub={`${slaBreachPct}% of open cases`} accent="red" icon={<Clock size={20} />}
          onClick={goSla} hint="Jump to the SLA breach tracker" />
      </div>

      {/* Natural Language Query Search Bar */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm mb-6 flex items-center gap-4">
        <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
          <Search size={18} />
        </div>
        <div className="flex-1">
          <input
            type="text"
            placeholder="Type Natural Language query (e.g. 'show escalated complaints in North Delhi' or 'water category')..."
            value={nlQuery}
            onChange={e => {
              setNlQuery(e.target.value);
              setNlStatusFeedback(e.target.value ? `Parsed Filter active for: "${e.target.value}"` : null);
            }}
            className="w-full bg-slate-50 border border-slate-250 focus:border-indigo-500 rounded-xl px-4 py-2.5 text-xs text-slate-800 placeholder-slate-450 focus:outline-none"
          />
        </div>
        {nlStatusFeedback && (
          <span className="text-[10px] bg-indigo-50 text-indigo-700 font-bold px-3 py-2 rounded-xl">
            {nlStatusFeedback}
          </span>
        )}
      </div>

      {/* Row 1: 60/40 Split */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
        {/* Grievance Status Distribution - 60% */}
        <div className="lg:col-span-3 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 mb-1">
            <Activity size={14} className="text-indigo-600" />
            Grievance Status Distribution
          </h3>
          <p className="text-[11px] text-slate-500 mb-5 font-medium">
            {distTotal.toLocaleString('en-IN')} grievances{filterStatus !== 'All' || filterPriority !== 'All' || filterDistrict !== 'All' || nlQuery.trim() ? ' (filtered)' : ''} · click a stage to list them
          </p>

          <div className="flex-1 flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
            {/* Donut */}
            <div className="relative shrink-0" style={{ width: 168, height: 168 }}>
              <svg viewBox="0 0 120 120" width="168" height="168" role="img" aria-label="Grievance status distribution">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#F1F5F9" strokeWidth="16" />
                {(() => {
                  const C = 2 * Math.PI * 46;
                  let offset = 0;
                  return statusDist.filter(d => d.count > 0).map(d => {
                    const len = (d.share / 100) * C;
                    const el = (
                      <circle key={d.label} cx="60" cy="60" r="46" fill="none" stroke={d.color} strokeWidth="16"
                        strokeDasharray={`${Math.max(len - 1.5, 0.5)} ${C}`} strokeDashoffset={-offset}
                        transform="rotate(-90 60 60)" style={{ cursor: 'pointer', transition: 'stroke-dasharray .5s' }}
                        onClick={() => drill(d.label)}>
                        <title>{`${d.label}: ${d.count.toLocaleString('en-IN')} (${d.pct}%)`}</title>
                      </circle>
                    );
                    offset += len;
                    return el;
                  });
                })()}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <div className="text-2xl font-extrabold text-slate-900 leading-none">{distTotal.toLocaleString('en-IN')}</div>
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">Total</div>
              </div>
            </div>

            {/* Legend with bars */}
            <div className="flex-1 w-full min-w-0 space-y-3">
              {statusDist.map(d => (
                <button type="button" key={d.label} onClick={() => drill(d.label)}
                  className="w-full text-left group rounded-lg p-1.5 -m-1.5 hover:bg-slate-50 transition-colors"
                  style={{ background: 'transparent', border: 0, cursor: 'pointer' }}>
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="flex items-center gap-2 text-xs font-bold text-slate-700">
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: d.color, display: 'inline-block' }} />
                      {d.label}
                    </span>
                    <span className="text-xs text-slate-500 font-semibold tabular-nums">
                      <strong className="text-slate-900 text-sm">{d.count.toLocaleString('en-IN')}</strong>
                      <span className="ml-2">{d.pct}%</span>
                    </span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: '#F1F5F9', overflow: 'hidden' }}>
                    <div style={{ width: `${d.share}%`, minWidth: d.count > 0 ? 4 : 0, height: '100%', background: d.color, borderRadius: 999, transition: 'width .5s' }} />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Priority Action List - 40% */}
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 mb-4">
            <ShieldAlert size={14} className="text-amber-500" />
            Priority Action List (Risk Score)
          </h3>
          <div className="space-y-3 flex-1 overflow-y-auto">
            {priorityActionList.map(dist => (
              <div key={dist.name} className="flex justify-between items-center p-3 bg-slate-50 rounded-xl border border-slate-100 hover:border-slate-200 transition-colors">
                <div>
                  <span className="font-bold text-slate-800 block text-sm">{dist.name}</span>
                  <span className="text-[11px] font-medium text-slate-500">{dist.pendingCount} pending issues</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-md text-[11px] border border-amber-200 shadow-sm">Score: {dist.score}</span>
                  <button
                    onClick={() => handleEscalateDistrict(dist.name)}
                    className="p-1.5 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-rose-600 rounded-lg transition-colors shadow-sm"
                    title="Escalate to CS"
                  >
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: 60/40 Split */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
        {/* AI Suggestions Panel - 60% */}
        <div className="lg:col-span-3 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 mb-4">
            <Brain size={14} className="text-indigo-600 animate-pulse" />
            AI Policy & Suggestions
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
            {loadingSuggestions ? (
              <div className="col-span-full p-6 text-center text-sm font-medium text-slate-500 animate-pulse bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-center">
                Analyzing Live Grievances for Policy Suggestions...
              </div>
            ) : aiSuggestions.length > 0 ? (
              aiSuggestions.map((s, i) => (
                <div key={i} className="p-4 bg-indigo-50/40 rounded-xl border border-indigo-100/50 hover:bg-indigo-50/80 transition-colors flex flex-col">
                  <span className="font-extrabold text-[10px] text-indigo-700 uppercase tracking-wider block mb-2">{s.rule}</span>
                  <p className="text-slate-700 text-xs leading-relaxed font-medium flex-1">{s.desc}</p>
                </div>
              ))
            ) : (
              <div className="col-span-full p-6 text-center text-sm font-medium text-slate-400 bg-slate-50/50 rounded-xl border border-slate-100/50 flex items-center justify-center">
                No policy suggestions available.
              </div>
            )}
          </div>
        </div>

        {/* SLA Breach Tracker - 40% */}
        <div id="sla-tracker" className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 mb-4">
            <Clock size={14} className="text-rose-500" />
            SLA Breach Tracker
          </h3>
          <div className="space-y-3 flex-1 overflow-y-auto">
            {departmentsList.map(dept => (
              <div key={dept.name} className="flex justify-between items-center p-3 bg-slate-50 rounded-xl border border-slate-100 hover:border-slate-200 transition-colors">
                <span className="font-bold text-slate-700 text-xs">{dept.name}</span>
                <div className="flex gap-2">
                  {dept.count > 0 && <span className="bg-amber-50 border border-amber-200 text-amber-800 font-bold px-2 py-1 rounded-md text-[10px] shadow-sm">15d+ Flag: {dept.count}</span>}
                  {dept.red > 0 ? (
                    <span className="bg-rose-50 border border-rose-200 text-rose-800 font-bold px-2 py-1 rounded-md text-[10px] shadow-sm">21d+ Breach: {dept.red}</span>
                  ) : (
                    <span className="bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold px-2 py-1 rounded-md text-[10px] shadow-sm">OK</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section tabs */}
      <div className="gov-tabs">
        <div className={`gov-tab ${activeSection === 'complaints' ? 'active' : ''}`} onClick={() => setActiveSection('complaints')}>
          Grievance Register
        </div>
        <div className={`gov-tab ${activeSection === 'heatmap' ? 'active' : ''}`} onClick={() => setActiveSection('heatmap')}>
          District Heatmap
        </div>
        <div className={`gov-tab ${activeSection === 'citizen' ? 'active' : ''}`} onClick={() => setActiveSection('citizen')}>
          Citizen Transparency Portal
        </div>
      </div>

      {/* COMPLAINTS TABLE */}
      <div id="complaint-list-anchor" />
      {activeSection === 'complaints' && (
        <>
          {/* Filters — only CM gets district filter */}
          {isCM && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <select value={filterDistrict} onChange={e => setFilterDistrict(e.target.value)}
                style={{ padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 3, fontSize: '0.78rem', background: '#fff', color: 'var(--text-primary)' }}>
                <option value="All">All Districts</option>
                {DISTRICTS.map(d => <option key={d}>{d}</option>)}
              </select>
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                style={{ padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 3, fontSize: '0.78rem', background: '#fff', color: 'var(--text-primary)' }}>
                <option value="All">All Statuses</option>
                {STATUS_ORDER.map(s => <option key={s}>{s}</option>)}
              </select>
              <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}
                style={{ padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 3, fontSize: '0.78rem', background: '#fff', color: 'var(--text-primary)' }}>
                <option value="All">All Priorities</option>
                {['Emergency','High','Medium','Low'].map(p => <option key={p}>{p}</option>)}
              </select>
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                <Filter size={15} />
                Showing {filteredComplaints.length} of {complaints.length} grievances
              </div>
            </div>
          )}

          <div className="gov-card">
            <div className="gov-card-header">
              <div>
                <div className="gov-card-title"><FileText size={14} /> Grievance Register</div>
                <div className="gov-card-subtitle">Click any row to expand timeline and update status</div>
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="gov-table">
                <thead>
                  <tr>
                    <th>Ref. No.</th>
                    <th>Grievance</th>
                    <th>District</th>
                    <th>Department</th>
                    <th>Citizen</th>
                    <th>Filed On</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map(c => (
                    <React.Fragment key={c.id}>
                      <tr
                        style={{ 
                          cursor: 'pointer',
                          background: c.status === 'Pending' ? '#FFFBEB' 
                            : c.status === 'Active' ? '#EFF6FF' 
                            : c.status === 'Escalated' ? '#FEF2F2' 
                            : c.status === 'Resolved' ? '#F0FDF4' 
                            : undefined,
                          transition: 'background 0.15s'
                        }}
                        onClick={() => setExpandedId(expandedId === c.id ? null : c.id)}
                      >
                        <td><span className="ref-id">{c.id}</span></td>
                        <td><strong>{c.title}</strong><div style={{ fontSize: '0.80rem', color: 'var(--text-muted)', marginTop: 2 }}>{c.category}</div></td>
                        <td style={{ fontSize: '0.78rem' }}>{c.district}</td>
                        <td style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{c.department}</td>
                        <td>
                          <div style={{ fontSize: '0.75rem', fontWeight: 600 }}>{c.citizenName}</div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{c.citizenPhone}</div>
                        </td>
                        <td><span className="ref-id">{c.dateFiled}</span></td>
                        <td><PriorityDot priority={c.priority} /></td>
                        <td><StatusPill status={c.status} /></td>
                        <td>
                          <ChevronRight size={14} color="var(--text-muted)" style={{ transform: expandedId === c.id ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }} />
                        </td>
                      </tr>
                      {expandedId === c.id && (
                        <tr>
                          <td colSpan={9} style={{ background: 'var(--surface-header)', padding: '14px 18px' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                              {/* Timeline */}
                              <div>
                                <div className="section-lbl">Resolution Timeline</div>
                                {c.timeline.map((ev, i) => (
                                  <div key={i} className="track-step">
                                    <div className={`track-dot ${i < c.timeline.length - 1 ? 'done' : 'cur'}`} />
                                    <div>
                                      <div style={{ fontWeight: 600, fontSize: '0.78rem' }}>{ev.action}</div>
                                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                        {ev.date} · {ev.actor}
                                      </div>
                                      {ev.notes && <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>{ev.notes}</div>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                              {/* Update status */}
                              <div>
                                <div className="section-lbl">Update Status</div>
                                <div style={{ marginBottom: 10 }}>
                                  <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 4, color: 'var(--text-secondary)' }}>Remarks / Notes</div>
                                  <textarea
                                    value={remarkText}
                                    onChange={e => setRemarkText(e.target.value)}
                                    placeholder="Enter official remarks (mandatory for escalation/closure)"
                                    style={{
                                      width: '100%', padding: '8px 10px', border: '1px solid var(--border)',
                                      borderRadius: 3, fontSize: '0.75rem', minHeight: 60, resize: 'vertical',
                                      fontFamily: 'var(--font-sans)', color: 'var(--text-primary)',
                                    }}
                                  />
                                </div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  {['Active', 'Resolved', 'Escalated'].map(s => (
                                    <button
                                      key={s}
                                      className={`gov-btn gov-btn-sm ${s === 'Resolved' ? 'gov-btn-primary' : s === 'Escalated' ? 'gov-btn-danger' : 'gov-btn-outline'}`}
                                      onClick={() => handleStatusUpdate(c.id, s)}
                                    >
                                      Mark {s}
                                    </button>
                                  ))}
                                  <button
                                    className="gov-btn gov-btn-sm gov-btn-danger flex items-center gap-1"
                                    onClick={() => handleEscalateToCS(c.id)}
                                  >
                                    Escalate to CS
                                  </button>
                                </div>
                                <div style={{ marginTop: 10, fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', lineHeight: 1.7 }}>
                                  ⚠ All status changes are logged with officer ID and timestamp<br />
                                  per DOPT Grievance Redressal Guidelines 2014.
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                  {recent.length === 0 && (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)', fontSize: '0.80rem' }}>
                        No grievances match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div style={{ padding: '10px 16px', background: 'var(--surface-row-alt)', borderTop: '1px solid var(--border-light)', fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Showing {recent.length} most recent · {filteredComplaints.length} total in view</span>
              <span>Audit log maintained · Data classified RESTRICTED</span>
            </div>
          </div>
        </>
      )}

      {/* HEATMAP */}
      {activeSection === 'heatmap' && (
        <div className="gov-card">
          <div className="gov-card-header">
            <div>
              <div className="gov-card-title">District Grievance Density Map</div>
              <div className="gov-card-subtitle">Complaint volume and SLA breach hotspots across Delhi NCT</div>
            </div>
            <div className="data-source-badge"><Info size={9} /> Synthetic seed data · Heatmap intensity ∝ complaint volume</div>
          </div>
          <div className="gov-card-body">
            <Heatmap />
            <div className="citizen-charter-note mt-16">
              <strong>ECI Spatial Compliance Note:</strong> Geographic complaint mapping must not be used for voter profiling or electoral influence per ECI Instruction No. 309/2019. This heatmap is restricted to administrative grievance routing purposes only.
            </div>
          </div>
        </div>
      )}

      {/* CITIZEN TRANSPARENCY */}
      {activeSection === 'citizen' && (
        <div>
          <div className="citizen-charter-note mb-16">
            <strong>Citizen Charter Commitment (Delhi):</strong> Every citizen has the right to track their grievance status in real time. Complaints not resolved within 30 days are automatically escalated to the Secretary level per Delhi Citizen Charter 2023. RTI requests for grievance data are processed within 30 days per Section 7 of the RTI Act, 2005.
          </div>

          <div className="max-w-2xl mx-auto">
          <div className="public-track-box mb-16 bg-white p-6 rounded-2xl border border-slate-205 shadow-sm">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Eye size={15} color="var(--primary)" />
              <div>
                <div style={{ fontSize: '0.88rem', fontFamily: 'var(--font-heading)', fontWeight: 600, color: 'var(--primary)' }}>Public Grievance Tracking</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Citizens can track any complaint using their Reference Number</div>
              </div>
            </div>
            <form onSubmit={handleCitizenLookup} style={{ display: 'flex', gap: 8 }}>
              <input
                placeholder="Enter Grievance Reference ID (e.g. GR-2026-0001)"
                value={citizenRefLookup}
                onChange={e => setCitizenRefLookup(e.target.value)}
                style={{
                  flex: 1, padding: '9px 12px', border: '1px solid var(--border)',
                  borderRadius: 8, fontSize: '0.80rem', fontFamily: 'var(--font-mono)',
                  color: 'var(--text-primary)', background: '#FAFBFC',
                }}
              />
              <button type="submit" className="gov-btn gov-btn-primary">Track Status</button>
            </form>

            {citizenSearchError && (
              <div className="mt-3 text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg border border-rose-100">
                {citizenSearchError}
              </div>
            )}

            {citizenSearchResult && (
              <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-205 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="font-mono text-xs font-bold text-slate-800">{citizenSearchResult.id}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${getStatusBadgeStyle(citizenSearchResult.status)}`}>
                    {citizenSearchResult.status}
                  </span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-800">{citizenSearchResult.title}</h4>
                  <p className="text-[11px] text-slate-550 mt-1">{citizenSearchResult.description}</p>
                </div>
                <div className="border-t border-slate-200/80 pt-2 text-[10px] text-slate-500">
                  District: {citizenSearchResult.district} | Days open: {getDaysOpen(citizenSearchResult.dateFiled)} days
                </div>
              </div>
            )}
            
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              Tracking available at nagarvaani.delhi.gov.in/track · RTI: rtionline.gov.in
            </div>
          </div>
        </div>

        {/* Per-complaint public status cards */}
          <div className="gov-card">
            <div className="gov-card-header">
              <div className="gov-card-title"><User size={14} /> Citizen-Facing Resolution Status Board</div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="gov-table">
                <thead>
                  <tr>
                    <th>Ref. No.</th>
                    <th>Category</th>
                    <th>District</th>
                    <th>Filed On</th>
                    <th>Days Open</th>
                    <th>Status</th>
                    <th>SLA Health</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map(c => {
                    const daysOpen = getDaysOpen(c.dateFiled);
                    const slaPct = Math.min(100, Math.round((daysOpen / 21) * 100));
                    const slaCls = slaPct < 50 ? 'sla-ok' : slaPct < 85 ? 'sla-warn' : 'sla-breach';
                    return (
                      <tr key={c.id}>
                        <td><span className="ref-id">{c.id}</span></td>
                        <td style={{ fontSize: '0.75rem' }}>{c.category}</td>
                        <td style={{ fontSize: '0.75rem' }}>{c.district}</td>
                        <td><span className="ref-id">{c.dateFiled}</span></td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, fontSize: '0.78rem', color: daysOpen > 21 ? '#8B3A3A' : 'var(--text-primary)' }}>
                          {daysOpen} days
                        </td>
                        <td><StatusPill status={c.status} /></td>
                        <td>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 2 }}>{slaPct}% of 21-day SLA</div>
                          <div className="sla-bar" style={{ width: 80 }}>
                            <div className={`sla-fill ${slaCls}`} style={{ width: `${slaPct}%` }} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
