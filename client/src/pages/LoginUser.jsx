/**
 * LoginUser.jsx — Fixed
 * 
 * FIX 1: was calling login(res.data) — AuthContext exports loginCitizen, not login.
 *         That undefined call was silently crashing → "OTP verification failed".
 * 
 * FIX 2: After OTP verify succeeds, if server returns role=district/state/central
 *         that means an admin's phone was used. Block them and redirect to Admin Login.
 */
import { useState, useContext, useEffect } from 'react';
import API from '../api/api.js';
import { AuthContext } from '../context/AuthContext.jsx';
import RegisterForm from './RegisterForm.jsx';
import Logo from '../components/Logo.jsx';
import './LoginUser.css';

export default function LoginUser({ onBack, onAdmin }) {
  const { loginCitizen, loginAdmin, switchToAdmin: ctxSwitchToAdmin } = useContext(AuthContext);
  const switchToAdmin = onAdmin || ctxSwitchToAdmin; // FIX: loginCitizen not login

  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [devOtp, setDevOtp] = useState('');  // show OTP in dev mode without alert()
  const [twilioError, setTwilioError] = useState(''); // show fallback warning
  const [otpMode, setOtpMode] = useState('dev'); // 'dev' | 'twilio'
  const [resendTimer, setResendTimer] = useState(0);

  useEffect(() => {
    // Fetch initial mode from server
    API.get('/api/auth/otp/mode').then(res => setOtpMode(res.data.mode)).catch(() => {});
  }, []);

  useEffect(() => {
    let t;
    if (resendTimer > 0) t = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  const toggleOtpMode = async () => {
    const next = otpMode === 'dev' ? 'twilio' : 'dev';
    try {
      await API.post('/api/auth/otp/mode', { mode: next });
      setOtpMode(next);
      setError('');
    } catch (e) {
      setError('Failed to switch OTP mode');
    }
  };

  const sendOTP = async () => {
    setError('');
    setDevOtp('');
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError('Enter a valid 10-digit mobile number');
      return;
    }
    setLoading(true);
    try {
      const res = await API.post('/api/auth/otp/send', { phone });
      // If server returns is_fallback: true (Twilio failed), show warning + OTP
      if (res.data.is_fallback) {
        setTwilioError(res.data.error || 'Trial account restricted');
        setDevOtp(res.data.otp);
      } else if (res.data.otp) {
        // Dev mode
        setDevOtp(res.data.otp);
      }
      setStep('otp');
      setResendTimer(30); // 30s cooldown
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const verifyOTP = async () => {
    setError('');
    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the 6-digit OTP');
      return;
    }
    setLoading(true);
    try {
      const res = await API.post('/api/auth/otp/verify', { phone, otp });
      const data = res.data;

      // FIX 2: Block admin accounts from using citizen login
      // If role is district/state/central, this is an admin — redirect them
      const adminRoles = ['district', 'state', 'central'];
      if (data.role && adminRoles.includes(data.role) && !data.needsRegister) {
        setError('This phone is registered as a Government Official. Please use Admin Login.');
        setStep('phone');
        setOtp('');
        return;
      }

      if (data.phoneVerified && !data.user && !data.token) {
        // New user — go to registration
        setStep('register');
      } else {
        // Existing citizen — login
        // FIX 1: was login(data) — function is loginCitizen(userData, jwt)
        loginCitizen(data.user || data, data.token);
      }
    } catch (e) {
      setError(e.response?.data?.error || 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSuccess = (data) => {
    // Called by RegisterForm after successful registration
    loginCitizen(data.user || data, data.token);
  };

  const handleFastLogin = async (role) => {
    setError('');
    setLoading(true);
    try {
      const res = await API.post('/api/auth/fast-login', { role });
      if (role === 'citizen') {
        loginCitizen(res.data.user || res.data, res.data.token);
      } else {
        loginAdmin(res.data.admin || res.data, res.data.token);
      }
    } catch (e) {
      setError(e.response?.data?.error || `Fast login failed for ${role}`);
    } finally {
      setLoading(false);
    }
  };

  if (step === 'register') {
    return <RegisterForm phone={phone} onSuccess={handleRegisterSuccess} />;
  }

  const fastRoles = [
    { role: 'citizen', label: 'Citizen', icon: '👤' },
    { role: 'district', label: 'District Admin', icon: '🏢' },
    { role: 'state', label: 'State Admin', icon: '🏛️' },
    { role: 'central', label: 'Central Admin', icon: '👑' },
  ];

  return (
    <div className="cz-page">
      <aside className="cz-brand">
        <div className="cz-brand-top">
          <div className="cz-brand-logo"><Logo size={30} color="#fff" /></div>
          <div>
            <div className="cz-brand-name">NagarVaani</div>
            <div className="cz-brand-tag">People&apos;s Voice, Get Heard</div>
          </div>
        </div>

        <div>
          <h1 className="cz-hero">Your schemes, your complaints, one place.</h1>
          <p className="cz-hero-sub">Sign in with your mobile number to track government schemes, milestones and the status of every grievance you raise.</p>
          <ul className="cz-points">
            <li><span>📋</span> Find and apply for schemes you are eligible for</li>
            <li><span>📍</span> Track complaints with live status updates</li>
            <li><span>🗂️</span> Keep your documents safe in a secure locker</li>
            <li><span>💬</span> Already on WhatsApp? Your profile is ready</li>
          </ul>
        </div>

        <div className="cz-brand-foot">Government of India · Secure Portal · Data Protected</div>
        <div className="cz-tricolor" />
      </aside>

      <main className="cz-panel">
        {onBack && <button type="button" className="cz-back" onClick={onBack}>← Back to Home</button>}

        <div className="cz-wrap">
          <div className="cz-steps">
            <span className={`cz-step ${step === 'phone' ? 'on' : 'done'}`}>1 · Mobile number</span>
            <span className="cz-step-line" />
            <span className={`cz-step ${step === 'otp' ? 'on' : ''}`}>2 · Verify OTP</span>
          </div>

          <h2 className="cz-title">{step === 'phone' ? 'Citizen sign in' : 'Enter the OTP'}</h2>
          <p className="cz-sub">
            {step === 'phone'
              ? 'We will send a one-time password to your mobile number.'
              : <>We sent a 6-digit code to <strong>+91 {phone}</strong>.</>}
          </p>

          {error && (
            <div className="cz-error">
              <span>⚠️</span>
              <span>
                {error}
                {error.includes('Government Official') && (
                  <button type="button" className="cz-link" onClick={switchToAdmin}>Go to Admin Login →</button>
                )}
              </span>
            </div>
          )}

          {step === 'phone' && (
            <>
              <label className="cz-label" htmlFor="cz-phone">Mobile number</label>
              <div className="cz-phone">
                <span className="cz-prefix">🇮🇳 +91</span>
                <input
                  id="cz-phone"
                  className="cz-input"
                  type="tel"
                  inputMode="numeric"
                  placeholder="9876543210"
                  value={phone}
                  onChange={e => { setPhone(e.target.value.replace(/\D/g, '')); setError(''); }}
                  onKeyDown={e => e.key === 'Enter' && sendOTP()}
                  maxLength={10}
                  autoFocus
                />
              </div>
              <button type="button" className="cz-submit" onClick={sendOTP} disabled={loading}>
                {loading ? 'Sending OTP…' : 'Send OTP →'}
              </button>
            </>
          )}

          {step === 'otp' && (
            <>
              {devOtp && (
                <div className={`cz-dev ${twilioError ? 'warn' : ''}`}>
                  {twilioError && (
                    <div className="cz-dev-head">
                      ⚠️ Twilio restricted: {twilioError.includes('unverified') ? 'unverified number' : 'provider lag'}
                    </div>
                  )}
                  <div className="cz-dev-row">
                    <span>{twilioError ? 'Fallback code' : 'Dev OTP'}: <strong>{devOtp}</strong></span>
                    <button type="button" onClick={() => { setOtp(devOtp); setDevOtp(''); }}>Fill</button>
                  </div>
                </div>
              )}

              <label className="cz-label" htmlFor="cz-otp">One-time password</label>
              <input
                id="cz-otp"
                className="cz-input cz-otp"
                type="text"
                inputMode="numeric"
                placeholder="• • • • • •"
                value={otp}
                onChange={e => { setOtp(e.target.value.replace(/\D/g, '')); setError(''); }}
                onKeyDown={e => e.key === 'Enter' && verifyOTP()}
                maxLength={6}
                autoFocus
              />
              <button type="button" className="cz-submit" onClick={verifyOTP} disabled={loading}>
                {loading ? 'Verifying…' : 'Verify & Sign in →'}
              </button>

              <div className="cz-row">
                <button type="button" className="cz-link"
                  onClick={() => { setStep('phone'); setOtp(''); setError(''); setDevOtp(''); setTwilioError(''); }}>
                  ← Change number
                </button>
                {resendTimer > 0
                  ? <span className="cz-muted">Resend in {resendTimer}s</span>
                  : <button type="button" className="cz-link" onClick={sendOTP}>Resend OTP</button>}
              </div>
            </>
          )}

          <div className="cz-mode">
            <div>
              <div className="cz-mode-title">OTP service: {otpMode === 'twilio' ? 'Live SMS (Twilio)' : 'Local dev'}</div>
              <div className="cz-muted">{otpMode === 'twilio' ? 'Real SMS delivery is active' : 'A virtual OTP is shown for testing'}</div>
            </div>
            <button type="button" className={`cz-switch ${otpMode === 'twilio' ? 'on' : ''}`} onClick={toggleOtpMode}
              aria-label="Toggle OTP service mode"><span /></button>
          </div>

          <div className="cz-dev-access">
            <div className="cz-dev-access-title">⚡ Fast access (dev mode)</div>
            <div className="cz-dev-grid">
              {fastRoles.map(r => (
                <button key={r.role} type="button" disabled={loading} onClick={() => handleFastLogin(r.role)}>
                  <span>{r.icon}</span> {r.label}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="cz-officer" onClick={switchToAdmin}>
            Government officer? Open the CM Dashboard →
          </button>
        </div>
      </main>
    </div>
  );
}
