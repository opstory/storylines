---
sidebar_position: 1
---

# Getting Started

> From zero to your first Storyline in 2 minutes

---

To run locally, start it with Docker Compose:
```bash
docker compose -f docker-compose.yaml --env-file .env up -d --build
```

For a setup without authentication:

```bash
APP_AUTH_ENABLED=false FRONTEND_AUTH_ENABLED=false docker compose --env-file .env up -d --build
```

In this mode the app logs in automatically as `user@storylines.com` and Keycloak is not required.

:::note

- Open url: http://localhost:8000 (login: admin/admin)

:::

:::info

Other services:
- Keycloak: http://localhost:8085 (default admin/admin)
- MongoDB: mongodb://admin:password@localhost:27018
- Garage (S3 API): http://localhost:3900 (see `garage/garage.toml` and the `garage-init` bootstrap service for credentials)

:::

All are configured in the project root `docker-compose.yaml` file.

---

## Next Steps

Now that you've completed the quick start:

1. **[User guide](../02_user/01_shifts/01_start_shift.md)** — Discover features in the user interface
2. **[Admin guide](../03_administrator/01_deployment.md)** — System configuration for production
3. **[Developer guide](../04_developer/01_setup.md)** — Setup dev environment

---
