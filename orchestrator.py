"""
HYDRA Orchestrator — State machine that chains Claude Code agents via filesystem message passing.

Watches session directories, reads STAGE headers from outbox files, decides which agent
to wake next, spawns Claude Code as subprocesses, and streams output via a broadcast callback.
"""

import asyncio
import json
import logging
import os
import re
import signal
import socket
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Awaitable, Callable, Optional

logger = logging.getLogger("hydra.orchestrator")

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
AGENTS_DIR = BASE_DIR / "agents"
SESSIONS_DIR = BASE_DIR / "sessions"

MAX_CYCLES = int(os.environ.get("HYDRA_MAX_CYCLES", "5"))
MAX_REVISIONS = 2
APP_SERVE_PORT = int(os.environ.get("HYDRA_APP_PORT", "8080"))

AGENT_NAMES = ["manager", "architect", "defender", "builder", "inspector", "destroyer", "auditor"]

MAX_DEFENDER_ROUNDS = 2
MAX_INSPECTOR_ROUNDS = 3

# Track running app server processes per session
_app_servers: dict[str, asyncio.subprocess.Process] = {}


class Stage(str, Enum):
    INTAKE = "intake"
    NEEDS_CLARIFICATION = "needs_clarification"
    ARCHITECT_READY = "architect_ready"
    ARCHITECT_DONE = "architect_done"
    ARCHITECT_REVISION = "architect_revision"
    # Defender reviews plan
    DEFENDER_REVIEW = "defender_review"
    DEFENDER_DONE = "defender_done"
    PLAN_APPROVED = "plan_approved"
    # Manager splits plan into phases
    PLAN_PHASED = "plan_phased"
    BUILD_READY = "build_ready"
    DESTROY_READY = "destroy_ready"
    BUILDER_DONE = "builder_done"
    # Inspector reviews code
    INSPECTOR_REVIEW = "inspector_review"
    INSPECTOR_DONE = "inspector_done"
    BUILDER_REVISION = "builder_revision"
    CODE_APPROVED = "code_approved"
    DESTROYER_DONE = "destroyer_done"
    AUDIT_READY = "audit_ready"
    AUDIT_DONE = "audit_done"
    USER_REVIEW = "user_review"
    COMPLETE = "complete"
    ERROR = "error"


# ---------------------------------------------------------------------------
# Session state
# ---------------------------------------------------------------------------

@dataclass
class SessionState:
    session_id: str
    cycle: int = 1
    stage: str = "intake"
    parallel: list = field(default_factory=list)
    started_at: str = ""
    updated_at: str = ""
    error: Optional[str] = None
    revision_count: int = 0
    defender_rounds: int = 0
    inspector_rounds: int = 0
    prompt: str = ""
    name: str = ""


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _session_dir(session_id: str) -> Path:
    return SESSIONS_DIR / session_id


def load_state(session_id: str) -> SessionState:
    """Read state.json for a session."""
    state_file = _session_dir(session_id) / "state.json"
    data = json.loads(state_file.read_text())
    return SessionState(**{k: v for k, v in data.items() if k in SessionState.__dataclass_fields__})


def save_state(state: SessionState) -> None:
    """Atomically write state.json (write to .tmp then rename)."""
    state.updated_at = _now_iso()
    state_file = _session_dir(state.session_id) / "state.json"
    tmp_file = state_file.with_suffix(".tmp")
    tmp_file.write_text(json.dumps(asdict(state), indent=2))
    tmp_file.rename(state_file)


def create_session(session_id: str, prompt: str, name: str = "") -> SessionState:
    """Create the full session directory tree and initial state."""
    session = _session_dir(session_id)
    for subdir in ["inbox", "outbox", "app", "reports"]:
        (session / subdir).mkdir(parents=True, exist_ok=True)

    # Write initial state
    state = SessionState(
        session_id=session_id,
        cycle=1,
        stage="intake",
        started_at=_now_iso(),
        updated_at=_now_iso(),
        prompt=prompt,
        name=name,
    )
    save_state(state)

    # Write user prompt to manager inbox with STAGE header
    inbox_file = session / "inbox" / "manager.md"
    inbox_file.write_text(
        f"HYDRA_AGENT: user\n"
        f"SESSION: {session_id}\n"
        f"STAGE: intake\n"
        f"CYCLE: 1\n"
        f"---\n\n"
        f"## User Prompt\n\n{prompt}\n"
    )

    logger.info("Created session %s", session_id)
    return state


