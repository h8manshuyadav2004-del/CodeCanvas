# CodeCanvas

> A collaborative browser workspace for writing, running, and discussing code together.

**Live Demo:** [code-canvas-frontend.vercel.app](https://code-canvas-frontend.vercel.app/) *(Frontend on Vercel, Backend on Render free tier using `EXECUTION_MODE=api`; first load after idle may take ~30–60s to wake up.)*

CodeCanvas combines a Monaco-based editor, conflict-free Yjs document sync, shared execution controls, a collaborative whiteboard, room chat with Gemini AI actions, and peer-to-peer camera/audio. It is an npm-workspaces/Turborepo monorepo with independently deployable frontend, API, realtime, and worker services.

> **Project status:** active demo/prototype. Durable accounts, databases, and long-term room/chat persistence are not implemented; room state is held in Redis and memory.

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Architecture (Docker-in-Docker)](#architecture-docker-in-docker)
- [Services and communication paths](#services-and-communication-paths)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Docker deployment](#docker-deployment)
- [AWS EC2 deployment](#aws-ec2-deployment)
- [Vercel + Render deployment (API mode)](#vercel--render-deployment-api-mode)
- [Repository structure](#repository-structure)
- [Security considerations](#security-considerations)
- [Roadmap](#roadmap)

## Screenshots

| Collaborative editor | Shared whiteboard |
| --- | --- |
| ![CodeCanvas collaborative code editor](https://github.com/user-attachments/assets/54b0845c-c6b4-40c0-aa29-fc9989ca31bd) | ![CodeCanvas whiteboard](https://github.com/user-attachments/assets/68da8fda-d85c-4a2b-8e61-b8a34a2678bf) |

## Features

- Room creation and invite-link joining with live participant presence and session reconnect on refresh (`sessionStorage`).
- Server-tracked room ownership (survives refresh, transfers on Exit) with owner-only **Kick user** authorization.
- Concurrent code editing with Monaco, Yjs CRDT, `y-monaco`, and `y-websocket` (multiplexed at `/yjs`).
- Dual-mode code execution for **JavaScript, Python, C++, and Go** with `stdin`:
  - **Self-hosted Docker-in-Docker (`EXECUTION_MODE=docker`, default):** Isolated ephemeral containers via Redis queue + worker.
  - **Hosted API mode (`EXECUTION_MODE=api`):** JDoodle primary with automatic Wandbox fallback for zero-cost PaaS hosts like Render.
- Shared language, standard input, execution status, unread tab indicators, and 30s client-side run safety timeout.
- Group chat with Markdown rendering, client-side resized image attachments, and Gemini AI (`gemini-3.5-flash-lite`) actions (**Explain**, **Find Bugs**, **Optimize**) with language-mismatch detection.
- Browser-to-browser audio/video using WebRTC mesh connections, a slim collapsible video strip, continuous remote audio, and instant camera-off / muted-mic state sync.
- Collaborative whiteboard with 6-color palette, dynamic size-matched eraser (`10–100`), live cursor tracking (up to 20 updates/sec), and Redis-backed stroke history so drawings persist across tab switches, refreshes, and late joins.

## Architecture (Docker-in-Docker)

```mermaid
flowchart LR
  B["Browser (React + Monaco)"] -->|"HTTPS POST /submit"| API["Express API :3000"]
  B <-->|"WS JSON events"| WS["WebSocket server :5000"]
  B <-->|"WS Yjs (/yjs)"| WS
  B <-->|"WebRTC P2P media"| P["Other browser"]
  API -->|"LPUSH problems"| R[("Redis")]
  W["Worker"] -->|"BRPOP problems"| R
  W -->|"PUBLISH roomId"| R
  WS <-->|"Pub/Sub and hashes"| R
  W -->|"Docker CLI"| D["Docker-in-Docker"]
  D -->|"docker run"| X["Node / Python / C++ / Go"]
  WS -->|"AI stream"| G["Google Gemini"]
```

The default Compose file runs Redis, the Express API, the unified WebSocket + Yjs server, the worker, and a privileged Docker-in-Docker (`dind`) daemon. The worker and DinD share a `/tmp` volume so execution containers can mount staged user files.

### Code execution flow (Docker mode)

```mermaid
sequenceDiagram
  participant C as Browser
  participant A as Express API
  participant R as Redis list
  participant W as Worker
  participant D as DinD
  participant S as WebSocket server
  C->>A: POST /submit (code, language, roomId, input)
  A->>R: LPUSH problems
  W->>R: BRPOP problems
  W->>W: Stage code and input under /tmp
  W->>D: docker run with resource limits
  D-->>W: stdout / stderr
  W->>R: PUBLISH roomId result
  R-->>S: Pub/Sub message
  S-->>C: output event
```

## Services and communication paths

| Service | Role | Interfaces |
| --- | --- | --- |
| `apps/frontend` | React/Vite SPA hosting Monaco, whiteboard, chat, video strip, and WebRTC UI. | REST to API; JSON WS to `:5000`; Yjs WS to `:5000/yjs`; direct WebRTC media to peers. |
| `apps/express-server` | Handles `POST /submit` (queues on Redis in Docker mode, or calls JDoodle/Wandbox in API mode) and `GET /health`. | HTTP `:3000`; Redis List / Pub/Sub. |
| `apps/websocket-server` | Manages rooms, ownership (`room:{roomId}:owner`), kick/leave, presence, chat, whiteboard history, WebRTC signaling, Yjs (`/yjs`), Gemini AI, and `GET /health`. | JSON WS `:5000`; Yjs WS `:5000/yjs`; Redis Pub/Sub, Lists, Hashes. |
| `apps/worker` | Blocks on `problems`, stages files, spawns ephemeral Docker containers, publishes output, and cleans up `/tmp`. | Redis List / Pub/Sub; Docker CLI. |
| Redis | Shared coordination layer. | `problems` List, room Pub/Sub channels, `room:{roomId}:users`, `room:{roomId}:owner`, `room:{roomId}:media`, `room:{roomId}:strokes`. |
| DinD | Docker daemon used by the worker in Docker Compose. Preloads runtime images on boot. | TCP `dind:2375`; volumes `code-data` and `dind-storage`. |

### Realtime paths

**JSON WebSocket (`:5000`).** Carries room assignment, presence + `ownerId`, input/language/run-button state, execution output, chat, whiteboard events/history, `media_state`, `kick_user`/`leave_room`, and WebRTC offers/answers/ICE candidates.

**Yjs WebSocket (`:5000/yjs`).** Multiplexed onto the same HTTP server as the JSON WebSocket via path-based `upgrade` routing. `MonacoBinding` syncs the shared `Y.Text` (`monaco`) and awareness across all users in a room.

**WebRTC.** The server only relays signaling. Browsers establish direct P2P mesh connections using Google public STUN servers (`stun.l.google.com:19302`) with polite/impolite negotiation, ICE candidate queuing, and `media_state` signaling so camera-off immediately replaces frozen frames with avatars. No TURN server is configured.

**Whiteboard.** Two stacked `1600×900` canvases separate in-progress strokes from committed drawing. Completed strokes are broadcast once on pointer release and appended to Redis (`room:{roomId}:strokes`) so tab switches, refreshes, and late joins keep the board in sync. Cursor updates are throttled to max 1 per 50 ms (20 updates/sec).

**AI.** If `GEMINI_API_KEY` is configured, `ask_ai` sends the highlighted code and the **live selected editor language** to `gemini-3.5-flash-lite`, checks for language mismatches, and streams chunks back (with an automatic non-streaming fallback if SSE parsing fails).

### Docker execution (default mode)

The worker writes each submission and `input.txt` to `/tmp/user-*`, then runs a container with:
- `--rm` (auto-remove after exit)
- `--network none` (no internet access inside user code)
- `--memory="512m"` and `--cpus="0.5"`
- 20-second host-side `exec` timeout
- Runtime images: `node:18-alpine`, `python:3.9-alpine`, `frolvlad/alpine-gxx`, `golang:1.20-alpine`

## Quick start

### Prerequisites

- Node.js 18+ (22 recommended; matches backend Dockerfiles)
- Docker Engine and Docker Compose v2 (for Docker-in-Docker mode)
- Reachable Redis instance (for non-Compose local dev)

### 1. Install dependencies

```bash
git clone <your-repo-url>
cd CodeCanvas
npm install
```

### 2. Configure local `.env` files

Copy the `.env.example` files (never commit `.env` files):

- `apps/frontend/.env`:
  ```env
  VITE_PRIMARY_BACKEND_URL=http://localhost:3000
  VITE_WS_URL=ws://localhost:5000
  VITE_YJS_WEBSOCKET_URL=ws://localhost:5000/yjs
  ```
- `apps/express-server/.env`:
  ```env
  PORT=3000
  REDIS_URL=redis://localhost:6379
  EXECUTION_MODE=docker
  # Only needed if using EXECUTION_MODE=api:
  JDOODLE_CLIENT_ID=
  JDOODLE_CLIENT_SECRET=
  ```
- `apps/websocket-server/.env`:
  ```env
  PORT=5000
  REDIS_URL=redis://localhost:6379
  GEMINI_API_KEY=
  ```

### 3. Run locally with Docker Compose (DinD mode)

```bash
# Terminal 1: backend + Redis + worker + DinD
docker compose up --build

# Terminal 2: frontend
npm run dev --workspace=frontend
```

Open `http://localhost:5173` (use `localhost` rather than a LAN IP so browsers allow `getUserMedia` for camera/mic). On subsequent runs without backend edits, `docker compose up -d` starts the cached containers quickly.

### Build and lint

```bash
npm run build
npm run lint
```

## Environment variables

| Variable | Used by | Required | Purpose |
| --- | --- | --- | --- |
| `VITE_PRIMARY_BACKEND_URL` | Frontend | Yes | Express API base URL (`http://localhost:3000` or `https://...`). Baked in at build time. |
| `VITE_WS_URL` | Frontend | Yes | JSON WebSocket endpoint (`ws://localhost:5000` or `wss://...`). |
| `VITE_YJS_WEBSOCKET_URL` | Frontend | No | Yjs endpoint. Defaults to `<VITE_WS_URL>/yjs` or `ws://<host>:5000/yjs`. |
| `REDIS_URL` | Express, WebSocket, Worker | Yes | Redis connection URL (`redis://redis:6379` inside Compose). |
| `PORT` | Express, WebSocket | No | Defaults to `3000` (Express) and `5000` (WebSocket + Yjs `/yjs`). |
| `EXECUTION_MODE` | Express | No | Unset/`docker` = Redis queue + DinD worker. `api` = JDoodle primary + Wandbox fallback. |
| `JDOODLE_CLIENT_ID` / `JDOODLE_CLIENT_SECRET` | Express | API mode | JDoodle credentials used when `EXECUTION_MODE=api`. |
| `GEMINI_API_KEY` | WebSocket | No | Enables Gemini (`gemini-3.5-flash-lite`) AI actions. |
| `GeminiAPI` | Docker Compose host env | No | Passed into `websocket-server` as `GEMINI_API_KEY` by Compose. |
| `DOCKER_HOST` | Worker | Compose | `tcp://dind:2375` pointing the worker CLI to the DinD daemon. |
| `DOCKER_TLS_CERTDIR` | DinD | Compose | Empty on the internal Compose network for non-TLS daemon TCP. |

## Docker deployment

The checked-in [docker-compose.yml](docker-compose.yml) runs `redis`, `express-server`, `websocket-server`, `dind`, and `worker` with persistent `code-data` and `dind-storage` volumes, exposing ports `3000`, `5000` (with `/yjs`), and `6379`:

```bash
# Optional: enables AI inside Compose
printf 'GeminiAPI=your-key\n' > .env

docker compose up -d --build
docker compose ps
docker compose logs -f websocket-server worker
```

To stop without deleting cached runtime images:

```bash
docker compose down
```

DinD runs `privileged: true` with no published host port. Keep the Compose network and Docker API private.

## AWS EC2 deployment

For self-hosting the full **Docker-in-Docker** pipeline on a VPS (Ubuntu 22.04/24.04 EC2):

1. Clone the repo and run `docker compose up -d --build` (keep `EXECUTION_MODE` unset for Docker mode).
2. Restrict EC2 inbound Security Group rules to SSH, HTTP (`80`), and HTTPS (`443`) — do **not** expose `3000`, `5000`, or `6379` publicly.
3. Put **Nginx + Certbot** in front to terminate TLS and forward WebSocket upgrades:
   - `https://api.example.com/` → `http://127.0.0.1:3000`
   - `wss://ws.example.com/` → `http://127.0.0.1:5000` (with `Upgrade` / `Connection "upgrade"` headers)
   - `wss://ws.example.com/yjs/` → `http://127.0.0.1:5000/yjs/` (same WebSocket server and port)
4. Point the frontend `VITE_*` variables to those HTTPS/WSS URLs.

See [deployment_guide.md](deployment_guide.md) for the full Nginx/Certbot walkthrough.

## Vercel + Render deployment (API mode)

Because free PaaS hosts like Render disallow `privileged: true` Docker-in-Docker containers and paid Background Workers, CodeCanvas also supports a **$0 hosted mode** (`EXECUTION_MODE=api`) without modifying any application code:

- **Backend on Render ([render.yaml](render.yaml)):**
  - `codecanvas-redis` (Render Key Value, free)
  - `codecanvas-api` (`apps/express-server`, `EXECUTION_MODE=api`) — runs code via **JDoodle** (`nodejs`, `python3`, `cpp17`, `go`) with automatic **Wandbox** fallback (`nodejs-head`, `cpython-head`, `gcc-head`, `go-head`) on missing keys, quota exhaustion, or API errors. User compile/runtime errors return normally without triggering fallback.
  - `codecanvas-ws` (`apps/websocket-server`) — serves both JSON WebSockets and Yjs (`/yjs`) on one port (`$PORT`).
- **Frontend on Vercel:**
  - Root directory: `apps/frontend` (includes [apps/frontend/vercel.json](apps/frontend/vercel.json) SPA rewrite so refreshing `/code/<roomId>` never 404s).
  - Required public `Config` env vars (rebuild/redeploy after changing):
    - `VITE_PRIMARY_BACKEND_URL=https://<codecanvas-api>.onrender.com`
    - `VITE_WS_URL=wss://<codecanvas-ws>.onrender.com`
    - `VITE_YJS_WEBSOCKET_URL=wss://<codecanvas-ws>.onrender.com/yjs`
- **Secret env vars on Render:**
  - `codecanvas-api`: `JDOODLE_CLIENT_ID`, `JDOODLE_CLIENT_SECRET`
  - `codecanvas-ws`: `GEMINI_API_KEY` (optional)

*(Health checks: `GET /health` on `codecanvas-api` returns `{"ok":true,"mode":"api"}`, and on `codecanvas-ws` returns `{"ok":true}`.)*

## Repository structure

```text
.
├── apps/
│   ├── frontend/           # Vite/React UI, Monaco, Yjs, WebRTC, VideoStrip, whiteboard
│   ├── express-server/     # POST /submit (Redis queue or JDoodle/Wandbox API executor)
│   ├── websocket-server/   # Realtime router, owner/kick, whiteboard history, /yjs, AI
│   └── worker/             # Redis queue consumer and Docker-in-Docker executor
├── docker-compose.yml      # Local/EC2 backend + DinD topology
├── dind.Dockerfile         # DinD image with runtime-image preloader
├── preload-images.sh       # Pre-pulls Node, Python, C++, and Go images
├── render.yaml             # Render Blueprint (API mode, free tier)
├── ARCHITECTURE.md         # Detailed architecture notes
├── deployment_guide.md     # EC2 + Nginx/Certbot deployment guide
├── turbo.json
└── package.json
```

## Security considerations

- In Docker mode, user containers run with `--network none`, `--memory="512m"`, `--cpus="0.5"`, `--rm`, and a 20s worker timeout, but lack `--pids-limit`, `--read-only`, and non-root container user flags, and DinD runs `privileged: true`.
- Room owner authorization is enforced server-side for `kick_user`, though there are no user accounts, login authentication, or room passwords.
- Redis has no authentication/TLS in the default Compose file—keep port `6379` private.
- In production, always serve the frontend and backend over HTTPS/WSS (required for browser camera/mic access outside `localhost`).

## Roadmap

- [x] Health check endpoints (`GET /health`) on API and WebSocket servers
- [x] Server-tracked room ownership and owner-only kick authorization
- [x] Redis-backed whiteboard history and single-port Yjs multiplexing (`/yjs`)
- [ ] User authentication and persistent database storage
- [ ] Rate limiting, request validation, and Redis TTLs
- [ ] Hardened Docker runner isolation (`--pids-limit`, `--read-only`, non-root)
- [ ] TURN server / SFU for restrictive NATs and larger video calls

## Acknowledgements

Built with [React](https://react.dev/), [Vite](https://vite.dev/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [Yjs](https://yjs.dev/), [y-websocket](https://github.com/yjs/y-websocket), [Redis](https://redis.io/), [Docker](https://www.docker.com/), [Express](https://expressjs.com/), [`ws`](https://github.com/websockets/ws), [WebRTC](https://webrtc.org/), [JDoodle](https://www.jdoodle.com/), [Wandbox](https://wandbox.org/), and the [Google Generative AI SDK](https://www.npmjs.com/package/@google/generative-ai).
