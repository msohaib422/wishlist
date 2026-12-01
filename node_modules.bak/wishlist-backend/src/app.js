const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const mongoSanitize = require('express-mongo-sanitize');
const morgan = require('morgan');

const config = require('./config/env');
const connectDB = require('./config/db');
const routes = require('./routes');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');
const { ok } = require('./utils/apiResponse');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const vercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
].filter(Boolean);
const allowedOrigins = [config.clientUrl, ...vercelOrigins, 'http://localhost:5173', 'http://localhost:3000'].filter(Boolean);
app.use(
  cors({
    credentials: true,
    origin: (origin, cb) => {
      // Same-origin / server-to-server requests send no Origin header.
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('Not allowed by CORS'));
    },
  })
);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(mongoSanitize({ replaceWith: '_' }));
if (!config.isTest) app.use(morgan('combined'));

app.get('/api/health', (_req, res) => ok(res, { status: 'ok', env: config.env }));

// Serverless-safe: ensure the cached DB connection exists on every request.
app.use(async (_req, _res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

const noopLimiter = (_req, _res, next) => next();
app.use('/api', config.isTest ? noopLimiter : apiLimiter, routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
