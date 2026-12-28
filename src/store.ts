import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
export const contract = z
  .object({
    title: z.string().min(1).max(160),
    objective: z.string().min(1).max(12000),
    commit: z.string().regex(/^[a-f0-9]{40}$/i),
    assignee: z.string().min(1).max(80),
    scope: z.string().min(1).max(4000),
    checks: z
      .array(z.string().min(1).max(500))
      .min(1)
      .max(30)
      .refine(
        (items) => new Set(items).size === items.length,
        "Check names must be unique",
      ),
  })
  .strict();
export const evidence = z
  .object({
    revision: z.number().int().positive(),
    summary: z.string().min(1).max(12000),
    checks: z
      .array(
        z
          .object({
            name: z.string().min(1).max(500),
            outcome: z.enum(["passed", "failed", "not_run"]),
            evidence: z.string().min(1).max(8000),
          })
          .strict(),
      )
      .min(1)
      .max(30),
  })
  .strict();
export class Fault extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export type Actor = { id: string; role: string };
export type Task = z.infer<typeof contract> & {
  id: string;
  creator: string;
  revision: number;
  status: string;
  submission: unknown;
  createdAt: string;
  updatedAt: string;
};
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export class Store {
  db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(
      `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY, token TEXT UNIQUE, revoked INTEGER DEFAULT 0); CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT,task_id TEXT,actor TEXT,action TEXT,at TEXT); CREATE TABLE IF NOT EXISTS requests(actor TEXT,key TEXT,body TEXT,task_id TEXT,PRIMARY KEY(actor,key));`,
    );
  }
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  agent(id: string) {
    z.string()
      .regex(/^[a-zA-Z0-9_-]{1,80}$/)
      .parse(id);
    const token = randomBytes(32).toString("hex");
    try {
      this.db
        .prepare("INSERT INTO agents(id,token) VALUES (?,?)")
        .run(id, digest(token));
    } catch {
      throw new Fault(409, "Agent already exists");
    }
    return { id, token };
  }
  authenticate(token: string): Actor {
    const a = this.db
      .prepare("SELECT id FROM agents WHERE token=? AND revoked=0")
      .get(digest(token));
    if (!a) throw new Fault(401, "Invalid or revoked agent token");
    return { id: String(a.id), role: "agent" };
  }
  revoke(id: string) {
    const r = this.db.prepare("UPDATE agents SET revoked=1 WHERE id=?").run(id);
    if (!r.changes) throw new Fault(404, "Agent not found");
  }
  agents() {
    return this.db.prepare("SELECT id,revoked FROM agents ORDER BY id").all();
  }
  get(id: string, actor: Actor): Task {
    const row = this.db.prepare("SELECT body FROM tasks WHERE id=?").get(id);
    if (!row) throw new Fault(404, "Task not found");
    const t = JSON.parse(String(row.body));
    if (
      actor.role !== "owner" &&
      actor.id !== t.assignee &&
      actor.id !== t.creator
    )
      throw new Fault(403, "Task belongs to another agent");
    return t;
  }
  list(actor: Actor) {
    return this.db
      .prepare("SELECT body FROM tasks ORDER BY rowid DESC")
      .all()
      .map((r) => JSON.parse(String(r.body)) as Task)
      .filter(
        (t) =>
          actor.role === "owner" ||
          t.assignee === actor.id ||
          t.creator === actor.id,
      );
  }
  save(t: Task, a: Actor, action: string) {
    t.updatedAt = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO tasks(id,body) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
      )
      .run(t.id, JSON.stringify(t));
    this.db
      .prepare("INSERT INTO events(task_id,actor,action,at) VALUES (?,?,?,?)")
      .run(t.id, a.id, action, t.updatedAt);
    return t;
  }
  create(input: unknown, a: Actor, key: string) {
    const data = contract.parse(input);
    z.string().min(1).max(128).parse(key);
    return this.transaction(() => {
      const old = this.db
        .prepare("SELECT body,task_id FROM requests WHERE actor=? AND key=?")
        .get(a.id, key);
      if (old) {
        if (old.body !== JSON.stringify(data))
          throw new Fault(409, "Idempotency key has different content");
        return this.get(String(old.task_id), a);
      }
      if (
        !this.db
          .prepare("SELECT id FROM agents WHERE id=? AND revoked=0")
          .get(data.assignee)
      )
        throw new Fault(422, "Choose an active agent");
      const now = new Date().toISOString();
      const t = this.save(
        {
          ...data,
          creator: a.id,
          id: randomUUID(),
          revision: 1,
          status: a.role === "owner" ? "queued" : "proposed",
          submission: null,
          createdAt: now,
          updatedAt: now,
        },
        a,
        "created",
      );
      this.db
        .prepare("INSERT INTO requests VALUES (?,?,?,?)")
        .run(a.id, key, JSON.stringify(data), t.id);
      return t;
    });
  }
  action(id: string, action: string, input: unknown, a: Actor) {
    return this.transaction(() => {
      const t = this.get(id, a);
      if (action === "claim") {
        if (a.role !== "agent" || a.id !== t.assignee || t.status !== "queued")
          throw new Fault(409, "Only assigned agent can claim queued work");
        t.status = "running";
      } else if (action === "submit") {
        if (a.role !== "agent" || a.id !== t.assignee || t.status !== "running")
          throw new Fault(409, "Only running work can be submitted");
        const s = evidence.parse(input);
        if (s.revision !== t.revision)
          throw new Fault(409, "Stale task revision");
        if (
          s.checks.length !== t.checks.length ||
          t.checks.some(
            (c) => s.checks.filter((x) => x.name === c).length !== 1,
          )
        )
          throw new Fault(422, "Report each required check exactly once");
        t.submission = s;
        t.status = "submitted";
      } else {
        if (a.role !== "owner") throw new Fault(403, "Owner approval required");
        if (action === "approve") {
          if (t.status !== "proposed")
            throw new Fault(409, "Only proposed work can be approved");
          t.status = "queued";
        } else if (action === "cancel") {
          if (["completed", "cancelled"].includes(t.status))
            throw new Fault(409, "Task is terminal");
          t.status = "cancelled";
        } else if (action === "revise") {
          if (t.status !== "submitted")
            throw new Fault(409, "Only submitted work can be revised");
          t.revision++;
          t.submission = null;
          t.status = "queued";
        } else if (action === "accept") {
          if (t.status !== "submitted")
            throw new Fault(409, "Only submitted work can be accepted");
          const s = t.submission as z.infer<typeof evidence>;
          if (s.checks.some((c) => c.outcome !== "passed"))
            throw new Fault(422, "All required checks must be reported passed");
          t.status = "completed";
        } else throw new Fault(404, "Unknown action");
      }
      return this.save(t, a, action);
    });
  }
  audit(id: string, a: Actor) {
    this.get(id, a);
    return this.db
      .prepare("SELECT * FROM events WHERE task_id=? ORDER BY seq")
      .all(id);
  }
  close() {
    this.db.close();
  }
}
