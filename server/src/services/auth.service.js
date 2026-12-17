/**
 * auth.service.js — Fixed
 *
 * FIX: verifyOTPService now checks if the phone belongs to an admin account.
 *      If yes → throws error with clear message instead of creating a citizen session.
 *      Admins must use email+password login, not OTP.
 *
 * Place: server/src/services/auth.service.js
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { supabase } from '../config/supabase.js';
import { encryptUserFields, decryptUserFields, blindIndex } from '../utils/crypto.js';

const JWT_SECRET = process.env.JWT_SECRET || 'nagarikconnect_dev_secret';
const JWT_EXPIRES = process.env.JWT_EXPIRES_IN || '7d';

// ── Service Mode Toggle ──
let otpServiceMode = process.env.OTP_SERVICE_MODE || 'dev';
export const getOTPMode = () => otpServiceMode;
export const setOTPMode = (mode) => { otpServiceMode = mode; };

import { sendSMS } from './twilio.service.js';

const signJWT = (payload) => jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES });

const fail = (message, status = 400, code) => Object.assign(new Error(message), { status, code });

// ── Passwords ────────────────────────────────────────────────────────────────
export const passwordProblem = (pw) => {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 72) return 'Password must be 72 characters or fewer.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain at least one letter and one number.';
  return null;
};
const hashPassword = (pw) => bcrypt.hash(pw, 10);

// Basic brute-force protection: 5 wrong passwords per mobile number → 15 minute lock
const attempts = new Map(); // phone -> { count, until }
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const checkLock = (phone) => {
  const a = attempts.get(phone);
  if (a?.until && a.until > Date.now()) {
    const mins = Math.ceil((a.until - Date.now()) / 60000);
    throw fail(`Too many failed attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}, or reset your password with an OTP.`, 429, 'locked');
  }
};
const recordFailure = (phone) => {
  const a = attempts.get(phone) || { count: 0 };
  a.count += 1;
  if (a.count >= MAX_ATTEMPTS) { a.until = Date.now() + LOCK_MS; a.count = 0; }
  attempts.set(phone, a);
};

const validPhone = (phone) => /^[6-9]\d{9}$/.test(String(phone || ''));

// ── OTP Send ──────────────────────────────────────────────────────────────────
export const sendOTPService = async (phone) => {
  // The dev OTP is returned in the response, which would let anyone verify any number.
  // Never allow that in production unless explicitly overridden.
  if (otpServiceMode === 'dev' && process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_OTP_IN_PRODUCTION !== 'true') {
    throw fail('SMS verification is not configured on this server (set OTP_SERVICE_MODE=twilio).', 503, 'otp_unavailable');
  }
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const { error } = await supabase.from('otp_sessions').upsert(
    { mobile: phone, otp_code: otp, verified: false, expires_at: expires },
    { onConflict: 'mobile' }
  );

  if (error) {
    console.error('[OTP Send]', error.message);
    throw new Error('Failed to store OTP: ' + error.message);
  }

  console.log(`[OTP] ${phone} → ${otp} [Mode: ${otpServiceMode}]`);

  // If in 'twilio' mode, send real SMS
  if (otpServiceMode === 'twilio' && phone !== '9999999999') {
    try {
      await sendSMS(phone, `Your NagarVaani verification code is: ${otp}. Valid for 10 minutes. Do not share.`);
    } catch (err) {
      console.warn(`[OTP Twilio Failover] Delivery failed to ${phone}: ${err.message}. Returning fallback.`);
      return { otp, is_fallback: true, error: err.message };
    }
  }

  // Return OTP in dev mode only — allows UI to show "🔐 Dev OTP: 123456"
  return otpServiceMode === 'dev' ? otp : null;
};

// ── OTP check (one-time use) ──────────────────────────────────────────────────
const consumeOTP = async (phone, otp) => {
  const { data: session, error } = await supabase
    .from('otp_sessions').select('*').eq('mobile', phone).single();

  if (error || !session) throw fail('OTP not found. Please request again.');
  if (session.verified) throw fail('OTP already used. Request a new one.');
  if (new Date(session.expires_at) < new Date()) throw fail('OTP expired. Request a new one.');
  if (session.otp_code !== String(otp ?? '').trim()) throw fail('Invalid OTP.');

  await supabase.from('otp_sessions').update({ verified: true }).eq('mobile', phone);
};

const assertNotAdminPhone = async (phone) => {
  const { data: admin } = await supabase.from('admins').select('id, is_active').eq('phone', phone).single();
  if (admin) {
    throw fail(
      admin.is_active
        ? 'This phone number is registered as a Government Official account. Please use Admin Login with your official email and password.'
        : 'This account has been deactivated. Contact Central Admin.'
    );
  }
};

/**
 * OTP verify is now ONLY used when registering a new citizen. It no longer signs anyone in:
 * existing citizens log in with their mobile number + password.
 */
