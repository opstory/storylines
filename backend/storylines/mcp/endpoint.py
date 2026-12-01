"""
The ASGI endpoint of the MCP server: authenticates each HTTP request, then hands it to the MCP session
manager.

Authentication happens before any MCP processing, so a missing or invalid key is an HTTP error (401 / 403)
that the MCP client reports when connecting, rather than a tool error the LLM has to interpret.
"""

from contextlib import asynccontextmanager
from contextvars import ContextVar
from typing import AsyncIterator, Optional

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import Receive, Scope, Send

from storylines.models.user import DualAuthUserInfo
from storylines.utils.dual_auth import verify_dual_auth

API_KEY_PREFIX = "sk_"

# The caller of the MCP request being processed, read by the tools (see current_user)
_current_user: ContextVar[Optional[DualAuthUserInfo]] = ContextVar("storylines_mcp_user", default=None)


def current_user() -> DualAuthUserInfo:
    """The authenticated caller of the current MCP request."""
    user_info = _current_user.get()
    if user_info is None:
        raise RuntimeError("No authenticated MCP request in progress")
    return user_info


async def authenticate(request: Request) -> DualAuthUserInfo:
    """Authenticates an MCP request like the REST API does (verify_dual_auth).

    A bearer token that is a Storylines API key (`sk_...`) is taken as an API key, for MCP clients that can
    only send bearer tokens (e.g. Open WebUI). Any other bearer token is a Keycloak token.
    Raises HTTPException (401 without credentials, 403 for an invalid API key) like the REST API.
    """
    api_key = request.headers.get("x-api-key")
    credentials = None

    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    token = token.strip()
    if scheme.lower() == "bearer" and token:
        if token.startswith(API_KEY_PREFIX) and api_key is None:
            api_key = token
        else:
            credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)

    return await verify_dual_auth(credentials=credentials, api_key=api_key)


class McpEndpoint:
    """ASGI app serving the MCP server over streamable HTTP, stateless (each request stands alone, so it can
    be served by any backend replica). `lifespan()` must be entered while the app runs."""

    def __init__(self, server: MCPServer):
        self.server = server
        # Builds the session manager. Authentication is ours (see __call__), and DNS rebinding protection is
        # off: without credentials a request is refused anyway, as on the REST API.
        server.streamable_http_app(
            stateless_http=True,
            json_response=True,
            transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
        )
        self.session_manager = server.session_manager

    @asynccontextmanager
    async def lifespan(self) -> AsyncIterator[None]:
        async with self.session_manager.run():
            yield

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            user_info = await authenticate(Request(scope))
        except HTTPException as exc:
            response = JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)
            await response(scope, receive, send)
            return

        # The tasks the session manager starts for this request copy this context, so the tools see the caller
        token = _current_user.set(user_info)
        try:
            await self.session_manager.handle_request(scope, receive, send)
        finally:
            _current_user.reset(token)


def build_mcp_endpoint(version: str = "") -> McpEndpoint:
    from storylines.mcp.tools import build_mcp_server

    return McpEndpoint(build_mcp_server(version=version))
