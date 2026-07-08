#!/usr/bin/env python

import argparse
import uvicorn
from utils.server import build_server

################################################################################

##
# MAIN
##
if __name__ == "__main__":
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
    args = parser.parse_args()

    if args.cmd == "server":
        app = build_server(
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