export const verifyOTPService = async (phone, otp) => {
  await consumeOTP(phone, otp);
  await assertNotAdminPhone(phone);

  const { data: user } = await supabase.from('users').select('id').eq('phone', phone).single();
  if (user) {
    throw fail('This mobile number is already registered. Sign in with your password, or use "Forgot password" to reset it.', 409, 'already_registered');
  }

  // Phone verified, no account yet → proof the registration form must present
  const registerToken = jwt.sign({ phone, purpose: 'register' }, JWT_SECRET, { expiresIn: '20m' });
  return { success: true, phoneVerified: true, phone, needsRegister: true, registerToken };
};

// ── Citizen login: mobile number + password ───────────────────────────────────
export const loginCitizenService = async (phone, password) => {
  if (!validPhone(phone) || typeof password !== 'string' || !password) {
    throw fail('Enter your 10-digit mobile number and password.', 400);
  }
  checkLock(phone);

  const { data: user } = await supabase.from('users').select('*').eq('phone', phone).single();

  if (!user) {
    throw fail('No account found for this mobile number. Please register first.', 404, 'not_registered');
  }
  if (!user.password_hash) {
    throw fail('This account does not have a password yet. Verify your number with an OTP to set one.', 403, 'no_password');
  }
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    recordFailure(phone);
    throw fail('Invalid mobile number or password.', 401, 'invalid');
  }

  attempts.delete(phone);
  const token = signJWT({ userId: user.id, role: 'citizen' });
  return { success: true, token, user: decryptUserFields(user), role: 'citizen' };
};

// ── Set / reset password (proved with an OTP) ─────────────────────────────────
export const resetPasswordService = async (phone, otp, newPassword) => {
  if (!validPhone(phone)) throw fail('Enter a valid 10-digit mobile number.');
  const problem = passwordProblem(newPassword);
  if (problem) throw fail(problem);

  await consumeOTP(phone, otp);
  await assertNotAdminPhone(phone);

  const { data: user } = await supabase.from('users').select('*').eq('phone', phone).single();
  if (!user) throw fail('No account found for this mobile number. Please register first.', 404, 'not_registered');

  const { error } = await supabase.from('users').update({ password_hash: await hashPassword(newPassword) }).eq('id', user.id);
  if (error) {
    if (error.code === '42703' || /password_hash/.test(error.message)) {
      throw fail('Password login is not set up on the database yet (run server/sql/users_password.sql).', 503, 'db_not_ready');
    }
    throw fail(error.message, 500);
  }

  attempts.delete(phone);
  const token = signJWT({ userId: user.id, role: 'citizen' });
  return { success: true, token, user: decryptUserFields(user), role: 'citizen' };
};


// ── Is SMS verification required for registration? ────────────────────────────
// Set REQUIRE_PHONE_OTP=false when no SMS provider is available. Numbers are then unverified.
export const otpRequired = () => String(process.env.REQUIRE_PHONE_OTP ?? 'true').toLowerCase() !== 'false';

// Registration entry when SMS is not required: same proof token, no OTP
export const registerStartService = async (phone) => {
  if (otpRequired()) throw fail('Verify your number with an OTP to register.', 400, 'otp_required');
  if (!validPhone(phone)) throw fail('Enter a valid 10-digit mobile number.');
  await assertNotAdminPhone(phone);
  const { data: user } = await supabase.from('users').select('id').eq('phone', phone).single();
  if (user) throw fail('This mobile number is already registered. Please sign in.', 409, 'already_registered');
  const registerToken = jwt.sign({ phone, purpose: 'register' }, JWT_SECRET, { expiresIn: '60m' });
  return { success: true, phone, needsRegister: true, registerToken };
};

