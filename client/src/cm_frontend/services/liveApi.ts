/**
 * liveApi.ts — talks to the NagarVaani server (Express + Socket.IO).
 * Everything here is optional: if the server is unreachable the dashboards
 * keep working on their local demo data (see Store.tsx "liveMode").
 */
import { io, Socket } from 'socket.io-client';
import type { Complaint, ComplaintStatus, Message } from '../types';

export const API_BASE: string = String(
  (import.meta as any).env?.VITE_API_URL || 'http://localhost:5000'
).replace(/\/$/, '');

const TOKEN_KEY = 'nv_dash_token';
export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const token = getToken();
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers || {}),
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body?.error || `Request failed (${res.status})`, res.status);
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface DashLoginResult {
  token: string;
  user: { role: 'central' | 'district' | 'state'; dashRole: 'Chief Minister' | 'District Magistrate' | 'Department Head';
          district?: string | null; state?: string | null; dept?: string | null; name?: string; designation?: string | null };
}

export const dashLogin = (username: string, password: string) =>
  request<DashLoginResult>('/api/dashboard/login', { method: 'POST', body: JSON.stringify({ username, password }) });

export const fetchComplaints = () => request<{ complaints: Complaint[] }>('/api/dashboard/complaints', {}, 60000);

export const patchComplaint = (id: string, body: { status: ComplaintStatus; remark?: string; actor?: string }) =>
  request<{ complaint: Complaint }>(`/api/dashboard/complaints/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });

export const fetchMessages = (me: string) =>
  request<{ messages: Message[]; persistent: boolean }>(`/api/dashboard/messages?me=${encodeURIComponent(me)}`);

export const postMessage = (m: { senderName: string; senderRole: string; receiverRole: string; content: string }) =>
  request<{ message: Message }>('/api/dashboard/messages', { method: 'POST', body: JSON.stringify(m) });

export const fetchState = () =>
  request<{ state: Record<string, unknown[]>; persistent: boolean }>('/api/dashboard/state');

export const putState = (key: 'projects' | 'files', value: unknown[]) =>
  request<{ success: boolean }>(`/api/dashboard/state/${key}`, { method: 'PUT', body: JSON.stringify({ value }) });

export const aiChat = (messages: { role: string; content: string }[], json = false) =>
  request<{ content: string }>('/api/dashboard/ai/chat', { method: 'POST', body: JSON.stringify({ messages, json }) }, 60000);

export const connectSocket = (token: string): Socket =>
  io(API_BASE, { auth: { token }, transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 1500, timeout: 8000 });
