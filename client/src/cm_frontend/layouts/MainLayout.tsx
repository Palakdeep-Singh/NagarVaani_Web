import React, { useState } from 'react';
import { useStore } from '../context/Store';
import { Chatbot } from '../components/Chatbot';
import {
  Menu,
  LayoutDashboard, BarChart2, Award, BrainCircuit, Stethoscope,
  BookOpen, MapPin, Users2, CalendarCheck, DollarSign, FolderLock,
  MessageSquare, Video, Bell, UserCheck, Network,
  LogOut, ShieldCheck, AlertTriangle, RefreshCw,
  ChevronRight, ChevronDown, X, Activity, Building
} from 'lucide-react';

interface SidebarItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
  badge?: number | string;
  roles: ('Chief Minister' | 'District Magistrate' | 'Department Head')[];
}

const NAV_GROUPS = [
  {
    title: 'Command',
    items: [
      { id: 'Overview',    label: 'Grievance Overview',  icon: LayoutDashboard, roles: ['Chief Minister','District Magistrate','Department Head'] },
      { id: 'OfficerWorkspace', label: 'Officer Workspace', icon: ShieldCheck,     roles: ['Department Head'] },
      { id: 'DistrictMinistry', label: 'District Ministry', icon: Building,        roles: ['District Magistrate'] },
      { id: 'Analytics',  label: 'Analytics & Trends',  icon: BarChart2,        roles: ['Chief Minister','District Magistrate','Department Head'] },
      { id: 'Rankings',   label: 'District Rankings',   icon: Award,            roles: ['Chief Minister','District Magistrate'] },
      { id: 'Suggestions',label: 'AI Suggestions',      icon: BrainCircuit,     roles: ['Chief Minister','District Magistrate','Department Head'] },
    ] as SidebarItem[],
  },
  {
    title: 'Field Operations',
    items: [
      { id: 'DM View',    label: 'DM Workspace',        icon: MapPin,           roles: ['Chief Minister','District Magistrate'] },
      { id: 'Officers',   label: 'Officer Directory',   icon: Users2,           roles: ['Chief Minister','District Magistrate','Department Head'] },
      { id: 'KnowledgeGraph', label: 'Knowledge Graph', icon: Network,          roles: ['Chief Minister','District Magistrate','Department Head'] },
    ] as SidebarItem[],
  },
  {
    title: 'Departments',
    items: [
      { id: 'Health',     label: 'Health & FW',         icon: Stethoscope,      roles: ['Chief Minister','Department Head'] },
      { id: 'Education',  label: 'Education Dept.',     icon: BookOpen,         roles: ['Chief Minister','Department Head'] },
    ] as SidebarItem[],
  },
  {
    title: 'Administration',
    items: [
      { id: 'Projects',   label: 'Project Monitoring',  icon: CalendarCheck,    roles: ['Chief Minister','District Magistrate','Department Head'] },
      { id: 'Funds',      label: 'Fund Allocation',     icon: DollarSign,       roles: ['Chief Minister'] },
      { id: 'Files',      label: 'E-File Management',   icon: FolderLock,       roles: ['Chief Minister','District Magistrate','Department Head'] },
    ] as SidebarItem[],
  },
  {
    title: 'Communications',
    items: [
      { id: 'Communications', label: 'Messaging',        icon: MessageSquare,    roles: ['Chief Minister','District Magistrate','Department Head'] },
      { id: 'VideoCall',      label: 'Video Conference',  icon: Video,            roles: ['Chief Minister','District Magistrate','Department Head'] },
    ] as SidebarItem[],
  },
];

const NOTIFICATIONS = [
  { id: 1, type: 'critical', text: '14 Emergency grievances unresolved > 48 hrs in North East Delhi', time: '09:42 AM', unread: true },
  { id: 2, type: 'warning',  text: 'PWD & Infrastructure SLA breach rate crossed 35% today', time: '08:15 AM', unread: true },
  { id: 3, type: 'warning',  text: 'South West Delhi: 8 complaints escalated — DM response pending', time: '07:30 AM', unread: true },
  { id: 4, type: 'info',     text: 'Scheduled report ready: Weekly Grievance Digest (19 Jun 2026)', time: '06:00 AM', unread: false },
  { id: 5, type: 'info',     text: 'System backup completed. Data integrity verified.', time: 'Yesterday', unread: false },
];

const ROLE_LABELS: Record<string, string> = {
  'Chief Minister': 'CM Office',
  'District Magistrate': 'DM Office',
  'Department Head': 'Dept. Head',
};

interface Props { children: React.ReactNode; }

