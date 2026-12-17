from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ElementSource = Literal["ai", "user", "default", "solver"]
Point2D = tuple[float, float]
Point3D = tuple[float, float, float]
Polygon2D = list[Point2D]

RoomType = Literal[
    "bedroom",
    "kitchen",
    "living",
    "dining",
    "toilet",
    "bath",
    "wc",
    "puja",
    "store",
    "utility",
    "passage",
    "lobby",
    "balcony",
    "sitout",
    "porch",
    "parking",
    "staircase",
    "duct",
    "study",
    "shop",
    "office",
    "cabin",
    "conference",
    "reception",
    "unknown",
]


class SketchRef(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sketchId: str
    bboxPx: tuple[float, float, float, float]


class Conventions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    roomSizes: Literal["clear", "centre"]


class North(BaseModel):
    model_config = ConfigDict(extra="forbid")
    angle: float
    source: Literal["sketch", "user", "default"]


class Level(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    name: str
    index: int = Field(ge=0)
    elevation: float
    floorToFloor: float = Field(gt=0)
    slabThickness: float = Field(ge=0)
    isRoof: bool
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class WallArc(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sagitta: float


class WallMaterials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sideA: str | None = None
    sideB: str | None = None
    top: str | None = None


class Wall(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    start: Point2D
    end: Point2D
    arc: WallArc | None = None
    thickness: float = Field(gt=0)
    height: float | None = Field(default=None, gt=0)
    baseOffset: float = 0
    kind: Literal["exterior", "interior", "parapet", "compound", "partition"]
    materials: WallMaterials | None = None
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    sketchRef: SketchRef | None = None
    tags: list[str] | None = None


class Chajja(BaseModel):
    model_config = ConfigDict(extra="forbid")
    depth: float = Field(ge=0)
    overhangSides: float = Field(ge=0)


class OpeningMaterials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    frame: str | None = None
    shutter: str | None = None
    glass: str | None = None


class Opening(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    wall: str = Field(min_length=1)
    kind: Literal["door", "window", "ventilator", "opening", "french_door", "sliding_door"]
    subtype: Literal["single", "double", "sliding_2", "sliding_3", "casement", "fixed", "arched"]
    offset: float = Field(ge=0)
    offsetMode: Literal["absolute", "ratio"]
    width: float = Field(gt=0)
    height: float = Field(gt=0)
    sill: float = Field(ge=0)
    swing: Literal["left_in", "left_out", "right_in", "right_out", "none"] | None = None
    grill: Literal["none", "bars", "grid", "decorative_01"] | None = None
    chajja: Chajja | None = None
    materials: OpeningMaterials | None = None
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    sketchRef: SketchRef | None = None
    tags: list[str] | None = None


class Room(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    name: str
    type: RoomType
    polygon: Polygon2D = Field(min_length=3)
    boundaryWalls: list[str] | None = None
    floorMaterial: str | None = None
    ceilingHeight: float | None = Field(default=None, gt=0)
    labelText: str | None = None
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    sketchRef: SketchRef | None = None
    tags: list[str] | None = None


class Dimension(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    kind: Literal["wall_length", "room_width", "room_length", "span", "overall", "height", "angle"]
    refs: list[str] = Field(min_length=1)
    axis: Literal["x", "y", "along"] | None = None
    value: float = Field(gt=0)
    text: str | None = None
    measure: Literal["clear", "centre", "outer"]
    source: Literal["ocr", "user", "default"]
    confidence: float = Field(ge=0, le=1)
    status: Literal["confirmed", "unconfirmed", "conflict"]
    locked: bool | None = None
    tags: list[str] | None = None


class Stair(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    fromLevel: str = Field(min_length=1)
    toLevel: str = Field(min_length=1)
    kind: Literal["straight", "l_shape", "u_shape", "dog_leg", "spiral"]
    box: Polygon2D = Field(min_length=3)
    width: float = Field(gt=0)
    upDirection: Point2D
    riser: float | None = Field(default=None, gt=0)
    tread: float | None = Field(default=None, gt=0)
    railing: str | None = None
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class Column(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    center: Point2D
    size: Point2D
    rotation: float = 0
    visible: Literal["auto", "show", "hide"] = "auto"
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class Beam(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    start: Point2D
    end: Point2D
    width: float = Field(gt=0)
    depth: float = Field(gt=0)
    visible: Literal["auto", "show", "hide"] = "auto"
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class Slab(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    polygon: Polygon2D = Field(min_length=3)
    holes: list[Polygon2D] = Field(default_factory=list)
    thickness: float = Field(gt=0)
    auto: bool = True
    material: str | None = None
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class RoofMaterials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cover: str | None = None


class Roof(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    kind: Literal["flat", "gable", "hip", "shed", "mansard", "kerala"]
    polygon: Polygon2D = Field(min_length=3)
    pitch: float = Field(default=0, ge=0, le=75)
    overhang: float = Field(default=0, ge=0)
    parapetHeight: float = Field(default=1000, ge=0)
    ridgeAxis: Literal["x", "y", "auto"] = "auto"
    materials: RoofMaterials | None = None
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class Balcony(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    polygon: Polygon2D = Field(min_length=3)
    railing: Literal["none", "ms", "glass", "concrete_jaali"] | None = None
    railingHeight: float = Field(default=1050, ge=0)
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class Projection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    kind: Literal["chajja", "canopy", "fin", "pergola", "band"]
    hostWall: str = Field(min_length=1)
    offset: float = Field(ge=0)
    width: float = Field(gt=0)
    depth: float = Field(gt=0)
    elevation: float = Field(ge=0)
    thickness: float = Field(gt=0)
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None
    tags: list[str] | None = None


class SitePlot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    polygon: Polygon2D = Field(min_length=3)
    source: Literal["user", "sketch", "default"]


class SiteSetbacks(BaseModel):
    model_config = ConfigDict(extra="forbid")
    front: float | None = Field(default=None, ge=0)
    rear: float | None = Field(default=None, ge=0)
    left: float | None = Field(default=None, ge=0)
    right: float | None = Field(default=None, ge=0)


class SiteLocation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class CompoundWall(BaseModel):
    model_config = ConfigDict(extra="forbid")
    height: float = Field(gt=0)
    gateWidth: float = Field(gt=0)
    gateOffset: float = Field(ge=0)


class LandscapeItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["lawn", "paving", "tree", "plant"]
    polygon: Polygon2D | None = None
    point: Point2D | None = None
    variant: str | None = None


class Site(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plot: SitePlot | None = None
    setbacks: SiteSetbacks | None = None
    roadSides: list[Literal["north", "south", "east", "west"]] | None = None
    location: SiteLocation | None = None
    compoundWall: CompoundWall | None = None
    landscape: list[LandscapeItem] | None = None


class Style(BaseModel):
    model_config = ConfigDict(extra="forbid")
    preset: str
    overrides: dict[str, str] | None = None


class Camera(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    kind: Literal["perspective", "ortho"]
    position: Point3D
    target: Point3D
    fov: float = Field(gt=0, le=120)
    twoPoint: bool = True


class FurnitureItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1)
    level: str = Field(min_length=1)
    room: str
    kind: str
    position: Point2D
    rotation: float
    source: ElementSource | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    locked: bool | None = None


class SolveReport(BaseModel):
    model_config = ConfigDict(extra="forbid")
    maxResidualMm: float | None = None
    conflicts: list[str] | None = None
    unconstrained: list[str] | None = None


class Meta(BaseModel):
    model_config = ConfigDict(extra="forbid")
    createdFrom: list[str] | None = None
    analysisId: str | None = None
    scaleConfirmed: bool | None = None
    solveReport: SolveReport | None = None


class HouseModel(BaseModel):
    model_config = ConfigDict(extra="forbid")
    schemaVersion: Literal["1.0"]
    id: str = Field(min_length=1)
    projectId: str = Field(min_length=1)
    region: str = "IN"
    displayUnits: Literal["ft_in", "metric"]
    conventions: Conventions
    north: North | None = None
    site: Site | None = None
    levels: list[Level] = Field(min_length=1)
    walls: list[Wall]
    openings: list[Opening]
    rooms: list[Room]
    stairs: list[Stair] = Field(default_factory=list)
    columns: list[Column] = Field(default_factory=list)
    beams: list[Beam] = Field(default_factory=list)
    slabs: list[Slab] = Field(default_factory=list)
    roofs: list[Roof] = Field(default_factory=list)
    balconies: list[Balcony] = Field(default_factory=list)
    projections: list[Projection] = Field(default_factory=list)
    dimensions: list[Dimension] = Field(default_factory=list)
    furniture: list[FurnitureItem] = Field(default_factory=list)
    style: Style | None = None
    cameras: list[Camera] = Field(default_factory=list)
    meta: Meta | None = None
