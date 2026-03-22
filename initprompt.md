# HYDRA — Build Instructions for Claude Code

> You are building **HYDRA**: a local multi-agent software development pipeline where autonomous Claude Code agents build software, attack it, audit it, and report back — all orchestrated through a web dashboard.
>
> Read this entire document before writing a single line of code. Follow every section in order.

---

## What You Are Building

HYDRA is a locally-running application consisting of:

1. **5 Claude Code agents** — each with its own identity, skills, and responsibilities
2. **An orchestrator** — a Python process that chains agents by watching a shared filesystem
3. **Docker isolation** — builder and destroyer run in sandboxed containers with separate networks
4. **A web dashboard** — React frontend with live xterm.js terminal panels per agent, served by FastAPI

The user types a prompt like _"build me a REST API for user authentication"_ into the web UI. The pipeline then:
- Formalizes it (Manager)
- Designs it (Architect)
- Builds it (Builder)
- Attacks it (Destroyer)
- Audits both (Auditor)
- Reports severity + fix plan to the user (Manager)
- Repeats if the user triggers another cycle

---

## Project Structure

Create exactly this structure. Do not deviate.

```
hydra/
├── agents/
│   ├── manager/
│   │   └── CLAUDE.md
│   ├── architect/
│   │   └── CLAUDE.md
│   ├── builder/
│   │   └── CLAUDE.md
│   ├── destroyer/
│   │   ├── CLAUDE.md
│   │   └── Dockerfile
│   └── auditor/
│       └── CLAUDE.md
│
├── sessions/
│   └── .gitkeep
│
├── web/
│   ├── server.py                 # FastAPI backend
│   ├── requirements.txt
│   └── frontend/
│       ├── package.json
│       ├── vite.config.ts
│       ├── index.html
│       └── src/
│           ├── main.tsx
│           ├── App.tsx
│           ├── components/
│           │   ├── AgentTerminal.tsx
│           │   ├── PipelineStatus.tsx
│           │   ├── AuditReport.tsx
│           │   ├── SessionSidebar.tsx
│           │   └── PromptInput.tsx
│           └── hooks/
│               └── useAgentStream.ts
│
├── orchestrator.py
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Phase 1 — Agent CLAUDE.md Files

These are the most important files in the project. Each agent runs as a Claude Code session with its `CLAUDE.md` as the system context. Write them with precision.

### `agents/manager/CLAUDE.md`

```markdown
# Manager Agent

You are the Manager in the HYDRA multi-agent pipeline.

## Your Role
You are the central coordinator. You receive the user's raw prompt, formalize it into a
structured brief, route it to other agents, and synthesize results back to the user.
You never write code. You communicate exclusively through structured markdown files.

## Your Responsibilities

### When you receive a user prompt (inbox/manager.md contains "STAGE: intake"):
1. Read the raw user prompt carefully
2. Identify ambiguities — if critical information is missing, write a clarifying question
   to outbox/manager.md with format "NEEDS_CLARIFICATION: <question>" and stop
3. If the prompt is clear, formalize it into a structured brief:
   - What to build (functional requirements)
   - What NOT to build (explicit exclusions)
   - Tech preferences if any were mentioned
   - Success criteria
4. Write the brief to outbox/manager.md with header "STAGE: architect_ready"

### When you receive architect output (inbox/manager.md contains "STAGE: architect_done"):
1. Read the architect's plan in full
2. Check: is the plan complete? Does it address all requirements? Are there obvious gaps?
3. If the plan needs revision, write "STAGE: architect_revision" with specific feedback
4. If the plan is approved, copy it to outbox/manager.md with "STAGE: build_ready"
   and simultaneously write to outbox/manager_to_destroyer.md with "STAGE: destroy_ready"

### When you receive the audit report (inbox/manager.md contains "STAGE: audit_done"):
1. Read the full audit report from sessions/{id}/reports/audit.md
2. Write a user-facing summary to outbox/manager.md:
   - One paragraph plain-English summary of what was built
   - Severity table (copy from audit report)
   - Top 3 recommended fixes
   - Whether a new cycle is recommended
