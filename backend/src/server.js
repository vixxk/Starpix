require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');
const { BRAND } = require('./config/brand');

const PORT = process.env.PORT || 5000;

// 1. Listen immediately on port 5000 so frontend never receives ERR_CONNECTION_REFUSED
const server = app.listen(PORT, () => {
  console.log(`[${BRAND.name} Server] Running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});

// Increase server timeouts for long-running AI generation requests (fal.ai can take longer for long videos)
server.timeout = 900000; // 15 minutes
server.keepAliveTimeout = 300000; // 5 minutes
server.headersTimeout = 905000; // slightly more than server.timeout

// 2. Connect to database
(async () => {
  try {
    await connectDB();
  } catch (err) {
    console.error('[Server Init Error]', err.message);
  }
})();

process.on('unhandledRejection', (err) => {
  console.error('[Unhandled Rejection]', err.message);
});
