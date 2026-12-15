// Injected by the loopback server into mountPresentation, never into standalone exports.
{
  const saved = null;
  const studioMode = typeof footprintStudio !== "undefined";
  const savedStatus = studioMode ? "Saved to studio" : "Saved locally";
  let version = saved?.version ?? 0;
  const status = document.createElement("button");
  status.id = "liveStatus";
  status.setAttribute("aria-live", "polite");
  status.title =
    "Changes save to this project. Ask your original agent to check the latest edits.";
  const help = $("handoffHelp");
  help.textContent =
    "Live mode saves edits to this project. Ask the original agent to check my changes. No upload needed.";
  $("handoff").textContent = "Download backup";
  $("reviewHelp").textContent =
    "Live mode saves room notes and furniture edits to the local project. Download a copy only if needed.";
  const style = document.createElement("style");
  style.textContent = `
 #liveStatus{position:fixed;top:calc(var(--header) + 8px);left:10px;z-index:8;background:#174c3c;color:white;font:600 12px system-ui;min-height:26px;padding:4px 10px;border-radius:14px;box-shadow:0 1px 5px #1224}
 #liveStatus[data-error]{background:#9f381c}
 body.showtime #liveStatus,body.recording #liveStatus{display:none}
 body:not(.editingProject) #storyInner{padding-top:48px}
 @media(max-width:800px),(max-height:560px){
 body:not(.editingProject) #liveStatus{top:calc(var(--header) + 50px);left:5px}
 body:not(.editingProject) #storyInner{padding-top:8px}
 }
 @media(max-height:490px){body:not(.editingProject) #storyInner{padding-top:5px}}
 `;
  document.head.append(style);
  document.body.append(status);
  if (studioMode) {
    const backLink = document.createElement("a");
    backLink.textContent = "Projects";
    backLink.href = "/";
    backLink.style.cssText =
      "position:fixed;z-index:8;bottom:5px;left:5px;color:white;background:#174c3c;border-radius:6px;font:600 12px system-ui;padding:7px 10px";
    document.body.append(backLink);
    style.textContent +=
      "body.showtime a[href='/'],body.recording a[href='/']{display:none} @media(max-width:800px){body:not(.editingProject) a[href='/']{bottom:125px}body.editingProject a[href='/']{bottom:49px}}";
    $("reviewHelp").textContent =
      "Saved edits are visible to other members of your studio.";
    status.title = "Save status for this studio project";
  }
  function label(text, error = false) {
    status.textContent = text;
    status.toggleAttribute("data-error", error);
    help.textContent =
      text + ". Once saved, say “Check my changes” in the original chat.";
  }
  if (saved) {
    if (saved.modelEdits) {
      Object.assign(CFG.model, saved.modelEdits);
      window.__modelDirty = true;
      if (typeof applyConcept === "function") applyConcept(Math.max(0, conIdx));
    }
    for (const edit of saved.edits)
      CFG.options[edit.option - 1].layout = edit.layout;
    for (const n of saved.notes)
      notes.set(JSON.stringify([n.option - 1, n.room]), n.text);
    favorite = saved.preferred === null ? -1 : saved.preferred - 1;
    const v = saved.view;
    floor = planLevel = v.level;
    const index = Math.max(0, v.option - 1);
    applyConcept(index);
    choose(index);
    $("time").value = v.hour;
    $(v.season).click();
    if (v.layers.length && SV) {
      editProject(true);
      for (const b of document.querySelectorAll("#svcChips [data-l]")) {
        if (
          b.dataset.l !== "all" &&
          b.classList.contains("on") !== v.layers.includes(b.dataset.l)
        )
          b.click();
      }
    }
    if ($("furn").classList.contains("on") !== v.furniture) $("furn").click();
    if ($("cut").classList.contains("on") !== v.cutaway) $("cut").click();
    if (v.option === 0) {
      if (!$("meeting").hidden) editProject(false);
      applyConcept(-1);
    }
    if (v.room) {
      selectRoom(v.room, false);
      caption();
    }
    if ($("openGallery") && saved.edits.length)
      $("openGallery").textContent = "Original renders";
  }
  function snapshot() {
    const comments = [];
    for (const [key, text] of notes) {
      if (!text.trim()) continue;
      const [index, room] = JSON.parse(key);
      comments.push({ room, option: index + 1, text });
    }
    return JSON.stringify({
      revision: review.revision,
      notes: comments,
      preferred: favorite < 0 ? null : favorite + 1,
      edits: changedLayouts(),
      ...(window.__modelDirty ? { modelEdits: { rooms: CFG.model.rooms, walls: CFG.model.walls, openings: CFG.model.openings } } : {}),
      view: {
        option: conIdx + 1,
        room: selectedRoom?.id ?? null,
        level: $("meeting").hidden ? planLevel : floor,
        layers: [...document.querySelectorAll("#svcChips .on")]
          .map((b) => b.dataset.l)
          .filter((k) => k !== "all"),
        hour: Number($("time").value),
        season,
        cutaway: $("cut").classList.contains("on"),
        furniture: $("furn").classList.contains("on"),
      },
    });
  }
  let confirmed = snapshot(),
    busy = false,
    timer,
    conflict = false;
  label(version ? savedStatus : "Live · Ready");
  async function flush() {
    clearTimeout(timer);
    if (busy || conflict) return;
    const value = snapshot();
    if (value === confirmed) {
      label(version ? savedStatus : "Live · Ready");
      return;
    }
    busy = true;
    label("Saving…");
    try {
      const response = await fetch("./save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...JSON.parse(value), version }),
        keepalive: value.length < 15000,
      });
      if (response.status === 401) {
        label("Session expired", true);
        help.textContent =
          "Sign in again to resume. Download a backup before leaving.";
        return;
      }
      if (response.status === 409) {
        conflict = true;
        label("Newer edits · reload", true);
        help.textContent =
          "Another tab saved changes. Download a backup before reloading.";
        return;
      }
      if (!response.ok) throw Error();
      version = (await response.json()).version;
      confirmed = value;
      if (snapshot() !== confirmed) {
        clearTimeout(timer);
        timer = setTimeout(flush, 30);
      } else label(savedStatus);
    } catch {
      label("Unsaved · Retry", true);
      help.textContent =
        "Save failed. Retry or download a backup before closing.";
    } finally {
      busy = false;
    }
  }
  function schedule() {
    if (conflict) return;
    if (
      $("editNote")?.textContent ===
      "Updated in 2D and 3D. Save to keep your changes."
    )
      $("editNote").textContent =
        "Updated in 2D and 3D. Check the live save status.";
    clearTimeout(timer);
    if (snapshot() === confirmed && !busy) {
      label(version ? savedStatus : "Live · Ready");
      return;
    }
    label("Saving…");
    timer = setTimeout(flush, 280);
  }
  for (const event of ["click", "change", "input", "pointerup"])
    document.addEventListener(event, (e) => {
      if (e.target !== status) schedule();
    });
  status.onclick = () => {
    if (conflict) {
      alert(
        "A newer version exists. Use Review design to download a backup of unsaved work before reloading.",
      );
    } else if (status.hasAttribute("data-error")) flush();
    else
      alert(
        "Changes save to the active project. In the chat where you uploaded your sketch, say “Check my changes”. No files to attach.",
      );
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  window.addEventListener("beforeunload", (e) => {
    if (busy || snapshot() !== confirmed) {
      flush();
      e.preventDefault();
      e.returnValue = true;
    }
  });
}
