/**
 * hub.js — one Socket.IO server shared by dashboards, messaging and call signalling.
 *
 * Dashboard sockets authenticate with the JWT from /api/dashboard/login
 * (handshake.auth.token) and are placed in scope rooms:
 *   central            → everything
 *   district:<name>    → DM
 *   state:<name>       → state-level admin
 *   dept:<department>  → Nodal / department head
 *   label:<role label> → direct messages (client registers its label)
 * Unauthenticated sockets are still allowed (call signalling only).
 */
import { Server } from 'socket.io';
import { corsOrigin } from '../utils/cors.js';
import jwt from 'jsonwebtoken';
import { supabase } from '../config/supabase.js';
import { decryptUserFields } from '../utils/crypto.js';
import { registerCallHandlers } from '../sockets/call.socket.js';
import { toDashboardComplaint, roomsForComplaint } from '../utils/complaintMap.js';
import { invalidateComplaintCache } from '../utils/complaintCache.js';

let io = null;
export const getIO = () => io;

export const scopeRooms = (u) => {
  if (!u) return [];
  const rooms = ['dash'];
  if (u.role === 'central') rooms.push('central');
  else if (u.dept) rooms.push(`dept:${u.dept}`);
  else if (u.role === 'district' && u.district) rooms.push(`district:${String(u.district).toLowerCase()}`);
  else if (u.role === 'state' && u.state) rooms.push(`state:${String(u.state).toLowerCase()}`);
  return rooms;
};

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) { socket.data.user = null; return next(); }
    try {
      socket.data.user = jwt.verify(token, process.env.JWT_SECRET || 'nagarikconnect_dev_secret');
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    scopeRooms(socket.data.user).forEach((r) => socket.join(r));
    socket.on('register', (label) => { if (socket.data.user && label) socket.join(`label:${label}`); });
  });

  registerCallHandlers(io);
  startComplaintFeed();
  return io;
}

/** Broadcast a complaint change to every dashboard whose scope covers it. */
export function broadcastComplaint(event, complaint) {
  invalidateComplaintCache();
  if (!io) return;
  let target = io;
  const rooms = roomsForComplaint(complaint);
  rooms.forEach((r) => { target = target.to(r); });
  target.emit(event, complaint);
}

/** Look a complaint row up, map it and broadcast (used by routes that write complaints). */
export async function broadcastComplaintById(id, event = 'complaint:updated') {
  try {
    const { data: row } = await supabase.from('complaints').select('*').eq('id', id).single();
    if (!row) return;
    const { data: user } = row.user_id
      ? await supabase.from('users').select('full_name,phone').eq('id', row.user_id).single()
      : { data: null };
    broadcastComplaint(event, toDashboardComplaint(row, decryptUserFields(user)));
  } catch (e) {
    console.warn('[realtime] broadcastComplaintById failed:', e.message);
  }
}

/**
 * Subscribe to Supabase Realtime so changes made OUTSIDE this API (WhatsApp bot,
 * Supabase dashboard, other services) still reach the dashboards instantly.
 */
function startComplaintFeed() {
  try {
    supabase
      .channel('complaints-feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, async (payload) => {
        const row = payload.new;
        if (!row?.id) return;
        await broadcastComplaintById(row.id, payload.eventType === 'INSERT' ? 'complaint:new' : 'complaint:updated');
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') console.log('📡 Supabase realtime feed: complaints');
      });
  } catch (e) {
    console.warn('[realtime] complaint feed unavailable:', e.message);
  }
}
