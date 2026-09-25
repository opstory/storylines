---
sidebar_position: 1
---

# Deployment

> **Deploying to Production**

This guide covers deploying in production environments, from single-server setups to containerized deployments.

---

## Deployment Options

| Option              | Complexity | Best For                             |
| ------------------- | ---------- | ------------------------------------ |
| Docker Compose      | Medium     | Standard production deployments      |
| Kubernetes          | High       | Scale, high availability, enterprise |

---

## Prerequisites

### Required

- Docker

### Recommended

- 4+ CPU cores
- 8GB+ RAM (16GB for large corpora)
- SSD storage
- Docker (for containerized deployments)

---

## Option 1: Docker

To deploy the application in the public instance:

1. Login to Harbor registry:

```bash
docker login harbor.irtsysx.fr
```

2. Build the app docker image with the production configuration:

```bash
docker build --no-cache --build-arg KEYCLOAK_URL=https://keycloak.irtsysx.fr/auth \
             --build-arg KEYCLOAK_REALM=SystemX360 \
             --build-arg KEYCLOAK_CLIENT_ID=storylines \
             -t storylines-public .
```

3. Tag and push the image to Harbor:

Make sure to replace `x.x.x` with the version number from `frontend/package.json`.

4. Push the image:

```bash
   docker push harbor.irtsysx.fr/techlab-rte/storylines/app-storylines:x.x.x
```

5. Edit the version in the helm chart:

```bash
# Git clone the helm chart repository if not done yet
git clone git@git.irt-systemx.fr:sw-do/charts/storylines-chart.git
```

6. Edit the image.tag in the `values/values.ovh.yaml` file to match the pushed version.

7. Commit and push the changes **in a new branch**.

8. Create a merge request to the `main` branch (protected), and request a review by the a member of the DevOps team.

The public instance will be updated automatically after the merge, and should be available at: https://storylines.irtsysx.fr/

---

# Configuration

> **Complete Configuration Options**

Storylines is configured through environment variables and a `config.ini` file.
This reference covers all available options.

---

## Environment Variables

### Core Settings

Backend can be configured (NOT_IMPLEMENTED_YET):

| Variable         | Type    | Default            | Description             |
| ---------------- | ------- | ------------------ | ----------------------- |
| `HOST`           | String  | `0.0.0.0`          | Server bind address     |
| `PORT`           | Integer | `8080`             | Server port             |
| `STORYLINES_LOG` | String  | `storylines=debug` | Log level filter        |
| `WORKER_THREADS` | Integer | CPU count          | Background task workers |

### Environment variables:

```yaml
APP_AUTH_ENABLED: true
FRONTEND_AUTH_ENABLED: true
KEYCLOAK__URL: http://172.17.0.1:8085
KEYCLOAK__REALM: master
KEYCLOAK__CLIENT_ID: storylines
MONGODB__URL: mongodb://admin:password@172.17.0.1:27017
MONGODB__DATABASE: storylines
MINIO__ENDPOINT: localhost:3900
MINIO__ACCESS_KEY: <garage access key, see garage-init bootstrap>
MINIO__SECRET_KEY: <garage secret key, see garage-init bootstrap>
MINIO__SECURE: false
MINIO__REGION: garage
```

```bash
docker run -p 8080:8080 -e APP_AUTH_ENABLED=true \
                   -e KEYCLOAK__URL=http://localhost:8085 \
                   -e KEYCLOAK__REALM=master \
                   -e KEYCLOAK__CLIENT_ID=storylines \
                   -e MONGODB__URL=mongodb://admin:password@localhost:27017 \
                   -e MONGODB__DATABASE=storylines \
                   -e MINIO__ENDPOINT=localhost:3900 \
                   -e MINIO__ACCESS_KEY=<garage access key> \
                   -e MINIO__SECRET_KEY=<garage secret key> \
                   -e MINIO__SECURE=false \
                   -e MINIO__REGION=garage \
                   storylines-app
```

This will build the application and run it in a Docker container, exposing it on port 80.
You can then access the application by navigating to `http://localhost/` in your browser.

Set `APP_AUTH_ENABLED=false` and `FRONTEND_AUTH_ENABLED=false` to run without authentication. In that mode, all sessions use the seeded default account `user@storylines.com`.

---

## Shared Services

### Mongo

### Keycloak

### Garage

---

## Backup & migration

### Data migration

### Upgrading

---

## See Also

- [Deployment Guide](../03_administrator/01_deployment.md) - Production setup
- [Security Guide](../03_administrator/02_security.md) - Security setup
- [Monitoring Guide](../03_administrator/03_monitoring.md) - Observability setup
- [Troubleshooting](../03_administrator/04_troubleshooting.md) - Common issues

