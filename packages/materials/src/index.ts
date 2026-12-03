import manifestData from "../manifest.json" with { type: "json" };

export interface MaterialSpec {
  id: string;
  name: string;
  category: string;
  region: string[];
  tileSizeMm: [number, number];
  color: string;
  physical: {
    roughness: number;
    metalness: number;
    transmission?: number;
    opacity?: number;
  };
}

export const MATERIAL_MANIFEST: MaterialSpec[] = manifestData as MaterialSpec[];

const materialById = new Map(MATERIAL_MANIFEST.map((m) => [m.id, m]));

export function getMaterialSpec(id?: string): MaterialSpec {
  if (id && materialById.has(id)) {
    return materialById.get(id)!;
  }
  return materialById.get("plaster_white")!;
}

export interface StylePreset {
  id: string;
  name: string;
  slots: {
    wallExterior: string;
    wallInterior: string;
    parapet: string;
    floor: string;
    openingFrame: string;
    openingShutter: string;
    roofCover: string;
  };
}

export const STYLE_PRESETS: Record<string, StylePreset> = {
  contemporary_indian: {
    id: "contemporary_indian",
    name: "Contemporary Indian",
    slots: {
      wallExterior: "plaster_white",
      wallInterior: "plaster_white",
      parapet: "plaster_white",
      floor: "vitrified_beige",
      openingFrame: "wood_teak",
      openingShutter: "wood_teak",
      roofCover: "concrete",
    },
  },
  modern: {
    id: "modern",
    name: "Modern",
    slots: {
      wallExterior: "stone_cladding_01",
      wallInterior: "plaster_white",
      parapet: "concrete",
      floor: "vitrified_beige",
      openingFrame: "metal_dark",
      openingShutter: "wood_teak",
      roofCover: "concrete",
    },
  },
  minimal_white: {
    id: "minimal_white",
    name: "Minimal White",
    slots: {
      wallExterior: "plaster_white",
      wallInterior: "plaster_white",
      parapet: "plaster_white",
      floor: "vitrified_beige",
      openingFrame: "metal_dark",
      openingShutter: "plaster_white",
      roofCover: "concrete",
    },
  },
  traditional: {
    id: "traditional",
    name: "Traditional",
    slots: {
      wallExterior: "brick_exposed_red_01",
      wallInterior: "plaster_white",
      parapet: "brick_exposed_red_01",
      floor: "vitrified_beige",
      openingFrame: "wood_teak",
      openingShutter: "wood_teak",
      roofCover: "clay_tile_red",
    },
  },
  kerala: {
    id: "kerala",
    name: "Kerala Sloped",
    slots: {
      wallExterior: "plaster_white",
      wallInterior: "plaster_white",
      parapet: "plaster_white",
      floor: "vitrified_beige",
      openingFrame: "wood_teak",
      openingShutter: "wood_teak",
      roofCover: "clay_tile_red",
    },
  },
  mediterranean: {
    id: "mediterranean",
    name: "Mediterranean",
    slots: {
      wallExterior: "plaster_white",
      wallInterior: "plaster_white",
      parapet: "plaster_white",
      floor: "vitrified_beige",
      openingFrame: "wood_teak",
      openingShutter: "wood_teak",
      roofCover: "clay_tile_red",
    },
  },
  industrial: {
    id: "industrial",
    name: "Industrial",
    slots: {
      wallExterior: "brick_exposed_red_01",
      wallInterior: "concrete",
      parapet: "metal_dark",
      floor: "concrete",
      openingFrame: "metal_dark",
      openingShutter: "metal_dark",
      roofCover: "concrete",
    },
  },
};

export function getStylePreset(presetId?: string): StylePreset {
  if (presetId && STYLE_PRESETS[presetId]) {
    return STYLE_PRESETS[presetId]!;
  }
  return STYLE_PRESETS.contemporary_indian!;
}
