/**
 * dashboard.routes.js — API behind the CM / DM / Nodal dashboards.
 *   POST  /api/dashboard/login            → JWT with scope claims
 *   GET   /api/dashboard/complaints       → complaints in the caller's scope (national data)
 *   PATCH /api/dashboard/complaints/:id   → status change + timeline + citizen notification + live broadcast
 *   GET   /api/dashboard/messages         → chat history for the caller's role label
 *   POST  /api/dashboard/messages         → send a message (live via Socket.IO)
 */
import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { protect } from '../middleware/auth.middleware.js';
import { generateToken } from '../utils/jwt.js';
import { listCache, LIST_TTL, invalidateComplaintCache } from '../utils/complaintCache.js';
import { decryptUserFields } from '../utils/crypto.js';
import { adminLoginService } from '../services/auth.service.js';
import { getIO, broadcastComplaint } from '../realtime/hub.js';
import {
  toDashboardComplaint, dbCategoriesForDepartment, DASH_TO_DB_STATUS, titleCase,
} from '../utils/complaintMap.js';

const router = Router();

const sign = (claims) => generateToken({ ...claims, dashboard: true });

// Dashboard sign-in: real government accounts only (public.admins, email + password)
router.post('/login', async (req, res) => {
  try {
    const email = String(req.body.username || req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    if (!email.includes('@')) return res.status(401).json({ error: 'Sign in with your official email address' });

    const r = await adminLoginService(email, password);
    const a = r.admin;
    const dashRole = a.role === 'central' ? 'Chief Minister' : a.role === 'district' ? 'District Magistrate' : 'Department Head';

    // Optional department binding (admins.department) — ignored if the column has not been added yet
    let dept = null;
    const dr = await supabase.from('admins').select('department').eq('id', a.id).maybeSingle();
    if (!dr.error && dr.data?.department) dept = dr.data.department;

    const claims = { adminId: a.id, role: a.role, state: a.state || null, district: a.district || null, dept, dashRole, name: a.name, designation: a.designation || null };
    return res.json({ success: true, token: sign(claims), user: claims });
  } catch (e) {
    res.status(401).json({ error: e.message || 'Invalid credentials' });
  }
});

// Dashboard tokens only
const dashOnly = (req, res, next) =>
  req.user?.dashboard ? next() : res.status(403).json({ error: 'Dashboard access only' });

/** Apply the caller's scope to a complaints query. */
const scoped = (q, u) => {
  if (u.role === 'central') return q;
  if (u.dept) return q.in('category', dbCategoriesForDepartmentCI(u.dept));
  if (u.role === 'district' && u.district) return q.ilike('district', u.district);
  if (u.role === 'state' && u.state) return q.ilike('state', u.state);
  return q.eq('id', '00000000-0000-0000-0000-000000000000'); // unknown scope → nothing
};

// category column holds mixed-case text; fetch exact-case matches for each lower-cased name
const DB_CATEGORY_CASES = (cats) => cats.flatMap((c) => [c, titleCase(c), c.toUpperCase()]);
const dbCategoriesForDepartmentCI = (dept) => DB_CATEGORY_CASES(dbCategoriesForDepartment(dept));

async function fetchAll(buildQuery, max = 20000) {
  // First page tells us whether more exist; remaining pages are fetched in parallel.
  const first = await buildQuery().range(0, 999);
  if (first.error) throw new Error(first.error.message);
  if (first.data.length < 1000) return first.data;
  const pages = [];
  for (let from = 1000; from < max; from += 1000) pages.push(from);
  const rest = await Promise.all(pages.map((from) => buildQuery().range(from, from + 999)));
  const out = [...first.data];
  for (const r of rest) {
    if (r.error) throw new Error(r.error.message);
    out.push(...r.data);
  }
  return out;
}

// Citizen name/phone lookups are decrypted once and cached (10 min)
const userCache = new Map(); // id -> { at, user }
const USER_TTL = 10 * 60 * 1000;
async function loadUsers(ids) {
  const now = Date.now();
  const missing = ids.filter((id) => !(userCache.get(id)?.at > now - USER_TTL));
  const batches = [];
  for (let i = 0; i < missing.length; i += 150) batches.push(missing.slice(i, i + 150));
  await Promise.all(batches.map(async (b) => {
    const { data } = await supabase.from('users').select('id,full_name,phone').in('id', b);
    (data || []).forEach((u) => userCache.set(u.id, { at: now, user: decryptUserFields(u) }));
  }));
  const out = {};
  ids.forEach((id) => { out[id] = userCache.get(id)?.user; });
  return out;
}

// Mapped complaint list per scope, cached briefly; dropped whenever anything changes
const scopeKey = (u) => [u.role, u.state || '', u.district || '', u.dept || ''].join('|');

// Build (and cache) the mapped list for one scope. Concurrent callers share a single build.
const inflight = new Map();
function buildList(user) {
  const key = scopeKey(user);
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    const [rows, tlRes] = await Promise.all([
      fetchAll(() => scoped(supabase.from('complaints').select('*').order('filed_at', { ascending: false, nullsFirst: false }), user)),
      supabase.from('complaint_timeline').select('*').order('created_at', { ascending: true }).limit(5000),
    ]);

    const users = await loadUsers([...new Set(rows.map((r) => r.user_id).filter(Boolean))]);
    const tl = {};
    (tlRes.data || []).forEach((t) => { (tl[t.complaint_id] ||= []).push(t); });

    const complaints = rows.map((r) => {
      const c = toDashboardComplaint(r, users[r.user_id], tl[r.id]);
      // keep the payload light: lists only need a preview of long descriptions
      if (c.description.length > 280) c.description = c.description.slice(0, 280) + '…';
      return c;
    });
    const payload = { complaints, total: complaints.length, scope: user.role };
    listCache.set(key, { at: Date.now(), payload });
    return payload;
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

// Pre-load the statewide list at boot so the first dashboard open is instant
export const warmDashboardCache = () =>
  buildList({ role: 'central' }).then((p) => console.log(`⚡ Dashboard cache warmed (${p.total} complaints)`)).catch((e) => console.warn('Cache warm-up skipped:', e.message));

router.get('/complaints', protect, dashOnly, async (req, res) => {
  try {
    const key = scopeKey(req.user);
    const hit = listCache.get(key);
    const age = hit ? Date.now() - hit.at : Infinity;
    if (hit && age < LIST_TTL) return res.json(hit.payload);
    // Stale-while-revalidate: answer instantly with the last list and refresh in the background
    if (hit && age < 10 * 60 * 1000) {
      buildList(req.user).catch(() => {});
      return res.json(hit.payload);
    }
    res.json(await buildList(req.user));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.patch('/complaints/:ticket', protect, dashOnly, async (req, res) => {
  try {
    const { status, remark, actor } = req.body;
    if (!DASH_TO_DB_STATUS[status]) return res.status(400).json({ error: 'status must be Pending | Active | Resolved | Escalated' });

    const key = req.params.ticket;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(key);
    const { data: old, error: findErr } = await supabase.from('complaints').select('*').eq(isUuid ? 'id' : 'ticket_no', key).single();
    if (findErr || !old) return res.status(404).json({ error: 'Complaint not found' });

    // scope check: the caller must be able to see this complaint
    const probe = await scoped(supabase.from('complaints').select('id').eq('id', old.id), req.user).maybeSingle();
    if (!probe.data) return res.status(403).json({ error: 'Complaint is outside your jurisdiction' });

    const dbStatus = DASH_TO_DB_STATUS[status];
    const now = new Date().toISOString();
    const updates = { status: dbStatus, updated_at: now };
    if (remark) updates.admin_notes = remark;
    if (dbStatus === 'resolved') updates.resolved_at = now;
    if (dbStatus === 'state_escalated' && !old.state_due_at) {
      const d = new Date(); d.setDate(d.getDate() + 14); updates.state_due_at = d.toISOString();
    }

    const { data: updated, error: upErr } = await supabase.from('complaints').update(updates).eq('id', old.id).select().single();
    if (upErr) throw new Error(upErr.message);

    const who = actor || req.user.name || 'Officer';
    await supabase.from('complaint_timeline').insert({
      complaint_id: old.id,
      action: dbStatus === 'resolved' ? 'resolved' : dbStatus === 'state_escalated' ? 'escalated' : 'comment',
      actor: who,
      actor_role: 'admin',
      message: remark ? `${status}: ${remark}` : `Status updated to ${status}`,
      old_status: old.status,
      new_status: dbStatus,
    });

    if (dbStatus === 'resolved' && old.status !== 'resolved') {
      const filed = new Date(old.filed_at || old.created_at);
      const breached = old.due_at ? new Date(now) > new Date(old.due_at) : false;
      await supabase.from('complaint_resolved_log').insert({
        complaint_id: old.id, ticket_no: old.ticket_no, title: old.title, category: old.category,
        district: old.district, state: old.state, user_id: old.user_id, filed_at: old.filed_at, resolved_at: now,
        resolution_notes: remark || null, resolved_by: who, sla_breached: breached,
        days_taken: Math.max(0, Math.round((Date.now() - filed.getTime()) / 86400000)),
      }).then(() => {}, () => {});
    }

    if (old.user_id) {
      const resolved = dbStatus === 'resolved';
      await supabase.from('notifications').insert({
        user_id: old.user_id,
        type: resolved ? 'success' : 'info',
        title: resolved ? 'Complaint Resolved!' : 'Complaint Update',
        message: `Your complaint #${old.ticket_no || ''} is now ${status}.${remark ? ' ' + remark : ''}`,
        link: 'p-complaints',
      }).then(() => {}, () => {});
    }

    const { data: user } = old.user_id
      ? await supabase.from('users').select('full_name,phone').eq('id', old.user_id).single()
      : { data: null };
    const mapped = toDashboardComplaint(updated, decryptUserFields(user));
    invalidateComplaintCache();
    broadcastComplaint('complaint:updated', mapped);
    res.json({ complaint: mapped });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Messaging ────────────────────────────────────────────────────────────────
let memory = []; // fallback when public.dashboard_messages does not exist yet
let tableOk = null;

const rowToMsg = (r) => ({
  id: r.id,
  senderName: r.sender_name,
  senderRole: r.sender_role,
  receiverRole: r.receiver_role,
  content: r.content,
  timestamp: new Date(r.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
  createdAt: r.created_at,
});

router.get('/messages', protect, dashOnly, async (req, res) => {
  const me = String(req.query.me || '');
  if (tableOk !== false) {
    const { data, error } = await supabase.from('dashboard_messages').select('*').order('created_at', { ascending: true }).limit(500);
    if (!error) { tableOk = true; return res.json({ messages: data.map(rowToMsg).filter((m) => !me || m.senderRole === me || m.receiverRole === me), persistent: true }); }
    tableOk = false;
  }
  res.json({ messages: memory.filter((m) => !me || m.senderRole === me || m.receiverRole === me), persistent: false });
});

router.post('/messages', protect, dashOnly, async (req, res) => {
  const { senderName, senderRole, receiverRole, content } = req.body;
  if (!senderRole || !receiverRole || !String(content || '').trim()) return res.status(400).json({ error: 'senderRole, receiverRole and content required' });
  const row = { sender_name: senderName || senderRole, sender_role: senderRole, receiver_role: receiverRole, content: String(content).trim().slice(0, 4000) };
  let msg;
  if (tableOk !== false) {
    const { data, error } = await supabase.from('dashboard_messages').insert(row).select().single();
    if (!error) { tableOk = true; msg = rowToMsg(data); } else { tableOk = false; }
  }
  if (!msg) {
    msg = rowToMsg({ ...row, id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, created_at: new Date().toISOString() });
    memory.push(msg);
    if (memory.length > 500) memory = memory.slice(-500);
  }
  const io = getIO();
  if (io) io.to(`label:${receiverRole}`).to(`label:${senderRole}`).emit('message:new', msg);
  res.json({ message: msg });
});

let groqModel = null; // cached working model
async function pickGroqModel(key) {
  try {
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${key}` } });
    const j = await r.json();
    const ids = (j.data || []).filter((m) => m.active !== false).map((m) => m.id)
      .filter((id) => !/whisper|guard|tts|embed|playai|orpheus|distil/i.test(id));
    const prefs = [/llama-3\.3-70b/i, /llama-3\.1-70b/i, /gpt-oss-120b/i, /llama-?4/i, /gpt-oss-20b/i, /qwen/i, /llama-3\.1-8b/i, /llama/i];
    for (const re of prefs) { const hit = ids.find((id) => re.test(id)); if (hit) { console.log('AI model selected:', hit); return hit; } }
    return ids[0] || null;
  } catch { return null; }
}

// ── AI assistant proxy: the Groq key stays on the server (GROQ_API_KEY) ──────
const aiHits = new Map(); // user -> [timestamps]
router.post('/ai/chat', protect, dashOnly, async (req, res) => {
  // Tolerate pasted whitespace, quotes or a leading "Bearer "
  const rawKey = process.env.GROQ_API_KEY || '';
  const key = rawKey.trim().replace(/^["']|["']$/g, '').replace(/^Bearer\s+/i, '').trim();
  if (!key) return res.status(503).json({ error: 'AI assistant is not configured on the server (set GROQ_API_KEY).' });

  const who = String(req.user.adminId || req.user.name || 'anon');
  const now = Date.now();
  const recent = (aiHits.get(who) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 20) return res.status(429).json({ error: 'Too many AI requests. Wait a minute and try again.' });
  aiHits.set(who, [...recent, now]);

  const { messages, json } = req.body;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 40) return res.status(400).json({ error: 'messages required' });
  const clean = messages.map((m) => ({
    role: ['system', 'user', 'assistant'].includes(m?.role) ? m.role : 'user',
    content: String(m?.content ?? '').slice(0, 24000),
  }));

  const call = (model) => fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: clean,
      temperature: 0.2,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  try {
    let r = await call(groqModel || process.env.GROQ_MODEL || 'llama-3.3-70b-versatile');
    let data = await r.json().catch(() => ({}));

    // Model retired or not available to this account → discover one that is, remember it, retry once
    if (!r.ok && /model/i.test(data?.error?.message || '') && /(does not exist|not found|decommission|no access|do not have access|deprecated)/i.test(data?.error?.message || '')) {
      const found = await pickGroqModel(key);
      if (found) {
        groqModel = found;
        r = await call(found);
        data = await r.json().catch(() => ({}));
      }
    }

    if (!r.ok) {
      const hint = r.status === 401
        ? ` (key check: starts with gsk_ = ${key.startsWith('gsk_')}, length = ${key.length}; a Groq key is about 56 characters)`
        : '';
      return res.status(502).json({ error: (data?.error?.message || `AI provider error (${r.status})`) + hint });
    }
    res.json({ content: data.choices?.[0]?.message?.content || '' });
  } catch (e) {
    res.status(502).json({ error: 'AI provider unreachable' });
  }
});

// ── Shared dashboard state (projects, e-files): live between all dashboards ──
// Persisted in public.dashboard_state when it exists, otherwise kept in memory.
const STATE_KEYS = new Set(['projects', 'files']);
const stateMem = new Map(); // key -> { value, by, at }
let stateTableOk;

router.get('/state', protect, dashOnly, async (req, res) => {
  const out = {};
  if (stateTableOk !== false) {
    const { data, error } = await supabase.from('dashboard_state').select('key,value,updated_at');
    if (!error) { stateTableOk = true; (data || []).forEach((r) => { out[r.key] = r.value; }); }
    else stateTableOk = false;
  }
  for (const [k, v] of stateMem) if (!(k in out)) out[k] = v.value;
  res.json({ state: out, persistent: stateTableOk === true });
});

router.put('/state/:key', protect, dashOnly, async (req, res) => {
  const { key } = req.params;
  const { value } = req.body;
  if (!STATE_KEYS.has(key)) return res.status(400).json({ error: 'Unknown state key' });
  if (!Array.isArray(value)) return res.status(400).json({ error: 'value must be a list' });
  if (JSON.stringify(value).length > 2_000_000) return res.status(413).json({ error: 'State too large' });

  const by = req.user.name || req.user.role || 'officer';
  stateMem.set(key, { value, by, at: Date.now() });
  if (stateTableOk !== false) {
    const { error } = await supabase.from('dashboard_state').upsert({ key, value, updated_by: by, updated_at: new Date().toISOString() });
    stateTableOk = !error;
  }
  const io = getIO();
  if (io) io.to('dash').emit('state:updated', { key, value, by });
  res.json({ success: true, persistent: stateTableOk === true });
});

export default router;
