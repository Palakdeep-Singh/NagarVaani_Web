/**
 * LoginUser.jsx — citizen sign in with MOBILE NUMBER + PASSWORD.
 *
 * Views
 *   login     mobile + password            → POST /api/auth/login
 *   register  mobile → OTP → profile form  → POST /api/auth/otp/send, /otp/verify, /register
 *   reset     mobile → OTP + new password  → POST /api/auth/otp/send, /password/reset
 *             (also how existing citizens who have no password yet set their first one)
 *
 * OTP is only used to prove ownership of a number (register / reset); it no longer logs anyone in.
 */
import { useState, useContext, useEffect } from 'react';
import API from '../api/api.js';
import { AuthContext } from '../context/AuthContext.jsx';
import RegisterForm from './RegisterForm.jsx';
import Logo from '../components/Logo.jsx';
import './LoginUser.css';

const IS_DEV = !import.meta.env.PROD;

const pwProblem = (pw) => {
  if (!pw || pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain a letter and a number.';
  return null;
};

export default function LoginUser({ onBack, onAdmin }) {
  const { loginCitizen, loginAdmin, switchToAdmin: ctxSwitchToAdmin } = useContext(AuthContext);
  const switchToAdmin = onAdmin || ctxSwitchToAdmin;

  const [view, setView] = useState('login');          // 'login' | 'register' | 'reset'
  const [step, setStep] = useState('phone');          // 'phone' | 'otp' | 'register-form'
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [otp, setOtp] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [registerToken, setRegisterToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [twilioError, setTwilioError] = useState('');
  const [otpMode, setOtpMode] = useState('dev');
  const [resendTimer, setResendTimer] = useState(0);
  const [needOtp, setNeedOtp] = useState(true);       // server: is SMS verification required to register?
  const [resetMethod, setResetMethod] = useState('identity'); // 'identity' (Aadhaar + DOB) | 'otp'
  const [aadhaar, setAadhaar] = useState('');
  const [dob, setDob] = useState('');

  useEffect(() => {
    API.get('/api/auth/otp/mode').then(res => setOtpMode(res.data.mode)).catch(() => {});
    API.get('/api/auth/config').then(res => setNeedOtp(res.data.otpRequired !== false)).catch(() => {});
  }, []);

  useEffect(() => {
    let t;
    if (resendTimer > 0) t = setTimeout(() => setResendTimer(resendTimer - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  const showError = (e, fallback) => {
    setError(e?.response?.data?.error || fallback);
    setErrorCode(e?.response?.data?.code || '');
  };
  const clearError = () => { setError(''); setErrorCode(''); };

  const goView = (v, keepPhone = true) => {
    setView(v); setStep('phone'); clearError();
    setPassword(''); setOtp(''); setNewPw(''); setConfirmPw('');
    setDevOtp(''); setTwilioError(''); setResendTimer(0);
    setAadhaar(''); setDob(''); setResetMethod('identity');
    if (!keepPhone) setPhone('');
  };

  const toggleOtpMode = async () => {
    const next = otpMode === 'dev' ? 'twilio' : 'dev';
    try {
      await API.post('/api/auth/otp/mode', { mode: next });
      setOtpMode(next);
      clearError();
    } catch (e) {
      showError(e, 'Failed to switch OTP mode');
    }
  };

  // ── Sign in with password ───────────────────────────────────────────────────
  const signIn = async () => {
    clearError();
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit mobile number');
    if (!password) return setError('Enter your password');
    setLoading(true);
    try {
      const res = await API.post('/api/auth/login', { phone, password });
      loginCitizen(res.data.user || res.data, res.data.token);
    } catch (e) {
      showError(e, 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  // ── OTP (register / reset) ──────────────────────────────────────────────────
  const sendOTP = async () => {
    clearError(); setDevOtp(''); setTwilioError('');
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit mobile number');
    setLoading(true);
    try {
      const res = await API.post('/api/auth/otp/send', { phone });
      if (res.data.is_fallback) {
        setTwilioError(String(res.data.error || 'Trial account restricted'));
        setDevOtp(String(res.data.otp || ''));
      } else if (res.data.otp) {
        setDevOtp(String(res.data.otp));
      }
      setStep('otp');
      setResendTimer(30);
    } catch (e) {
      showError(e, 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  // Register: verify the OTP, then show the profile form
  const verifyForRegister = async () => {
    clearError();
    if (!/^\d{6}$/.test(otp)) return setError('Enter the 6-digit OTP');
    setLoading(true);
    try {
      const res = await API.post('/api/auth/otp/verify', { phone, otp });
      if (res.data.needsRegister) {
        setRegisterToken(res.data.registerToken);
        setStep('register-form');
      } else {
        setError('Could not start registration. Please try again.');
      }
    } catch (e) {
      showError(e, 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  // Reset / first-time password: OTP + new password → signed in
  const submitReset = async () => {
    clearError();
    if (!/^\d{6}$/.test(otp)) return setError('Enter the 6-digit OTP');
    const problem = pwProblem(newPw);
    if (problem) return setError(problem);
    if (newPw !== confirmPw) return setError('Passwords do not match');
    setLoading(true);
    try {
      const res = await API.post('/api/auth/password/reset', { phone, otp, password: newPw });
      loginCitizen(res.data.user || res.data, res.data.token);
    } catch (e) {
      showError(e, 'Could not set password');
    } finally {
      setLoading(false);
    }
  };

  // Register without SMS (server has REQUIRE_PHONE_OTP=false)
  const startRegister = async () => {
    clearError();
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit mobile number');
    setLoading(true);
    try {
      const res = await API.post('/api/auth/register/start', { phone });
      setRegisterToken(res.data.registerToken);
      setStep('register-form');
    } catch (e) {
      showError(e, 'Could not start registration');
    } finally {
      setLoading(false);
    }
  };

  // Set / reset password with Aadhaar + date of birth (no SMS)
  const submitIdentityReset = async () => {
    clearError();
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit mobile number');
    if (!/^\d{12}$/.test(aadhaar)) return setError('Enter your 12-digit Aadhaar number');
    if (!dob) return setError('Enter your date of birth');
    const problem = pwProblem(newPw);
    if (problem) return setError(problem);
    if (newPw !== confirmPw) return setError('Passwords do not match');
    setLoading(true);
    try {
      const res = await API.post('/api/auth/password/reset-identity', {
        phone, aadhaar_number: aadhaar, date_of_birth: dob, password: newPw,
      });
      loginCitizen(res.data.user || res.data, res.data.token);
    } catch (e) {
      showError(e, 'Could not reset password');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSuccess = (data) => loginCitizen(data.user || data, data.token);

  const handleFastLogin = async (role) => {
    clearError();
    setLoading(true);
    try {
      const res = await API.post('/api/auth/fast-login', { role });
      if (role === 'citizen') loginCitizen(res.data.user || res.data, res.data.token);
      else loginAdmin(res.data.admin || res.data, res.data.token);
    } catch (e) {
      showError(e, `Fast login failed for ${role}`);
    } finally {
      setLoading(false);
    }
  };

  if (step === 'register-form') {
    return <RegisterForm phone={phone} registerToken={registerToken} onSuccess={handleRegisterSuccess} />;
  }

  const fastRoles = [
    { role: 'citizen', label: 'Citizen', icon: '👤' },
    { role: 'district', label: 'District Admin', icon: '🏢' },
    { role: 'state', label: 'State Admin', icon: '🏛️' },
    { role: 'central', label: 'Central Admin', icon: '👑' },
  ];

  const titles = {
    login: ['Citizen sign in', 'Sign in with your mobile number and password.'],
    register: ['Create your account', step === 'phone' ? (needOtp ? 'We will verify your mobile number with a one-time password.' : 'Enter your mobile number to start.') : null],
    reset: ['Set or reset password', resetMethod === 'identity' ? 'Confirm your identity with your Aadhaar number and date of birth, then choose a new password.' : (step === 'phone' ? 'Verify your mobile number with an OTP, then choose a new password.' : null)],
  };
  const [title, sub] = titles[view];
  const showSteps = (view === 'register' && needOtp) || (view === 'reset' && resetMethod === 'otp');

  const OtpBlock = (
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
        onChange={e => { setOtp(e.target.value.replace(/\D/g, '')); clearError(); }}
        maxLength={6}
        autoFocus
      />
    </>
  );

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
          <p className="cz-hero-sub">Sign in with your mobile number and password to track government schemes, milestones and the status of every grievance you raise.</p>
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
          {showSteps && (
            <div className="cz-steps">
              <span className={`cz-step ${step === 'phone' ? 'on' : 'done'}`}>1 · Mobile number</span>
              <span className="cz-step-line" />
              <span className={`cz-step ${step === 'otp' ? 'on' : ''}`}>2 · {view === 'reset' ? 'OTP & new password' : 'Verify OTP'}</span>
            </div>
          )}

          <h2 className="cz-title">{title}</h2>
          {step === 'otp'
            ? <p className="cz-sub">We sent a 6-digit code to <strong>+91 {phone}</strong>.</p>
            : <p className="cz-sub">{sub}</p>}

          {error && (
            <div className="cz-error">
              <span>⚠️</span>
              <span>
                {error}
                {errorCode === 'no_password' && (
                  <button type="button" className="cz-link" onClick={() => goView('reset')}>Set a password →</button>
                )}
                {errorCode === 'already_registered' && (
                  <button type="button" className="cz-link" onClick={() => goView('login')}>Sign in →</button>
                )}
                {errorCode === 'not_registered' && (
                  <button type="button" className="cz-link" onClick={() => goView('register')}>Register →</button>
                )}
                {errorCode === 'sms_failed' && view === 'reset' && (
                  <button type="button" className="cz-link" onClick={() => { setResetMethod('identity'); setStep('phone'); clearError(); }}>Use Aadhaar instead →</button>
                )}
                {error.includes('Government Official') && (
                  <button type="button" className="cz-link" onClick={switchToAdmin}>Go to Admin Login →</button>
                )}
              </span>
            </div>
          )}

          {/* ───────────── LOGIN ───────────── */}
          {view === 'login' && (
            <form onSubmit={e => { e.preventDefault(); signIn(); }}>
              <label className="cz-label" htmlFor="cz-phone">Mobile number</label>
              <div className="cz-phone">
                <span className="cz-prefix">🇮🇳 +91</span>
                <input
                  id="cz-phone" className="cz-input" type="tel" inputMode="numeric" autoComplete="username"
                  placeholder="9876543210" value={phone} maxLength={10} autoFocus
                  onChange={e => { setPhone(e.target.value.replace(/\D/g, '')); clearError(); }}
                />
              </div>

              <label className="cz-label" htmlFor="cz-password">Password</label>
              <div className="cz-pw">
                <input
                  id="cz-password" className="cz-input" type={showPw ? 'text' : 'password'} autoComplete="current-password"
                  placeholder="Enter your password" value={password}
                  onChange={e => { setPassword(e.target.value); clearError(); }}
                />
                <button type="button" className="cz-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? '🙈' : '👁️'}
                </button>
              </div>

              <button type="submit" className="cz-submit" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign in →'}
              </button>

              <div className="cz-row">
                <button type="button" className="cz-link" onClick={() => goView('reset')}>Forgot password / first time?</button>
                <button type="button" className="cz-link" onClick={() => goView('register', false)}>New citizen? Register</button>
              </div>
            </form>
          )}

          {/* ───────────── REGISTER ───────────── */}
          {view === 'register' && step === 'phone' && (
            <>
              <label className="cz-label" htmlFor="cz-phone">Mobile number</label>
              <div className="cz-phone">
                <span className="cz-prefix">🇮🇳 +91</span>
                <input
                  id="cz-phone" className="cz-input" type="tel" inputMode="numeric" placeholder="9876543210"
                  value={phone} maxLength={10} autoFocus
                  onChange={e => { setPhone(e.target.value.replace(/\D/g, '')); clearError(); }}
                  onKeyDown={e => e.key === 'Enter' && (needOtp ? sendOTP() : startRegister())}
                />
              </div>
              <button type="button" className="cz-submit" onClick={needOtp ? sendOTP : startRegister} disabled={loading}>
                {needOtp ? (loading ? 'Sending OTP…' : 'Send OTP →') : (loading ? 'Please wait…' : 'Continue →')}
              </button>
              <div className="cz-row"><button type="button" className="cz-link" onClick={() => goView('login')}>← I already have an account</button></div>
            </>
          )}

          {view === 'register' && step === 'otp' && (
            <>
              {OtpBlock}
              <button type="button" className="cz-submit" onClick={verifyForRegister} disabled={loading}>
                {loading ? 'Verifying…' : 'Verify & continue →'}
              </button>
              <div className="cz-row">
                <button type="button" className="cz-link" onClick={() => { setStep('phone'); setOtp(''); clearError(); setDevOtp(''); }}>← Change number</button>
                {resendTimer > 0
                  ? <span className="cz-muted">Resend in {resendTimer}s</span>
                  : <button type="button" className="cz-link" onClick={sendOTP}>Resend OTP</button>}
              </div>
            </>
          )}

          {/* ───────────── RESET / SET PASSWORD ───────────── */}
          {view === 'reset' && resetMethod === 'identity' && (
            <>
              <label className="cz-label" htmlFor="cz-phone">Mobile number</label>
              <div className="cz-phone">
                <span className="cz-prefix">🇮🇳 +91</span>
                <input
                  id="cz-phone" className="cz-input" type="tel" inputMode="numeric" placeholder="9876543210"
                  value={phone} maxLength={10} autoFocus
                  onChange={e => { setPhone(e.target.value.replace(/\D/g, '')); clearError(); }}
                />
              </div>
              <label className="cz-label" htmlFor="cz-aadhaar">Aadhaar number</label>
              <input id="cz-aadhaar" className="cz-input" type="text" inputMode="numeric" placeholder="12-digit Aadhaar"
                value={aadhaar} maxLength={12} style={{ marginBottom: 16 }}
                onChange={e => { setAadhaar(e.target.value.replace(/\D/g, '')); clearError(); }} />
              <label className="cz-label" htmlFor="cz-dob">Date of birth</label>
              <input id="cz-dob" className="cz-input" type="date" value={dob} style={{ marginBottom: 16 }}
                onChange={e => { setDob(e.target.value); clearError(); }} />
              <label className="cz-label" htmlFor="cz-newpw">New password</label>
              <input id="cz-newpw" className="cz-input" type={showPw ? 'text' : 'password'} autoComplete="new-password"
                placeholder="At least 8 characters, letters + numbers" value={newPw} style={{ marginBottom: 12 }}
                onChange={e => { setNewPw(e.target.value); clearError(); }} />
              <label className="cz-label" htmlFor="cz-confirmpw">Confirm new password</label>
              <div className="cz-pw">
                <input id="cz-confirmpw" className="cz-input" type={showPw ? 'text' : 'password'} autoComplete="new-password"
                  placeholder="Re-enter password" value={confirmPw}
                  onChange={e => { setConfirmPw(e.target.value); clearError(); }}
                  onKeyDown={e => e.key === 'Enter' && submitIdentityReset()} />
                <button type="button" className="cz-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? '🙈' : '👁️'}
                </button>
              </div>
              <button type="button" className="cz-submit" onClick={submitIdentityReset} disabled={loading}>
                {loading ? 'Verifying…' : 'Save password & sign in →'}
              </button>
              <div className="cz-row">
                <button type="button" className="cz-link" onClick={() => goView('login')}>← Back to sign in</button>
                {needOtp && <button type="button" className="cz-link" onClick={() => { setResetMethod('otp'); clearError(); }}>Use SMS OTP instead</button>}
              </div>
            </>
          )}

          {view === 'reset' && resetMethod === 'otp' && step === 'phone' && (
            <>
              <label className="cz-label" htmlFor="cz-phone">Mobile number</label>
              <div className="cz-phone">
                <span className="cz-prefix">🇮🇳 +91</span>
                <input
                  id="cz-phone" className="cz-input" type="tel" inputMode="numeric" placeholder="9876543210"
                  value={phone} maxLength={10} autoFocus
                  onChange={e => { setPhone(e.target.value.replace(/\D/g, '')); clearError(); }}
                  onKeyDown={e => e.key === 'Enter' && sendOTP()}
                />
              </div>
              <button type="button" className="cz-submit" onClick={sendOTP} disabled={loading}>
                {loading ? 'Sending OTP…' : 'Send OTP →'}
              </button>
              <div className="cz-row">
                <button type="button" className="cz-link" onClick={() => goView('login')}>← Back to sign in</button>
                <button type="button" className="cz-link" onClick={() => { setResetMethod('identity'); clearError(); }}>Use Aadhaar instead</button>
              </div>
            </>
          )}

          {view === 'reset' && resetMethod === 'otp' && step === 'otp' && (
            <>
              {OtpBlock}
              <label className="cz-label" htmlFor="cz-newpw" style={{ marginTop: 14 }}>New password</label>
              <input
                id="cz-newpw" className="cz-input" type={showPw ? 'text' : 'password'} autoComplete="new-password"
                placeholder="At least 8 characters, letters + numbers" value={newPw} style={{ marginBottom: 12 }}
                onChange={e => { setNewPw(e.target.value); clearError(); }}
              />
              <label className="cz-label" htmlFor="cz-confirmpw">Confirm new password</label>
              <div className="cz-pw">
                <input
                  id="cz-confirmpw" className="cz-input" type={showPw ? 'text' : 'password'} autoComplete="new-password"
                  placeholder="Re-enter password" value={confirmPw}
                  onChange={e => { setConfirmPw(e.target.value); clearError(); }}
                  onKeyDown={e => e.key === 'Enter' && submitReset()}
                />
                <button type="button" className="cz-eye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? '🙈' : '👁️'}
                </button>
              </div>
              <button type="button" className="cz-submit" onClick={submitReset} disabled={loading}>
                {loading ? 'Saving…' : 'Save password & sign in →'}
              </button>
              <div className="cz-row">
                <button type="button" className="cz-link" onClick={() => { setStep('phone'); setOtp(''); clearError(); setDevOtp(''); }}>← Change number</button>
                {resendTimer > 0
                  ? <span className="cz-muted">Resend in {resendTimer}s</span>
                  : <button type="button" className="cz-link" onClick={sendOTP}>Resend OTP</button>}
              </div>
            </>
          )}

          {IS_DEV && (
            <>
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
            </>
          )}

          <button type="button" className="cz-officer" onClick={switchToAdmin}>
            Government officer? Open the CM Dashboard →
          </button>
        </div>
      </main>
    </div>
  );
}
