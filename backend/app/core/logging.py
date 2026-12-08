from __future__ import annotations

import logging
import sys


def configure_logging(debug: bool = False) -> None:
    """Configure structured console logging for the FastAPI application."""
    level = logging.DEBUG if debug else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        stream=sys.stdout,
        force=True,
    )
