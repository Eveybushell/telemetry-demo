# telemetry-demo

## Architecture diagram

```text
                         +-------------------------------+
                         |  Client / Traffic Generator   |
                         |   (Browser, curl, Postman)    |
                         +---------------+---------------+
                                         |
                      HTTP Requests      |  GET /api/fast  (200 OK)
                      (x-request-id)     |  GET /api/slow  (800ms)
                                         |  GET /api/error (50% 500)
                                         v
+================================================================================+
|  Docker Compose Network                                                        |
|                                                                                |
|  +------------------------------------------+                                  |
|  |  Web App Container (web-api :3000)       |                                  |
|  |                                          |                                  |
|  |  +------------------------------------+  |                                  |
|  |  |  Express Router                    |  |                                  |
|  |  |  /api/fast | /api/slow | /api/error|  |                                  |
|  |  +--------+------------------+--------+  |                                  |
|  |           |                  |           |                                  |
|  |           v                  v           |                                  |
|  |  +-----------------+  +---------------+  |                                  |
|  |  | Pino Logger     |  | prom-client   |  |                                  |
|  |  | Middleware      |  | Middleware    |  |                                  |
|  |  | (JSON + reqId)  |  | (RED Metrics) |  |                                  |
|  |  +--------+--------+  +-------+-------+  |                                  |
|  |           |                   |          |                                  |
|  |           | stdout            v          |                                  |
|  |           |          +----------------+  |                                  |
|  |           |          | Metrics Exposer|  |                                  |
|  |           |          |  GET /metrics  |  |                                  |
|  |           |          +--------+-------+  |                                  |
|  +-----------|-------------------|----------+                                  |
|              |                   ^                                             |
|              | Structured JSON   | HTTP Scrape (every 5s)                      |
|              | (time, level,     | http://app:3000/metrics                     |
|              |  requestId, err)  |                                             |
|              v                   |                                             |
|  +------------------------+  +---+------------------------------------------+  |
|  | Log Aggregator /       |  | Prometheus & Alerting Engine (:9090)         |  |
|  | Docker Logging Driver  |  |                                              |  |
|  |                        |  |  +--------------------+  +----------------+  |  |
|  | - docker compose logs  |  |  | Time-Series DB     |->| Rule Evaluator |  |  |
|  | - (Extensible to Loki, |  |  | (Counters, Gauges, |  | (alerts.yml)   |  |  |
|  |    Fluentd, ELK)       |  |  |  Histograms)       |  |                |  |  |
|  +------------------------+  |  +---------+----------+  | - HighErrorRate|  |  |
|                              |            ^             | - HighLatency  |  |  |
|                              |            |             +-------+--------+  |  |
|                              +------------|---------------------|-----------+  |
|                                           | PromQL Queries      | Alert States |
|                                           |                     | (INACTIVE -> |
|                                           |                     |  PENDING  -> |
|                                           |                     |  FIRING)     |
|                              +------------+------------+        v              |
|                              | Grafana Dashboard (:3001)|  +----------------+  |
|                              |                         |  | /alerts UI     |  |
|                              | - Request Rate (RPS)    |  | (Extensible to |  |
|                              | - 5xx Error Rate (%)    |  |  Alertmanager) |  |
|                              | - Latency (p50/p95/p99) |  +----------------+  |
|                              | - Active Requests       |                       |
|                              +-------------------------+                       |
|                                                                                |
+================================================================================+
```

## How to Run
- Open a bash terminal
- Open Docker
- build container stack `docker compose up --build -d`
- Access prometheus through `http://localhost:9090/targets`
- Access metrics through `http://localhost:3000/metrics`
- Trigger error load by opening a second terminal
- First terminal: `docker compose logs -f app`
- Second terminal:
```
curl -i http://localhost:3000/api/fast
curl -i http://localhost:3000/api/slow
for i in $(seq 1 6); do curl -s http://localhost:3000/api/error; echo ""; done
```
## AI Disclosure

```text
I used Gemini Neon 4.
I used the sample prompt, edited to include the tech stack I wanted.

The output did not actually need any changing and functioned correctly out of the box.
```

## QA Checklist

### Structured Logging & Context Verification
- Open two bash terminals
- First terminal: `docker compose logs -f app`
- Second terminal:
```
curl -i http://localhost:3000/api/fast
curl -i http://localhost:3000/api/slow
for i in $(seq 1 6); do curl -s http://localhost:3000/api/error; echo ""; done
```
- Observe the 500s contain `"message":"Simulated downstream failure"`

### Metrics Exposure & Scrape Health
- Open a browser window to `http://localhost:3000/metrics`
- Observe the HELP and TYPE messages
- Open a browser window to `http://localhost:9090/targets`
- State is `UP`, last scrape is below 5 seconds, and no errors

### Alerting Trigger & Synthetic Incident Test
- Open a browser window to `http://localhost:9090/alerts`
- Confirm both alerts are `INACTIVE`
- In a terminal
```
for i in $(seq 1 50); do
  curl -s http://localhost:3000/api/error > /dev/null &
  curl -s http://localhost:3000/api/slow > /dev/null &
  sleep 1
done
```
- Every 5-10 seconds refresh browser page
- `HighErrorRate` and `HighLatency` should transfer to `PENDING` and then to `FIRING`
- After test is over, `HighErrorRate` and `HighLatency` should transition back to `INACTIVE`

### Browser Console & Dashboard Health
- Open browser to `http://localhost:3000/api/fast`
- Open Inspect tools and navigate to Network
- Reload page
- Observe the `200` status
- Go to `http://localhost:3000/api/error`
- Refresh enough to see both `200` and `500` statuses
- Open browser to `http://localhost:3001`
- Login
- Go to Dashboards -> Web API -> RED Metrics
- Run Synthetic Incident code
