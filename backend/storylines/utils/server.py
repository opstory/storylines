import os
from typing import Optional
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from starlette.routing import Route
from contextlib import asynccontextmanager
from storylines.routes.cards import router as cards_api_router
from storylines.routes.organizations import router as organizations_api_router
from storylines.routes.workspaces import router as workspaces_api_router
from storylines.routes.api_keys import router as api_keys_router
from storylines.routes.websockets import router as websockets_api_router
from storylines.routes.storylines import router as storylines_api_router
from storylines.routes.attachments import router as attachments_api_router
from storylines.routes.audit import router as audit_api_router
from storylines.routes.admin import router as admin_api_router
from storylines.routes.auth import router as auth_api_router
from storylines.services.migration_service import MigrationService
from storylines.utils.config import setup_config
from storylines.utils.auth import setup_keycloak, close_keycloak
from storylines.utils.database import connect_to_mongo, close_mongo_connection
from storylines.utils.minio_client import connect_to_minio
from storylines.utils.logging_config import setup_logging, get_logger
from storylines.utils.scheduler import scheduler_service
from storylines.edition import CORE_EDITION, Edition
from storylines.mcp import build_mcp_endpoint
from storylines.change_events import (
    CardListener,
    ChangeEventsMiddleware,
    StorylineListener,
    set_card_listeners,
    set_storyline_listeners,
)


NAME = CORE_EDITION.name
VERSION = "1.47.1"


def build_server(
    is_dev: bool = False,
    prefix: str = "/api",
    config_file: str = "config.ini",
    serve_dist: bool = False,
    openapi_url: str = "/openapi.json",
    edition: Edition = CORE_EDITION,
    extra_routers: Optional[list[APIRouter]] = None,
    dist_dir: str = "dist",
    extra_document_models: Optional[list[type]] = None,
    card_listeners: Optional[list[CardListener]] = None,
    storyline_listeners: Optional[list[StorylineListener]] = None,
) -> FastAPI:
    """
    Build the Storylines FastAPI app.
    `edition`, `extra_routers`, `extra_document_models`, `card_listeners` and `storyline_listeners` are the
    extension points used by other editions (e.g. storylines-rte): extra routers are mounted under the same
    `prefix` as the core routes, before the SPA catch-all, extra Beanie document models are initialized with
    the core ones, and the listeners are called on each card or storyline change (see
    storylines.change_events).
    The MCP server (storylines.mcp) is served at `<prefix>/mcp`.
    """
    # The edition's own version when it has one, otherwise the core version
    version = edition.version or VERSION
    core_suffix = f" (core {VERSION})" if edition.version else ""

    # Display a welcome banner
    print("\033[1;34m" + "=" * 50 + "\033[0m")
    print("\033[1;36m" + edition.name + " APP\033[0m \033[1;32mv" + version + "\033[0m" + core_suffix)
    print("\033[1;34m" + "=" * 50 + "\033[0m")

    mcp_endpoint = build_mcp_endpoint(version=version)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # Setup the services
        setup_config(config_file)

        # Initialize logging
        setup_logging()
        logger = get_logger(__name__)

        # Startup
        logger.info("Starting application...")

        await setup_keycloak()
        connect_to_minio()
        await connect_to_mongo(extra_document_models)

        # Bring existing documents up to date with the current models
        await MigrationService.run_migrations()

        # Start the background scheduler
        scheduler_service.start_scheduler()

        logger.info("Application startup complete.")

        # In production mode, check if dist folder exists and log its contents
        if serve_dist and not os.path.exists(os.path.join(dist_dir, "index.html")):
            logger.error(f"'{dist_dir}' folder not found in production mode")
            raise RuntimeError(f"'{dist_dir}' folder not found in production mode")

        logger.info("openapi_url: " + openapi_url)
        logger.info("Application prefix: " + (prefix if len(prefix) > 0 else "None"))

        async with mcp_endpoint.lifespan():
            yield

        # Shutdown
        logger.info("Shutting down application...")

        # Stop the scheduler
        scheduler_service.stop_scheduler()

        await close_keycloak()
        await close_mongo_connection()
        logger.info("Application shutdown complete.")

    app = FastAPI(lifespan=lifespan, openapi_url=openapi_url)

    # Set API version
    app.version = version

    # Health route
    @app.get(f"{prefix}/health", tags=["Health"])
    async def health():
        return {
            "name": edition.name,
            "version": version,
            "core_version": VERSION,
            "edition": edition.id,
            "status": "ok",
        }

    # Card and storyline listeners, called once each response has been sent
    set_card_listeners(card_listeners or [])
    set_storyline_listeners(storyline_listeners or [])
    app.add_middleware(ChangeEventsMiddleware)

    # Add CORS middleware
    if is_dev:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
            # Lets the cross-origin dev frontend read the admin users total count
            expose_headers=["X-Total-Count"],
        )

    # Register routes
    app.include_router(organizations_api_router, prefix=prefix)
    app.include_router(workspaces_api_router, prefix=prefix)
    app.include_router(cards_api_router, prefix=prefix)
    app.include_router(storylines_api_router, prefix=prefix)
    app.include_router(api_keys_router, prefix=prefix)
    app.include_router(attachments_api_router, prefix=prefix)
    app.include_router(audit_api_router, prefix=prefix)
    app.include_router(admin_api_router, prefix=prefix)
    app.include_router(auth_api_router, prefix=prefix)
    app.include_router(websockets_api_router, prefix="/ws")
    for extra_router in extra_routers or []:
        app.include_router(extra_router, prefix=prefix)

    # MCP server (streamable HTTP), before the SPA catch-all
    app.router.routes.append(Route(f"{prefix}/mcp", endpoint=mcp_endpoint, methods=["GET", "POST", "DELETE"]))

    # Add tags description
    app.openapi_tags = [
        {"name": "Health"},
        {"name": "Organizations"},
        {"name": "Cards"},
        {"name": "Storylines"},
        {"name": "Collections"},
        {"name": "Attachments"},
        {"name": "Audit"},
        {"name": "Auth"},
        {"name": "Admin"},
        {"name": "API Keys"},
        {
            "name": "API Key Access",
            "description": "Endpoints that support API key authentication.",
        },
    ]

    # Serve the frontend dist folder if requested
    if serve_dist:
        # Root route first
        @app.get("/")
        async def serve_root():
            return FileResponse(path=os.path.join(dist_dir, "index.html"), media_type="text/html")

        # Catch-all route for SPA
        @app.get("/{full_path:path}")
        async def serve_spa(request: Request, full_path: str):
            # API routes should return 404
            if full_path.startswith("api/") or full_path.startswith("ws/"):
                raise HTTPException(status_code=404, detail="Not Found")

            # Serve static files from dist
            static_file_path = os.path.join(dist_dir, full_path)
            if os.path.isfile(static_file_path):
                return FileResponse(static_file_path)

            # Serve index.html for any other route
            return FileResponse(os.path.join(dist_dir, "index.html"))

    return app
