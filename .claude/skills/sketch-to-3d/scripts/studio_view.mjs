// Embedded in the viewer alongside the same validation and SVG code used by Node.
export function editor({ model, options, report, services = null, draw, refresh, $, blocked }) {
  const originals = structuredClone(options),
    history = options.map(() => []);
  let current = -1,
    selected = 0;
  const select = $("piece"),
    note = $("editNote");
  const message = (text, error = false) => {
    note.textContent = text;
    note.style.color = error ? "#a32c1d" : "#405849";
  };
  function populate() {
    select.replaceChildren();
    options[current].layout.forEach((p, i) => {
      const name = model.rooms.find((r) => r.id === p.room).name;
      select.add(new Option(name + " · " + p.kind + " " + (i + 1), i));
    });
    selected = Math.min(selected, Math.max(0, select.length - 1));
    select.value = String(selected);
    $("undoMove").disabled = !history[current].length;
    $("moves").disabled = !select.length;
  }
  function show(i) {
    current = i;
    $("edit").hidden = i < 0;
    if (i < 0) return;
    const option = options[i];
    const items = checkLayout(model, option.layout);
    const plans = planSvgs(model, items, { vastu: report, services });
    draw(components(items), plans, items);
    populate();
    message(option.notes.join(" ") || "Select a piece to adjust its position.");
  }
  function commit(next, undo = false) {
    if (blocked()) return message("Finish playback or Walk first.", true);
    try {
      checkLayout(model, next);
      if (!undo) history[current].push(options[current].layout);
      options[current].layout = next;
      refresh(current);
      message("Updated in 2D and 3D. Save to keep your changes.");
    } catch (e) {
      message(e.message, true);
    }
  }
  select.onchange = () => {
    selected = Number(select.value);
  };
  $("moves")
    .querySelectorAll("[data-delta]")
    .forEach(
      (button) =>
        (button.onclick = () => {
          const next = structuredClone(options[current].layout),
            p = next[selected];
          if (!p) return;
          const step = Number($("step").value);
          const [dx, dy] = button.dataset.delta.split(",").map(Number);
          p.rect = p.rect.map((x, i) => x + (i % 2 ? dy : dx) * step);
          commit(next);
        }),
    );
  $("rotatePiece").onclick = () => {
    const next = structuredClone(options[current].layout),
      p = next[selected];
    const [a, b, c, d] = p.rect,
      X = (a + c) / 2,
      Y = (b + d) / 2;
    p.rect = [X - (d - b) / 2, Y - (c - a) / 2, X + (d - b) / 2, Y + (c - a) / 2];
    const compass = ["N", "E", "S", "W"];
    p.side = compass[(compass.indexOf(p.side ?? (c - a > d - b ? "N" : "W")) + 1) % 4];
    commit(next);
  };
  $("undoMove").onclick = () => {
    if (!blocked() && history[current].length) commit(history[current].pop(), true);
  };
  $("restoreLayout").onclick = () => commit(structuredClone(originals[current].layout));
  function save(filename, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  $("saveLayout").onclick = () =>
    save(
      "layout-" + (current + 1) + ".json",
      JSON.stringify(options[current].layout, null, 2),
      "application/json",
    );
  $("savePlan").onclick = () => {
    const plans = planSvgs(model, checkLayout(model, options[current].layout), { vastu: report, services });
    const level = Number($("planTabs").querySelector(".on")?.dataset.k ?? 0);
    save(
      "plan-" + (current + 1) + "-floor-" + (level + 1) + ".svg",
      plans[level].svg,
      "image/svg+xml",
    );
  };
  return {
    show,
    pick(index) {
      if (current < 0) return;
      selected = index;
      select.value = String(index);
      $("edit").open = true;
      $("edit").scrollIntoView({ block: "nearest" });
    },
    nudge(index, dxMm, dyMm) {
      if (current < 0) return;
      const next = structuredClone(options[current].layout),
        p = next[index];
      if (!p) return;
      selected = index;
      select.value = String(index);
      p.rect = p.rect.map((x, i) => x + (i % 2 ? dyMm : dxMm));
      commit(next);
    },
  };
}
