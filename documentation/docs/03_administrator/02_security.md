---
sidebar_position: 3
---

# Security

> **Securing Your Deployment**

This guide covers security considerations for production deployments.

---

Cyber security is a major concern for Storylines. The security is ensured by the following measures:

## Code analysis 

The code is analyzed at each commit by a static code analyzer (Sonar Cloud). The code is also regularly reviewed by the development team or by external security experts.

Each modification is done via a pull request and is reviewed by at least one other developer.

## Security Updates

Storylines is regularly updated to integrate the latest security patches. To achieve this:

 - Mend Bolt for GitHub is used to monitor Storylines's dependencies and to receive notifications about any security updates.
 - GitHub Dependabot is used to check for vulnerabilities in Storylines's dependencies.
 - GitHub Code Scanning is used to check for vulnerabilities in the Docker images.

## Vulnerability Reporting

GitHub's "Private Security Advisories" feature is used to report vulnerabilities.

## Delivery Security

Code is maintained in a public repository on GitHub, ensuring transparency and collaboration.

To maintain the security of the delivery, the following measures are implemented:
- Regular review of the list of users with access to the repository.
- Only a restricted number of users have the necessary permissions to:
   ** Merge code into the main branch.
   ** Push Docker images to the DockerHub registry.
   ** Push libraries to Maven Central.

To ensure code quality and security, the following practices are enforced:
- All modifications to the main branch are done through pull requests.
- Each pull request is reviewed by at least one other developer.
- Each commit pushed to a feature branch must be signed by the developer.
- Release tags on GitHub are signed for authenticity.

