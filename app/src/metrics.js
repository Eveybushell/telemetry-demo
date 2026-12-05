const client = require('prom-client');

const register = new client.Registry();
register.setDefaultLabels({ service: 'web-api' });
client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

const httpRequestDurationSeconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 0.8, 1, 2.5, 5],
  registers: [register],
});

const httpActiveRequests = new client.Gauge({
  name: 'http_active_requests',
  help: 'Number of currently active HTTP requests',
  registers: [register],
});

function metricsMiddleware(req, res, next) {
  httpActiveRequests.inc();
  const endTimer = httpRequestDurationSeconds.startTimer();
  let decremented = false;

  const finalize = () => {
    if (decremented) return;
    decremented = true;
    httpActiveRequests.dec();

    const route = req.route ? req.route.path : 'unmatched';
    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
    };

    httpRequestsTotal.inc(labels);
    endTimer(labels);
  };

  res.on('finish', finalize);
  res.on('close', finalize);

  next();
}

module.exports = { register, metricsMiddleware };