# ---------------------------------------------------------------------------
# STAGE header parser
# ---------------------------------------------------------------------------

def parse_stage_header(filepath: Path) -> dict:
    """Parse the HYDRA stage header from a file.

    Searches the entire file for STAGE: lines since the agent may wrap
    headers inside prose or code blocks.

    Returns dict with keys: agent, session, stage, cycle.
    """
    result = {}
    key_map = {
        "HYDRA_AGENT": "agent",
        "SESSION": "session",
        "STAGE": "stage",
        "CYCLE": "cycle",
        "TARGET": "target",
        "FINDINGS_COUNT": "findings_count",
    }

    text = filepath.read_text()

    # First pass: try the first 10 lines (standard format)
    for line in text.split("\n")[:10]:
        line = line.strip().replace("\r", "")
        if line == "---":
            break
        match = re.match(r"^([A-Z_]+):\s*(.+)$", line)
        if match:
            key, value = match.group(1), match.group(2).strip()
            if key in key_map:
                result[key_map[key]] = value

    # Second pass: if no STAGE found, scan entire file (agent may have
    # wrapped output in prose or code blocks)
    if "stage" not in result:
        for line in text.split("\n"):
            line = line.strip().replace("\r", "")
            match = re.match(r"^STAGE:\s*(.+)$", line)
            if match:
                result["stage"] = match.group(1).strip()
                break

    # Third pass: look for known stage keywords anywhere in text
    if "stage" not in result:
        stage_keywords = [
            "architect_ready", "architect_done", "architect_revision",
            "build_ready", "builder_done", "destroyer_done",
            "audit_done", "user_review", "needs_clarification",
        ]
        text_lower = text.lower()
        for kw in stage_keywords:
            if f"stage: {kw}" in text_lower or f"stage:{kw}" in text_lower:
                result["stage"] = kw
                break

    # Final fallback: detect NEEDS_CLARIFICATION from content
    if "stage" not in result and "NEEDS_CLARIFICATION" in text:
        result["stage"] = "needs_clarification"

    if "stage" not in result:
        raise ValueError(f"No STAGE header found in {filepath}")

    return result


# ---------------------------------------------------------------------------
# Agent runner
# ---------------------------------------------------------------------------

BroadcastFn = Callable[[dict], Awaitable[None]]


