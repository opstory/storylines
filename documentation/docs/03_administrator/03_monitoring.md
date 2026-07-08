---
sidebar_position: 4
---

# Monitoring

> **Observability for Deployments**

This guide covers monitoring, logging, and alerting in production environments.

---

## Health Endpoints

Storylines provides built-in health endpoints:

| Endpoint            | Purpose             | Response              |
| ------------------- | ------------------- | --------------------- |
| `GET /health`       | Basic liveness      | `{ "status": "ok" }`  |
| `GET /health/ready` | Readiness check     | Database status |
| `GET /health/live`  | Kubernetes liveness | Process check         |

### Basic Health Check

```bash
curl http://localhost:8080/health
```

```json
{
  "status": "ok",
  "version": "0.1.0",
  "storage_mode": "mongodb"
}
```

### Readiness Check

```bash
curl http://localhost:8080/health/ready
```

```json
{
  "status": "ready",
  "checks": {
    "database": "ok",
    "iam_provider": "ok"
  }
}
```

---

## See Also

- [Deployment Guide](../03_administrator/01_deployment.md) - Production setup
- [Security Guide](../03_administrator/02_security.md) - Security setup
- [Monitoring Guide](../03_administrator/03_monitoring.md) - Observability setup
- [Troubleshooting](../03_administrator/04_troubleshooting.md) - Common issues

