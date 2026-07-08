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
- MinIO: http://localhost:9000 (default minioadmin/minioadmin)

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
2. Go to the [realm settings](http://localhost:8085/admin/master/console/#/master/realm-settings) and import the realm from the file `deployment/keycloak/storylines-realm.json` using the Action/Partial Import feature.

### Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn dev:app --reload --port 8080
```

API documentation: http://localhost:8080/docs

### Frontend

```bash
cd frontend
npm i
npm run serve
```

Frontend: http://localhost:4200/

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
