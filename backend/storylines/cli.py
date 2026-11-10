import argparse
from typing import Callable, Optional

import uvicorn
from fastapi import FastAPI

from storylines.utils.server import build_server

################################################################################


def main(argv: Optional[list[str]] = None, server_factory: Callable[..., FastAPI] = build_server):
    """
    Command line entry point.
    `server_factory` lets another edition (e.g. storylines-rte) reuse this CLI with its own app factory,
    as long as it accepts the same keyword arguments as build_server.
    """
    parser = argparse.ArgumentParser(description="cli")
    parser.add_argument("--config", dest="config", metavar="config", default="config.ini", help="config")
    subparsers = parser.add_subparsers(title="commands", dest="cmd")
    server = subparsers.add_parser("server", help="run server")
    server.add_argument("--dev", dest="dev", action="store_true")
    server.add_argument("--prefix", dest="prefix", metavar="prefix", default="", help="api prefix")
    server.add_argument(
        "--openapi",
        dest="openapi_url",
        metavar="openapi_url",
        default="/docs/api/openapi.json",
        help="openapi_url",
    )
    server.add_argument("--port", dest="port", metavar="port", default=8080, help="port")
    server.add_argument(
        "--serve-dist",
        dest="serve_dist",
        action="store_true",
        help="serve dist folder",
        default=False,
    )
    args = parser.parse_args(argv)

    if args.cmd == "server":
        app = server_factory(
            is_dev=args.dev,
            prefix=args.prefix,
            config_file=args.config,
            serve_dist=args.serve_dist,
            openapi_url=args.openapi_url,
        )
        uvicorn.run(app, host="0.0.0.0", port=int(args.port))

    else:
        parser.print_help()


################################################################################
