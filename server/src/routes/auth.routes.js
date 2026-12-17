/**
 * auth.routes.js
 * Place: server/src/routes/auth.routes.js
 */
import express from 'express';
import {
  sendOTPService,
  verifyOTPService,
  adminLoginService,
  registerUserService,
  loginCitizenService,
  resetPasswordService,
  resetPasswordByIdentityService,
  registerStartService,
  otpRequired,
  getOTPMode,
  setOTPMode,
  fastLoginService,
} from '../services/auth.service.js';
import { protect } from '../middleware/auth.middleware.js';
import { supabase } from '../config/supabase.js';
import { decryptUserFields } from '../utils/crypto.js';

const router = express.Router();

// ── Fast Login (dev only bypass) ─────────────────────────────────────────────
router.post('/fast-login', async (req, res) => {
  // Dev-only bypass: it issues a session for any role, so it must never be reachable in production.
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_FAST_LOGIN !== 'true') {
    return res.status(403).json({ error: 'Fast login is disabled in production' });
  }
  try {
    const { role } = req.body;
    const result = await fastLoginService(role);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── Send OTP ──────────────────────────────────────────────────────────────────
router.post('/otp/send', async (req, res) => {
  try {
    const { phone } = req.body;
    if (!/^[6-9]\d{9}$/.test(phone))
      return res.status(400).json({ error: 'Invalid phone number' });
    const result = await sendOTPService(phone);
    const isProd = process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_OTP_IN_PRODUCTION !== 'true';

    // SMS provider failed (e.g. Twilio trial: unverified number). Never reveal the OTP in production.
    if (result && typeof result === 'object') {
      if (isProd) {
        return res.status(502).json({
          error: 'Could not send the SMS. If this is a Twilio trial account, the number must be verified in Twilio first.',
          code: 'sms_failed',
        });
      }
      return res.json({ success: true, is_fallback: true, error: String(result.error || ''), otp: String(result.otp) });
    }
    res.json({ success: true, ...(result && { otp: String(result) }) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, code: err.code });
  }
});

// ── Verify OTP ────────────────────────────────────────────────────────────────
router.post('/otp/verify', async (req, res) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) return res.status(400).json({ error: 'Phone and OTP required' });
    const result = await verifyOTPService(phone, otp);
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// ── Citizen login: mobile number + password ─────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { phone, password } = req.body;
    res.json(await loginCitizenService(phone, password));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// ── What the login page should offer ────────────────────────────────────────
router.get('/config', (req, res) => res.json({ otpRequired: otpRequired() }));

// ── Register without SMS (only when REQUIRE_PHONE_OTP=false) ────────────────
router.post('/register/start', async (req, res) => {
  try {
    res.json(await registerStartService(req.body.phone));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// ── Set / reset password with Aadhaar + date of birth (no SMS) ──────────────
router.post('/password/reset-identity', async (req, res) => {
  try {
    const { phone, aadhaar_number, date_of_birth, password } = req.body;
    res.json(await resetPasswordByIdentityService(phone, aadhaar_number, date_of_birth, password));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// ── Set / reset password, proved with an OTP (also logs the citizen in) ─────
router.post('/password/reset', async (req, res) => {
  try {
    const { phone, otp, password } = req.body;
    res.json(await resetPasswordService(phone, otp, password));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// ── Register ──────────────────────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  try {
    const { phone, registerToken, ...data } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone required' });
    const result = await registerUserService(phone, data, registerToken);
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// ── Admin Login ───────────────────────────────────────────────────────────────
router.post('/admin', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: 'Email and password required' });
    const result = await adminLoginService(email, password);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ── Me — validate token + return profile ──────────────────────────────────────
// Called on page load to restore session
router.get('/me', protect, async (req, res) => {
  try {
    if (req.user.userId) {
      // Citizen
      const { data, error } = await supabase
        .from('users').select('*').eq('id', req.user.userId).single();
      if (error || !data) return res.status(404).json({ error: 'User not found' });
      return res.json({ ...decryptUserFields(data), role: 'citizen' });
    }

    if (req.user.adminId) {
      // Admin — return full admin record
      const { data, error } = await supabase
        .from('admins')
        .select('id, name, email, role, state, district, designation, phone, is_active')
        .eq('id', req.user.adminId)
        .single();
      if (error || !data) return res.status(404).json({ error: 'Admin not found' });
      if (!data.is_active) return res.status(403).json({ error: 'Account deactivated' });
      return res.json({ ...data });
    }

    return res.status(401).json({ error: 'Invalid token payload' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Debug (dev only) ──────────────────────────────────────────────────────────
router.get('/debug', async (req, res) => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  let role = 'missing';
  try {
    role = key ? JSON.parse(Buffer.from(key.split('.')[1], 'base64').toString()).role : 'missing';
  } catch { }
  // Quick DB test
  const { error } = await supabase.from('otp_sessions').select('mobile').limit(1);
  res.json({
    status: error ? 'ERROR' : 'OK',
    supabase_url: url ? '✓' : '✗ MISSING',
    key_role: role,
    db_error: error?.message || null,
  });
});

// ── GET/SET OTP Mode (Demo) ──────────────────────────────────────────────────
router.get('/otp/mode', (req, res) => {
  res.json({ mode: getOTPMode() });
});

router.post('/otp/mode', (req, res) => {
  if (process.env.NODE_ENV === 'production') return res.status(403).json({ error: 'OTP mode is fixed in production' });
  const { mode } = req.body;
  if (!['dev', 'twilio'].includes(mode)) return res.status(400).json({ error: 'Invalid mode' });
  setOTPMode(mode);
  res.json({ success: true, mode });
});

export default router;