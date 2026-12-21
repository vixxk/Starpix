require('dotenv').config();
const mongoose = require('mongoose');
const app = require('./app');
const connectDB = require('./config/db');
const { BRAND } = require('./config/brand');

const PORT = process.env.PORT || 5000;
const DB_RETRY_DELAY_MS = 10000;

// 1. Listen immediately so reverse proxies / clients get truthful health status instead of ERR_CONNECTION_REFUSED
const server = app.listen(PORT, () => {
  console.log(`[${BRAND.name} Server] Running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});

// Generous timeouts for uploads & long-running requests (AI generation now uses async queue polling)
server.timeout = 900000; // 15 minutes
server.keepAliveTimeout = 300000; // 5 minutes
server.headersTimeout = 905000;

// 2. Connect to MongoDB with retry backoff instead of crash-looping under PM2
let retryTimer = null;
const connectWithRetry = async () => {
  if (mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return;
  }
  try {
    await connectDB();
  } catch (err) {
    console.error(`[MongoDB] Connection failed: ${err.message}. Retrying in ${DB_RETRY_DELAY_MS / 1000}s...`);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connectWithRetry, DB_RETRY_DELAY_MS);
  }
};

mongoose.connection.on('disconnected', () => {
  console.warn('[MongoDB] Disconnected from database. Scheduling reconnect...');
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connectWithRetry, DB_RETRY_DELAY_MS);
});

connectWithRetry();

process.on('unhandledRejection', (err) => {
  console.error('[Unhandled Rejection]', err?.message || err);
});
