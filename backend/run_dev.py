"""Windows-safe development server launcher for FastAPI + psycopg AsyncPostgresSaver.

Uvicorn on Windows creates a ProactorEventLoop before importing app.main, which
causes psycopg async to fail and fall back to MemorySaver. Running Uvicorn inside
an explicit SelectorEventLoop keeps durable LangGraph checkpoints active locally.
"""

import asyncio
import sys

import uvicorn


def main() -> None:
    config = uvicorn.Config(
        "app.main:app",
        host="127.0.0.1",
        port=8000,
        reload=False,
    )
    server = uvicorn.Server(config)
    if sys.platform == "win32":
        asyncio.run(server.serve(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(server.serve())


if __name__ == "__main__":
    main()
