---
sidebar_position: 1
---

# Development setup

> Get Storylines running on your machine in 5 minutes

---

## Prerequisites Checklist

Before installing, ensure you have:

| Requirement | Version | Check Command      | Purpose              |
| ----------- | ------- | ------------------ | -------------------- |
| **Docker**  | 24+     | `docker --version` | Databases deployment |
| **Node.js** | 18+     | `node --version`   | Frontend env         |
| **Python**  | 3.10+   | `python --version` | Backend env          |

---

### Peripheral services

- MongoDB: mongodb://admin:password@localhost:27017
- SeaweedFS (S3): http://localhost:8333 (default minioadmin/minioadmin), admin UI http://localhost:23646

Keycloak is optional and only needed when auth is enabled:

- Keycloak: http://localhost:8085 (default admin/admin)

---

### Getting started

All are configured in the project root `docker-compose-dev.yaml` file.

```bash
docker compose -f docker-compose-dev.yaml up -d
```

Run the backend and frontend without auth by exporting:

```bash
export APP_AUTH_ENABLED=false
export FRONTEND_AUTH_ENABLED=false
```

In that mode the app uses the default local user `user@storylines.com`.

### Config

```bash
cp backend/config.ini.example backend/config.ini

# Edit the config.ini file if needed
nano backend/config.ini
```

#### Setup Keycloak

Skip this section when auth is disabled.

1. Login to Keycloak admin console: http://localhost:8085/admin/master/console/ with `admin`/`admin`
2. Create a client with the following settings:
   - Client ID: `storylines-app`
   - Root URL: `http://localhost:4200`
   - Valid Redirect URIs:
     - `http://localhost:4200/*`
     - `http://localhost:8080/*`

### Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn dev:app --reload --port 8080
```

API documentation: http://localhost:8080/docs

Health check: http://localhost:8080/api/health (returns the app name, version and status)

### Frontend

```bash
cd frontend
npm i --legacy-peer-deps
npm run serve
```

Frontend: http://localhost:4200/

## Default user

You can use the default user `admin` `admin` to log in to the app, this is the default Storylines admin user. You can also create a new user in the Keycloak admin console and use the admin role to assign organizations or admin privileges to the new user.

---

# Troubleshootings

:::tip

### Export keycloak configuration

:::

- Realm export, log into running the keycloak container:

```bash
docker exec -it --user root keycloak-service sh
cp -rp /opt/keycloak/data/h2 /tmp
/opt/keycloak/bin/kc.sh export --dir /opt/keycloak/data/import --optimized --realm storylines --db-url 'jdbc:h2:file:/tmp/h2/keycloakdb;NON_KEYWORDS=VALUE'
```

- Realm import, change docker command:

```bash
command: start-dev --import-realm --dir /opt/keycloak/data/import
```
