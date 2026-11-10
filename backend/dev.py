from storylines.utils.server import build_server

app = build_server(is_dev=True, prefix="/api", config_file="config.ini")
