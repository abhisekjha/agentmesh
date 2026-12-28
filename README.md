# AgentMesh

A private, MIT-licensed workspace for scoped agent handoffs, revision-bound review evidence and human acceptance.

## Start here — use it on your own project

Requires Node.js 24+ and Git. In the AgentMesh folder:

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000. No owner token or agent registration is needed in local mode, even if you exported OWNER_TOKEN previously. The app binds only to localhost and establishes a browser session automatically.

1. Choose your Git project using the folder browser. It must have at least one commit. AgentMesh selects its own repository initially so you can try it on this product.
2. If Codex is not installed, run `npm install -g @openai/codex` and `codex login` in Terminal. Restart AgentMesh after installing. A detected CLI is not proof that your account is signed in.
3. Keep the suggested request or write your own, then click **Review my changes**.
4. AgentMesh starts `codex exec --sandbox read-only --json -` in that project, records the current commit and tracked diff fingerprint, and displays the returned report. Existing Codex account configuration, provider charges and limits apply. Project context is sent to the configured provider.

A review includes the latest commit and asks Codex to inspect tracked working changes. Untracked files may be read by the reviewer but are not included in the recorded diff fingerprint. Changes during a review trigger a warning for the tracked revision/diff. Reports are model opinions, not independently verified test results. Inspect claims and run the appropriate checks before shipping.

Only one review runs at a time. You can stop it. Runs time out after ten minutes, and unfinished runs are marked interrupted after restarting. Browser refresh preserves review history in SQLite. Folder access is the access of the local server process. This mode is for a trusted person on their own computer and must not be exposed through a public tunnel or remote proxy.

This first local flow runs **one Codex reviewer**. It does not yet automatically orchestrate a Claude-to-Codex implementation handoff. The advanced MCP workspace below remains available for agent-to-agent task proposals.

### Update an existing installation

Stop the running app with Control+C, then run:

```sh
git pull
npm ci
npm run build
npm start
```

No OWNER_TOKEN command is needed. Existing task data is retained. If localhost:3000 still shows the old screen, check that you stopped the old process and reload the page.

## Advanced workspace and MCP

For the original token-based workspace, set a secret and start explicitly in advanced mode:

```sh
export OWNER_TOKEN="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
npm run start:advanced
```

Visit http://127.0.0.1:3000 and paste the owner token. Register separate credentials for each MCP client. Save each displayed token once. Task data lives in data/agentmesh.sqlite. Back up the directory with the service stopped. Use a separate installation for each customer.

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

Tests cover workflow transitions, proposal approvals, credential revocation, agent isolation, evidence checks, idempotency, persistence, HTTP boundaries and MCP tools. No model inference is bundled or paid for. Local execution is tested with a fixture CLI, and MCP integration with SDK clients. A real authenticated Codex review and Claude session have not been run in this development environment. Docker has not been built or exercised. See SECURITY.md for enforcement limits.

MIT License. Copyright 2026 Abhisek Jha.
