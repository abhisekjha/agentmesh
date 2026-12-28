import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Store } from "../dist/store.js";
import { app } from "../dist/server.js";
test("two MCP clients propose, claim and submit through real stdio and HTTP", async () => {
  const s = new Store(":memory:");
  const writer = s.agent("writer");
  const reviewer = s.agent("reviewer");
  const owner = { id: "owner", role: "owner" };
  const http = app(s, "x".repeat(40));
  await new Promise((r) => http.listen(0, "127.0.0.1", r));
  const url = "http://127.0.0.1:" + http.address().port;
  const clients = [];
  async function connect(token) {
    const c = new Client({ name: "integration-test", version: "1.0" });
    clients.push(c);
    await c.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["dist/mcp.js"],
        env: { ...process.env, AGENTMESH_URL: url, AGENTMESH_TOKEN: token },
      }),
    );
    return c;
  }
  function value(r) {
    assert.ok(!r.isError, JSON.stringify(r));
    return JSON.parse(r.content[0].text);
  }
  try {
    const w = await connect(writer.token);
    const r = await connect(reviewer.token);
    assert.equal((await r.listTools()).tools.length, 5);
    const t = value(
      await w.callTool({
        name: "propose_task",
        arguments: {
          title: "Review",
          objective: "Check export",
          commit: "a".repeat(40),
          assignee: "reviewer",
          scope: "Read only",
          checks: ["CSV test"],
        },
      }),
    );
    assert.equal(t.status, "proposed");
    assert.equal(
      value(await w.callTool({ name: "list_tasks", arguments: {} })).length,
      1,
    );
    assert.equal(
      (await r.callTool({ name: "claim_task", arguments: { id: t.id } }))
        .isError,
      true,
    );
    s.action(t.id, "approve", {}, owner);
    assert.equal(
      value(await r.callTool({ name: "claim_task", arguments: { id: t.id } }))
        .status,
      "running",
    );
    value(
      await r.callTool({
        name: "submit_result",
        arguments: {
          id: t.id,
          revision: 1,
          summary: "Checked",
          checks: [
            {
              name: "CSV test",
              outcome: "passed",
              evidence: "CI report at exact commit",
            },
          ],
        },
      }),
    );
    assert.equal(s.action(t.id, "accept", {}, owner).status, "completed");
    s.revoke("reviewer");
    assert.equal(
      (await r.callTool({ name: "list_tasks", arguments: {} })).isError,
      true,
    );
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    await new Promise((r) => http.close(r));
    s.close();
  }
});
