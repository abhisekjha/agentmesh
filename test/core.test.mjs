import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../dist/store.js";
import { app } from "../dist/server.js";
const owner = { id: "owner", role: "owner" };
const spec = {
  title: "Review export",
  objective: "Check CSV quoting",
  commit: "a".repeat(40),
  assignee: "codex",
  scope: "Read only",
  checks: ["CSV test"],
};
function fixture() {
  const s = new Store(":memory:");
  const c = s.agent("codex");
  return { s, a: s.authenticate(c.token), token: c.token };
}
test("handoff, claim, evidence and owner acceptance", () => {
  const { s, a } = fixture();
  const t = s.create(spec, owner, "one");
  assert.equal(s.action(t.id, "claim", {}, a).status, "running");
  s.action(
    t.id,
    "submit",
    {
      revision: 1,
      summary: "Reviewed",
      checks: [
        {
          name: "CSV test",
          outcome: "passed",
          evidence: "CI run 42, commit " + spec.commit,
        },
      ],
    },
    a,
  );
  assert.equal(s.action(t.id, "accept", {}, owner).status, "completed");
  assert.equal(s.audit(t.id, owner).length, 4);
  s.close();
});
test("idempotency and changed-body conflict", () => {
  const { s } = fixture();
  const t = s.create(spec, owner, "one");
  assert.equal(s.create(spec, owner, "one").id, t.id);
  assert.throws(
    () => s.create({ ...spec, title: "changed" }, owner, "one"),
    /different content/,
  );
  assert.equal(s.list(owner).length, 1);
  s.close();
});
test("agent isolation, owner-only assignment and approval", () => {
  const { s, a } = fixture();
  const other = s.authenticate(s.agent("claude").token);
  const t = s.create(spec, owner, "one");
  assert.throws(() => s.get(t.id, other), /another agent/);
  assert.equal(s.list(other).length, 0);
  const proposal = s.create({ ...spec, assignee: "claude" }, a, "two");
  assert.equal(proposal.status, "proposed");
  assert.throws(() => s.action(proposal.id, "claim", {}, other));
  s.action(proposal.id, "approve", {}, owner);
  assert.equal(s.action(proposal.id, "claim", {}, other).status, "running");
  assert.throws(() => s.action(t.id, "cancel", {}, a), /Owner approval/);
  s.close();
});
test("revision, check completeness and failed-check gate", () => {
  const { s, a } = fixture();
  const t = s.create(spec, owner, "one");
  s.action(t.id, "claim", {}, a);
  assert.throws(() => s.action(t.id, "claim", {}, a), /queued/);
  assert.throws(
    () =>
      s.action(
        t.id,
        "submit",
        {
          revision: 2,
          summary: "x",
          checks: [{ name: "CSV test", outcome: "passed", evidence: "x" }],
        },
        a,
      ),
    /Stale/,
  );
  assert.throws(
    () =>
      s.action(
        t.id,
        "submit",
        {
          revision: 1,
          summary: "x",
          checks: [{ name: "wrong", outcome: "passed", evidence: "x" }],
        },
        a,
      ),
    /required check/,
  );
  s.action(
    t.id,
    "submit",
    {
      revision: 1,
      summary: "x",
      checks: [{ name: "CSV test", outcome: "failed", evidence: "fails" }],
    },
    a,
  );
  assert.throws(() => s.action(t.id, "accept", {}, owner), /reported passed/);
  assert.equal(s.action(t.id, "revise", {}, owner).revision, 2);
  s.action(t.id, "cancel", {}, owner);
  assert.throws(() => s.action(t.id, "claim", {}, a));
  s.close();
});
test("revocation rejects saved credentials", () => {
  const { s, token } = fixture();
  s.revoke("codex");
  assert.throws(() => s.authenticate(token), /revoked/);
  assert.throws(() => s.create(spec, owner, "one"), /active agent/);
  s.close();
});
test("SQLite persistence after restart", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesh-"));
  try {
    let s = new Store(join(dir, "db"));
    s.agent("codex");
    const t = s.create(spec, owner, "one");
    s.close();
    s = new Store(join(dir, "db"));
    assert.equal(s.get(t.id, owner).status, "queued");
    assert.equal(s.audit(t.id, owner).length, 1);
    s.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});
test("HTTP auth, role boundary, validation and dashboard", async () => {
  const { s, token } = fixture();
  const key = "o".repeat(40);
  const server = app(s, key);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    assert.equal((await fetch(base + "/")).status, 200);
    assert.equal((await fetch(base + "/api/tasks")).status, 401);
    assert.equal(
      (
        await fetch(base + "/api/agents", {
          headers: { Authorization: "Bearer " + token },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(base + "/api/tasks", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + key,
            "Content-Type": "application/json",
          },
          body: "{}",
        })
      ).status,
      422,
    );
    const r = await fetch(base + "/api/tasks", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Idempotency-Key": "http1" },
      body: JSON.stringify(spec),
    });
    assert.equal(r.status, 200);
    const t = await r.json();
    s.revoke("codex");
    assert.equal(
      (
        await fetch(base + "/api/tasks/" + t.id, {
          headers: { Authorization: "Bearer " + token },
        })
      ).status,
      401,
    );
  } finally {
    await new Promise((r) => server.close(r));
    s.close();
  }
});
