# HYDRA

A local multi-agent software development pipeline where 7 autonomous Claude Code agents build software, security-review it, inspect the code, attack it, audit it, and report back — all orchestrated through a web dashboard.

## Prerequisites

- **Docker** & **Docker Compose** (v2+)
- **Claude Code CLI** — `npm install -g @anthropic-ai/claude-code`
- **Node.js** 20+
- **Python** 3.12+

## Installation

```bash
git clone <repo-url> && cd hydra

# Backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r web/requirements.txt

# Frontend
cd web/frontend
npm install
cd ../..
```

## Login

Run once to authenticate Claude Code (credentials are shared with all containers):

```bash
claude login
```

## Running

### With Docker (recommended)

```bash
docker compose up
```

Then open [http://localhost:3000](http://localhost:3000).

### Without Docker (development)

Terminal 1 — Backend:
```bash
source .venv/bin/activate
uvicorn web.server:app --host 127.0.0.1 --port 8000
```

Terminal 2 — Frontend:
```bash
cd web/frontend
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## How It Works

### The 7 Agents

| Agent | Role | Color |
|-------|------|-------|
| **Manager** | Coordinates the pipeline, formalizes prompts, splits plans into build phases, writes final summaries | Purple |
| **Architect** | Designs the complete technical blueprint — stack, data models, API contract, security design | Green |
| **Defender** | Security analyst who reviews the architect's plan for vulnerabilities before any code is written | Cyan |
| **Builder** | Implements the application exactly as specified, writes all files | Blue |
| **Inspector** | Reviews the builder's code for bugs, security flaws, and quality issues | Violet |
| **Destroyer** | Red team operator who attacks the built application to find real vulnerabilities | Red |
| **Auditor** | Independent auditor who reviews everything and produces the final security report | Amber |

### Pipeline Flow

```
User Prompt
  → Manager (formalize requirements)
    → Architect (design blueprint)
      → Defender (security review plan)
        ←→ Architect (fix security holes) [max 2 rounds]
      → Manager (split plan into build phases)
        → Builder (implement code)
          → Inspector (code review)
            ←→ Builder (fix issues) [max 3 rounds]
          → Destroyer (attack the app)
            → Auditor (final security audit)
              → Manager (summary for user)
                → User Review
                  → [Accept] / [New Cycle] / [Retry]
```

Each agent runs as a Claude Code session with its own `CLAUDE.md` identity file. They communicate via markdown files in a shared `sessions/` directory. The orchestrator manages state transitions and spawns agents automatically.

## Features

- **Named sessions** — Give each session a name and see it in the sidebar
- **Real-time streaming** — Watch each agent's output live in terminal panels
- **Auto-serve built app** — When the pipeline completes, the built app is automatically started and accessible via a link in the dashboard
- **File download** — Download all built app files as a zip
- **Retry on error** — If the pipeline fails, retry with the saved prompt
- **Session management** — Delete old sessions from the sidebar
- **Multi-cycle** — Run additional cycles to iterate on findings (max 5)

## Ports

| Port | Service |
|------|---------|
| 3000 | Web dashboard (React frontend via nginx) |
| 8000 | API backend (FastAPI + orchestrator) |
| 8080 | Auto-served built application |

All ports bind to `127.0.0.1` only.

## Security Notes

- **Destroyer is isolated** — configured to run in a Docker network with `internal: true` (no internet access)
- **All ports bind to 127.0.0.1** — HYDRA is a local dev tool, not a server
- **No API keys** — uses `claude login` OAuth. Zero API key management
- **No external services** — everything runs locally. No telemetry, no cloud calls
- **Defender + Inspector loops** — security issues are caught at both the plan and code level before the app is attacked

## Customizing Agents

Each agent's behavior is defined by its `CLAUDE.md` file in `agents/{name}/CLAUDE.md`:

```
agents/
├── manager/CLAUDE.md      — Coordination, phase splitting, summaries
├── architect/CLAUDE.md    — Technical design principles
├── defender/CLAUDE.md     — Security review criteria for plans
├── builder/CLAUDE.md      — Code quality rules, build process
├── inspector/CLAUDE.md    — Code inspection checklist
├── destroyer/CLAUDE.md    — Attack methodology (7 categories)
└── auditor/CLAUDE.md      — Audit report template, severity criteria
```

Changes take effect on the next pipeline run — no restart needed.

## Project Structure

```
hydra/
├── agents/                    # Agent identity files (CLAUDE.md each)
│   ├── manager/
│   ├── architect/
│   ├── defender/
│   ├── builder/
│   ├── inspector/
│   ├── destroyer/
│   └── auditor/
├── sessions/                  # Runtime session data (inbox/outbox/app/reports)
├── web/
│   ├── server.py              # FastAPI backend
│   ├── requirements.txt
│   └── frontend/              # React + TypeScript + Vite + TailwindCSS
│       └── src/
│           ├── App.tsx
│           ├── components/    # AgentTerminal, PipelineStatus, AuditReport, etc.
│           └── hooks/         # useAgentStream (WebSocket)
├── orchestrator.py            # State machine, agent spawner, app server
├── docker-compose.yml
├── Dockerfile.orchestrator
├── Dockerfile.web
└── README.md
```

## Troubleshooting

| Problem | Solution |
|---------|----------|
| `claude: command not found` | Install Claude Code: `npm install -g @anthropic-ai/claude-code` |
| `claude` auth errors | Run `claude login`, then `docker compose down && docker compose up -d` to refresh mounts |
| Port 8000/3000 in use | `docker compose down` first, or change ports in `docker-compose.yml` |
| Docker not running | Start Docker Desktop or the Docker daemon |
| Pipeline stuck | Check `sessions/{id}/state.json` for the current stage and any errors. Use Retry button. |
| Max cycles reached | Default limit is 5. Set `HYDRA_MAX_CYCLES` env var to increase |
| Built app not starting | The orchestrator auto-detects app type (Node.js, Python, static). Check logs: `docker compose logs orchestrator` |
| Old sessions won't delete | Files created by Docker may need `sudo rm -rf sessions/{id}` |
