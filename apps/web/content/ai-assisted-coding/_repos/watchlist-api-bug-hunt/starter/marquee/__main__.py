"""Replay a recorded session and print every answer: python3 -m marquee [session.json]"""
import asyncio
import json
import sys
from pathlib import Path

from marquee.app import DATA_DIR, create_app
from marquee.clock import FakeClock


async def replay(path: Path) -> None:
    app = create_app(DATA_DIR, clock=FakeClock())
    for request in json.loads(path.read_text(encoding="utf-8")):
        response = await app.handle(request)
        print(f"{request['method']:6} {request['path']} -> {response['status']}")
        if response["body"] is not None:
            print("       " + json.dumps(response["body"])[:150])


if __name__ == "__main__":
    asyncio.run(replay(Path(sys.argv[1]) if len(sys.argv) > 1 else DATA_DIR / "session.json"))
