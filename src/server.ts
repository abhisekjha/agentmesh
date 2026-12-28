import { createServer, type IncomingMessage } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { Store, Fault, type Actor } from "./store.js";
async function body(req: IncomingMessage) {
  let s = "";
  for await (const c of req) {
    s += c;
    if (Buffer.byteLength(s) > 100000)
      throw new Fault(413, "Request too large");
  }
  try {
    return JSON.parse(s || "{}");
  } catch {
    throw new Fault(400, "Invalid JSON");
  }
}
export function app(store: Store, ownerToken: string) {
  if (ownerToken.length < 32)
    throw Error("Set OWNER_TOKEN to at least 32 characters");
  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    try {
      const path = new URL(req.url || "/", "http://localhost").pathname;
      const method = req.method || "GET";
      if (method === "GET" && ["/", "/app.js", "/style.css"].includes(path)) {
        const name = path === "/" ? "index.html" : path.slice(1);
        res.setHeader(
          "Content-Type",
          name.endsWith(".html")
            ? "text/html"
            : name.endsWith(".js")
              ? "text/javascript"
              : "text/css",
        );
        res.end(readFileSync(new URL("../public/" + name, import.meta.url)));
        return;
      }
      if (path === "/health" && method === "GET") {
        res.end('{"ok":true}');
        return;
      }
      const token = (req.headers.authorization || "").replace(/^Bearer /, "");
      const owner =
        token.length === ownerToken.length &&
        timingSafeEqual(Buffer.from(token), Buffer.from(ownerToken));
      const a: Actor = owner
        ? { id: "owner", role: "owner" }
        : store.authenticate(token);
      let result: unknown;
      if (path === "/api/agents") {
        if (a.role !== "owner") throw new Fault(403, "Owner required");
        if (method === "GET") result = store.agents();
        else if (method === "POST") result = store.agent((await body(req)).id);
        else throw new Fault(405, "Method not allowed");
      } else if (path.startsWith("/api/agents/") && method === "DELETE") {
        if (a.role !== "owner") throw new Fault(403, "Owner required");
        store.revoke(decodeURIComponent(path.slice(12)));
        result = { ok: true };
      } else if (path === "/api/tasks") {
        if (method === "GET") result = store.list(a);
        else if (method === "POST")
          result = store.create(
            await body(req),
            a,
            String(req.headers["idempotency-key"] || ""),
          );
        else throw new Fault(405, "Method not allowed");
      } else {
        const m = path.match(
          /^\/api\/tasks\/([^/]+)(?:\/(approve|claim|submit|accept|revise|cancel|audit))?$/,
        );
        if (!m) throw new Fault(404, "Not found");
        if (method === "GET" && !m[2]) result = store.get(m[1], a);
        else if (method === "GET" && m[2] === "audit")
          result = store.audit(m[1], a);
        else if (method === "POST" && m[2] && m[2] !== "audit")
          result = store.action(m[1], m[2], await body(req), a);
        else throw new Fault(405, "Method not allowed");
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    } catch (e) {
      res.statusCode =
        e instanceof Fault ? e.status : e instanceof ZodError ? 422 : 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error:
            e instanceof Fault
              ? e.message
              : e instanceof ZodError
                ? "Invalid request fields"
                : "Internal server error",
        }),
      );
    }
  });
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  mkdirSync("data", { recursive: true });
  const s = new Store(process.env.DB_PATH || "data/agentmesh.sqlite");
  const server = app(s, process.env.OWNER_TOKEN || "");
  server.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
    () =>
      console.log("AgentMesh listening on port " + (process.env.PORT || 3000)),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () =>
      server.close(() => {
        s.close();
        process.exit(0);
      }),
    );
}