Additionally, the OpenSSF Scorecard tool (https://github.com/ossf/scorecard) is used to monitor the security of the supply chain configuration in GitHub.

These measures help maintain the integrity and security.

## Deployment Security

The tool is to be used in a production environment, to do so the software shall be deployed by end user in a secure way.

### TLS/SSL

Storylines is designed to be used with TLS/SSL. However, the default configuration provided by Storylines does not implement it, as it is intended for demonstration or development purposes only. The implementation of TLS/SSL MUST be handled by the end user, either by configuring the web-ui component to implement HTTPS or by using a proxy that implements HTTPS.

### Inter-Services Communication

The services within Storylines communicate with each other using HTTP. This communication is not encrypted. The components should not be exposed to the internet and should be deployed in a secure network, either by:
-  Using a single instance with docker compose that does not expose the services to the outside world
-  Using a Kubernetes cluster with a private network

### Keycloak 

Keycloak is used to manage the authentication for the reference installation. The configuration provided by Storylines is intended for demonstration or development purposes only. The production configuration of Keycloak MUST be handled by the end user. Users can also choose another solution to manage authentication, as it is designed to be compatible with any OIDC provider.

Storylines also supports a no-auth mode controlled by `APP_AUTH_ENABLED=false` and `FRONTEND_AUTH_ENABLED=false`. This bypasses Keycloak and logs every session in as `user@storylines.com`.

### MongoDB

MongoDB is used to store OperatorFabric's data. The configuration provided by OperatorFabric is intended for demonstration or development purposes only. The production configuration of MongoDB MUST be handled by the end user.

### Access to card publication without authentication

It is possible, by configuration, to bypass authentication for third-party tool card sending. This option is only there for legacy purposes and shall not be used in a production environment.

---

## Security audit 

Storylines undergoes a security audit sponsored by OSTIF (Open Source Technology Improvement Fund). The result of the audit is publicly available on the OSTIF website.

Prior to the publication of the report, the OperatorFabric team fixed all the issues found by the audit.

---

## Network Security

### TLS Configuration

**Always use HTTPS in production.** Storylines doesn't handle TLS directly; use a reverse proxy.

---

## Authentication

### API Key Authentication

Storylines supports API key authentication via headers:

```bash
# Via X-API-Key header
curl -H "X-API-Key: your-secret-key" http://localhost:8080/api/v1/cards

# Via Authorization Bearer
curl -H "Authorization: Bearer your-secret-key" http://localhost:8080/api/v1/cards
```

### MCP Server

Storylines serves an [MCP](https://modelcontextprotocol.io) (Model Context Protocol) server at `/api/mcp` (streamable HTTP transport). AI assistants such as Claude Code or Open WebUI use it to read and update organizations' workspaces: cards, collections and storylines.

The MCP server authenticates every request like the REST API, with an API key or a Keycloak token. The MCP client sends the key with each request; the AI model never sees it. The assistant gets the rights of the key, so give it a workspace- or organization-level key to limit what it can reach. A missing key is refused with `401` and an invalid key with `403` when the client connects.

The key is accepted in the `X-API-Key` header, or as a bearer token (`Authorization: Bearer sk_...`) for clients that can only send bearer tokens, such as Open WebUI.

```bash
# Claude Code
claude mcp add --transport http storylines https://storylines.example.com/api/mcp --header "X-API-Key: sk_..."
```

Or in a project's `.mcp.json`, each user's key being read from the `STORYLINES_API_KEY` environment variable:

```json
{
  "mcpServers": {
    "storylines": {
      "type": "http",
      "url": "https://storylines.example.com/api/mcp",
      "headers": { "X-API-Key": "${STORYLINES_API_KEY}" }
    }
  }
}
```

Users find these instructions, with their server's URL, in Settings > API keys.

### External Authentication Proxy

For production, you will be able to use an external authentication proxy (NOT_IMPLEMENTED_YET).

**OAuth2 Proxy (for SSO)**:

```yaml
# docker-compose.yml
oauth2-proxy:
  image: quay.io/oauth2-proxy/oauth2-proxy
  environment:
    OAUTH2_PROXY_PROVIDER: oidc
    OAUTH2_PROXY_OIDC_ISSUER_URL: https://auth.example.com
    OAUTH2_PROXY_CLIENT_ID: storylines
    OAUTH2_PROXY_CLIENT_SECRET: ${OAUTH_SECRET}
    OAUTH2_PROXY_COOKIE_SECRET: ${COOKIE_SECRET}
    OAUTH2_PROXY_UPSTREAMS: http://storylines:8080
  ports:
    - "4180:4180"
```

### Secret Management

Backend can use production-ready secret management instead of raw environnement variable (NOT_IMPLEMENTED_YET):

**Never commit secrets to Git.**

| Secret           | Storage Recommendation     |
| ---------------- | -------------------------- |
| `LLM_API_KEY`    | Vault, Kubernetes Secret   |
| API keys         | Database (hashed)          |
| JWT signing key  | Vault, environment         |

**HashiCorp Vault Example**:

```bash
# Store secrets
vault kv put secret/storylines \
  llm_api_key="sk-..." \

# Retrieve in application
export LLM_API_KEY="$(vault kv get -field=llm_api_key secret/storylines)"
```

---

## Authorization

### Role-Based Access (Future)

Planned RBAC roles (NOT_IMPLEMENTED_YET):

| Role     | Permissions         |
| -------- | ------------------- |
| `admin`  | All operations      |
| `editor` | Upload, query, view |
| `viewer` | Query, view only    |
| `api`    | Programmatic access |

---

## Logging & Auditing

### Security Logging

logs security events (NOT_IMPLEMENTED_YET):

| Event         | Log Level | Example                              |
| ------------- | --------- | ------------------------------------ |
| Auth success  | INFO      | `user=X authenticated`               |
| Auth failure  | WARN      | `invalid_api_key from IP`            |
| Rate limited  | WARN      | `rate_limit_exceeded user=X`         |
| Access denied | WARN      | `access_denied tenant=X workspace=Y` |
| Admin action  | INFO      | `workspace_deleted by user=X`        |

---

## Security Incidents

### Response Procedure

1. **Detect**: Monitor for anomalies
2. **Contain**: Disable compromised credentials
3. **Investigate**: Review logs
4. **Remediate**: Patch vulnerabilities
5. **Communicate**: Notify affected parties
6. **Document**: Post-incident review

### Contact

For security vulnerabilities, contact: support@irt-systemx.fr

---

## See Also

- [Deployment Guide](../03_administrator/01_deployment.md) - Production setup
- [Security Guide](../03_administrator/02_security.md) - Security setup
- [Monitoring Guide](../03_administrator/03_monitoring.md) - Observability setup
- [Troubleshooting](../03_administrator/04_troubleshooting.md) - Common issues
