---
sidebar_position: 5
---

# Troubleshooting

> **Diagnosing and Resolving Common Issues**

This guide helps you identify and fix common problems when running.

---

## Overview

This guide helps operators troubleshoot common issues in the deployment pipeline. 
It covers diagnostic commands, common failure modes, and repair strategies.

---

## Common Issues

### Internet proxy

Check that your proxy is configured for Docker. You can edit `~/.docker/config.json` to set your proxy information:
```
{
  "proxies": {
    "default": {
      "httpProxy": "http://proxy.company.com:8080",
      "httpsProxy": "http://proxy.company.com:8080",
      "noProxy": "localhost,127.0.0.1,.company.com"
    }
  }
}
```

Then you may have to restart docker (beware it will shutdown all your running container):
```
sudo systemctl restart docker
```

After proxy configuration, docker must be able to fetch requirements and build the docker images when you run the `docker-compose.yaml`.
This file set specific `no_proxy` settings, to make sure that the containers of the platform are able to connect to each other (ex: backend must connect to mongo)

## Quick Diagnostics

### Service Status

```bash
# Check all services
docker ps -a

# Check Keycloak
docker logs keycloak

# Check Mongo
docker logs mongo
```

### Check Keycloak

```bash
TKN=`curl --insecure -X POST -d 'client_id=storylines-app' -d 'username=admin' -d 'password=admin' -d 'grant_type=password' -d 'scope=openid' https://app.storylines:8000/auth/realms/storylines/protocol/openid-connect/token | jq -r .access_token`
curl --insecure -X GET -H 'accept: application/json' -H "Authorization: Bearer $TKN" https://app.storylines:8000/api/auth/me 
```

---

## See Also

- [Deployment Guide](../03_administrator/01_deployment.md) - Production setup
- [Security Guide](../03_administrator/02_security.md) - Security setup
- [Monitoring Guide](../03_administrator/03_monitoring.md) - Observability setup
- [Troubleshooting](../03_administrator/04_troubleshooting.md) - Common issues
