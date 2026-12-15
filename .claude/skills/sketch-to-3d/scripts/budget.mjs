// Preliminary Indian-market BOQ and budget estimator (INR).
// Pure code (no external dependencies), embeddable in the viewer and unit-tested with node --test.
// Illustrative regional rates only — confirm contractor quotes before procurement.

const ROOM_PERIMETER = (poly) =>
  poly.reduce((sum, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return sum + Math.hypot(q[0] - p[0], q[1] - p[1]);
  }, 0);

const POLY_AREA_M2 = (poly) =>
  Math.abs(
    poly.reduce((sum, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0),
  ) / 2e6;

export const BUDGET_TIERS = {
  economy: {
    label: "Economy",
    flooringPerSqft: 110,
    paintingPerSqft: 24,
    ceilingPerSqft: 65,
    kitchenPerM: 28000,
    furniture: {
      bed: 28000,
      sofa: 32000,
      wardrobe: 34000,
      table: 14000,
      desk: 10000,
      tv: 12000,
      chair: 4500,
    },
    elecPoint: 950,
    cablePerM: 65,
    acPerUnit: 34000,
    coolerPerUnit: 9500,
    geyserPerUnit: 8500,
    plumbFixture: 6500,
    pipePerM: 280,
    tankPerL: 8,
  },
  standard: {
    label: "Standard",
    flooringPerSqft: 175,
    paintingPerSqft: 34,
    ceilingPerSqft: 95,
    kitchenPerM: 45000,
    furniture: {
      bed: 46000,
      sofa: 55000,
      wardrobe: 58000,
      table: 24000,
      desk: 16000,
      tv: 22000,
      chair: 7500,
    },
    elecPoint: 1350,
    cablePerM: 90,
    acPerUnit: 42000,
    coolerPerUnit: 13000,
    geyserPerUnit: 12500,
    plumbFixture: 10500,
    pipePerM: 380,
    tankPerL: 11,
  },
  premium: {
    label: "Premium",
    flooringPerSqft: 310,
    paintingPerSqft: 52,
    ceilingPerSqft: 145,
    kitchenPerM: 75000,
    furniture: {
      bed: 78000,
      sofa: 95000,
      wardrobe: 96000,
      table: 42000,
      desk: 28000,
      tv: 38000,
      chair: 12500,
    },
    elecPoint: 2100,
    cablePerM: 125,
    acPerUnit: 56000,
    coolerPerUnit: 17000,
    geyserPerUnit: 18500,
    plumbFixture: 18000,
    pipePerM: 520,
    tankPerL: 15,
  },
};

const CEILING_ROOMS = new Set(["living", "dining", "bedroom", "study", "puja"]);
const SKIP_FINISH = new Set(["parking", "porch", "balcony", "sitout", "duct"]);
const SQFT_PER_M2 = 10.7639104;

export function formatINR(amount) {
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? "-" : "";
  const s = String(Math.abs(n));
  if (s.length <= 3) return `${sign}₹${s}`;
  const tail = s.slice(-3);
  const head = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${sign}₹${head},${tail}`;
}

function conceptMultiplier(concept) {
  const id = concept?.id ?? "";
  if (id === "classic-traditional") return 1.12;
  if (id === "minimal-white") return 1.04;
  return 1.0;
}

export function estimateBudget(
  model,
  { layout = [], concept = null, services = null, tier = "standard", rates = {} } = {},
) {
  const base = BUDGET_TIERS[tier] ?? BUDGET_TIERS.standard;
  const r = {
    ...base,
    ...rates,
    furniture: { ...base.furniture, ...(rates.furniture ?? {}) },
  };
  const levelMap = new Map(model.levels.map((l) => [l.id, l]));
  const rooms = model.rooms.map((rm) => {
    const lv = levelMap.get(rm.level) ?? model.levels[0];
    const h = ((lv?.floorToFloor ?? 3000) - (lv?.slabThickness ?? 150)) / 1000;
    const areaM2 = POLY_AREA_M2(rm.polygon);
    const perimM = ROOM_PERIMETER(rm.polygon) / 1000;
    return { ...rm, areaM2, areaSqft: areaM2 * SQFT_PER_M2, perimM, h };
  });

  const finishedRooms = rooms.filter((rm) => !SKIP_FINISH.has(rm.type));
  const areaM2 = finishedRooms.reduce((s, rm) => s + rm.areaM2, 0);
  const areaSqft = areaM2 * SQFT_PER_M2;
  const mult = conceptMultiplier(concept);

  // 1. Flooring
  const floorSqft = Math.round(areaSqft);
  const floorRate = Math.round(r.flooringPerSqft * mult);
  const floorCost = floorSqft * floorRate;

  // 2. Painting (interior walls + ceiling)
  const openingAreaM2 = (model.openings ?? []).reduce(
    (s, o) => s + (o.width * o.height) / 1e6,
    0,
  );
  const wallGrossM2 = finishedRooms.reduce((s, rm) => s + rm.perimM * rm.h, 0);
  const paintSqft = Math.max(
    Math.round(areaSqft),
    Math.round((Math.max(0, wallGrossM2 - openingAreaM2) + areaM2) * SQFT_PER_M2),
  );
  const paintCost = paintSqft * r.paintingPerSqft;

  // 3. False ceiling (living, dining, bedrooms, study, puja)
  const ceilingRooms = rooms.filter((rm) => CEILING_ROOMS.has(rm.type));
  const ceilingSqft = Math.round(ceilingRooms.reduce((s, rm) => s + rm.areaSqft, 0));
  const ceilingCost = ceilingSqft * r.ceilingPerSqft;

  // 4. Kitchen (counter run length in metres from layout counters, or fallback from kitchen room size)
  const counters = layout.filter((p) => p.kind === "counter");
  let kitchenM = counters.reduce((s, p) => {
    const [a, b, c, d] = p.rect;
    return s + Math.max(c - a, d - b) / 1000;
  }, 0);
  if (!kitchenM) {
    const kRooms = rooms.filter((rm) => rm.type === "kitchen");
    kitchenM = kRooms.reduce((s, rm) => s + Math.max(2.4, Math.sqrt(rm.areaM2) * 1.15), 0);
  }
  kitchenM = Math.round(kitchenM * 10) / 10;
  const kitchenCost = Math.round(kitchenM * r.kitchenPerM);

  // 5. Loose & fitted furniture (excluding kitchen counters)
  const furnCounts = new Map();
  for (const p of layout) {
    if (p.kind === "counter") continue;
    furnCounts.set(p.kind, (furnCounts.get(p.kind) ?? 0) + 1);
  }
  const furnItems = [];
  let furnCost = 0;
  for (const [kind, qty] of furnCounts.entries()) {
    const unitRate = r.furniture[kind] ?? 12000;
    const amt = qty * unitRate;
    furnCost += amt;
    furnItems.push({ item: kind, qty, unit: "nos", rate: unitRate, cost: amt });
  }

  // 6. Electrical + HVAC points
  const t = services?.totals;
  const pointCount = t
    ? t.lights + t.fans + t.sockets6 + t.sockets16 + t.exhausts
    : Math.max(8, finishedRooms.length * 5);
  const cableM = services?.electrical?.cableM ?? Math.round(areaM2 * 3.5);
  const acCount = t?.ac ?? 0;
  const coolerCount = t?.coolers ?? 0;
  const geyserCount = t?.geysers ?? 0;
  const elecItems = [
    { item: "Electrical points & DB", qty: pointCount, unit: "pts", rate: r.elecPoint, cost: pointCount * r.elecPoint },
    { item: "Concealed wiring & conduits", qty: cableM, unit: "m", rate: r.cablePerM, cost: cableM * r.cablePerM },
  ];
  if (acCount) elecItems.push({ item: "Split AC units", qty: acCount, unit: "nos", rate: r.acPerUnit, cost: acCount * r.acPerUnit });
  if (coolerCount) elecItems.push({ item: "Air coolers", qty: coolerCount, unit: "nos", rate: r.coolerPerUnit, cost: coolerCount * r.coolerPerUnit });
  if (geyserCount) elecItems.push({ item: "Water heaters / geysers", qty: geyserCount, unit: "nos", rate: r.geyserPerUnit, cost: geyserCount * r.geyserPerUnit });
  const elecCost = elecItems.reduce((s, it) => s + it.cost, 0);

  // 7. Plumbing & sanitary
  const pipeM = t ? t.supplyM + t.drainM : Math.round(areaM2 * 1.1);
  const fixtures = t ? t.taps + t.wcs : Math.max(2, rooms.filter((rm) => ["bath", "toilet", "wc", "kitchen"].includes(rm.type)).length * 3);
  const tankL = services?.water ? services.water.overheadTank + services.water.sump : 2000;
  const plumbItems = [
    { item: "CPVC / SWR piping & chambers", qty: pipeM, unit: "m", rate: r.pipePerM, cost: pipeM * r.pipePerM },
    { item: "Sanitaryware & CP fittings", qty: fixtures, unit: "nos", rate: r.plumbFixture, cost: fixtures * r.plumbFixture },
    { item: "Overhead tank & sump", qty: tankL, unit: "L", rate: r.tankPerL, cost: tankL * r.tankPerL },
  ];
  const plumbCost = plumbItems.reduce((s, it) => s + it.cost, 0);

  const categories = [
    { id: "flooring", name: "Flooring", qty: floorSqft, unit: "sq ft", rate: floorRate, cost: floorCost, items: [{ item: "Tiles / wood flooring", qty: floorSqft, unit: "sq ft", rate: floorRate, cost: floorCost }] },
    { id: "furniture", name: "Furniture", qty: furnItems.reduce((s, x) => s + x.qty, 0), unit: "pcs", rate: null, cost: furnCost, items: furnItems },
    { id: "kitchen", name: "Kitchen", qty: kitchenM, unit: "m", rate: r.kitchenPerM, cost: kitchenCost, items: kitchenM ? [{ item: "Modular counter & storage", qty: kitchenM, unit: "m", rate: r.kitchenPerM, cost: kitchenCost }] : [] },
    { id: "electrical", name: "Electrical & HVAC", qty: pointCount, unit: "pts", rate: null, cost: elecCost, items: elecItems },
    { id: "plumbing", name: "Plumbing", qty: fixtures, unit: "fixtures", rate: null, cost: plumbCost, items: plumbItems },
    { id: "painting", name: "Painting", qty: paintSqft, unit: "sq ft", rate: r.paintingPerSqft, cost: paintCost, items: [{ item: "Interior putty + emulsion", qty: paintSqft, unit: "sq ft", rate: r.paintingPerSqft, cost: paintCost }] },
    { id: "ceiling", name: "False ceiling", qty: ceilingSqft, unit: "sq ft", rate: r.ceilingPerSqft, cost: ceilingCost, items: [{ item: "Gypsum / POP ceiling", qty: ceilingSqft, unit: "sq ft", rate: r.ceilingPerSqft, cost: ceilingCost }] },
  ];

  const totalINR = categories.reduce((s, c) => s + c.cost, 0);
  const perSqftINR = areaSqft > 0 ? Math.round(totalINR / areaSqft) : 0;

  return {
    currency: "INR",
    symbol: "₹",
    tier: BUDGET_TIERS[tier] ? tier : "standard",
    tierLabel: r.label,
    areaM2: Math.round(areaM2 * 10) / 10,
    areaSqft: Math.round(areaSqft),
    totalINR,
    formattedTotal: formatINR(totalINR),
    perSqftINR,
    categories,
    disclaimers: [
      "Preliminary interior & services estimate using illustrative regional rates; excludes civil structure, land and statutory fees.",
      "Confirm quantities, brands and site conditions with contractor BOQs before procurement.",
    ],
  };
}

export function budgetCsv(estimate) {
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const lines = ["Category,Item,Quantity,Unit,Rate (INR),Amount (INR)"];
  for (const cat of estimate.categories) {
    for (const it of cat.items) {
      lines.push([cat.name, it.item, it.qty, it.unit, it.rate, it.cost].map(esc).join(","));
    }
  }
  lines.push(["Total", `${estimate.tierLabel} tier (${estimate.areaSqft} sq ft)`, "", "", estimate.perSqftINR, estimate.totalINR].map(esc).join(","));
  return lines.join("\n") + "\n";
}