// ── Set / reset password with Aadhaar + date of birth (no SMS needed) ────────
const normDob = (v) => {
  const t = String(v ?? '').trim();
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = t.match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})$/);
  return d ? `${d[3]}-${d[2]}-${d[1]}` : t;
};

export const resetPasswordByIdentityService = async (phone, aadhaar, dob, newPassword) => {
  if (!validPhone(phone)) throw fail('Enter a valid 10-digit mobile number.');
  const problem = passwordProblem(newPassword);
  if (problem) throw fail(problem);
  if (!/^\d{12}$/.test(String(aadhaar || '').trim())) throw fail('Enter your 12-digit Aadhaar number.');
  if (!dob) throw fail('Enter your date of birth.');

  const key = `reset:${phone}`;
  checkLock(key);
  const mismatch = () => { recordFailure(key); return fail('The details do not match our records.', 401, 'identity_mismatch'); };

  await assertNotAdminPhone(phone);
  const { data: user } = await supabase.from('users').select('*').eq('phone', phone).single();
  if (!user) throw fail('No account found for this mobile number. Please register first.', 404, 'not_registered');

  const dec = decryptUserFields(user);
  const aadhaarOk = user.aadhaar_number_index && user.aadhaar_number_index === blindIndex(String(aadhaar).trim());
  const dobOk = dec.date_of_birth && normDob(dec.date_of_birth) === normDob(dob);
  if (!aadhaarOk || !dobOk) throw mismatch();

  const { error } = await supabase.from('users').update({ password_hash: await hashPassword(newPassword) }).eq('id', user.id);
  if (error) {
    if (error.code === '42703' || /password_hash/.test(error.message)) {
      throw fail('Password login is not set up on the database yet (run server/sql/users_password.sql).', 503, 'db_not_ready');
    }
    throw fail(error.message, 500);
  }
  attempts.delete(key);
  attempts.delete(phone);
  const token = signJWT({ userId: user.id, role: 'citizen' });
  return { success: true, token, user: dec, role: 'citizen' };
};

// ── Admin Login ───────────────────────────────────────────────────────────────
export const adminLoginService = async (email, password) => {
  const { data: admin, error } = await supabase
    .from('admins')
    .select('id, email, name, password_hash, role, state, district, designation, phone, is_active')
    .eq('email', email.toLowerCase().trim())
    .single();

  if (error || !admin) throw new Error('Invalid admin credentials');
  if (!admin.is_active) throw new Error('This admin account has been deactivated. Contact Central Admin.');

  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) throw new Error('Invalid admin credentials');

  // Update last_login (fire and forget safely)
  supabase.from('admins')
    .update({ last_login: new Date().toISOString() })
    .eq('id', admin.id)
    .then(() => { }); // Removed .catch as PostgrestBuilder does not always support it

  const token = signJWT({
    adminId: admin.id,
    role: admin.role,
    state: admin.state || null,
    district: admin.district || null,
  });

  const { password_hash, ...safeAdmin } = admin;

  return {
    success: true,
    token,
    admin: safeAdmin,
    role: admin.role,
  };
};

