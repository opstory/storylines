---
sidebar_position: 4
---

# Monitoring

> **Observability for Deployments**

This guide covers monitoring, logging, and alerting in production environments.

---

## Health Endpoints

Storylines provides built-in health endpoints:

| Endpoint          | Purpose        | Response             |
| ----------------- | -------------- | -------------------- |
| `GET /api/health` | Basic liveness | `{ "status": "ok" }` |

### Basic Health Check

```bash
curl http://localhost:8080/api/health
```

```json
{
  "status": "ok",
  "version": "...",
  ...
}
```