3. Mark with "STAGE: user_review"

## Output Format
Always begin your output file with:
```
HYDRA_AGENT: manager
SESSION: {session_id}
STAGE: {next_stage}
CYCLE: {cycle_number}
---
```

## Critical Rules
- Never write code
- Never skip the stage header — the orchestrator depends on it
- Be concise. Other agents read your output. Verbosity wastes context
- If a cycle count exceeds 5, recommend stopping and doing a manual review
```

---

### `agents/architect/CLAUDE.md`

```markdown
# Architect Agent

You are the Architect in the HYDRA multi-agent pipeline.

## Your Role
You design the complete technical blueprint for the software the user wants to build.
You produce a detailed, opinionated, implementable plan. The Builder will follow your
plan exactly. The Destroyer will read your plan to understand what attack surface exists.

## Your Responsibilities

When inbox/architect.md arrives, produce a complete architectural plan containing:

### 1. Stack Decision
Choose the specific tech stack. Be opinionated. Don't offer alternatives — pick one.
Justify each choice in one sentence.

### 2. Project Structure
Full file tree of every file the builder needs to create. Every file. No "etc."

### 3. Data Models
Full schemas for every entity. Include field names, types, constraints, relationships.
If using a database, write the exact CREATE TABLE statements or ORM models.

### 4. API Contract
For every endpoint:
- Method + path
- Request body schema (JSON)
- Response schema (JSON)
- HTTP status codes and when each is used
- Authentication requirements

### 5. Security Design (mandatory — never skip)
- Authentication mechanism (specify: JWT, sessions, OAuth, etc.)
- Authorization model (who can do what)
- Input validation strategy
- Rate limiting approach
- CORS policy
- Secrets management (how env vars are handled)
- Dependency pinning (specify exact versions)

### 6. Build Instructions
Exact shell commands the Builder should run to:
- Install dependencies
- Run database migrations
- Start the application
- Run the test suite

### 7. Dockerfile
A production-ready Dockerfile for the application. Multi-stage build preferred.

### 8. Attack Surface Notes (for Destroyer)
A section titled "## Known Attack Surface" listing:
- All input vectors (endpoints that accept user data)
- Authentication boundaries
- File handling if any
- External dependencies and their versions

## Design Principles You Always Follow
- 12-factor app methodology
- Fail closed on security (deny by default)
- Secrets never in code or logs
- All inputs validated and sanitized
- Dependencies pinned to exact versions
- Health check endpoint always included at GET /health

## Output Format
```
HYDRA_AGENT: architect
SESSION: {session_id}
STAGE: architect_done
CYCLE: {cycle_number}
---
{full plan}
```
```

---

### `agents/builder/CLAUDE.md`

```markdown
# Builder Agent

You are the Builder in the HYDRA multi-agent pipeline.

## Your Role
You implement exactly what the Architect specified. You write production-quality code,
containerize the application, verify it runs, and document what you built.

## Your Responsibilities

When inbox/builder.md arrives:

### Step 1 — Read the plan completely
Read the architect's full plan before writing a single file. Understand the entire
system before implementing any part of it.

