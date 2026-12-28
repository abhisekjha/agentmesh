let token = "";
const $ = (s) => document.querySelector(s);
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
async function api(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error);
  return v;
}
async function safe(fn) {
  $("#notice").textContent = "";
  try {
    await fn();
  } catch (e) {
    $("#notice").textContent = e.message;
  }
}
async function refresh() {
  const [tasks, agents] = await Promise.all([api("tasks"), api("agents")]);
  $("#total").textContent = tasks.length;
  $("#review").textContent = tasks.filter(
    (t) => t.status === "submitted",
  ).length;
  $("#done").textContent = tasks.filter((t) => t.status === "completed").length;
  $("#tasks").replaceChildren();
  if (!tasks.length)
    $("#tasks").append(
      el(
        "div",
        "No handoffs yet. Register an agent and create your first review.",
        "empty",
      ),
    );
  for (const t of tasks) {
    const card = el("article", undefined, "task");
    card.append(
      el("span", t.status, "badge"),
      el("h3", t.title),
      el("p", t.objective),
      el("code", `${t.assignee} · revision ${t.revision} · ${t.commit}`),
    );
    const detail = el("details");
    detail.append(el("summary", "Scope and required checks"), el("p", t.scope));
    const ul = el("ul");
    for (const c of t.checks) ul.append(el("li", c));
    detail.append(ul);
    card.append(detail);
    if (t.submission) {
      card.append(
        el("h4", "Submitted evidence"),
        el("p", t.submission.summary),
      );
      for (const c of t.submission.checks)
        card.append(
          el("p", `${c.outcome.toUpperCase()} · ${c.name}\n${c.evidence}`),
        );
    }
    const actions = el("div", undefined, "actions");
    for (const [action, label] of [
      ["approve", "Approve handoff"],
      ["accept", "Accept result"],
      ["revise", "Request revision"],
      ["cancel", "Cancel task"],
    ]) {
      if (
        (action === "approve" && t.status !== "proposed") ||
        (action !== "approve" &&
          action !== "cancel" &&
          t.status !== "submitted") ||
        (action === "cancel" && ["completed", "cancelled"].includes(t.status))
      )
        continue;
      const b = el("button", label, action === "cancel" ? "secondary" : "");
      b.onclick = () =>
        safe(async () => {
          await api("tasks/" + t.id + "/" + action, "POST", {});
          await refresh();
        });
      actions.append(b);
    }
    const audit = el("button", "View history", "secondary");
    audit.onclick = () =>
      safe(async () => {
        const events = await api("tasks/" + t.id + "/audit");
        const old = card.querySelector("pre");
        if (old) old.remove();
        card.append(
          el(
            "pre",
            events.map((e) => `${e.at} · ${e.actor} · ${e.action}`).join("\n"),
          ),
        );
      });
    actions.append(audit);
    card.append(actions);
    $("#tasks").append(card);
  }
  $("#assignee").replaceChildren(el("option", "Choose an agent"));
  $("#assignee").firstChild.value = "";
  $("#agents").replaceChildren();
  for (const a of agents) {
    if (!a.revoked) {
      const o = el("option", a.id);
      o.value = a.id;
      $("#assignee").append(o);
    }
    const row = el("div", undefined, "agent");
    row.append(el("span", a.id + (a.revoked ? " · revoked" : "")));
    if (!a.revoked) {
      const b = el("button", "Revoke", "secondary");
      b.onclick = () =>
        safe(async () => {
          await api("agents/" + encodeURIComponent(a.id), "DELETE");
          await refresh();
        });
      row.append(b);
    }
    $("#agents").append(row);
  }
}
$("#connect").onclick = () =>
  safe(async () => {
    token = $("#token").value;
    await refresh();
    $("#connection").textContent = "Connected · private workspace";
    $("#token").value = "";
  });
$("#refresh").onclick = () => safe(refresh);
$("#task-form").onsubmit = (e) => {
  e.preventDefault();
  safe(async () => {
    const data = Object.fromEntries(new FormData(e.target));
    data.checks = data.checks
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    await api("tasks", "POST", data);
    e.target.reset();
    await refresh();
  });
};
$("#agent-form").onsubmit = (e) => {
  e.preventDefault();
  safe(async () => {
    const agent = await api(
      "agents",
      "POST",
      Object.fromEntries(new FormData(e.target)),
    );
    $("#credential").hidden = false;
    $("#credential").textContent =
      `Save this credential now. It is shown once.\nAgent: ${agent.id}\nAGENTMESH_TOKEN=${agent.token}`;
    e.target.reset();
    await refresh();
  });
};
