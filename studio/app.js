const $ = (id) => document.getElementById(id);
function el(tag, text, cls) {
  const x = document.createElement(tag);
  if (text !== undefined) x.textContent = text;
  if (cls) x.className = cls;
  return x;
}
async function api(route, body) {
  const opt =
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "Content-Type":
              body instanceof Blob
                ? "application/octet-stream"
                : "application/json",
          },
          body: body instanceof Blob ? body : JSON.stringify(body),
        };
  const res = await fetch(route, opt);
  const obj = await res.json();
  if (!res.ok) throw Error(obj.error || "Please try again.");
  return obj;
}
function show(id) {
  for (const name of ["home", "login", "detail", "client"])
    $(name).hidden = name !== id;
}
function error(e) {
  $("error").textContent = e.message;
  $("error").hidden = false;
}
window.addEventListener("unhandledrejection", (e) => error(e.reason));
const date = (n) =>
  new Date(n).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
let projects = [],
  archived = false;
function draw() {
  $("active").setAttribute("aria-pressed", !archived);
  $("archived").setAttribute("aria-pressed", archived);
  const root = $("grid");
  root.replaceChildren();
  const query = $("search").value.toLowerCase().trim();
  for (const p of projects.filter(
    (p) => !!p.archived === archived && p.title.toLowerCase().includes(query),
  )) {
    const base = "/p/" + p.id + "/";
    const card = el("a", undefined, "card");
    card.href = "/?project=" + p.id;
    const img = el("img");
    img.alt = "";
    img.loading = "lazy";
    img.src = base + (p.current ? p.current + "/cover" : "sketch");
    if (!p.current) img.className = "source";
    const summary = el("div", undefined, "summary");
    const meta = el("div", undefined, "meta");
    meta.append(
      el(
        "span",
        p.current ? "In review" : "Sketch received",
        p.current ? "tag" : "tag waiting",
      ),
      el("time", date(p.updated)),
    );
    summary.append(
      meta,
      el("h3", p.title),
      el(
        "small",
        p.revisions
          ? p.revisions + " revision" + (p.revisions > 1 ? "s" : "")
          : "Awaiting design",
      ),
    );
    card.append(img, summary);
    root.append(card);
  }
  $("empty").hidden = !!root.childElementCount;
  $("emptyTitle").textContent = query
    ? "No matching projects"
    : archived
      ? "Archive is empty"
      : "No projects yet";
  $("emptyText").textContent = query
    ? "Try a different project name."
    : archived
      ? "Archived projects will appear here."
      : "Start with a floor plan or a hand-drawn sketch.";
}
$("search").oninput = draw;
$("active").onclick = () => {
  archived = false;
  draw();
};
$("archived").onclick = () => {
  archived = true;
  draw();
};
$("new").onclick = () => $("create").showModal();
$("close").onclick = () => $("create").close();
$("upload").onsubmit = async (e) => {
  e.preventDefault();
  $("warning").textContent = "";
  $("submit").disabled = true;
  try {
    const file = $("file").files[0];
    if (!file || file.size > 10485760)
      throw Error("Choose an image up to 10 MB.");
    const data = JSON.stringify({
      title: $("name").value,
      brief: $("requirements").value,
    });
    const { id } = await api("/projects", new Blob([data, "\n", file]));
    location.assign("/?project=" + id);
  } catch (e) {
    $("warning").textContent = e.message;
  } finally {
    $("submit").disabled = false;
  }
};
async function detail(id) {
  const base = "/p/" + id + "/";
  const p = await api(base);
  show("detail");
  $("projectTitle").textContent = p.title;
  $("brief").textContent = p.brief || "No additional requirements supplied.";
  $("id").textContent = id;
  $("copy").onclick = async () => {
    await navigator.clipboard.writeText(id);
    $("copy").textContent = "Copied";
  };
  const arch = el("button", p.archived ? "Restore" : "Archive", "plain");
  arch.onclick = async () => {
    await api(base + "archive", { archive: !p.archived });
    location.reload();
  };
  $("controls").append(arch);
  const first = p.releases[0];
  function photo(rid) {
    $("cover").src = base + (rid ? rid + "/cover" : "sketch");
    $("cover").classList.toggle("source", !rid);
    $("showCover").setAttribute("aria-pressed", !!rid);
    $("showSource").setAttribute("aria-pressed", !rid);
  }
  $("showSource").onclick = () => photo();
  $("showCover").hidden = !first;
  photo();
  $("agentTip").textContent =
    "Give this ID to the agent working with your studio files to " +
    (first
      ? "review saved changes."
      : "prepare a design. New uploads wait for an agent to review and publish a proposal.");
  if (!first) {
    $("history").append(
      el("span", "Sketch received", "tag waiting"),
      el(
        "p",
        "Your first proposal will appear here after the drawing has been checked.",
      ),
    );
    $("details").hidden = true;
    return;
  }
  if (!p.archived) {
    const open = el("a", "Open workspace", "button");
    open.href = base + first.id + "/";
    $("controls").append(open);
  }
  let selected;
  async function select(r) {
    selected = r;
    const prefix = base + r.id + "/";
    $("showCover").onclick = () => photo(r.id);
    photo(r.id);
    for (const b of $("history").children)
      b.setAttribute("aria-pressed", b.dataset.id === r.id);
    const box = $("details");
    box.replaceChildren();
    $("reviews").replaceChildren();
    const [info, changes] = await Promise.all([
      api(prefix + "summary"),
      api(prefix + "changes"),
    ]);
    if (selected !== r) return;
    box.append(
      el(
        "div",
        info.counts.rooms +
          " rooms · " +
          info.counts.openings +
          " openings · " +
          info.counts.levels +
          (info.counts.levels === 1 ? " level" : " levels"),
      ),
    );
    if (r.pdf) {
      const link = el("a", "Open issued PDF ↗");
      link.href = prefix + "pdf";
      link.target = "_blank";
      link.rel = "noopener";
      box.append(link);
    }
    const labels = {
      "rooms.csv": "Room schedule · CSV",
      "services.csv": "Services schedule · CSV",
      "boq.xlsx": "BOQ & estimate · XLSX",
      "house.obj": "3D mesh · OBJ",
      "house.ifc": "BIM model · IFC",
    };
    for (const file of info.downloads) {
      const a = el(
        "a",
        labels[file] ?? file.replace("-floor.dxf", " · DXF"),
      );
      a.href = prefix + file;
      box.append(el("br"), a);
    }
    if (info.previous) {
      const pc = info.previous.counts;
      const cc = info.counts;
      const diff = (k, label) => {
        const d = (cc[k] ?? 0) - (pc[k] ?? 0);
        return `${label}: ${cc[k] ?? 0}` + (d ? ` (${d > 0 ? "+" : ""}${d})` : "");
      };
      box.append(el("h3", "Compared to previous revision"));
      box.append(el("p", [diff("rooms", "Rooms"), diff("openings", "Openings"), diff("levels", "Levels")].join(" · ")));
      const prevRel = p.releases[p.releases.indexOf(r) + 1];
      if (prevRel) {
        const cmpBtn = el("button", "Compare side-by-side", "plain");
        const grid = el("div", undefined, "compare-grid");
        grid.hidden = true;
        const makeCol = (title, relId, countsObj, opts) => {
          const col = el("div", undefined, "compare-col");
          col.append(el("strong", title));
          const img = el("img");
          img.alt = title;
          img.src = base + relId + "/cover";
          col.append(img, el("p", `${countsObj.rooms ?? 0} rooms · ${countsObj.openings ?? 0} openings`));
          const ul = el("ul");
          (opts || []).forEach((o) => ul.append(el("li", `${o.name}: ${o.pieces} pieces`)));
          col.append(ul);
          return col;
        };
        grid.append(
          makeCol("Previous revision", prevRel.id, pc, info.previous.options),
          makeCol("Selected revision", r.id, cc, info.options),
        );
        cmpBtn.onclick = () => { grid.hidden = !grid.hidden; cmpBtn.textContent = grid.hidden ? "Compare side-by-side" : "Hide comparison"; };
        box.append(cmpBtn, grid);
      }
    }
    box.append(el("h3", "Latest edits"));
    if (!changes.version) box.append(el("p", "No draft changes saved."));
    else {
      box.append(
        el("p", r.author + " · " + new Date(changes.saved).toLocaleString()),
      );
      const list = el("ul");
      if (changes.preferred)
        list.append(
          el("li", "Preferred · " + info.options[changes.preferred - 1].name),
        );
      for (const n of changes.notes)
        list.append(
          el(
            "li",
            info.options[n.option - 1].name +
              " / " +
              (n.room || "Whole project") +
              " — " +
              n.text,
          ),
        );
      for (const f of changes.furniture)
        list.append(
          el(
            "li",
            f.room +
              " / " +
              f.kind +
              " · " +
              f.before.rect.join(", ") +
              " → " +
              f.after.rect.join(", ") +
              " mm",
          ),
        );
      box.append(list);
      if (!list.children.length)
        box.append(el("p", "Only viewing preferences have changed."));
      if (changes.furniture.length)
        box.append(
          el("p", "Issued renders and sheets predate your layout changes."),
        );
    }
    box.append(el("h3", "Sketch checks"));
    const issues = el("ul");
    for (const issue of info.issues) issues.append(el("li", issue.message));
    box.append(
      issues.children.length
        ? issues
        : el("p", "No issues flagged by the local checks."),
    );
    async function reviews() {
      const links = await api(prefix + "reviews");
      if (selected !== r) return;
      const container = $("reviews");
      container.replaceChildren(el("h3", "Client reviews"));
      if (r.pdf && !p.archived && r === first) {
        const share = el("button", "Create review link");
        share.onclick = () => {
          $("makeLink").reset();
          $("makeLink").hidden = false;
          $("linkResult").hidden = true;
          $("shareInfo").textContent =
            p.title +
            " · Revision " +
            p.releases.length +
            (changes.furniture?.length
              ? " · Latest furniture edits are excluded."
              : "");
          $("share").showModal();
          $("makeLink").onsubmit = async (e) => {
            e.preventDefault();
            try {
              const result = await api(prefix + "share", {
                recipient: $("recipient").value,
              });
              $("url").value = location.origin + "/#review=" + result.value;
              $("makeLink").hidden = true;
              $("linkResult").hidden = false;
              $("copyLink").textContent = "Copy link";
              await reviews();
            } catch (e) {
              $("share").close();
              error(e);
            }
          };
        };
        container.append(share);
      } else if (!links.length)
        container.append(el("p", "No reviews for this revision."));
      for (const link of links) {
        const active = !link.revoked && link.expires > Date.now();
        const line = el("div", undefined, "reviewLine");
        line.append(
          el("strong", link.recipient),
          el(
            "p",
            link.decision === "preferred"
              ? "Preferred concept"
              : link.decision === "revise"
                ? "Changes requested"
                : "No response",
          ),
        );
        if (link.comment) line.append(el("p", link.comment));
        line.append(
          el("small", active ? "Expires " + date(link.expires) : "Link closed"),
        );
        if (active) {
          const stop = el("button", "Revoke", "plain");
          stop.onclick = async () => {
            await api(prefix + "revoke", { id: link.id });
            await reviews();
          };
          line.append(stop);
        }
        container.append(line);
      }
    }
    await reviews();
  }
  p.releases.forEach((r, i) => {
    const b = el("button", undefined, "row");
    b.dataset.id = r.id;
    b.append(
      el(
        "span",
        "Revision " + (p.releases.length - i) + (i ? "" : " · Current"),
      ),
      el("small", date(r.created)),
    );
    b.onclick = () => select(r);
    $("history").append(b);
  });
  await select(first);
}
$("signout").onclick = async () => {
  await api("/logout", {});
  location.assign("/");
};
$("done").onclick = $("closeShare").onclick = () => $("share").close();
$("copyLink").onclick = async () => {
  $("url").select();
  await navigator.clipboard.writeText($("url").value);
  $("copyLink").textContent = "Copied";
};
async function client(code) {
  const review = await api("/review", { code });
  show("client");
  $("clientTitle").textContent = review.title;
  $("issue").textContent =
    "Revision " +
    review.number +
    " · Issued " +
    date(review.created) +
    " · Review closes " +
    date(review.expires);
  $("issued").onclick = async () => {
    const res = await fetch("/review/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) throw Error("This review has expired or closed.");
    const a = el("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = "Footprint-proposal.pdf";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  if (review.decision) {
    $("replyTitle").textContent = "Response recorded";
    $("reply").hidden = true;
    $("recorded").hidden = false;
    $("recorded").textContent =
      (review.decision === "preferred"
        ? "Preferred concept"
        : "Changes requested") +
      " — " +
      (review.comment || "No comments");
  }
  $("reply").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/review/respond", {
        code,
        decision: new FormData($("reply")).get("decision"),
        comment: $("comment").value,
      });
      await client(code);
    } catch (e) {
      $("clientError").textContent = e.message;
    }
  };
}
async function init() {
  const reviewCode = new URLSearchParams(location.hash.slice(1)).get("review");
  if (reviewCode) {
    return client(reviewCode);
  }
  const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
  if (invite) history.replaceState(null, "", "/");
  const { member, demo } = await api("/session");
  if (invite || !member) {
    show("login");
    if (invite || demo) {
      $("loginText").textContent = invite
        ? "Continue with your single-use invitation."
        : "This local preview uses a separate sample workspace. Use demonstration drawings only.";
      $("enter").hidden = false;
      $("enter").onclick = async () => {
        await api("/login", invite ? { code: invite } : { demo: true });
        location.assign("/");
      };
    }
    return;
  }
  $("signout").hidden = false;
  $("identity").textContent = member.name;
  $("studio").textContent = member.studio;
  const id = new URLSearchParams(location.search).get("project");
  if (id && /^[a-f0-9-]{36}$/.test(id)) return detail(id);
  projects = await api("/projects");
  show("home");
  draw();
}
init().catch(error);