// ── User Registration ─────────────────────────────────────────────────────────
export const registerUserService = async (phone, data, registerToken) => {
  try {
    const proof = jwt.verify(String(registerToken || ''), JWT_SECRET);
    if (proof.purpose !== 'register' || proof.phone !== phone) throw new Error('mismatch');
  } catch {
    throw fail('Please verify your mobile number with an OTP before registering.', 403, 'not_verified');
  }
  const pwProblem = passwordProblem(data.password);
  if (pwProblem) throw fail(pwProblem);

  const {
    full_name, gender, date_of_birth, state, district, ward, village, pincode,
    category, occupation, annual_income, land_acres, voter_id, aadhaar_number,
    religion, marital_status, disability, area_type, bpl_card,
  } = data;

  if (!full_name?.trim()) throw new Error('Full name is required');

  // Check phone not already registered as citizen
  const { data: existing } = await supabase
    .from('users').select('id').eq('phone', phone).single();
  if (existing) throw new Error('Phone number already registered. Please sign in with your password.');

  // Aadhaar uniqueness check
  if (!aadhaar_number?.trim()) throw new Error('Aadhaar number is mandatory for identity verification.');
  const aadhaarIdx = blindIndex(aadhaar_number);
  const { data: aadhaarCheck } = await supabase
    .from('users').select('id').eq('aadhaar_number_index', aadhaarIdx).single();
  if (aadhaarCheck) throw new Error('This Aadhaar identifier is already registered. Please login with your original phone number.');

  // Double-check: also block if phone is an admin account
  const { data: adminCheck } = await supabase
    .from('admins').select('id').eq('phone', phone).single();
  if (adminCheck) throw new Error('This phone is registered as a Government Official account.');

  // Voter ID cross-check against electoral dataset (if provided)
  if (voter_id?.trim()) {
    const { data: voter } = await supabase
      .from('synthetic_electoral_dataset')
      .select('*')
      .eq('voter_id', voter_id.trim().toUpperCase())
      .single();

    if (!voter) throw new Error(`Voter ID ${voter_id.toUpperCase()} not found in Electoral Roll.`);

    const submittedFirst = full_name.trim().toLowerCase().split(' ')[0];
    const electoralName = (voter.name || '').toLowerCase();
    if (!electoralName.includes(submittedFirst) && !submittedFirst.includes(electoralName.split(' ')[0])) {
      throw new Error(`Name "${full_name}" does not match the electoral record for Voter ID ${voter_id}.`);
    }
  }

  // Encrypt sensitive fields
  const raw = {
    full_name: full_name.trim(),
    gender, date_of_birth, 
    state: state?.trim().toUpperCase(),
    district: district?.trim().toUpperCase(), 
    ward, village, pincode,
    category, occupation,
    annual_income: annual_income ? Number(annual_income) : null,
    land_acres: land_acres ? Number(land_acres) : null,
    voter_id: voter_id ? voter_id.trim().toUpperCase() : null,
    aadhaar_number: aadhaar_number ? String(aadhaar_number).trim() : null,
    religion, marital_status, disability, area_type, bpl_card,
  };
  const encrypted = encryptUserFields(raw);

  const { data: newUser, error } = await supabase
    .from('users')
    .insert({
      phone,
      ...encrypted,
      password_hash: await hashPassword(data.password),
      profile_complete: true,
      active_schemes: 0,
      total_benefits: 0,
      civic_score: 60,
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new Error('Phone already registered.');
    if (error.code === '42703' || /password_hash/.test(error.message)) {
      throw fail('Password login is not set up on the database yet (run server/sql/users_password.sql).', 503, 'db_not_ready');
    }
    throw new Error(error.message);
  }

  const token = signJWT({ userId: newUser.id, role: 'citizen' });
  return { success: true, token, user: decryptUserFields(newUser), role: 'citizen' };
};

// ── Fast Login Service (Dev only bypass) ──────────────────────────────────────
export const fastLoginService = async (role) => {
  if (role === 'citizen') {
    const { data: user, error } = await supabase.from('users').select('*').limit(1);
    if (error || !user || user.length === 0) {
      throw new Error('No citizen users found in the database. Please register one first.');
    }
    const targetUser = user[0];
    const decUser = decryptUserFields(targetUser);
    const token = signJWT({ userId: targetUser.id, role: 'citizen' });
    return { success: true, token, user: decUser, role: 'citizen' };
  } else {
    const { data: admin, error } = await supabase.from('admins').select('*').eq('role', role).limit(1);
    if (error || !admin || admin.length === 0) {
      throw new Error(`No admin with role "${role}" found in the database.`);
    }
    const targetAdmin = admin[0];
    const token = signJWT({
      adminId: targetAdmin.id,
      role: targetAdmin.role,
      state: targetAdmin.state || null,
      district: targetAdmin.district || null,
    });
    const { password_hash, ...safeAdmin } = targetAdmin;
    return {
      success: true,
      token,
      admin: safeAdmin,
      role: targetAdmin.role,
    };
  }
};