"""
MCP server: exposes Storylines (organizations, workspaces, cards, collections, storylines) as tools for LLM
clients (Claude Code, Open WebUI, ...), over the MCP streamable HTTP transport at `<prefix>/mcp`.

Clients authenticate like on the REST API, with a header the MCP client sends on every request: `X-API-Key:
sk_...`, `Authorization: Bearer sk_...` (for clients that only send bearer tokens) or a Keycloak bearer
token. The tools call core's route handlers, so they apply the same access checks, audit logs and WebSocket
events as the REST API.
"""

from storylines.mcp.endpoint import McpEndpoint, build_mcp_endpoint

__all__ = ["McpEndpoint", "build_mcp_endpoint"]
