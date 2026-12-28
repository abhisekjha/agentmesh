# Security

This is an early, single-workspace pilot. Run on localhost or behind an authenticated TLS reverse proxy. Use a separate installation for each customer. The owner token grants full administrative access. Agent tokens are individually revocable. Tokens are hashed in SQLite; task content remains plaintext in the local database. Protect the data volume and backups.

Report vulnerabilities through GitHub's private vulnerability reporting if enabled for this repository. If unavailable, ask the maintainer for a private reporting channel without disclosing exploit details publicly. A dedicated reporting address has not yet been configured.

Task scopes describe authorized work. AgentMesh does not sandbox external assistants, execute tests, fetch evidence URLs, merge code, or prove submitted statements true. Check outcomes are agent-reported. The owner must inspect the underlying evidence. No automatic background wake-up is provided. Audit history is local and administrator-editable. This release has no security audit, multi-tenant isolation claim, or production SLA.

## Local review mode

`npm start` now uses a loopback-only local browser session. It checks Host and Origin for API access and uses an HttpOnly SameSite=Strict cookie. This trusts the local machine user. Do not expose it through a public proxy. Setting OWNER_TOKEN does not turn npm start into remote mode; use npm run start:advanced explicitly.

The local runner starts the installed Codex CLI with its read-only sandbox option. It inherits the user's Codex configuration and login. External MCP tools, hooks and provider behavior depend on that configuration. AgentMesh does not independently sandbox those integrations or prove a review is correct. OWNER_TOKEN and AGENTMESH_TOKEN are removed from the child environment, but other environment variables remain available according to the runtime's policy. Review reports are stored unencrypted in the local database.
