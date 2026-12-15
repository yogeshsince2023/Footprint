// Architectural workspace tools: visualization modes, 2D measure/snap, drag-and-drop furniture,
// live BOQ/budget estimation, and keyboard shortcuts.
function initWorkspaceTools({ estimateBudget, budgetCsv, formatINR }) {
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f2eb, roughness: 0.92, metalness: 0.02 });
  const savedMats = new WeakMap();
  const basePos = new WeakMap();
  const makeSecPlane = (constant = 10) => ({
    isPlane: true,
    normal: new THREE.Vector3(0, -1, 0),
    constant,
    clone() { return makeSecPlane(this.constant); },
  });
  const secPlane = makeSecPlane(10);
  let viewMode = "shaded";
  let secHeight = 2.2;
  let measuring = false;
  let measurePt = null;
  let budgetTier = CFG.budgetTier || "standard";

  const houseMeshes = () => {
    const out = [];
    house.traverse((o) => { if (o.isMesh) out.push(o); });
    return out;
  };
  const allTargets = () => [...houseMeshes(), ...furnMeshes.map((m) => m.o), ...conGroup.children];
  const levelOffset = (y) => {
    const levels = [...CFG.model.levels].sort((a, b) => a.elevation - b.elevation);
    let idx = 0;
    for (let i = 0; i < levels.length; i++) {
      if (y + 0.05 >= levels[i].elevation / 1000) idx = i;
    }
    return idx * 2.2;
  };

  function applyViewMode(next = viewMode) {
    viewMode = next;
    const white = viewMode === "white";
    const wire = viewMode === "wire";
    const exploded = viewMode === "exploded";
    const section = viewMode === "section";
    renderer.localClippingEnabled = section;
    secPlane.constant = box.min.y + secHeight;
    $("secWrap").hidden = !section;
    $("secVal").textContent = secHeight.toFixed(1) + " m";
    for (const o of allTargets()) {
      if (!savedMats.has(o)) savedMats.set(o, o.material);
      if (white) o.material = whiteMat;
      else o.material = savedMats.get(o);
      if (o.material) {
        o.material.wireframe = wire;
        o.material.clippingPlanes = section ? [secPlane] : null;
      }
    }
    for (const m of roomSlabs.values()) m.visible = !white && !wire;
    conGroup.visible = !white && !wire && conIdx >= 0;
    for (const o of [...houseMeshes(), ...roomSlabs.values(), ...conGroup.children]) {
      if (!basePos.has(o)) basePos.set(o, o.position.y);
      const by = basePos.get(o);
      if (exploded && o.geometry && !o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const refY = o.geometry?.boundingBox ? o.geometry.boundingBox.min.y + by : by;
      o.position.y = exploded ? by + levelOffset(refY) : by;
    }
    for (const m of furnMeshes) {
      const by = m.base + m.f.h / 2;
      m.o.position.y = exploded ? by + levelOffset(m.f.y0) : by;
    }
    if ($("viewMode")) $("viewMode").value = viewMode;
  }

  $("viewMode").onchange = () => applyViewMode($("viewMode").value);
  $("secSlider").oninput = () => {
    secHeight = Number($("secSlider").value);
    applyViewMode("section");
  };

  // Live BOQ / Budget card
  function renderBudget() {
    const boxEl = $("budget");
    if (!boxEl) return;
    const idx = Math.max(0, conIdx);
    const layout = CFG.options[idx]?.layout ?? [];
    const concept = CFG.concepts[conIdx] ?? null;
    const est = estimateBudget(CFG.model, {
      layout,
      concept,
      services: CFG.services,
      tier: budgetTier,
      rates: CFG.budgetRates || {},
    });
    const rows = est.categories
      .map((c) => '<div class="b-row"><span>' + escapeHtml(c.name) + "</span><b>" + escapeHtml(formatINR(c.cost)) + "</b></div>")
      .join("");
    boxEl.innerHTML =
      '<details id="budgetDetails"><summary><b>Estimate: ' + escapeHtml(est.formattedTotal) + "</b> <small>(" + escapeHtml(est.tierLabel) + " · " + escapeHtml(formatINR(est.perSqftINR)) + '/sq ft)</small></summary>' +
      '<div class="b-ctrl"><select id="budgetTier" aria-label="Budget tier"><option value="economy">Economy</option><option value="standard">Standard</option><option value="premium">Premium</option></select>' +
      '<button id="exportBoq" type="button">Export BOQ CSV</button></div>' +
      rows +
      '<div class="rl">' + escapeHtml(est.disclaimers[0]) + "</div></details>";
    $("budgetTier").value = budgetTier;
    $("budgetTier").onchange = () => { budgetTier = $("budgetTier").value; renderBudget(); };
    $("exportBoq").onclick = () => {
      const blob = new Blob([budgetCsv(est)], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "boq-" + est.tier + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    };
  }

  // 2D Measure tool + drag-and-drop furniture
  function svgPt(svg, e) {
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const x = vb.x + ((e.clientX - rect.left) / Math.max(1, rect.width)) * vb.width;
    const y = vb.y + ((e.clientY - rect.top) / Math.max(1, rect.height)) * vb.height;
    const step = Number($("step")?.value || 100);
    return [Math.round(x / step) * step, Math.round(y / step) * step];
  }
  function fmtMeasure(mm) {
    const m = (mm / 1000).toFixed(2);
    const totalIn = mm / 25.4;
    const ft = Math.floor(totalIn / 12);
    const inches = Math.round(totalIn % 12);
    return `${Math.round(mm)} mm (${m} m · ${ft}'-${inches}")`;
  }
  function drawMeasureOverlay(svg, a, b) {
    svg.querySelectorAll(".measure-overlay").forEach((n) => n.remove());
    if (!a) return;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "measure-overlay");
    g.setAttribute("pointer-events", "none");
    const dot = (p) => {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("cx", p[0]); c.setAttribute("cy", p[1]); c.setAttribute("r", 90);
      c.setAttribute("fill", "#b63a1e");
      return c;
    };
    g.append(dot(a));
    if (b) {
      const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
      l.setAttribute("x1", a[0]); l.setAttribute("y1", a[1]); l.setAttribute("x2", b[0]); l.setAttribute("y2", b[1]);
      l.setAttribute("stroke", "#b63a1e"); l.setAttribute("stroke-width", 45); l.setAttribute("stroke-dasharray", "120 70");
      g.append(l, dot(b));
    }
    svg.append(g);
  }
  function toggleMeasure(force) {
    measuring = force != null ? force : !measuring;
    measurePt = null;
    $("measureBtn").classList.toggle("on", measuring);
    $("measureOut").textContent = measuring ? "Click two points on the plan to measure." : "";
    const svg = $("planSvg").querySelector("svg");
    if (svg && !measuring) svg.querySelectorAll(".measure-overlay").forEach((n) => n.remove());
  }
  $("measureBtn").onclick = () => toggleMeasure();

  function wirePlanTools() {
    const svg = $("planSvg").querySelector("svg");
    if (!svg) return;
    svg.addEventListener("click", (e) => {
      if (!measuring) return;
      e.stopPropagation();
      const pt = svgPt(svg, e);
      if (!measurePt) {
        measurePt = pt;
        drawMeasureOverlay(svg, pt, null);
        $("measureOut").textContent = "Pick second point...";
      } else {
        const d = Math.hypot(pt[0] - measurePt[0], pt[1] - measurePt[1]);
        drawMeasureOverlay(svg, measurePt, pt);
        $("measureOut").textContent = fmtMeasure(d);
        measurePt = null;
      }
    }, true);
    svg.querySelectorAll(".furn").forEach((el) => {
      let drag = null;
      el.onpointerdown = (e) => {
        if (measuring || conIdx < 0) return;
        e.stopPropagation();
        el.setPointerCapture?.(e.pointerId);
        drag = { start: svgPt(svg, e), moved: false };
      };
      el.onpointermove = (e) => {
        if (!drag) return;
        const cur = svgPt(svg, e);
        const dx = cur[0] - drag.start[0], dy = cur[1] - drag.start[1];
        if (Math.hypot(dx, dy) >= 25) drag.moved = true;
        if (drag.moved) el.setAttribute("transform", `translate(${dx},${dy})`);
      };
      el.onpointerup = (e) => {
        if (!drag) return;
        const cur = svgPt(svg, e);
        const dxMm = cur[0] - drag.start[0];
        const dyMm = -(cur[1] - drag.start[1]); // SVG Y is down; plan Y is up
        const wasMoved = drag.moved;
        drag = null;
        el.removeAttribute("transform");
        if (wasMoved && (dxMm || dyMm)) {
          studio.pick(Number(el.dataset.item));
          studio.nudge(Number(el.dataset.item), dxMm, dyMm);
        }
      };
    });
  }

  addEventListener("keydown", (e) => {
    if (walking || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
    const k = e.key.toLowerCase();
    if (k === "r") $("fit").click();
    else if (k === "p") $("plan2d").click();
    else if (k === "m" && $("plan").style.display === "block") toggleMeasure();
    else if (k === "z" && conIdx >= 0 && !$("undoMove").disabled) $("undoMove").click();
  });

  return {
    onConcept: () => { renderBudget(); if (viewMode !== "shaded") applyViewMode(viewMode); },
    onPlanRender: wirePlanTools,
  };
}
