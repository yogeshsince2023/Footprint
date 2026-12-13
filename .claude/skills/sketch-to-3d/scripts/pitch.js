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
  $("paperMode").hidden = !CFG.sketch;
  if (CFG.sketch) $("paper").src = CFG.sketch;
  $("plotMode").hidden = !S;
  let mode = "model",
    floor = 0;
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
    const flat = mode === "paper" || mode === "drawing";
    $("sheet").hidden = !flat;
    $("paper").hidden = mode !== "paper";
    $("drawing").hidden = mode !== "drawing";
    $("recenter").hidden = flat;
    for (const id of ["paper", "drawing", "model", "plot"]) {
      const active = id === mode;
      $(id + "Mode").classList.toggle("on", active);
      $(id + "Mode").setAttribute("aria-pressed", active);
    }
    if (mode === "drawing") drawing();
    showSite = mode === "plot";
    siteGroup.visible = showSite;
    if ($("cut").classList.contains("on") === showSite) $("cut").click();
    $("fit").click();
    $("roomCaption").hidden = true;
  }
  for (const id of ["paper", "drawing", "model", "plot"])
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
  function noteKey() {
    return JSON.stringify([conIdx, $("reviewRoom").value]);
  }
  function readNote() {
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
  $("reviewNote").oninput = () => notes.set(noteKey(), $("reviewNote").value);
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
  panel(false);
  view("model");
  choose(0);
  resizeView();
}
mountPresentation();