export const MainLayout: React.FC<Props> = ({ children }) => {
  const { activeTab, setActiveTab, activeRole, activeDistrict, currentUser, logoutUser, connection, notifications, refreshLive, toasts, dismissToast } = useStore();
  const [showNotif, setShowNotif]   = useState(false);
  const [showAI, setShowAI]         = useState(false);
  const [navOpen, setNavOpen]       = useState(false); // mobile drawer
  const shownNotifications = connection === 'live' ? notifications : NOTIFICATIONS;
  const unreadCount = shownNotifications.filter(n => n.unread).length;

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'Command': true,
    'Field Operations': true,
    'Departments': true,
    'Administration': true,
    'Communications': true,
  });

  const toggleGroup = (title: string) => {
    setExpandedGroups(prev => ({ ...prev, [title]: !prev[title] }));
  };

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: 'var(--surface-page)' }}>
      {/* ── SIDEBAR ────────────────────────────────────────── */}
      {navOpen && <div className="sidebar-backdrop" onClick={() => setNavOpen(false)} />}
      <aside className={`sidebar ${navOpen ? 'open' : ''}`}>
        {/* Tricolor top stripe */}
        <div className="tricolor-stripe" />

        {/* Brand block */}
        <div className="sidebar-brand">
          <div className="sidebar-logo-row">
            <div className="sidebar-logo-icon">
              <ShieldCheck size={22} color="#fff" />
            </div>
            <div>
              <div className="sidebar-brand-name">NagarVaani</div>
              <div className="sidebar-brand-sub">GNCT Delhi — CM Portal</div>
            </div>
          </div>
          {/* Logged-in user info */}
          {currentUser && (
            <div className="sidebar-user-card">
              <div className="sidebar-user-name">{currentUser.displayName || currentUser.username}</div>
              <div className="sidebar-user-role">
                {currentUser.designation || ROLE_LABELS[activeRole]}{activeRole === 'District Magistrate' && activeDistrict ? ` · ${activeDistrict}` : ''}
              </div>
            </div>
          )}
        </div>

        {/* Nav groups */}
        <nav style={{ flex: 1, paddingBottom: 12 }}>
          {NAV_GROUPS.map(group => {
            const visible = group.items.filter(i => i.roles.includes(activeRole as any));
            if (visible.length === 0) return null;
            const isExpanded = expandedGroups[group.title];
            
            return (
              <div key={group.title} className="mb-2">
                <div 
                  className="sidebar-section-label flex justify-between items-center cursor-pointer hover:text-white transition-colors"
                  onClick={() => toggleGroup(group.title)}
                >
                  {group.title}
                  {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </div>
                
                {isExpanded && (
                  <div className="space-y-0.5">
                    {visible.map(item => (
                      <div
                        key={item.id}
                        className={`sidebar-item ${activeTab === item.id ? 'active' : ''}`}
                        onClick={() => { setActiveTab(item.id); setNavOpen(false); }}
                      >
                        <item.icon size={17} />
                        <span style={{ flex: 1 }}>{item.label}</span>
                        {item.badge && <span className="sidebar-badge">{item.badge}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom: compliance note */}
        <div className="sidebar-footer">
          NagarVaani v2.0 · GNCT Delhi<br />
          Protected under IT Act, 2000
        </div>
      </aside>

      {/* ── MAIN AREA ─────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, height: '100vh', overflow: 'hidden', background: '#F8FAFC' }}>

        {/* Main header */}
        <header className="main-header border-b border-slate-200 bg-white" style={{ position: 'relative', marginLeft: 0 }}>
          <button type="button" className="header-notif-btn nav-toggle" onClick={() => setNavOpen(true)} aria-label="Open menu"><Menu size={19} /></button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              className="main-header-breadcrumb text-slate-500"
              style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              <span className="font-semibold text-xs tracking-wider uppercase hide-sm">Govt. of NCT of Delhi</span>
              <ChevronRight size={12} className="hide-sm" style={{ flexShrink: 0, opacity: 0.45 }} />
              <strong className="text-slate-900 text-sm">
                {activeTab && activeTab !== 'Overview' ? (activeTab === 'KnowledgeGraph' ? 'Knowledge Graph' : activeTab.replace(/([A-Z])/g, ' $1').trim()) : 'Executive Command Center'}
              </strong>
            </div>
          </div>
          <div className="main-header-right">
            {/* Refresh */}
            <button
              className="header-notif-btn"
              title="Refresh data"
              onClick={() => (connection === 'live' ? refreshLive() : window.location.reload())}
            >
              <RefreshCw size={17} />
            </button>

            {/* Notifications */}
            <button
              className="header-notif-btn"
              onClick={() => { setShowNotif(!showNotif); }}
              title="Notifications"
            >
              <Bell size={17} />
              {unreadCount > 0 && <span className="header-notif-dot" />}
            </button>

            {/* AI assistant */}
            <button
              className="gov-btn gov-btn-outline gov-btn-sm"
              onClick={() => setShowAI(!showAI)}
            >
              <BrainCircuit size={15} /> <span className="hide-sm">AI Assist</span>
            </button>

            {/* Connection status */}
            <div
              title={connection === 'live' ? 'Connected to the live grievance database' : connection === 'connecting' ? 'Connecting to server…' : 'Server not reachable — showing local demo data'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, padding: '6px 10px', borderRadius: 999,
                color: connection === 'live' ? '#15803D' : connection === 'connecting' ? '#B45309' : '#64748B',
                background: connection === 'live' ? '#F0FDF4' : connection === 'connecting' ? '#FFFBEB' : '#F1F5F9',
                border: `1px solid ${connection === 'live' ? '#BBF7D0' : connection === 'connecting' ? '#FDE68A' : '#E2E8F0'}` }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: connection === 'live' ? '#16A34A' : connection === 'connecting' ? '#F59E0B' : '#94A3B8' }} />
              {connection === 'live' ? 'Live' : connection === 'connecting' ? 'Connecting' : 'Demo data'}
            </div>

            {/* Role chip */}
            <div className="header-role-chip">
              <UserCheck size={15} />
              <span className="hide-sm">{ROLE_LABELS[activeRole]}</span>
            </div>

            {/* Logout */}
            <button className="header-logout-btn" onClick={logoutUser}>
              <LogOut size={15} /> <span className="hide-sm">Sign Out</span>
            </button>
          </div>

          {/* Notification dropdown */}
          {showNotif && (
            <div className="notif-panel">
              <div className="notif-header">
                <span>System Alerts & Notifications</span>
                <button
                  onClick={() => setShowNotif(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  <X size={14} />
                </button>
              </div>
              {shownNotifications.length === 0 && (
                <div style={{ padding: '18px 16px', color: 'var(--text-muted)', fontSize: '0.84rem', textAlign: 'center' }}>No new alerts yet — new and updated grievances will appear here live.</div>
              )}
              {shownNotifications.map(n => (
                <div key={n.id} className={`notif-item ${n.unread ? 'unread' : ''}`}>
                  <div className="notif-icon" style={{
                    background: n.type === 'critical' ? 'var(--status-escalated-bg)' : n.type === 'warning' ? 'var(--status-pending-bg)' : 'var(--status-active-bg)',
                  }}>
                    {n.type === 'critical' ? <AlertTriangle size={15} color="#8B3A3A" /> : n.type === 'warning' ? <Bell size={15} color="#9B8030" /> : <Activity size={15} color="var(--primary)" />}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: 'var(--text-primary)', fontSize: '0.84rem' }}>{n.text}</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem', marginTop: 2, fontFamily: 'var(--font-mono)' }}>{n.time}</div>
                  </div>
                  {n.unread && <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--primary)', flexShrink: 0, marginTop: 4 }} />}
                </div>
              ))}
              <div style={{ padding: '8px 16px', background: 'var(--surface-row-alt)', fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center', fontFamily: 'var(--font-mono)' }}>
                Alerts generated from live complaint data · Refresh every 5 min
              </div>
            </div>
          )}
        </header>

        {/* Main scrollable content */}
        {connection === 'connecting' && (
          <div role="status" style={{ background: '#FFFBEB', color: '#92400E', borderBottom: '1px solid #FDE68A', padding: '7px 16px', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
            <RefreshCw size={14} className="animate-spin" /> Loading live grievance data… the server may take up to a minute to wake up.
          </div>
        )}
        <main className="main-scroll" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
          <div className="fade-in" style={{ maxWidth: 1600, margin: '0 auto', width: '100%' }}>{children}</div>
        </main>
      </div>

      {/* Action feedback toasts */}
      <div style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 380 }}>
        {toasts.map((t) => (
          <div key={t.id} role="status" onClick={() => dismissToast(t.id)}
            style={{ cursor: 'pointer', padding: '11px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600, lineHeight: 1.4, boxShadow: '0 8px 24px rgba(15,23,42,.18)',
              color: t.type === 'error' ? '#991B1B' : t.type === 'success' ? '#166534' : '#1E3A8A',
              background: t.type === 'error' ? '#FEF2F2' : t.type === 'success' ? '#F0FDF4' : '#EFF6FF',
              border: `1px solid ${t.type === 'error' ? '#FECACA' : t.type === 'success' ? '#BBF7D0' : '#BFDBFE'}` }}>
            {t.text}
          </div>
        ))}
      </div>

      {/* AI Chatbot */}
      {showAI && <Chatbot onClose={() => setShowAI(false)} />}
    </div>
  );
};
