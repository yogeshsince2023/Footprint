// Client presentation shares the same scene, options and floor plans as the editing viewer.
function mountPresentation() {
  const exterior = scene.getObjectByName("exterior");
  if (exterior) box.expandByObject(exterior);
  const title = document.title,
    choices = CFG.concepts;
  const rooms = CFG.model.rooms;
  const area = rooms.reduce(
    (total, r) =>
      total +
      Math.abs(
        r.polygon.reduce((acc, [x, y], i, p) => {
          const [u, v] = p[(i + 1) % p.length];
          return acc + x * v - u * y;
        }, 0),
      ) /
        2e6,
    0,
  );
  $("projectName").textContent = title;
  $("projectFacts").textContent = [
    CFG.city,
    area.toFixed(1) + " m² modelled",
    CFG.model.levels.length +
      " level" +
      (CFG.model.levels.length === 1 ? "" : "s"),
  ]
    .filter(Boolean)
    .join("   ·   ");
  $("limitations").textContent =
    "Concept for discussion. " +
    (CFG.model.north?.source === "default" || !CFG.model.north
      ? "North is assumed. "
      : "") +
    "Confirm dimensions and services before construction.";
  const questions = Array.isArray(CFG.reviewPoints)
    ? CFG.reviewPoints.filter((x) => typeof x === "string")
    : [];
  $("reviewPoints").textContent = [
    $("limitations").textContent,
    ...questions,
  ].join(" ");
  $("paperMode").hidden = $("overlayMode").hidden = !CFG.sketch;
  if (CFG.sketch) $("paper").src = CFG.sketch;
  $("plotMode").hidden = !S;
  let mode = "model",
    floor = 0;
  function syncOverlay() {
    const active = mode === "overlay";
    $("sheet").classList.toggle("overlaying", active);
    $("sheet").classList.toggle(
      "flag-uncertain",
      (active || mode === "drawing") && $("ovUncertain").checked,
    );
    $("overlayBar").hidden = !active;
    const draw = $("drawing");
    if (active) {
      draw.style.opacity = String(Number($("ovOpacity").value) / 100);
      draw.style.transform = `translate(${$("ovX").value}%, ${$("ovY").value}%) scale(${Number($("ovScale").value) / 100})`;
    } else {
      draw.style.opacity = "";
      draw.style.transform = "";
    }
  }
  ["ovOpacity", "ovScale", "ovX", "ovY", "ovUncertain"].forEach((id) => {
    $(id).oninput = $(id).onchange = syncOverlay;
  });
  $("ovReset").onclick = () => {
    $("ovOpacity").value = "68";
    $("ovScale").value = "100";
    $("ovX").value = "0";
    $("ovY").value = "0";
    syncOverlay();
  };
  function drawing() {
    const el = $("drawing");
    el.innerHTML = CFG.plans[floor].svg;
    if (CFG.plans.length > 1) {
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Floor");
      CFG.plans.forEach((p, i) =>
        select.add(new Option(p.name, i, false, i === floor)),
      );
      select.onchange = () => {
        floor = select.selectedIndex;
        drawing();
      };
      el.append(select);
    }
    el.querySelectorAll(".room").forEach(
      (p) =>
        (p.onclick = () => {
          view("model");
          selectRoom(p.dataset.room, true);
          caption();
        }),
    );
    el.querySelectorAll("svg *:not(.room)").forEach(
      (p) => (p.style.pointerEvents = "none"),
    );
  }
  function view(next) {
    mode = next;
    const flat = mode === "paper" || mode === "drawing" || mode === "overlay";
    $("sheet").hidden = !flat;
    $("paper").hidden = mode !== "paper" && mode !== "overlay";
    $("drawing").hidden = mode !== "drawing" && mode !== "overlay";
    $("recenter").hidden = flat;
    for (const id of ["paper", "overlay", "drawing", "model", "plot"]) {
      const active = id === mode;
      $(id + "Mode").classList.toggle("on", active);
      $(id + "Mode").setAttribute("aria-pressed", active);
    }
    if (mode === "drawing" || mode === "overlay") drawing();
    syncOverlay();
    showSite = mode === "plot";
    siteGroup.visible = showSite;
    if ($("cut").classList.contains("on") === showSite) $("cut").click();
    $("fit").click();
    $("roomCaption").hidden = true;
  }
  for (const id of ["paper", "overlay", "drawing", "model", "plot"])
    $(id + "Mode").onclick = () => view(id);
  $("recenter").onclick = () => view(mode);
  function choose(i) {
    if (i !== conIdx) applyConcept(i);
    const c = choices[i];
    $("optionPicker").selectedIndex = i;
    $("optionName").textContent = c.name;
    $("rationale").textContent = c.blurb;
    $("optionLabel").textContent =
      "Concept " + (i + 1) + " of " + choices.length;
    $("samples").replaceChildren();
    for (const color of [
      ...c.palette,
      ...Object.values(c.furn)
        .slice(0, 2)
        .map((n) => "#" + n.toString(16).padStart(6, "0")),
    ]) {
      const sw = document.createElement("i");
      sw.style.background = color;
      $("samples").append(sw);
    }
    Array.from($("choiceButtons").children).forEach((button, j) => {
      button.classList.toggle("on", i === j);
      button.setAttribute("aria-pressed", i === j);
    });
    if (mode === "drawing") drawing();
    if (mode === "paper") view("model");
    caption();
  }
  choices.forEach((c, i) => {
    const button = document.createElement("button"),
      num = document.createElement("span"),
      chip = document.createElement("i");
    num.textContent = String(i + 1).padStart(2, "0");
    chip.style.background = c.palette[1];
    button.append(num, c.name, chip);
    button.onclick = () => choose(i);
    $("choiceButtons").append(button);
    $("optionPicker").add(new Option(c.name, i));
  });
  $("optionPicker").onchange = () => choose($("optionPicker").selectedIndex);
  function caption() {
    const item = choices[conIdx]?.rooms.find(
      (r) => r.room === selectedRoom?.id,
    );
    $("roomCaption").hidden = !item || mode !== "model";
    if (item) $("roomCaption").textContent = item.name + " · " + item.text;
  }
  renderer.domElement.addEventListener("pointerup", caption);
  const notes = new Map();
  let favorite = -1;
  $("reviewRoom").add(new Option("Whole project", ""));
  rooms.forEach((r) => $("reviewRoom").add(new Option(r.name, r.id)));
  function fillPieces() {
    const rid = $("reviewRoom").value;
    $("reviewPiece").replaceChildren(new Option("General room note", ""));
    const items = CFG.options[conIdx]?.layout ?? [];
    items.forEach((it, idx) => {
      if (!rid || it.room === rid) {
        const rn = rooms.find((r) => r.id === it.room)?.name || it.room;
        $("reviewPiece").add(new Option((rid ? "" : rn + " · ") + it.kind + " #" + (idx + 1), it.kind + " #" + (idx + 1)));
      }
    });
  }
  function noteKey() {
    return JSON.stringify([conIdx, $("reviewRoom").value]);
  }
  function readNote() {
    fillPieces();
    $("reviewNote").value = notes.get(noteKey()) || "";
  }
  $("feedback").onclick = () => {
    $("reviewTitle").textContent = choices[conIdx].name;
    $("reviewRoom").value = selectedRoom?.id || "";
    readNote();
    $("favorite").checked = favorite === conIdx;
    $("reviewDialog").showModal();
  };
  $("reviewRoom").onchange = readNote;
  $("reviewPiece").onchange = () => {
    const tag = $("reviewPiece").value;
    if (!tag) return;
    const prefix = "[" + tag + "] ";
    const cur = $("reviewNote").value;
    if (!cur.startsWith(prefix)) {
      $("reviewNote").value = prefix + cur.replace(/^\[[^\]]+\]\s*/, "");
      notes.set(noteKey(), $("reviewNote").value);
      updateBadge();
    }
  };
  function updateBadge() {
    const count = [...notes.values()].filter((v) => v.trim()).length;
    $("feedback").textContent = count ? `Review design (${count})` : "Review design";
  }
  $("reviewNote").oninput = () => { notes.set(noteKey(), $("reviewNote").value); updateBadge(); };
  $("favorite").onchange = () => {
    favorite = $("favorite").checked ? conIdx : -1;
  };
  $("downloadReview").onclick = () => {
    const lines = [
      title,
      "Preferred option · " + (choices[favorite]?.name || "Undecided"),
      "Reviewed option · " + choices[conIdx].name,
    ];
    if (questions.length) lines.push("", "For confirmation", ...questions);
    for (const [key, note] of notes) {
      if (!note.trim()) continue;
      const [i, id] = JSON.parse(key);
      lines.push(
        "",
        choices[i].name +
          " / " +
          (rooms.find((r) => r.id === id)?.name || "Whole project"),
        note.trim(),
      );
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }),
    );
    a.download = "Footprint-review.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  };
  const initialLayouts = CFG.options.map((o) => JSON.stringify(o.layout));
  const changedLayouts = () =>
    CFG.options.flatMap((o, i) =>
      JSON.stringify(o.layout) === initialLayouts[i]
        ? []
        : [{ option: i + 1, layout: o.layout }],
    );
  const review = CFG.sketchReview;
  const issues = review?.issues ?? [];
  $("sketchIssues").hidden = !issues.length;
  $("sketchIssues").querySelector("summary").textContent =
    "Sketch checks · " + issues.length + " to review";
  for (const issue of issues) {
    const li = document.createElement("li");
    li.textContent = issue.message;
    $("sketchIssues").querySelector("ul").append(li);
  }
  $("handoff").hidden = $("handoffHelp").hidden = !review;
  $("handoff").onclick = () => {
    const payload = {
      revision: review.revision,
      preferred: favorite < 0 ? null : favorite + 1,
      notes: [],
      edits: changedLayouts(),
    };
    for (const [key, text] of notes) {
      if (!text.trim()) continue;
      const [index, room] = JSON.parse(key);
      payload.notes.push({ room, option: index + 1, text: text.trim() });
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = "Footprint-changes.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  };
  $("enlarge").hidden = !document.fullscreenEnabled;
  $("enlarge").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      $("enlarge").hidden = true;
    }
  };
  document.addEventListener("fullscreenchange", () => {
    $("enlarge").textContent = document.fullscreenElement
      ? "Exit full screen"
      : "Full screen";
  });
  function finish() {
    if (xf) stopXform();
    document.body.classList.remove("showtime");
    $("endShow").hidden = true;
    resizeView();
    view("model");
  }
  $("movie").onclick = () => {
    view("model");
    document.body.classList.add("showtime");
    $("endShow").hidden = false;
    resizeView();
    startXform(false);
    function watch() {
      if (xf) requestAnimationFrame(watch);
      else if (document.body.classList.contains("showtime")) finish();
    }
    requestAnimationFrame(watch);
  };
  $("endShow").onclick = finish;
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && xf) finish();
  });
  const back = document.createElement("button");
  back.id = "returnMeeting";
  back.textContent = "Present";
  $("bar").prepend(back);
  const meetingStyle = $("meetingStyle").sheet;
  function editProject(services) {
    $("meeting").hidden = true;
    meetingStyle.disabled = true;
    document.body.classList.add("editingProject");
    if (mode === "plot") view("model");
    planLevel = floor;
    if (services) $("svcbtn").click();
    else {
      panel(true);
      if (conIdx >= 0) $("edit").open = true;
    }
    resizeView();
  }
  $("systems").hidden = !SV;
  $("systems").onclick = () => editProject(true);
  $("workspace").onclick = () => editProject(false);
  back.onclick = () => {
    const room = selectedRoom?.id;
    $("fit").click();
    if (SV && $("svc").style.display === "block") $("svcbtn").click();
    if ($("plan").style.display === "block") $("plan2d").click();
    $("more").open = false;
    floor = planLevel;
    panel(false);
    document.body.classList.remove("editingProject");
    meetingStyle.disabled = false;
    $("meeting").hidden = false;
    view("model");
    choose(Math.max(0, conIdx));
    const gallery = $("openGallery");
    if (gallery) {
      const changed = changedLayouts().length > 0;
      gallery.textContent = changed ? "Original renders" : "Renders";
      gallery.title = changed
        ? "Saved renders predate the layout edits. Return the changes to your agent to regenerate."
        : "";
    }
    resizeView();
    if (room) {
      selectRoom(room, false);
      caption();
    }
  };
  panel(false);
  view("model");
  choose(0);
  resizeView();
  /* FOOTPRINT_LIVE */
}
mountPresentation();
