import sys

import uvicorn

from .config import config

# Client addresses are worked out in limits.py, so uvicorn must not rewrite them.
uvicorn.run(
    "app.main:app",
    host=config.host,
    port=config.port,
    proxy_headers=False,
    server_header=False,
    reload="--reload" in sys.argv,
    reload_dirs=["app"] if "--reload" in sys.argv else None,
    log_level="warning" if config.demo else "info",
)
