import React, { useState, useEffect } from 'react';
import { useStore } from '../context/Store';
import { ShieldCheck, Lock, User, Eye, EyeOff, AlertCircle, Zap, ArrowLeft, Crown, Landmark, Briefcase, Users, CheckCircle2, Radio, BarChart3 } from 'lucide-react';

export const Login: React.FC<{ setPortalChoice?: (v: string | null) => void; onBack?: () => void }> = ({ setPortalChoice, onBack }) => {
  const { loginUser, loginWithServer } = useStore();
  const [username, setUsername]   = useState('');
  const [password, setPassword]   = useState('');
  const [showPwd, setShowPwd]     = useState(false);
  const [error, setError]         = useState('');
  const [loading, setLoading]     = useState(false);
  const [fastAuthLoading, setFastAuthLoading] = useState<string | null>(null);
  const [autoLoginMsg, setAutoLoginMsg] = useState('');

  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

  // Handle auto-login from NagarVaani portal fast-auth
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isAutoLogin = params.get('autologin') === 'true';
    const role = params.get('role');

    if (isAutoLogin) {
      // Try to read stored quick-auth credentials
      const stored = localStorage.getItem('cm_quick_auth');
      if (stored) {
        try {
          const auth = JSON.parse(stored);
          // Only use if fresh (within 30 seconds)
          if (Date.now() - auth.timestamp < 30000) {
            setAutoLoginMsg(`⚡ Fast auth from NagarVaani Portal — logging in as ${role || 'CM'}…`);
            setTimeout(() => {
              loginUser(auth.username, auth.password);
              localStorage.removeItem('cm_quick_auth');
            }, 600);
            return;
          }
        } catch {}
      }
      // Fallback based on role param
      const roleMap: Record<string, { u: string; p: string }> = {
        cm:    { u: 'cm',          p: 'cm123'    },
        dm:    { u: 'newdelhidm',  p: 'dm123'    },
        nodal: { u: 'healthhead',  p: 'dept123'  },
      };
      const cred = role ? roleMap[role] : roleMap['cm'];
      if (cred) {
        setAutoLoginMsg(`⚡ Fast auth from NagarVaani Portal — logging in…`);
        setTimeout(() => loginUser(cred.u, cred.p), 600);
      }
    }
  }, [loginUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) { setError('Please enter your credentials.'); return; }
    setLoading(true);
    await new Promise(r => setTimeout(r, 700));
    const success = await loginWithServer(username.trim(), password);
    setLoading(false);
    if (!success) setError('Invalid credentials. Contact your System Administrator (NIC Help Desk: 1800-111-555).');
  };

  const handleFastLogin = async (u: string, p: string, label: string) => {
    setFastAuthLoading(label);
    setError('');
    await new Promise(r => setTimeout(r, 450));
    loginUser(u, p);
    setFastAuthLoading(null);
  };

  const fastRoles = [
    { label: 'CM Office',     sub: 'State command',   Icon: Crown,     u: 'cm',         p: 'cm123' },
    { label: 'DM Office',     sub: 'District level',  Icon: Landmark,  u: 'newdelhidm', p: 'dm123' },
    { label: 'Nodal Officer', sub: 'Department',      Icon: Briefcase, u: 'healthhead', p: 'dept123' },
  ];

  return (
    <div className="lg-page">
      <aside className="lg-brand">
        <div className="lg-brand-top">
          <div className="lg-brand-logo"><ShieldCheck size={26} color="#fff" /></div>
          <div>
            <div className="lg-brand-name">NagarVaani</div>
            <div className="lg-brand-tag">Government of NCT of Delhi</div>
          </div>
        </div>

        <div className="lg-brand-mid">
          <h1 className="lg-hero">One command centre for every citizen grievance.</h1>
          <p className="lg-hero-sub">Track complaints, departments, projects and funds live, from the Chief Minister&apos;s office down to the ward officer.</p>
          <ul className="lg-points">
            <li><Radio size={16} /> Live grievance monitoring &amp; SLA alerts</li>
            <li><BarChart3 size={16} /> District rankings and department analytics</li>
            <li><Users size={16} /> Direct messaging and video between offices</li>
            <li><CheckCircle2 size={16} /> Audited, role-based access</li>
          </ul>
        </div>

        <div className="lg-brand-foot">Powered by NIC · IT Act 2000 · RTI Act 2005 · {today}</div>
        <div className="lg-tricolor" />
      </aside>

      <main className="lg-panel">
        {onBack && (
          <button type="button" className="lg-back" onClick={onBack}><ArrowLeft size={15} /> Back to Home</button>
        )}

        <div className="lg-form-wrap">
          <div className="lg-badge"><Lock size={12} /> Restricted · authorised personnel only</div>
          <h2 className="lg-title">Sign in to your portal</h2>
          <p className="lg-sub">Use your official credentials, or pick your office below.</p>

          {autoLoginMsg && (
            <div className="lg-info"><Zap size={14} /> {autoLoginMsg}</div>
          )}

          <div className="lg-roles">
            {fastRoles.map(r => (
              <button
                key={r.u}
                type="button"
                className={`lg-role ${fastAuthLoading === r.label ? 'is-loading' : ''}`}
                disabled={fastAuthLoading !== null}
                onClick={() => handleFastLogin(r.u, r.p, r.label)}
              >
                <span className="lg-role-ic"><r.Icon size={18} /></span>
                <span className="lg-role-name">{fastAuthLoading === r.label ? 'Signing in…' : r.label}</span>
                <span className="lg-role-sub">{r.sub}</span>
              </button>
            ))}
          </div>

          <div className="lg-divider"><span>or sign in with credentials</span></div>

          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="lg-error"><AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} /><span>{error}</span></div>
            )}

            <label className="lg-label" htmlFor="login-username">Username / Employee ID</label>
            <div className="lg-input-wrap">
              <User size={16} className="lg-input-ic" />
              <input id="login-username" type="text" className="lg-input" value={username}
                onChange={e => setUsername(e.target.value)} placeholder="Username or official email" autoComplete="username" />
            </div>

            <label className="lg-label" htmlFor="login-password">Password</label>
            <div className="lg-input-wrap">
              <Lock size={16} className="lg-input-ic" />
              <input id="login-password" type={showPwd ? 'text' : 'password'} className="lg-input" style={{ paddingRight: 42 }}
                value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter password" autoComplete="current-password" />
              <button type="button" className="lg-eye" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? 'Hide password' : 'Show password'}>
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <button type="submit" disabled={loading} className="lg-submit">
              {loading ? 'Authenticating…' : 'Sign In'}
            </button>
          </form>

          <div className="lg-demo">
            <span>Demo:</span>
            {[{ u: 'cm', p: 'cm123' }, { u: 'newdelhidm', p: 'dm123' }, { u: 'healthhead', p: 'dept123' }].map(c => (
              <button key={c.u} type="button" onClick={() => { setUsername(c.u); setPassword(c.p); }}>{c.u} / {c.p}</button>
            ))}
          </div>

          <button type="button" className="lg-citizen" onClick={() => setPortalChoice && setPortalChoice('citizen')}>
            Are you a citizen? Go to the Citizen Portal →
          </button>
        </div>
      </main>
    </div>
  );
};
