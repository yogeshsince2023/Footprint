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

  // Architectural structure editor (rooms, walls, doors & windows)
  function populateArch() {
    if (!$("aeRoom")) return;
    const prevR = $("aeRoom").value, prevW = $("aeWall").value, prevO = $("aeOpening").value;
    $("aeRoom").replaceChildren();
    CFG.model.rooms.forEach((r) => $("aeRoom").add(new Option(r.name + " (" + r.type + ")", r.id)));
    if (prevR && CFG.model.rooms.some((r) => r.id === prevR)) $("aeRoom").value = prevR;
    const rm = CFG.model.rooms.find((r) => r.id === $("aeRoom").value);
    if (rm) {
      $("aeRoomName").value = rm.name;
      $("aeRoomType").value = rm.type;
      $("aeApplyRoom").disabled = !!rm.locked;
    }

    $("aeWall").replaceChildren();
    CFG.model.walls.forEach((w) => $("aeWall").add(new Option(`${w.id} (${w.kind})`, w.id)));
    if (prevW && CFG.model.walls.some((w) => w.id === prevW)) $("aeWall").value = prevW;
    const wl = CFG.model.walls.find((w) => w.id === $("aeWall").value);
    if (wl) {
      $("aeWStart").value = wl.start.join(",");
      $("aeWEnd").value = wl.end.join(",");
      $("aeWThick").value = String(wl.thickness);
    }

    $("aeOpening").replaceChildren();
    CFG.model.openings.forEach((o) => $("aeOpening").add(new Option(`${o.id} (${o.kind} on ${o.wall})`, o.id)));
    if (prevO && CFG.model.openings.some((o) => o.id === prevO)) $("aeOpening").value = prevO;
    const op = CFG.model.openings.find((o) => o.id === $("aeOpening").value);
    if (op) {
      $("aeOpKind").value = op.kind;
      $("aeOpOff").value = String(Math.round(op.offsetMode === "ratio" ? 300 : op.offset));
      $("aeOpWid").value = String(op.width);
    }
  }
  // Real-time 3D house rebuild on structural edits (walls, openings, rooms)
  function rebuildHouse3D() {
    house.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
    house.clear();
    solid.length = 0; cutters.length = 0; growers.length = 0; doors.length = 0;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.88 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x7c5839, roughness: 0.52 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x9ec9dc, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.38 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.85, side: THREE.DoubleSide });
    const levels = new Map(CFG.model.levels.map((l) => [l.id, l]));
    const DOORS = new Set(["door", "french_door", "sliding_door"]);

    for (const w of CFG.model.walls) {
      const lv = levels.get(w.level) ?? CFG.model.levels[0];
      const x0 = w.start[0] / 1000, y0 = w.start[1] / 1000;
      const x1 = w.end[0] / 1000, y1 = w.end[1] / 1000;
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.02) continue;
      const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
      const ang = Math.atan2(uy, ux);
      const ey = lv.elevation / 1000;
      const h = (lv.floorToFloor - lv.slabThickness) / 1000;
      const th = (w.thickness || 115) / 1000;
      const ops = CFG.model.openings
        .filter((o) => o.wall === w.id)
        .map((o) => {
          const off = (o.offsetMode === "ratio" ? o.offset * len * 1000 : o.offset) / 1000;
          const ow = o.width / 1000;
          return { o, a: Math.max(0, off), b: Math.min(len, off + ow) };
        })
        .filter((x) => x.b > x.a)
        .sort((p, q) => p.a - q.a);

      const addSeg = (a, b, yBot, yTop, matRef, type, id) => {
        const sl = b - a, sh = yTop - yBot;
        if (sl < 0.01 || sh < 0.01) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry(sl, sh, type === "opening" ? Math.max(0.03, th * 0.25) : th), matRef);
        const midT = (a + b) / 2;
        m.position.set(x0 + ux * midT, ey + yBot + sh / 2, -(y0 + uy * midT));
        m.rotation.y = ang;
        m.castShadow = type !== "opening";
        m.receiveShadow = true;
        m.userData = { elementType: type, elementId: id };
        house.add(m);
        if (type === "wall") { solid.push(m); growers.push(m); }
        else if (type === "opening" && DOORS.has(CFG.model.openings.find((x) => x.id === id)?.kind)) { doors.push(m); }
        else if (type === "opening") { solid.push(m); }
      };

      let cur = 0;
      for (const { o, a, b } of ops) {
        if (a > cur) addSeg(cur, a, 0, h, wallMat, "wall", w.id);
        const sill = (o.sill ?? (DOORS.has(o.kind) ? 0 : 900)) / 1000;
        const oh = (o.height ?? (DOORS.has(o.kind) ? 2100 : 1200)) / 1000;
        const top = Math.min(h, sill + oh);
        if (sill > 0.01) addSeg(a, b, 0, sill, wallMat, "wall", w.id);
        if (top < h - 0.01) addSeg(a, b, top, h, wallMat, "wall", w.id);
        if (o.kind !== "opening") addSeg(a, b, sill, top, DOORS.has(o.kind) ? doorMat : glassMat, "opening", o.id);
        cur = Math.max(cur, b);
      }
      if (cur < len) addSeg(cur, len, 0, h, wallMat, "wall", w.id);
    }

    const cutOn = $("cut")?.classList.contains("on");
    for (const rf of CFG.model.roofs ?? []) {
      const lv = levels.get(rf.level) ?? CFG.model.levels[0];
      if (!rf.polygon?.length) continue;
      const shape = new THREE.Shape(rf.polygon.map((p) => new THREE.Vector2(p[0] / 1000, p[1] / 1000)));
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, roofMat);
      m.position.y = (lv.elevation + lv.floorToFloor - lv.slabThickness) / 1000;
      m.castShadow = m.receiveShadow = true;
      m.visible = !cutOn;
      m.userData = { elementType: "roof", elementId: rf.id };
      house.add(m);
      cutters.push(m);
    }

    for (const m of roomSlabs.values()) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
    roomSlabs.clear(); roomGeo.clear();
    CFG.roomsGeo = CFG.model.rooms.map((r) => {
      const lv = levels.get(r.level) ?? CFG.model.levels[0];
      return { id: r.id, level: r.level, name: r.name, type: r.type, poly: r.polygon.map((p) => [p[0] / 1000, p[1] / 1000]), y: lv.elevation / 1000, ceil: (lv.floorToFloor - lv.slabThickness) / 1000 };
    });
    for (const r of CFG.roomsGeo) {
      roomGeo.set(r.id, r);
      const g = new THREE.ShapeGeometry(new THREE.Shape(r.poly.map((p) => new THREE.Vector2(p[0], p[1]))));
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      m.position.y = r.y + 0.004; m.receiveShadow = true; m.userData.roomId = r.id;
      scene.add(m); roomSlabs.set(r.id, m);
    }
    for (const c of CFG.concepts) {
      for (const cr of c.rooms) {
        const rm = CFG.model.rooms.find((x) => x.id === cr.room);
        if (rm) { cr.name = rm.name; cr.type = rm.type; }
      }
    }
    if (typeof resetStaticSolids === "function") resetStaticSolids();
    box.setFromObject(house);
    box.getSize(size); box.getCenter(mid);
  }

  function commitArch(mutate) {
    const snap = structuredClone({ rooms: CFG.model.rooms, walls: CFG.model.walls, openings: CFG.model.openings });
    try {
      mutate();
      if (conIdx >= 0 && studio.checkLayout) studio.checkLayout(CFG.model, CFG.options[conIdx].layout);
      window.__modelDirty = true;
      rebuildHouse3D();
      populateArch();
      applyConcept(conIdx >= 0 ? conIdx : -1);
      if ($("plan").style.display === "block") showPlan();
      $("aeNote").style.color = "#405849";
      $("aeNote").textContent = "Updated 2D, 3D & BOQ.";
    } catch (e) {
      Object.assign(CFG.model, snap);
      populateArch();
      $("aeNote").style.color = "#a32c1d";
      $("aeNote").textContent = e.message;
    }
  }
  if ($("aeRoom")) {
    $("aeRoom").onchange = populateArch;
    $("aeWall").onchange = populateArch;
    $("aeOpening").onchange = populateArch;
    $("aeApplyRoom").onclick = () => commitArch(() => {
      const rm = CFG.model.rooms.find((r) => r.id === $("aeRoom").value);
      if (!rm || rm.locked) throw Error("Room is locked.");
      rm.name = $("aeRoomName").value.trim() || rm.name;
      rm.type = $("aeRoomType").value;
      rm.source = "user";
    });
    const parsePt = (s) => {
      const parts = String(s).split(",").map((x) => Number(x.trim()));
      if (parts.length !== 2 || !parts.every(Number.isFinite)) throw Error("Use x,y in mm.");
      return parts;
    };
    $("aeApplyWall").onclick = () => commitArch(() => {
      const wl = CFG.model.walls.find((w) => w.id === $("aeWall").value);
      if (!wl) throw Error("Select a wall.");
      wl.start = parsePt($("aeWStart").value);
      wl.end = parsePt($("aeWEnd").value);
      wl.thickness = Math.max(50, Number($("aeWThick").value) || 115);
      wl.source = "user";
    });
    $("aeAddWall").onclick = () => commitArch(() => {
      const id = "w_" + (CFG.model.walls.length + 1) + "_" + Date.now().toString(36).slice(-2);
      const level = CFG.model.levels[planLevel]?.id ?? CFG.model.levels[0].id;
      CFG.model.walls.push({
        id, level, start: parsePt($("aeWStart").value), end: parsePt($("aeWEnd").value),
        thickness: Math.max(50, Number($("aeWThick").value) || 115), kind: "interior", source: "user",
      });
      $("aeWall").value = id;
    });
    $("aeApplyOp").onclick = () => commitArch(() => {
      const op = CFG.model.openings.find((o) => o.id === $("aeOpening").value);
      if (!op) throw Error("Select an opening.");
      op.kind = $("aeOpKind").value;
      op.offsetMode = "absolute";
      op.offset = Math.max(0, Number($("aeOpOff").value) || 0);
      op.width = Math.max(300, Number($("aeOpWid").value) || 900);
      op.source = "user";
    });
    $("aeAddOp").onclick = () => commitArch(() => {
      const wall = $("aeWall").value;
      if (!wall) throw Error("Select a wall first.");
      const kind = $("aeOpKind").value;
      const id = "o_" + (CFG.model.openings.length + 1) + "_" + Date.now().toString(36).slice(-2);
      CFG.model.openings.push({
        id, wall, kind, offset: Math.max(0, Number($("aeOpOff").value) || 300), offsetMode: "absolute",
        width: Math.max(300, Number($("aeOpWid").value) || (kind === "window" ? 1200 : 900)),
        height: kind === "window" ? 1200 : 2100, sill: kind === "window" ? 900 : 0, source: "user",
      });
    });
    $("aeDelOp").onclick = () => commitArch(() => {
      const id = $("aeOpening").value;
      const idx = CFG.model.openings.findIndex((o) => o.id === id);
      if (idx < 0) throw Error("Select an opening.");
      CFG.model.openings.splice(idx, 1);
    });
    $("saveModel").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(CFG.model, null, 2)], { type: "application/json" }));
      a.download = "model.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    };
    populateArch();
  }

  return {
    onConcept: () => { renderBudget(); if (viewMode !== "shaded") applyViewMode(viewMode); },
    onPlanRender: wirePlanTools,
  };
}