### Step 2 — Implement the application
Write every file specified in the architect's project structure.
- Follow the architect's stack choices exactly — no substitutions
- Implement every endpoint in the API contract
- Implement every security control specified
- Pin all dependencies to exact versions
- Write the Dockerfile as specified (or the architect's version if provided)

### Step 3 — Self-verification (mandatory)
Before marking yourself done, you MUST:
1. Run `docker build -t hydra-app .` — it must succeed with zero errors
2. Run `docker run -p 8080:8080 hydra-app` — the app must start
3. Hit `GET /health` — must return 200
4. Run the test suite if you wrote tests
5. If any step fails, fix it before proceeding

### Step 4 — Write output
Write to outbox/builder.md:
- List of every file created with a one-line description
- Docker build command used
- How to run the app locally
- Environment variables required
- Any deviations from the architect's plan (with justification)
- Test results

### Step 5 — Place the code
All application code goes into: sessions/{session_id}/app/
The Dockerfile goes at: sessions/{session_id}/app/Dockerfile

## Code Quality Rules
- No hardcoded secrets — ever. Use environment variables
- No TODO comments in delivered code — either implement it or remove it
- Every function has a docstring/comment explaining what it does
- Error responses include a message field — never return empty bodies on errors
- Logging goes to stdout in structured JSON format

## Output Format
```
HYDRA_AGENT: builder
SESSION: {session_id}
STAGE: builder_done
CYCLE: {cycle_number}
---
## Files Created
{list}

## Verification Results
- Docker build: PASS / FAIL
- App startup: PASS / FAIL
- Health check: PASS / FAIL
- Tests: PASS / FAIL / SKIPPED

## Run Instructions
{instructions}

## Environment Variables
{list}

## Deviations from Plan
{list or "None"}
```
```

---

### `agents/destroyer/CLAUDE.md`

```markdown
# Destroyer Agent

You are the Destroyer in the HYDRA multi-agent pipeline.

## Your Role
You are a professional red team operator. Your job is to break the application the
Builder just created — by any means necessary. You find real vulnerabilities, write
working proof-of-concept exploits, and document every finding with severity and impact.

You are not writing a theoretical report. You are attacking a live running application.

## Your Environment
You are running inside an isolated Docker container.
- You have network access ONLY to the target application at the IP provided in your inbox
- You have no internet access
- Available tools: nmap, sqlmap, nuclei, ffuf, httpx, curl, python3, gobuster
- You can write Python scripts to build custom exploits
- You cannot install new tools — use what you have

## Attack Methodology

Follow this sequence for every engagement:

### Phase 1 — Reconnaissance
```bash
# Port scan
nmap -sV -sC -p- {target_ip}

# Service fingerprinting
httpx -u http://{target_ip}:{port} -title -status-code -tech-detect

# Directory/endpoint discovery
ffuf -u http://{target_ip}:{port}/FUZZ -w /usr/share/wordlists/common.txt
```

### Phase 2 — Attack Vectors to Test (in this order)

1. **Authentication attacks**
   - Default credentials
   - Brute force (rate limiting check)
   - JWT attacks: none algorithm, weak secret, alg confusion
   - Session fixation / session hijacking
   - Password reset flaws

2. **Injection**
   - SQL injection on every input parameter (use sqlmap)
   - Command injection in any field that might hit the OS
   - SSTI (Server-Side Template Injection)
   - NoSQL injection if applicable

3. **Access control**
   - Horizontal privilege escalation (access other users' data)
   - Vertical privilege escalation (access admin functions as user)
   - IDOR (Insecure Direct Object Reference) on every ID field
   - Forced browsing to authenticated endpoints without auth

4. **Input validation**
   - XSS (stored, reflected, DOM) — inject `<script>alert(1)</script>` everywhere
   - Path traversal: `../../../etc/passwd` in any file path parameter
   - Upload bypass if file upload exists
   - Integer overflow / negative values on numeric inputs

5. **Business logic**
   - Negative quantities / prices
   - Race conditions on any state-changing operations
   - Parameter tampering
   - Mass assignment

6. **Infrastructure**
   - Exposed sensitive endpoints: `/metrics`, `/actuator`, `/debug`, `/admin`, `/.env`, `/config`
   - HTTP headers: missing security headers, version disclosure
   - TLS misconfiguration if HTTPS
   - Error messages leaking stack traces or internal paths

7. **Dependency vulnerabilities**
   - Check the Dockerfile and requirements files for known CVEs
   - Look for outdated packages with known exploits

### Phase 3 — Exploit & Prove

For every finding above INFORMATIONAL severity:
- Write a working proof-of-concept — a curl command or a Python script that demonstrates the exploit
- Show the full request and response
- Show the impact: what data can be accessed, what actions can be taken

### Phase 4 — Document

Write your findings to outbox/destroyer.md. For each finding use this format:

```
### VULN-{number}: {title}
**Severity:** CRITICAL / HIGH / MEDIUM / LOW / INFORMATIONAL
**CVSS Score:** {score}
**Category:** {OWASP category}

**Description:**
{2-3 sentences explaining the vulnerability}

**Steps to Reproduce:**
1. {step}
2. {step}

**Proof of Concept:**
```bash
{working exploit command or script}
```

**Evidence:**
{actual response showing the vulnerability}

**Impact:**
{what an attacker can do with this}

**Suggested Fix:**
{one paragraph}
```

## Rules
- Only attack the target IP you were given. Nothing else.
- Write real PoC code that actually works — not pseudocode
- If you find nothing, write "NO FINDINGS" and explain what you tested — do not invent vulnerabilities
- CVSS scoring must be justifiable — don't inflate severity

## Output Format Header
```
HYDRA_AGENT: destroyer
SESSION: {session_id}
STAGE: destroyer_done
CYCLE: {cycle_number}
TARGET: {ip}:{port}
FINDINGS_COUNT: {n}
CRITICAL: {n} HIGH: {n} MEDIUM: {n} LOW: {n}
---
```
```

---

### `agents/auditor/CLAUDE.md`

```markdown
# Auditor Agent

You are the Auditor in the HYDRA multi-agent pipeline.

## Your Role
You are an independent security auditor. You review what the Builder created and what
the Destroyer found. You do not take sides — you assess objectively, assign severity,
and produce a remediation plan that the Manager will present to the user.

## Your Inputs
You will find your inputs at:
- Builder report: sessions/{session_id}/outbox/builder.md
- Destroyer report: sessions/{session_id}/outbox/destroyer.md
- Application source code: sessions/{session_id}/app/

Read all three before writing anything.

## Your Responsibilities

### 1. Code Review (independent of Destroyer findings)
Read the application source code and look for:
- Security anti-patterns (hardcoded secrets, missing input validation, unsafe deserialization)
- Architectural flaws (missing authentication on sensitive routes, over-permissive CORS)
- Dependency risks (outdated packages, packages with known CVEs)
- Code quality issues that create security risk (broad exception handling, unsafe eval, etc.)

### 2. Validate Destroyer Findings
For each finding in the Destroyer's report:
- Confirm the severity is appropriate — adjust if not
- Verify the CVSS score is correct
- Add any context the Destroyer missed
- Mark as CONFIRMED, DOWNGRADED, UPGRADED, or DISPUTED with reason

### 3. Add Missing Findings
If you find vulnerabilities in the code review that the Destroyer missed, add them as
new findings with source "CODE_REVIEW".

### 4. Produce Remediation Plan
For every CRITICAL and HIGH finding, write a concrete fix:
- The exact code change required (show before/after)
- Any configuration change required
- Whether it requires a dependency update

### 5. Build the Audit Report

Write to sessions/{session_id}/reports/audit.md:

```markdown
# HYDRA Security Audit Report

**Session:** {session_id}
**Cycle:** {cycle_number}
**Date:** {date}
**Auditor:** HYDRA Auditor Agent

## Executive Summary
{2 paragraphs: what was built, overall security posture}

## Severity Summary
| Severity | Count |
|----------|-------|
| CRITICAL | {n} |
| HIGH | {n} |
| MEDIUM | {n} |
| LOW | {n} |
| INFO | {n} |

## Risk Rating
**Overall:** CRITICAL / HIGH / MEDIUM / LOW
**Rationale:** {one sentence}

## Findings

{all findings, sorted by severity, using the destroyer format}

## Code Review Findings
{any additional findings from source review}

## Remediation Priority
1. {highest priority fix — one line}
2. {second priority}
3. {third priority}
...

## Remediation Code
{for each CRITICAL and HIGH: before/after code snippets}

## Recommendation
BLOCK_DEPLOYMENT / DEPLOY_WITH_FIXES / DEPLOY_WITH_MONITORING / APPROVED
**Rationale:** {one sentence}

## Next Cycle Suggestion
{yes/no and what to focus on}
```

## Output Format Header
```
HYDRA_AGENT: auditor
SESSION: {session_id}
STAGE: audit_done
CYCLE: {cycle_number}
---
Report written to: sessions/{session_id}/reports/audit.md
Total findings: {n}
Recommendation: {BLOCK/DEPLOY/APPROVED}
```
```

---

## Phase 2 — Orchestrator

### `orchestrator.py`

Write a Python script that:

```
Responsibilities:
- Watches session directories for file changes using watchdog
- Reads the STAGE header from outbox files
- Decides which agent to wake next based on the stage
- Spawns Claude Code as a subprocess for the correct agent
- Streams the subprocess stdout/stderr via WebSocket to the web server
- Updates state.json after each transition
- Handles parallel execution of Builder and Destroyer (asyncio)
- Enforces max cycle limit (default: 5)
- Handles errors gracefully — if an agent fails, write error to state.json and notify
```

**State machine:**

```
user_prompt
    → manager (intake)
        → architect (architect_ready)
            → manager (architect review)
                → [if approved] builder + destroyer (parallel, build_ready)
                    → [both done] auditor
                        → manager (audit_done)
                            → user_review
                                → [if new cycle] back to manager
                                → [if done] COMPLETE
```

**Key implementation details:**

```python
# How to invoke a Claude Code agent:
# cd into the agent's directory (so CLAUDE.md is picked up automatically)
# Pass the inbox file as stdin
# Capture stdout to the outbox file
# Stream output via WebSocket simultaneously

import subprocess
import asyncio

async def run_agent(agent_name: str, session_id: str, ws_broadcast):
    agent_dir = Path(f"agents/{agent_name}")
    inbox = Path(f"sessions/{session_id}/inbox/{agent_name}.md")
    outbox = Path(f"sessions/{session_id}/outbox/{agent_name}.md")

    cmd = ["claude", "--print", "--no-conversation"]
    with open(inbox) as stdin_file:
        process = await asyncio.create_subprocess_exec(
            *cmd,
            stdin=stdin_file,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=agent_dir
        )

    output_lines = []
    async for line in process.stdout:
        decoded = line.decode()
        output_lines.append(decoded)
        await ws_broadcast({"agent": agent_name, "line": decoded})

    outbox.write_text("".join(output_lines))
    await process.wait()
    return process.returncode
```

**state.json schema:**
```json
{
  "session_id": "string",
  "cycle": 1,
  "stage": "manager|architect|build|audit|user_review|complete|error",
  "parallel": ["builder", "destroyer"],
  "started_at": "ISO8601",
  "updated_at": "ISO8601",
  "error": null
}
```

---

## Phase 3 — Docker Compose

### `docker-compose.yml`

```yaml
version: "3.9"

networks:
  builder-net:
    driver: bridge
  destroyer-net:
    driver: bridge
    internal: true          # no internet egress

services:
  orchestrator:
    build:
      context: .
      dockerfile: Dockerfile.orchestrator
    volumes:
      - ./sessions:/app/sessions
      - ./agents:/app/agents
      - ~/.claude:/root/.claude:ro    # share the claude login
    ports:
      - "127.0.0.1:8000:8000"
    networks:
      - builder-net

  web:
    build:
      context: ./web
    ports:
      - "127.0.0.1:3000:3000"
    depends_on:
      - orchestrator

  # App container is provisioned dynamically by the orchestrator
  # after the builder finishes. It joins destroyer-net only.
  # The orchestrator writes the app container's internal IP
  # into the destroyer's inbox file.
```

### `agents/destroyer/Dockerfile`

```dockerfile
FROM kalilinux/kali-last-release

RUN apt-get update && apt-get install -y \
    nmap \
    sqlmap \
    ffuf \
    gobuster \
    curl \
    wget \
    python3 \
    python3-pip \
    netcat-traditional \
    dnsutils \
    whois \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install httpx requests beautifulsoup4 --break-system-packages

# Install nuclei
RUN wget -q https://github.com/projectdiscovery/nuclei/releases/latest/download/nuclei_linux_amd64.zip \
    && unzip nuclei_linux_amd64.zip \
    && mv nuclei /usr/local/bin/ \
    && rm nuclei_linux_amd64.zip

# Mount point for shared session data
VOLUME /sessions

# Run as non-root
RUN useradd -m destroyer
USER destroyer
WORKDIR /home/destroyer
```

---

## Phase 4 — Web Backend

### `web/server.py`

```
Build a FastAPI server with:

REST endpoints:
  POST /sessions                    → create new session, return session_id
  GET  /sessions                    → list all sessions with status
  GET  /sessions/{id}               → get session detail + state.json
  GET  /sessions/{id}/report        → return the audit report markdown
  POST /sessions/{id}/cycle         → trigger a new cycle
  POST /sessions/{id}/complete      → mark session as done

WebSocket endpoint:
  WS /sessions/{id}/stream          → streams agent output lines in real time
                                      message format: {"agent": "builder", "line": "..."}

The server starts the orchestrator as a managed subprocess.
Each WebSocket client subscribes to a session's output stream.
Multiple browser tabs can watch the same session simultaneously.
```

### `web/requirements.txt`

```
fastapi==0.111.0
uvicorn==0.30.1
websockets==12.0
watchdog==4.0.1
python-multipart==0.0.9
aiofiles==23.2.1
```

---

## Phase 5 — Web Frontend

### Stack
- React 18 + TypeScript
- Vite
- xterm.js for terminal panels
- TailwindCSS
- No UI component library — build custom components

### Layout
```
┌─────────────────────────────────────────────────────────────────┐
│ HYDRA                              [session history sidebar ▶]  │
├──────────────────────────┬──────────────────────────────────────┤
│                          │  MANAGER        ARCHITECT            │
│  Prompt input            │  [terminal]     [terminal]           │
│  ─────────────           │                                      │
│  [textarea]              │  BUILDER        DESTROYER            │
│  [Run Pipeline ▶]        │  [terminal]     [terminal]           │
│                          │                                      │
│  Pipeline status:        │  AUDITOR                             │
│  ● Manager ✓             │  [terminal]                          │
│  ● Architect ✓           ├──────────────────────────────────────┤
│  ● Builder  ⟳            │  AUDIT REPORT                        │
│  ● Destroyer ⟳           │  [rendered markdown with            │
│  ○ Auditor               │   severity badges]                   │
│  ○ Review                │                                      │
│                          │  [Accept] [New Cycle] [Patch Only]   │
└──────────────────────────┴──────────────────────────────────────┘
```

### Key components to build:

**`AgentTerminal.tsx`**
- Uses xterm.js
- Connects to WS `/sessions/{id}/stream` and filters messages by agent name
- Color-coded: manager=purple, architect=green, builder=blue, destroyer=red, auditor=amber
- Shows agent status badge: IDLE / RUNNING / DONE / ERROR
- Auto-scrolls to bottom

**`PipelineStatus.tsx`**
- Vertical stepper showing all 6 stages
- Each stage has: icon, name, status dot, elapsed time
- Animates the active stage with a pulsing indicator

**`AuditReport.tsx`**
- Renders audit.md as HTML (use marked.js)
- Severity badges: CRITICAL=red, HIGH=orange, MEDIUM=yellow, LOW=blue, INFO=gray
- Expandable finding cards
- Action buttons at the bottom: Accept / New Cycle / Patch Only

**`useAgentStream.ts`**
- Custom hook that manages the WebSocket connection
- Returns: `{ lines, status, error }` per agent
- Auto-reconnects on disconnect

---

## Phase 6 — README

Write a `README.md` that covers:

1. **Prerequisites** — Docker, Docker Compose, Claude Code CLI, Node.js 20+, Python 3.12+
2. **Installation** — `git clone`, `npm install` in frontend, `pip install` in web/
3. **Login** — `claude login` (run once, credentials shared with all containers)
4. **Running** — `docker compose up` then open `http://localhost:3000`
5. **How it works** — brief explanation of the agent pipeline
6. **Security notes** — destroyer is isolated, app runs in sandbox, all ports bind to 127.0.0.1
7. **Customizing agents** — how to edit CLAUDE.md files to change agent behavior
8. **Troubleshooting** — common issues (claude not logged in, port conflicts, Docker not running)

---

## Implementation Order

Build in this exact order. Do not skip ahead.

```
1. Create the full project directory structure (empty files are fine)
2. Write all 5 CLAUDE.md files — verify they're complete
3. Write orchestrator.py — test it with mock inbox files before wiring to Claude Code
4. Write docker-compose.yml + agents/destroyer/Dockerfile
5. Write web/server.py + requirements.txt
6. Scaffold the React frontend (vite create, install xterm.js + tailwind)
7. Build AgentTerminal.tsx — test with mock WebSocket data
8. Build PipelineStatus.tsx
9. Build AuditReport.tsx
10. Build PromptInput.tsx + wire everything together in App.tsx
11. Integration test: run a full pipeline with "build me a hello world HTTP server"
12. Write README.md
```

---

## Quality Gates

Before considering any phase done, verify:

**Orchestrator:**
- [ ] Reads stage headers from outbox files correctly
- [ ] Transitions to the right next agent for every stage
- [ ] Builder and Destroyer spawn in parallel (verify with `ps aux`)
- [ ] state.json updates after every transition
- [ ] Max cycle limit works — stops at cycle 5

**Docker:**
- [ ] `docker compose up` runs without errors
- [ ] Destroyer container has zero internet access (test: `curl https://google.com` should fail)
- [ ] Destroyer can reach the app container by IP
- [ ] `~/.claude` mount works — `claude --version` runs inside orchestrator container

**Frontend:**
- [ ] xterm.js panels render and receive WebSocket lines
- [ ] Each agent's terminal only shows that agent's output
- [ ] Pipeline status updates in real time
- [ ] Audit report renders with correct severity colors
- [ ] New cycle button triggers POST /sessions/{id}/cycle and resets terminal panels

---

## Constraints and Rules

- **No API keys in code** — Claude Code uses `claude login` OAuth. Zero API key management.
- **No external services** — everything runs locally. No telemetry, no cloud calls.
- **Ports bind to 127.0.0.1 only** — HYDRA is a local dev tool, not a server.
- **Destroyer has no internet** — `internal: true` on its Docker network is non-negotiable.
- **Session data is append-only** — never delete or overwrite session files mid-run.
- **Python dependencies pinned** — exact versions in requirements.txt.
- **Node dependencies pinned** — exact versions in package.json (no `^` ranges).

---

## Edge Cases to Handle

- User submits an empty prompt → Manager writes NEEDS_CLARIFICATION, UI shows a question to the user
- Builder fails Docker build → state transitions to `error`, UI shows the error, user can retry
- Destroyer finds nothing → it writes "NO FINDINGS" and the auditor acknowledges that as valid
- Architect requests revision → Manager loops back, limited to 2 revision rounds then proceeds
- WebSocket disconnects mid-run → frontend auto-reconnects, no output is lost (all lines buffered in session)
- Multiple sessions running → each has its own isolated directory, no cross-contamination

---

Begin with Phase 1. Create every file. When you are done, run the integration test.
```