async def run_agent(
    agent_name: str,
    session_id: str,
    broadcast: BroadcastFn,
) -> int:
    """Spawn a Claude Code agent as a subprocess.

    - cwd is set to the agent's directory so CLAUDE.md is picked up
    - stdin comes from the inbox file
    - stdout is captured to the outbox file and streamed via broadcast
    """
    session = _session_dir(session_id)
    agent_dir = AGENTS_DIR / agent_name
    inbox = session / "inbox" / f"{agent_name}.md"
    outbox = session / "outbox" / f"{agent_name}.md"

    if not inbox.exists() or inbox.stat().st_size == 0:
        raise FileNotFoundError(f"Inbox empty or missing: {inbox}")

    logger.info("Starting agent %s for session %s", agent_name, session_id)
    await broadcast({
        "agent": "system",
        "session_id": session_id,
        "line": f">>> Starting {agent_name} agent...\n",
    })

    # All agents: base command
    cmd = [
        "claude", "--print",
        "--no-session-persistence",
        "--dangerously-skip-permissions",
    ]

    # Agents that write files need session dir as cwd + explicit system prompt
    if agent_name == "builder":
        work_dir = str(session / "app")
        cmd.extend([
            "--system-prompt-file", str(agent_dir / "CLAUDE.md"),
            "--append-system-prompt",
            f"You have full tool access. Your working directory is {work_dir}. "
            f"WRITE every file using your Write tool. Do NOT just describe code — "
            f"actually create every file. Use absolute paths starting with {work_dir}/.",
        ])
    elif agent_name == "inspector":
        work_dir = str(session)
        cmd.extend([
            "--system-prompt-file", str(agent_dir / "CLAUDE.md"),
            "--append-system-prompt",
            f"You have full tool access. Read all code in {session}/app/ "
            f"using your Read and Glob tools. The architecture plan is at "
            f"{session}/outbox/architect.md.",
        ])
    elif agent_name == "auditor":
        work_dir = str(session)
        cmd.extend([
            "--system-prompt-file", str(agent_dir / "CLAUDE.md"),
            "--append-system-prompt",
            f"You have full tool access. Write the audit report to "
            f"{session}/reports/audit.md using your Write tool.",
        ])
    else:
        # Other agents: cwd is agent dir (auto-discovers CLAUDE.md)
        work_dir = str(agent_dir)

    with open(inbox, "r") as stdin_file:
        process = await asyncio.create_subprocess_exec(
            *cmd,
            stdin=stdin_file,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=work_dir,
        )

    output_chunks: list[str] = []

    # Stream stdout in small chunks for real-time terminal display
    # (line-by-line would buffer too long for streaming LLM output)
    async def read_stream(stream, agent: str, is_stderr: bool = False):
        while True:
            chunk = await stream.read(256)
            if not chunk:
                break
            decoded = chunk.decode("utf-8", errors="replace")
            if not is_stderr:
                output_chunks.append(decoded)
            prefix = "[stderr] " if is_stderr else ""
            await broadcast({
                "agent": agent,
                "session_id": session_id,
                "line": f"{prefix}{decoded}",
            })

    # Read stdout and stderr concurrently
    await asyncio.gather(
        read_stream(process.stdout, agent_name),
        read_stream(process.stderr, agent_name, is_stderr=True),
    )

    await process.wait()

    # Write output to outbox
    outbox.write_text("".join(output_chunks))

    logger.info(
        "Agent %s finished with rc=%d for session %s",
        agent_name, process.returncode, session_id,
    )
    await broadcast({
        "agent": "system",
        "session_id": session_id,
        "line": f">>> Agent {agent_name} finished (exit code {process.returncode})\n",
    })

    return process.returncode


# ---------------------------------------------------------------------------
# State machine transitions
# ---------------------------------------------------------------------------

