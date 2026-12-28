import { request as httpRequest } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { Store } from "../dist/store.js";
import { LocalReviews, inspectProject } from "../dist/local.js";
import { app } from "../dist/server.js";
function project() {
  const root = mkdtempSync(join(tmpdir(), "mesh-local-"));
  execFileSync("git", ["init", "-b", "main", root]);
  execFileSync("git", [
    "-C",
    root,
    "config",
    "user.email",
    "test@example.test",
  ]);
  execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
  writeFileSync(join(root, "example.txt"), "hello");
  execFileSync("git", ["-C", root, "add", "."]);
  execFileSync("git", ["-C", root, "commit", "-m", "initial"]);
  return root;
}
test("local runner passes a real project to a fixture CLI and stores its report", async () => {
  const root = project();
  const cli = join(root, "fixture-cli");
  writeFileSync(
    cli,
    '#!/usr/bin/env node\nif(process.argv.includes("--version")){console.log("codex fixture");process.exit(0)}\nlet prompt="";process.stdin.on("data",d=>prompt+=d);process.stdin.on("end",()=>{if(!process.argv.includes("read-only")||!prompt.includes("Review target commit"))process.exit(2);console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:"No issues found. Tests not run."}}));});\n',
    { mode: 0o755 },
  );
  const s = new Store(":memory:");
  const runner = new LocalReviews(s, cli);
  try {
    assert.equal((await runner.detect()).installed, true);
    const r = runner.start({ project: root, request: "Review code" });
    assert.equal(r.commit, inspectProject(root).commit);
    assert.throws(
      () => runner.start({ project: root, request: "Again" }),
      /already running/,
    );
    for (let i = 0; i < 100 && runner.children.size; i++)
      await new Promise((r) => setTimeout(r, 20));
    const done = runner.list()[0];
    assert.equal(done.status, "completed");
    assert.match(done.output, /No issues/);
    assert.equal(done.projectChanged, false);
  } finally {
    runner.close();
    s.close();
    rmSync(root, { recursive: true });
  }
});
test("missing CLI becomes a visible failed review", async () => {
  const root = project(),
    s = new Store(":memory:"),
    runner = new LocalReviews(s, join(root, "missing"));
  try {
    runner.start({ project: root, request: "Review" });
    for (let i = 0; i < 100 && runner.children.size; i++)
      await new Promise((r) => setTimeout(r, 10));
    assert.equal(runner.list()[0].status, "failed");
    assert.match(runner.list()[0].error, /not found/);
  } finally {
    runner.close();
    s.close();
    rmSync(root, { recursive: true });
  }
});
test("local session requires loopback host, rejects cross-origin actions, and authorizes local browsing", async () => {
  const s = new Store(":memory:"),
    runner = new LocalReviews(s);
  const server = app(s, "o".repeat(40), runner);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    assert.match(await (await fetch(base)).text(), /Your project, reviewed/);
    assert.equal((await fetch(base + "/api/local/reviews")).status, 401);
    assert.equal(
      (
        await fetch(base + "/api/local/session", {
          headers: { Origin: "https://evil.example" },
        })
      ).status,
      403,
    );
    const session = await fetch(base + "/api/local/session");
    const cookie = session.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (
        await fetch(base + "/api/local/reviews", {
          headers: { Cookie: cookie },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(base + "/api/local/reviews", {
          method: "POST",
          headers: { Cookie: cookie, Origin: "https://evil.example" },
          body: "{}",
        })
      ).status,
      403,
    );
    const foreignHostStatus = await new Promise((resolve, reject) => {
      const req = httpRequest(
        base + "/api/local/session",
        { headers: { Host: "evil.example" } },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", reject);
      req.end();
    });
    assert.equal(foreignHostStatus, 403);
    assert.equal(
      (
        await fetch(base + "/api/local/folders", {
          method: "POST",
          headers: { Cookie: cookie },
          body: JSON.stringify({ path: process.cwd() }),
        })
      ).status,
      200,
    );
  } finally {
    runner.close();
    await new Promise((r) => server.close(r));
    s.close();
  }
});
