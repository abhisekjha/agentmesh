const $ = (s) => document.querySelector(s);
const node = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
let selected = null,
  folder = null,
  installed = false,
  running = false;
async function api(path, method = "GET", data) {
  const r = await fetch("/api/local/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed");
  return result;
}
async function safe(fn) {
  $("#notice").textContent = "";
  try {
    await fn();
  } catch (e) {
    $("#notice").textContent = e.message;
  }
}
function buttonState() {
  $("#start").disabled = !selected || !installed || running;
  $("#start").textContent = running
    ? "Review in progress…"
    : "Review my changes →";
}
async function select(path) {
  const p = await api("project", "POST", { path });
  selected = p;
  $("#project-name").textContent = p.project.split("/").pop();
  $("#project-detail").textContent =
    p.project +
    "\n" +
    (p.dirty
      ? "Includes tracked uncommitted changes. Untracked files may be read by the reviewer."
      : "Latest commit · " + p.commit.slice(0, 8));
  $("#folders").hidden = true;
  buttonState();
}
async function browse(path) {
  folder = await api("folders", "POST", path ? { path } : {});
  $("#folders").hidden = false;
  $("#folder-path").textContent = folder.path;
  $("#folder-list").replaceChildren();
  for (const f of folder.folders) {
    const b = node("button", "▸ " + f.name);
    b.onclick = () => safe(() => browse(f.path));
    $("#folder-list").append(b);
  }
}
async function refresh() {
  const reviews = await api("reviews");
  running = reviews.some((r) => r.status === "running");
  buttonState();
  $("#count").textContent =
    reviews.length + " review" + (reviews.length === 1 ? "" : "s");
  if (!reviews.length) return;
  $("#reviews").replaceChildren();
  for (const r of reviews) {
    const card = node("article", undefined, "review");
    card.append(
      node(
        "span",
        r.status === "completed"
          ? "READY FOR YOUR REVIEW"
          : r.status.toUpperCase(),
        "status",
      ),
      node("h3", r.request),
      node("small", r.project + " · " + r.commit.slice(0, 8)),
    );
    if (r.output) card.append(node("pre", r.output));
    if (r.error) card.append(node("p", r.error, "error"));
    if (r.projectChanged)
      card.append(
        node(
          "p",
          "The project changed during this run. Review these findings against the recorded commit.",
          "error",
        ),
      );
    if (r.status === "running") {
      card.append(
        node("p", "Codex is reviewing your project. Reports will appear here."),
      );
      const b = node("button", "Stop review", "secondary");
      b.onclick = () =>
        safe(async () => {
          await api("reviews/" + r.id + "/stop", "POST", {});
          await refresh();
        });
      card.append(b);
    }
    $("#reviews").append(card);
  }
}
$("#choose").onclick = () => safe(() => browse(selected?.project));
$("#up").onclick = () => safe(() => browse(folder.parent));
$("#select").onclick = () => safe(() => select(folder.path));
$("#review-form").onsubmit = (e) => {
  e.preventDefault();
  safe(async () => {
    $("#start").disabled = true;
    try {
      await api("reviews", "POST", {
        project: selected.project,
        request: $("#request").value,
      });
      await refresh();
    } finally {
      buttonState();
    }
  });
};
safe(async () => {
  const session = await api("session");
  const agent = await api("setup");
  installed = agent.installed;
  $("#agent-status").textContent = installed ? "CLI found" : "Setup needed";
  $("#agent-detail").textContent = installed
    ? agent.version +
      " · Uses your existing login. If needed, run codex login in Terminal."
    : "Codex CLI was not found on the server’s PATH.";
  $("#install").hidden = installed;
  try {
    await select(session.initialProject);
  } catch {
    $("#project-name").textContent = "Choose your project";
    $("#project-detail").textContent =
      "Select a Git project you want to review.";
    await browse();
  }
  await refresh();
  setInterval(
    () =>
      refresh().catch((e) => {
        $("#notice").textContent = e.message;
      }),
    2500,
  );
});
