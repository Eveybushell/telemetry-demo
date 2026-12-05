const express = require('express');
const { logger, requestLogger } = require('./logger');
const { register, metricsMiddleware } = require('./metrics');

const app = express();
const PORT = process.env.PORT || 3000;

// Expose Prometheus metrics before instrumentation middleware
app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (err) {
    res.status(500).end(err.message);
  }
});

// Instrumentation middleware for application routes
app.use(requestLogger);
app.use(metricsMiddleware);

app.get('/api/fast', (req, res) => {
  res.status(200).json({ status: 'ok', requestId: req.id });
});

app.get('/api/slow', async (req, res) => {
  const delayMs = 800;
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  res.status(200).json({ status: 'ok', delayMs, requestId: req.id });
});

app.get('/api/error', (req, res) => {
  if (Math.random() < 0.5) {
    const err = new Error('Simulated downstream failure');
    req.log.error({ err, route: '/api/error', status_code: 500 }, err.message);
    return res.status(500).json({ error: 'Internal Server Error', requestId: req.id });
  }
  return res.status(200).json({ status: 'ok', requestId: req.id });
});

app.listen(PORT, () => {
  logger.info({ port: PORT }, 'Web service listening');
});