async def handle_transition(session_id: str, broadcast: BroadcastFn) -> None:
    """Read the current stage from state.json and execute the next step.

    New flow:
      intake → architect → defender ←→ architect (loop)
        → manager (phase split) → builder ←→ inspector (loop)
          → destroyer → auditor → manager (summary) → user_review
    """
    state = load_state(session_id)
    session = _session_dir(session_id)
    stage = state.stage

    logger.info("Handling transition: session=%s stage=%s cycle=%d", session_id, stage, state.cycle)

    try:
        # ── INTAKE ──────────────────────────────────────────────────
        if stage == Stage.INTAKE:
            state.stage = "manager_running"
            save_state(state)

            rc = await run_agent("manager", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Manager agent failed with exit code {rc}")

            outbox_text = (session / "outbox" / "manager.md").read_text()
            if "NEEDS_CLARIFICATION" in outbox_text:
                state.stage = Stage.NEEDS_CLARIFICATION
                save_state(state)
                return

            state.stage = Stage.ARCHITECT_READY
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── ARCHITECT ───────────────────────────────────────────────
        elif stage == Stage.ARCHITECT_READY:
            manager_outbox = session / "outbox" / "manager.md"
            architect_inbox = session / "inbox" / "architect.md"
            architect_inbox.write_text(manager_outbox.read_text())

            state.stage = "architect_running"
            save_state(state)

            rc = await run_agent("architect", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Architect agent failed with exit code {rc}")

            # After architect → send to defender for security review
            state.stage = Stage.DEFENDER_REVIEW
            state.defender_rounds = 0
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── DEFENDER REVIEW ─────────────────────────────────────────
        elif stage == Stage.DEFENDER_REVIEW:
            architect_outbox = session / "outbox" / "architect.md"
            defender_inbox = session / "inbox" / "defender.md"
            plan_content = architect_outbox.read_text()

            defender_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: defender_review\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Architecture Plan for Security Review\n\n{plan_content}\n"
            )

            state.stage = "defender_running"
            save_state(state)

            rc = await run_agent("defender", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Defender agent failed with exit code {rc}")

            # Check defender verdict
            defender_outbox = session / "outbox" / "defender.md"
            defender_text = defender_outbox.read_text().lower()
            needs_revision = "revise" in defender_text and "verdict" in defender_text

            state.defender_rounds += 1

            if needs_revision and state.defender_rounds < MAX_DEFENDER_ROUNDS:
                # Send back to architect with defender feedback
                state.stage = Stage.ARCHITECT_REVISION
                save_state(state)
                await handle_transition(session_id, broadcast)
            else:
                # Defender approved (or max rounds) → plan approved
                if needs_revision:
                    logger.warning("Max defender rounds reached, approving with concerns")
                state.stage = Stage.PLAN_APPROVED
                save_state(state)
                await handle_transition(session_id, broadcast)

        # ── ARCHITECT REVISION (from defender feedback) ─────────────
        elif stage == Stage.ARCHITECT_REVISION:
            defender_outbox = session / "outbox" / "defender.md"
            architect_inbox = session / "inbox" / "architect.md"
            prev_plan = (session / "outbox" / "architect.md").read_text()
            feedback = defender_outbox.read_text()

            architect_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: architect_revision\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Your Previous Plan\n\n{prev_plan}\n\n"
                f"## Defender Security Feedback\n\n{feedback}\n\n"
                f"Revise your plan to address the security issues above.\n"
            )

            state.stage = "architect_running"
            save_state(state)

            rc = await run_agent("architect", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Architect failed during revision with exit code {rc}")

            # Send revised plan back to defender
            state.stage = Stage.DEFENDER_REVIEW
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── PLAN APPROVED → MANAGER PHASES ──────────────────────────
        elif stage == Stage.PLAN_APPROVED:
            architect_outbox = session / "outbox" / "architect.md"
            defender_outbox = session / "outbox" / "defender.md"
            manager_inbox = session / "inbox" / "manager.md"

            plan = architect_outbox.read_text()
            defender_notes = defender_outbox.read_text()

            manager_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: plan_approved\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Security-Approved Architecture Plan\n\n{plan}\n\n"
                f"## Defender Notes\n\n{defender_notes}\n\n"
                f"Split this plan into build phases. Identify what can be parallelized.\n"
            )

            state.stage = "manager_phasing"
            save_state(state)

            rc = await run_agent("manager", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Manager failed during phase split with exit code {rc}")

            state.stage = Stage.BUILD_READY
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── BUILD ───────────────────────────────────────────────────
        elif stage == Stage.BUILD_READY:
            # Combine architect plan + manager phases for builder
            architect_outbox = session / "outbox" / "architect.md"
            manager_outbox = session / "outbox" / "manager.md"
            plan_content = architect_outbox.read_text()
            phases = manager_outbox.read_text()

            builder_inbox = session / "inbox" / "builder.md"
            builder_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: build_ready\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Architecture Plan\n\n{plan_content}\n\n"
                f"## Build Phases (from Manager)\n\n{phases}\n\n"
                f"Follow the phases in order. Write all code to your working directory.\n"
            )

            state.stage = "builder_running"
            state.inspector_rounds = 0
            save_state(state)

            rc = await run_agent("builder", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Builder failed with exit code {rc}")

            # After build → send to inspector
            state.stage = Stage.INSPECTOR_REVIEW
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── INSPECTOR REVIEW ────────────────────────────────────────
        elif stage == Stage.INSPECTOR_REVIEW:
            builder_outbox = session / "outbox" / "builder.md"
            inspector_inbox = session / "inbox" / "inspector.md"

            inspector_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: inspector_review\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Builder Report\n\n{builder_outbox.read_text()}\n\n"
                f"## Application Code\n\n"
                f"Review all files in sessions/{session_id}/app/\n"
                f"Architecture plan is in sessions/{session_id}/outbox/architect.md\n"
            )

            state.stage = "inspector_running"
            save_state(state)

            rc = await run_agent("inspector", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Inspector failed with exit code {rc}")

            # Check inspector verdict
            inspector_outbox = session / "outbox" / "inspector.md"
            inspector_text = inspector_outbox.read_text().lower()
            needs_revision = "revise" in inspector_text and "verdict" in inspector_text

            state.inspector_rounds += 1

            if needs_revision and state.inspector_rounds < MAX_INSPECTOR_ROUNDS:
                # Send back to builder with fix instructions
                state.stage = Stage.BUILDER_REVISION
                save_state(state)
                await handle_transition(session_id, broadcast)
            else:
                if needs_revision:
                    logger.warning("Max inspector rounds reached, proceeding to destroyer")
                # Code approved → destroyer + auditor
                state.stage = Stage.CODE_APPROVED
                save_state(state)
                await handle_transition(session_id, broadcast)

        # ── BUILDER REVISION (from inspector feedback) ──────────────
        elif stage == Stage.BUILDER_REVISION:
            inspector_outbox = session / "outbox" / "inspector.md"
            builder_inbox = session / "inbox" / "builder.md"
            prev_builder = (session / "outbox" / "builder.md").read_text()
            feedback = inspector_outbox.read_text()

            builder_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: builder_revision\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Inspector Feedback\n\n{feedback}\n\n"
                f"Fix the issues above in sessions/{session_id}/app/.\n"
                f"Your previous report:\n\n{prev_builder}\n"
            )

            state.stage = "builder_running"
            save_state(state)

            rc = await run_agent("builder", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Builder failed during revision with exit code {rc}")

            # Send revised code back to inspector
            state.stage = Stage.INSPECTOR_REVIEW
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── CODE APPROVED → DESTROYER ───────────────────────────────
        elif stage == Stage.CODE_APPROVED:
            architect_outbox = session / "outbox" / "architect.md"
            plan_content = architect_outbox.read_text()

            destroyer_inbox = session / "inbox" / "destroyer.md"
            destroyer_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: destroy_ready\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Architecture Plan\n\n{plan_content}\n\n"
                f"## Target\n\n"
                f"The application code is in sessions/{session_id}/app/.\n"
                f"Analyze the code and identify vulnerabilities.\n"
            )

            state.stage = "destroyer_running"
            save_state(state)

            rc = await run_agent("destroyer", session_id, broadcast)
            if rc != 0:
                logger.warning("Destroyer failed with rc=%d, continuing", rc)
                destroyer_outbox = session / "outbox" / "destroyer.md"
                if not destroyer_outbox.exists() or destroyer_outbox.stat().st_size == 0:
                    destroyer_outbox.write_text(
                        f"HYDRA_AGENT: destroyer\nSESSION: {session_id}\n"
                        f"STAGE: destroyer_done\nCYCLE: {state.cycle}\n---\n\n"
                        f"NO FINDINGS\nDestroyer encountered an error.\n"
                    )

            state.stage = Stage.AUDIT_READY
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── AUDITOR ─────────────────────────────────────────────────
        elif stage == Stage.AUDIT_READY:
            auditor_inbox = session / "inbox" / "auditor.md"
            auditor_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: audit_ready\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Your Inputs\n\n"
                f"- Builder report: sessions/{session_id}/outbox/builder.md\n"
                f"- Destroyer report: sessions/{session_id}/outbox/destroyer.md\n"
                f"- Inspector report: sessions/{session_id}/outbox/inspector.md\n"
                f"- Application source code: sessions/{session_id}/app/\n\n"
                f"Read all sources before writing anything.\n"
                f"Write your report to: sessions/{session_id}/reports/audit.md\n"
            )

            state.stage = "auditor_running"
            save_state(state)

            rc = await run_agent("auditor", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Auditor agent failed with exit code {rc}")

            state.stage = Stage.AUDIT_DONE
            save_state(state)
            await handle_transition(session_id, broadcast)

        # ── AUDIT DONE → MANAGER SUMMARY ────────────────────────────
        elif stage == Stage.AUDIT_DONE:
            manager_inbox = session / "inbox" / "manager.md"
            audit_content = (session / "outbox" / "auditor.md").read_text()

            manager_inbox.write_text(
                f"HYDRA_AGENT: orchestrator\n"
                f"SESSION: {session_id}\n"
                f"STAGE: audit_done\n"
                f"CYCLE: {state.cycle}\n"
                f"---\n\n"
                f"## Audit Results\n\n{audit_content}\n\n"
                f"The full report is at: sessions/{session_id}/reports/audit.md\n"
                f"Write a user-facing summary.\n"
            )

            state.stage = "manager_summarizing"
            save_state(state)

            rc = await run_agent("manager", session_id, broadcast)
            if rc != 0:
                raise RuntimeError(f"Manager failed during summary with exit code {rc}")

            state.stage = Stage.USER_REVIEW
            save_state(state)

            port = await serve_app(session_id, broadcast)

            await broadcast({
                "agent": "system",
                "session_id": session_id,
                "line": ">>> Pipeline complete. Awaiting user review.\n",
            })

        # ── TERMINAL STATES ─────────────────────────────────────────
        elif stage == Stage.USER_REVIEW:
            pass

        elif stage == Stage.COMPLETE:
            await broadcast({
                "agent": "system",
                "session_id": session_id,
                "line": ">>> Session marked as complete.\n",
            })

        else:
            logger.warning("Unknown stage: %s", stage)

    except Exception as e:
        logger.exception("Error in transition for session %s", session_id)
        state = load_state(session_id)
        state.stage = Stage.ERROR
        state.error = str(e)
        save_state(state)
        await broadcast({
            "agent": "system",
            "session_id": session_id,
            "error": str(e),
            "line": f">>> ERROR: {e}\n",
        })


# ---------------------------------------------------------------------------
# App server — auto-serve the built app
# ---------------------------------------------------------------------------

def _find_free_port(start: int = 8080) -> int:
    """Find a free port starting from the given port."""
    for port in range(start, start + 100):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return start


async def serve_app(session_id: str, broadcast: BroadcastFn) -> Optional[int]:
    """Detect app type and start the appropriate server. Returns the port."""
    session = _session_dir(session_id)
    app_dir = session / "app"

    if not app_dir.exists() or not any(app_dir.iterdir()):
        logger.warning("No app to serve for session %s", session_id)
        return None

    await stop_app_server(session_id)

    port = _find_free_port(APP_SERVE_PORT)
    env = {**os.environ, "PORT": str(port), "HOST": "0.0.0.0"}

    # Detect app type and build/start accordingly
    has_package_json = (app_dir / "package.json").exists()
    has_requirements = (app_dir / "requirements.txt").exists()
    has_pyproject = (app_dir / "pyproject.toml").exists()
    has_main_py = (app_dir / "main.py").exists() or (app_dir / "app.py").exists()
    has_index_html = (app_dir / "index.html").exists()

    if has_package_json:
        # Node.js app — install deps, build if needed, start
        await broadcast({"agent": "system", "session_id": session_id,
                         "line": ">>> Installing Node.js dependencies...\n"})

        install = await asyncio.create_subprocess_exec(
            "npm", "install", cwd=str(app_dir), env=env,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        await install.wait()

        # Check if there's a build script
        pkg = json.loads((app_dir / "package.json").read_text())
        scripts = pkg.get("scripts", {})

        if "build" in scripts:
            await broadcast({"agent": "system", "session_id": session_id,
                             "line": ">>> Building app...\n"})
            build = await asyncio.create_subprocess_exec(
                "npm", "run", "build", cwd=str(app_dir), env=env,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
            await build.wait()

        # Determine start command
        if "start" in scripts:
            cmd = ["npm", "start"]
        elif "dev" in scripts:
            cmd = ["npm", "run", "dev"]
        else:
            cmd = ["node", pkg.get("main", "index.js")]

        process = await asyncio.create_subprocess_exec(
            *cmd, cwd=str(app_dir), env=env,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)

    elif has_requirements or has_pyproject:
        # Python app — install deps and run
        if has_requirements:
            install = await asyncio.create_subprocess_exec(
                "pip", "install", "-r", "requirements.txt",
                cwd=str(app_dir), stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
            await install.wait()

        # Find the entry point
        if has_main_py:
            entry = "main.py" if (app_dir / "main.py").exists() else "app.py"
        else:
            entry = "main.py"

        # Try uvicorn first (FastAPI/Starlette), fallback to plain python
        main_content = (app_dir / entry).read_text() if (app_dir / entry).exists() else ""
        if "fastapi" in main_content.lower() or "uvicorn" in main_content.lower():
            module = entry.replace(".py", "")
            cmd = ["uvicorn", f"{module}:app", "--host", "0.0.0.0", "--port", str(port)]
        elif "flask" in main_content.lower():
            cmd = ["python3", entry]
            env["FLASK_RUN_PORT"] = str(port)
        else:
            cmd = ["python3", entry]

        process = await asyncio.create_subprocess_exec(
            *cmd, cwd=str(app_dir), env=env,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)

    elif has_index_html:
        # Static HTML — simple HTTP server
        process = await asyncio.create_subprocess_exec(
            "python3", "-m", "http.server", str(port), "--bind", "0.0.0.0",
            cwd=str(app_dir),
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)

    else:
        logger.warning("Unknown app type for session %s, trying static server", session_id)
        process = await asyncio.create_subprocess_exec(
            "python3", "-m", "http.server", str(port), "--bind", "0.0.0.0",
            cwd=str(app_dir),
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)

    _app_servers[session_id] = process

    # Give the app a moment to start
    await asyncio.sleep(2)

    logger.info("Serving app for session %s on port %d", session_id, port)
    await broadcast({
        "agent": "system",
        "session_id": session_id,
        "line": f">>> App is live at http://127.0.0.1:{port}\n",
        "app_url": f"http://127.0.0.1:{port}",
    })

    # Store port in state
    state_file = _session_dir(session_id) / "state.json"
    data = json.loads(state_file.read_text())
    data["app_port"] = port
    tmp = state_file.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2))
    tmp.rename(state_file)

    return port


async def stop_app_server(session_id: str) -> None:
    """Stop the app server for a session."""
    if session_id in _app_servers:
        proc = _app_servers.pop(session_id)
        try:
            proc.terminate()
            await asyncio.wait_for(proc.wait(), timeout=5)
        except (ProcessLookupError, asyncio.TimeoutError):
            try:
                proc.kill()
            except ProcessLookupError:
                pass


# ---------------------------------------------------------------------------
# Public API (called by FastAPI server)
# ---------------------------------------------------------------------------

async def run_pipeline(session_id: str, prompt: str, broadcast: BroadcastFn, name: str = "") -> None:
    """Start a new pipeline session from a user prompt."""
    create_session(session_id, prompt, name=name)
    await handle_transition(session_id, broadcast)


async def retry_session(session_id: str, broadcast: BroadcastFn) -> None:
    """Retry a failed session from the beginning using its saved prompt."""
    state = load_state(session_id)
    if not state.prompt:
        raise ValueError("No prompt saved for this session")

    # Reset state to intake
    state.stage = Stage.INTAKE
    state.cycle = 1
    state.error = None
    state.revision_count = 0
    state.parallel = []
    save_state(state)

    # Rewrite the manager inbox with the original prompt
    session = _session_dir(session_id)
    inbox_file = session / "inbox" / "manager.md"
    inbox_file.write_text(
        f"HYDRA_AGENT: user\n"
        f"SESSION: {session_id}\n"
        f"STAGE: intake\n"
        f"CYCLE: 1\n"
        f"---\n\n"
        f"## User Prompt\n\n{state.prompt}\n"
    )

    await broadcast({
        "agent": "system",
        "session_id": session_id,
        "line": ">>> Retrying session...\n",
    })

    await handle_transition(session_id, broadcast)


async def trigger_cycle(session_id: str, broadcast: BroadcastFn) -> int:
    """Trigger a new cycle for an existing session. Returns the new cycle number."""
    state = load_state(session_id)

    if state.cycle >= MAX_CYCLES:
        state.stage = Stage.COMPLETE
        state.error = "Max cycles reached"
        save_state(state)
        await broadcast({
            "agent": "system",
            "session_id": session_id,
            "line": f">>> Max cycles ({MAX_CYCLES}) reached. Session complete.\n",
        })
        return state.cycle

    state.cycle += 1
    state.stage = Stage.INTAKE
    state.revision_count = 0
    state.error = None
    save_state(state)

    await broadcast({
        "agent": "system",
        "session_id": session_id,
        "line": f">>> Starting cycle {state.cycle}...\n",
    })

    await handle_transition(session_id, broadcast)
    return state.cycle


def mark_complete(session_id: str) -> None:
    """Mark a session as complete."""
    state = load_state(session_id)
    state.stage = Stage.COMPLETE
    save_state(state)
    logger.info("Session %s marked as complete", session_id)


def generate_session_id() -> str:
    """Generate a short unique session ID."""
    return uuid.uuid4().hex[:8]
