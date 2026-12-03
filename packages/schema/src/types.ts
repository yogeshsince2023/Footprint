export type Point2D = [number, number];
export type Point3D = [number, number, number];
export type Polygon2D = Point2D[];
export type ElementSource = "ai" | "user" | "default" | "solver";

export interface SketchRef {
  sketchId: string;
  bboxPx: [number, number, number, number];
}

export interface Level {
  id: string;
  name: string;
  index: number;
  elevation: number;
  floorToFloor: number;
  slabThickness: number;
  isRoof: boolean;
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Wall {
  id: string;
  level: string;
  start: Point2D;
  end: Point2D;
  arc?: { sagitta: number } | null;
  thickness: number;
  height?: number | null;
  baseOffset?: number;
  kind: "exterior" | "interior" | "parapet" | "compound" | "partition";
  materials?: {
    sideA?: string;
    sideB?: string;
    top?: string;
  };
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  sketchRef?: SketchRef;
  tags?: string[];
}

export interface Opening {
  id: string;
  wall: string;
  kind: "door" | "window" | "ventilator" | "opening" | "french_door" | "sliding_door";
  subtype: "single" | "double" | "sliding_2" | "sliding_3" | "casement" | "fixed" | "arched";
  offset: number;
  offsetMode: "absolute" | "ratio";
  width: number;
  height: number;
  sill: number;
  swing?: "left_in" | "left_out" | "right_in" | "right_out" | "none";
  grill?: "none" | "bars" | "grid" | "decorative_01";
  chajja?: { depth: number; overhangSides: number } | null;
  materials?: {
    frame?: string;
    shutter?: string;
    glass?: string;
  };
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  sketchRef?: SketchRef;
  tags?: string[];
}

export type RoomType =
  | "bedroom"
  | "kitchen"
  | "living"
  | "dining"
  | "toilet"
  | "bath"
  | "wc"
  | "puja"
  | "store"
  | "utility"
  | "passage"
  | "lobby"
  | "balcony"
  | "sitout"
  | "porch"
  | "parking"
  | "staircase"
  | "duct"
  | "study"
  | "shop"
  | "unknown";

export interface Room {
  id: string;
  level: string;
  name: string;
  type: RoomType;
  polygon: Polygon2D;
  boundaryWalls?: string[];
  floorMaterial?: string;
  ceilingHeight?: number | null;
  labelText?: string;
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  sketchRef?: SketchRef;
  tags?: string[];
}

export interface Dimension {
  id: string;
  kind: "wall_length" | "room_width" | "room_length" | "span" | "overall" | "height" | "angle";
  refs: string[];
  axis?: "x" | "y" | "along" | null;
  value: number;
  text?: string;
  measure: "clear" | "centre" | "outer";
  source: "ocr" | "user" | "default";
  confidence: number;
  status: "confirmed" | "unconfirmed" | "conflict";
  locked?: boolean;
  tags?: string[];
}

export interface Stair {
  id: string;
  fromLevel: string;
  toLevel: string;
  kind: "straight" | "l_shape" | "u_shape" | "dog_leg" | "spiral";
  box: Polygon2D;
  width: number;
  upDirection: Point2D;
  riser?: number | null;
  tread?: number;
  railing?: string;
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Column {
  id: string;
  level: string;
  center: Point2D;
  size: Point2D;
  rotation?: number;
  visible?: "auto" | "show" | "hide";
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Beam {
  id: string;
  level: string;
  start: Point2D;
  end: Point2D;
  width: number;
  depth: number;
  visible?: "auto" | "show" | "hide";
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Slab {
  id: string;
  level: string;
  polygon: Polygon2D;
  holes?: Polygon2D[];
  thickness: number;
  auto?: boolean;
  material?: string;
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Roof {
  id: string;
  level: string;
  kind: "flat" | "gable" | "hip" | "shed" | "mansard" | "kerala";
  polygon: Polygon2D;
  pitch?: number;
  overhang?: number;
  parapetHeight?: number;
  ridgeAxis?: "x" | "y" | "auto";
  materials?: { cover?: string };
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Balcony {
  id: string;
  level: string;
  polygon: Polygon2D;
  railing?: "none" | "ms" | "glass" | "concrete_jaali";
  railingHeight?: number;
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Projection {
  id: string;
  level: string;
  kind: "chajja" | "canopy" | "fin" | "pergola" | "band";
  hostWall: string;
  offset: number;
  width: number;
  depth: number;
  elevation: number;
  thickness: number;
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
  tags?: string[];
}

export interface Site {
  plot?: {
    polygon: Polygon2D;
    source: "user" | "sketch" | "default";
  };
  setbacks?: {
    front?: number;
    rear?: number;
    left?: number;
    right?: number;
  };
  roadSides?: Array<"north" | "south" | "east" | "west">;
  location?: { lat: number; lon: number } | null;
  compoundWall?: {
    height: number;
    gateWidth: number;
    gateOffset: number;
  } | null;
  landscape?: Array<{
    kind: "lawn" | "paving" | "tree" | "plant";
    polygon?: Polygon2D;
    point?: Point2D;
    variant?: string;
  }>;
}

export interface Style {
  preset: string;
  overrides?: Record<string, string>;
}

export interface Camera {
  id: string;
  kind: "perspective" | "ortho";
  position: Point3D;
  target: Point3D;
  fov: number;
  twoPoint?: boolean;
}

export interface FurnitureItem {
  id: string;
  level: string;
  room: string;
  kind: string;
  position: Point2D;
  rotation: number;
  source?: ElementSource;
  confidence?: number;
  locked?: boolean;
}

export interface SolveReport {
  maxResidualMm?: number;
  conflicts?: string[];
  unconstrained?: string[];
}

export interface Meta {
  createdFrom?: string[];
  analysisId?: string | null;
  scaleConfirmed?: boolean;
  solveReport?: SolveReport;
}

export interface HouseModel {
  schemaVersion: "1.0";
  id: string;
  projectId: string;
  region: string;
  displayUnits: "ft_in" | "metric";
  conventions: { roomSizes: "clear" | "centre" };
  north?: { angle: number; source: "sketch" | "user" | "default" };
  site?: Site;
  levels: Level[];
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  stairs?: Stair[];
  columns?: Column[];
  beams?: Beam[];
  slabs?: Slab[];
  roofs?: Roof[];
  balconies?: Balcony[];
  projections?: Projection[];
  dimensions?: Dimension[];
  furniture?: FurnitureItem[];
  style?: Style;
  cameras?: Camera[];
  meta?: Meta;
}

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  elementId?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
