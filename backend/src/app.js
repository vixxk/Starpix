const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { BRAND } = require('./config/brand');
const { errorHandler, notFound } = require('./middleware/errorMiddleware');

const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const templateRoutes = require('./routes/templateRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const frameRoutes = require('./routes/frameRoutes');
const effectRoutes = require('./routes/effectRoutes');
const campaignRoutes = require('./routes/campaignRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const creationRoutes = require('./routes/creationRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const reportRoutes = require('./routes/reportRoutes');
const aiVideoRoutes = require('./routes/aiVideoRoutes');
const webRoutes = require('./routes/webRoutes');

const app = express();

// Trust reverse proxy headers (Nginx on EC2, ALB, CloudFront)
app.set('trust proxy', 1);

// Security and middleware
app.use(helmet({
  crossOriginResourcePolicy: false,
  contentSecurityPolicy: false,
}));
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Serve local upload fallback with long cache headers & byte-range support
app.use(
  '/uploads',
  express.static(path.join(__dirname, '../uploads'), {
    maxAge: '7d',
    acceptRanges: true,
    etag: true,
    lastModified: true,
  })
);

// Rate limiting - safe behind reverse proxies
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10000, // generous limit for app usage
  skip: (req) => req.path.includes('/proxy-image') || req.path.startsWith('/uploads'),
  message: { success: false, message: 'Too many requests, please try again later.' },
  validate: { xForwardedForHeader: false, trustProxy: false },
});
app.use('/api', apiLimiter);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/frames', frameRoutes);
app.use('/api/effects', effectRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/creations', creationRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/ai-video', aiVideoRoutes);
app.use('/api/admin/ai-video', aiVideoRoutes);

// AI Credits public endpoint
const { getAICredits } = require('./controllers/aiCreditController');
app.get('/api/ai-credits', getAICredits);

// Web routes for Google Play compliance (Website, Privacy, Terms, Refund, Support, Account Deletion)
app.use('/', webRoutes);

// Health check endpoints
const healthCheckHandler = (req, res) => {
  const mongoose = require('mongoose');
  const readyState = mongoose.connection.readyState;
  const dbConnected = readyState === 1;
  const statusMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  res.status(dbConnected ? 200 : 503).json({
    success: dbConnected,
    status: dbConnected ? 'online' : 'degraded',
    database: statusMap[readyState] || 'unknown',
    app: `${BRAND.name} Backend API`,
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
};

app.get('/api', healthCheckHandler);
app.get('/health', healthCheckHandler);
app.get('/api/health', healthCheckHandler);

// Error handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;
