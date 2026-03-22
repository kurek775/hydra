"""
HYDRA Web Server — FastAPI backend serving REST + WebSocket endpoints.

Bridges the orchestrator to the React frontend. Creates sessions, streams
agent output in real time, and serves audit reports.
"""

import asyncio
import io
import json
import logging
import shutil
import sys
import zipfile
from pathlib import Path
from typing import Dict, Optional, Set

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel

# Add project root to path so we can import orchestrator
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import orchestrator as orch

logger = logging.getLogger("hydra.server")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")

app = FastAPI(title="HYDRA", version="1.0.0")

# CORS for local frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:3000", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# WebSocket connection management
# ---------------------------------------------------------------------------

# session_id -> set of connected WebSocket clients
active_connections: Dict[str, Set[WebSocket]] = {}

# session_id -> list of all broadcast lines (buffer for late joiners)
session_buffers: Dict[str, list] = {}


async def broadcast_to_session(session_id: str, message: dict) -> None:
    """Send a message to all WebSocket clients watching a session."""
    if session_id not in session_buffers:
        session_buffers[session_id] = []
    session_buffers[session_id].append(message)

    if session_id not in active_connections:
        return

    dead: Set[WebSocket] = set()
    for ws in active_connections[session_id]:
        try:
            await ws.send_json(message)
        except Exception:
            dead.add(ws)

    active_connections[session_id] -= dead


# ---------------------------------------------------------------------------
# Request/response models
# ---------------------------------------------------------------------------

class SessionCreate(BaseModel):
    prompt: str
    name: Optional[str] = None


class SessionResponse(BaseModel):
    session_id: str
    status: str


class CycleResponse(BaseModel):
    status: str
    cycle: int


# ---------------------------------------------------------------------------
# REST endpoints
# ---------------------------------------------------------------------------

@app.post("/sessions", response_model=SessionResponse)
async def create_session(body: SessionCreate):
    """Create a new session and start the pipeline."""
    if not body.prompt.strip():
        raise HTTPException(status_code=422, detail="Prompt cannot be empty")

    session_id = orch.generate_session_id()
    name = (body.name or "").strip()

    asyncio.create_task(
        orch.run_pipeline(
            session_id,
            body.prompt.strip(),
            lambda msg: broadcast_to_session(session_id, msg),
            name=name,
        )
    )

    return SessionResponse(session_id=session_id, status="created")


@app.get("/sessions")
async def list_sessions():
    """List all sessions with their current state."""
    sessions_dir = orch.SESSIONS_DIR
    if not sessions_dir.exists():
        return []

    result = []
    for entry in sorted(sessions_dir.iterdir()):
        if not entry.is_dir() or entry.name.startswith("."):
            continue
        state_file = entry / "state.json"
        if state_file.exists():
            try:
                data = json.loads(state_file.read_text())
                result.append(data)
            except (json.JSONDecodeError, OSError):
                continue

    return result


@app.get("/sessions/{session_id}")
async def get_session(session_id: str):
    """Get session detail including state.json."""
    state_file = orch.SESSIONS_DIR / session_id / "state.json"
    if not state_file.exists():
        raise HTTPException(status_code=404, detail="Session not found")

    return json.loads(state_file.read_text())


@app.get("/sessions/{session_id}/report")
async def get_report(session_id: str):
    """Return the audit report markdown."""
    report_file = orch.SESSIONS_DIR / session_id / "reports" / "audit.md"
    if not report_file.exists():
        raise HTTPException(status_code=404, detail="Report not yet available")

    return PlainTextResponse(
        content=report_file.read_text(),
        media_type="text/markdown",
    )


@app.post("/sessions/{session_id}/cycle", response_model=CycleResponse)
async def trigger_cycle(session_id: str):
    """Trigger a new cycle for the session."""
    state_file = orch.SESSIONS_DIR / session_id / "state.json"
    if not state_file.exists():
        raise HTTPException(status_code=404, detail="Session not found")

    state = orch.load_state(session_id)
    if state.stage != orch.Stage.USER_REVIEW:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot start new cycle: session is in stage '{state.stage}', expected 'user_review'",
        )

    asyncio.create_task(
        orch.trigger_cycle(
            session_id,
            lambda msg: broadcast_to_session(session_id, msg),
        )
    )

    return CycleResponse(status="cycle_started", cycle=state.cycle + 1)


@app.post("/sessions/{session_id}/complete")
async def complete_session(session_id: str):
    """Mark session as done and serve the built app."""
    state_file = orch.SESSIONS_DIR / session_id / "state.json"
    if not state_file.exists():
        raise HTTPException(status_code=404, detail="Session not found")

    orch.mark_complete(session_id)

    # Auto-serve the built app
    port = await orch.serve_app(
        session_id,
        lambda msg: broadcast_to_session(session_id, msg),
    )

    app_url = f"http://127.0.0.1:{port}" if port else None
    return {"status": "complete", "app_url": app_url}


@app.post("/sessions/{session_id}/retry")
async def retry_session(session_id: str):
    """Retry a failed session from the beginning."""
    state_file = orch.SESSIONS_DIR / session_id / "state.json"
    if not state_file.exists():
        raise HTTPException(status_code=404, detail="Session not found")

    state = orch.load_state(session_id)
    if state.stage != orch.Stage.ERROR:
        raise HTTPException(status_code=400, detail=f"Session is not in error state (current: {state.stage})")

    asyncio.create_task(
        orch.retry_session(
            session_id,
            lambda msg: broadcast_to_session(session_id, msg),
        )
    )

    return {"status": "retrying", "prompt": state.prompt}


@app.delete("/sessions/{session_id}")
async def delete_session(session_id: str):
    """Delete a session and all its files."""
    session_dir = orch.SESSIONS_DIR / session_id
    if not session_dir.exists():
        raise HTTPException(status_code=404, detail="Session not found")

    # Stop app server if running
    await orch.stop_app_server(session_id)

    # Remove WebSocket buffers
    session_buffers.pop(session_id, None)

    # Delete session directory
    shutil.rmtree(session_dir, ignore_errors=True)

    return {"status": "deleted"}


@app.get("/sessions/{session_id}/download")
async def download_app(session_id: str):
    """Download the built app as a zip file."""
    app_dir = orch.SESSIONS_DIR / session_id / "app"
    if not app_dir.exists() or not any(app_dir.iterdir()):
        raise HTTPException(status_code=404, detail="No app files to download")

    # Get session name for the filename
    state = orch.load_state(session_id)
    filename = f"{state.name or session_id}-app.zip"

    # Create zip in memory
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(app_dir.rglob("*")):
            if file_path.is_file():
                arcname = file_path.relative_to(app_dir)
                zf.write(file_path, arcname)

    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# WebSocket endpoint
# ---------------------------------------------------------------------------

@app.websocket("/sessions/{session_id}/stream")
async def stream_session(websocket: WebSocket, session_id: str):
    """Stream agent output lines in real time for a session."""
    await websocket.accept()

    if session_id not in active_connections:
        active_connections[session_id] = set()
    active_connections[session_id].add(websocket)

    try:
        # Send buffered output to late joiners
        if session_id in session_buffers:
            for msg in session_buffers[session_id]:
                await websocket.send_json(msg)

        while True:
            await websocket.receive_text()

    except WebSocketDisconnect:
        pass
    finally:
        if session_id in active_connections:
            active_connections[session_id].discard(websocket)
            if not active_connections[session_id]:
                del active_connections[session_id]
