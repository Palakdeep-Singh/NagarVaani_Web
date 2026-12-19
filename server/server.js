// ⚠️  MUST be the very first thing — load env before any imports
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer } from 'http';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '.env') });

// Only import app AFTER dotenv has populated process.env
const { default: app } = await import('./src/app.js');
const { initRealtime } = await import('./src/realtime/hub.js');
const { warmDashboardCache } = await import('./src/routes/dashboard.routes.js');

const PORT = process.env.PORT || 5000;

// One HTTP server shared by Express and Socket.IO (dashboards, chat, call signalling).
const server = createServer(app);
initRealtime(server);

server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🔗 Socket.IO realtime (dashboards, chat, calls) on the same port`);
  warmDashboardCache();

  // Keep-alive: Render's free tier sleeps after ~15 min without inbound traffic.
  // Hitting our own public URL counts as traffic. (RENDER_EXTERNAL_URL is set by Render.)
  const selfUrl = process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL;
  if (selfUrl) {
    const ping = () => fetch(`${selfUrl.replace(/\/$/, '')}/api/auth/config`).catch(() => {});
    setInterval(ping, 9 * 60 * 1000).unref();
    console.log(`💓 Keep-alive pinging ${selfUrl} every 9 minutes`);
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    const fallback = +PORT + 1;
    console.warn(`⚠️  Port ${PORT} busy — retrying on ${fallback}...`);
    server.listen(fallback, () => console.log(`🚀 Server running on port ${fallback}`));
  } else {
    throw err;
  }
});
