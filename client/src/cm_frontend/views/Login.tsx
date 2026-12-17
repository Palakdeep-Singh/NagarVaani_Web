import React, { useState } from 'react';
import { useStore } from '../context/Store';
import { ShieldCheck, Lock, User, Eye, EyeOff, AlertCircle, ArrowLeft, Users, CheckCircle2, Radio, BarChart3 } from 'lucide-react';

export const Login: React.FC<{ setPortalChoice?: (v: string | null) => void; onBack?: () => void }> = ({ setPortalChoice, onBack }) => {
  const { loginWithServer } = useStore();
  const [username, setUsername]   = useState('');
  const [password, setPassword]   = useState('');
  const [showPwd, setShowPwd]     = useState(false);
  const [error, setError]         = useState('');
  const [loading, setLoading]     = useState(false);

  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) { setError('Please enter your credentials.'); return; }
    setLoading(true);
    await new Promise(r => setTimeout(r, 700));
    const success = await loginWithServer(username.trim(), password);
    setLoading(false);
    if (!success) setError('Invalid email or password. Contact your System Administrator if you need access.');
  };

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
          <p className="lg-sub">Use the official email and password issued to your office.</p>



          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="lg-error"><AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} /><span>{error}</span></div>
            )}

            <label className="lg-label" htmlFor="login-username">Official email</label>
            <div className="lg-input-wrap">
              <User size={16} className="lg-input-ic" />
              <input id="login-username" type="text" className="lg-input" value={username}
                onChange={e => setUsername(e.target.value)} placeholder="name@office.gov.in" autoComplete="username" type="email" inputMode="email" />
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

          <button type="button" className="lg-citizen" onClick={() => setPortalChoice && setPortalChoice('citizen')}>
            Are you a citizen? Go to the Citizen Portal →
          </button>
        </div>
      </main>
    </div>
  );
};
