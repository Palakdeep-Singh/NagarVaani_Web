/**
 * CORS origin check shared by Express and Socket.IO.
 * CLIENT_URL (comma-separated) is always allowed. Outside production, any
 * localhost / 127.0.0.1 port is allowed too (Vite hops ports when 5173 is busy).
 */
const configured = () => (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean);
const isLocal = (o) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o || '');

export const corsOrigin = (origin, cb) => {
  if (!origin) return cb(null, true); // curl, server-to-server
  if (configured().includes(origin)) return cb(null, true);
  if (process.env.NODE_ENV !== 'production' && isLocal(origin)) return cb(null, true);
  return cb(null, false);
};
