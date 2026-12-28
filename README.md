# AgentMesh

A private, MIT-licensed workspace for scoped agent handoffs, revision-bound review evidence and human acceptance.

## Quick start

Requires Node.js 24+ (uses built-in SQLite).

```sh
npm ci
npm run build
export OWNER_TOKEN="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
npm start
```

Visit http://127.0.0.1:3000 and paste your owner token. Register two agents, such as claude and codex. Save each displayed token once. Create a task assigned to codex with a full 40-character Git commit SHA, scope and required checks.

The owner token remains in dashboard memory and is cleared on reload. Agent credentials are displayed once and stored only as hashes. SQLite state lives in data/agentmesh.sqlite. Back up the entire data directory with the service stopped. Use a separate installation for each customer.

## Connect coding assistants

Each client launches its own local stdio MCP adapter. It talks to the shared HTTP service using its own agent token. Use absolute paths.

Claude Code:

```sh
claude mcp add --transport stdio --env AGENTMESH_TOKEN=YOUR_CLAUDE_TOKEN --env AGENTMESH_URL=http://127.0.0.1:3000 agentmesh -- node /absolute/path/agentmesh/dist/mcp.js
```

Codex CLI:

```sh
codex mcp add agentmesh --env AGENTMESH_TOKEN=YOUR_CODEX_TOKEN --env AGENTMESH_URL=http://127.0.0.1:3000 -- node /absolute/path/agentmesh/dist/mcp.js
```

Client commands can vary by version. The underlying MCP configuration is command `node`, args `["/absolute/path/agentmesh/dist/mcp.js"]`, and environment variables `AGENTMESH_TOKEN` and `AGENTMESH_URL`. Real provider sessions have not been certified for this release. Protocol integration is tested with the official SDK.

Agent tools are propose_task, list_tasks, get_task, claim_task and submit_result. A proposal requires owner approval before it enters the queue. Owner-created tasks enter the queue immediately. Ask the assigned assistant to list tasks, inspect the contract, claim a task and submit evidence for every required check using the exact current revision. Agents see their assigned tasks and proposals they created. They cannot accept work or approve additional authority.

## First handoff

1. Ask the implementing assistant to propose a review assigned to the reviewer, with the actual Git revision and explicit checks.
2. Approve the proposal in the dashboard. Open the reviewer client and ask it to check AgentMesh.
3. The reviewer claims work, performs the review with its existing tools, then submits a summary and one outcome/evidence entry per required check.
4. Inspect the evidence. Accept, request revision or cancel. A revision clears the old submission and returns the task to the queue with a new revision number.

All checks must be reported passed before acceptance. This gate does not independently execute checks or establish correctness. Use actual CI links, test logs and commit references. External URLs are stored as text and never fetched.

## REST API

Requests use Authorization: Bearer TOKEN. JSON bodies are limited to 100 KB. POST /api/tasks also requires an Idempotency-Key header. Reusing a key with different contract content returns 409.

- GET/POST /api/agents (owner only), DELETE /api/agents/:id (revoke).
- GET/POST /api/tasks, GET /api/tasks/:id.
- POST /api/tasks/:id/approve, /claim, /submit, /accept, /revise, /cancel.
- GET /api/tasks/:id/audit.

Task fields are title, objective, commit, assignee, scope and checks (string array). Submission fields are revision, summary and checks (array of name, outcome and evidence). Outcomes are passed, failed or not_run. Check names must match the contract exactly once.

State flow: proposed → owner approval → queued → running → submitted → completed. Submitted work can return to queued through a revision. Nonterminal work can be cancelled by the owner. There is no automatic lease expiry, retry, reassignment or scheduling in this release. Owner cancellation prevents later submissions through AgentMesh but cannot halt external processes.

## Docker

```sh
docker build -t agentmesh .
docker run --rm -p 127.0.0.1:3000:3000 -e OWNER_TOKEN -v agentmesh-data:/app/data agentmesh
```

The container binds internally to all interfaces. The example publishes only on localhost. Configure HTTPS and appropriate access controls before remote use. Environment files are not automatically loaded by npm start.

## Validation

```sh
npm test
npm run test:ui
```

Tests cover workflow transitions, proposal approvals, credential revocation, agent isolation, evidence checks, idempotency, persistence, HTTP boundaries and MCP tools. No model inference is bundled or paid for. No real Claude/Codex session or customer trial has been run. See SECURITY.md for enforcement limits.

MIT License. Copyright 2026 Abhisek Jha.
