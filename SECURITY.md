# Security

This is an early, single-workspace pilot. Run on localhost or behind an authenticated TLS reverse proxy. Use a separate installation for each customer. The owner token grants full administrative access. Agent tokens are individually revocable. Tokens are hashed in SQLite; task content remains plaintext in the local database. Protect the data volume and backups.

Report vulnerabilities through GitHub's private vulnerability reporting if enabled for this repository. If unavailable, ask the maintainer for a private reporting channel without disclosing exploit details publicly. A dedicated reporting address has not yet been configured.

Task scopes describe authorized work. AgentMesh does not sandbox external assistants, execute tests, fetch evidence URLs, merge code, or prove submitted statements true. Check outcomes are agent-reported. The owner must inspect the underlying evidence. No automatic background wake-up is provided. Audit history is local and administrator-editable. This release has no security audit, multi-tenant isolation claim, or production SLA.
