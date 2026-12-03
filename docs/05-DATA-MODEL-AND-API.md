# 05 — Data Model, Database and API

> The HouseModel schema is the contract between the AI pipeline, the editor, the 3D engine and exports. Source of truth: `packages/schema/housemodel.schema.json` (JSON Schema 2020-12). Types for TS and Python are generated from it — never hand-edit generated types.

---

## 1. HouseModel (schemaVersion 1.0)

All lengths in **mm**, angles in **degrees**, coordinates in plan space (x right, y up), origin = first exterior corner after solving.

### 1.1 Top level

```jsonc
{
  "schemaVersion": "1.0",
  "id": "hm_…",                  // equals model_versions.id
  "projectId": "prj_…",
  "region": "IN",
  "displayUnits": "ft_in",        // or "metric"
  "conventions": { "roomSizes": "clear" },   // "clear" | "centre"
  "north": { "angle": 0, "source": "sketch|user|default" },  // degrees clockwise from plan +y
  "site": { … },
  "levels": [ … ],
  "walls": [ … ],
  "openings": [ … ],
  "rooms": [ … ],
  "stairs": [ … ],
  "columns": [ … ],
  "beams": [ … ],
  "slabs": [ … ],
  "roofs": [ … ],
  "balconies": [ … ],
  "projections": [ … ],          // chajjas, canopies, fins, pergolas
  "dimensions": [ … ],           // constraints for the solver
  "furniture": [ … ],
  "style": { … },
  "cameras": [ … ],
  "meta": { … }
}
```

### 1.2 Common element fields (every element)

```jsonc
{
  "id": "w_12",                  // stable, prefix by type: w_, o_, r_, st_, c_, b_, s_, rf_, d_, f_
  "source": "ai|user|default|solver",
  "confidence": 0.0,             // 0..1; 1 for user
  "locked": false,               // AI and solver never change locked elements
  "sketchRef": { "sketchId": "sk_…", "bboxPx": [x0,y0,x1,y1] }, // optional, for overlay
  "tags": []
}
```

### 1.3 Elements

```jsonc
// Level
{ "id": "L0", "name": "Ground Floor", "index": 0, "elevation": 450,       // top of finished floor
  "floorToFloor": 3050, "slabThickness": 150, "isRoof": false }

// Wall (centre-line)
{ "id": "w_1", "level": "L0", "start": [0, 0], "end": [9144, 0],
  "arc": null,                   // or { "sagitta": 600 } for curved walls
  "thickness": 230, "height": null,          // null = level floorToFloor
  "baseOffset": 0, "kind": "exterior|interior|parapet|compound|partition",
  "materials": { "sideA": "plaster_white", "sideB": "plaster_white", "top": "concrete" } }

// Opening (hosted by a wall)
{ "id": "o_1", "wall": "w_1", "kind": "door|window|ventilator|opening|french_door|sliding_door",
  "subtype": "single|double|sliding_2|sliding_3|casement|fixed|arched",
  "offset": 1200,                // from wall start to opening start, along centre-line
  "offsetMode": "absolute|ratio",
  "width": 900, "height": 2100, "sill": 0,
  "swing": "left_in|left_out|right_in|right_out|none",
  "grill": "none|bars|grid|decorative_01",
  "chajja": { "depth": 600, "overhangSides": 150 } | null,
  "materials": { "frame": "wood_teak", "shutter": "wood_teak", "glass": "glass_clear" } }

// Room (derived polygon + semantics)
{ "id": "r_1", "level": "L0", "name": "Master Bedroom", "type": "bedroom|kitchen|living|dining|toilet|bath|wc|puja|store|utility|passage|lobby|balcony|sitout|porch|parking|staircase|duct|study|unknown",
  "polygon": [[115,115],[3773,115],[3773,4382],[115,4382]],   // clear (inside faces)
  "boundaryWalls": ["w_1","w_7","w_9","w_3"],
  "floorMaterial": "vitrified_beige", "ceilingHeight": null, "labelText": "M.BED" }

// Dimension (solver constraint)
{ "id": "d_1", "kind": "wall_length|room_width|room_length|span|overall|height|angle",
  "refs": ["w_1"] | ["r_1"] | ["node:n_3","node:n_8"],
  "axis": "x|y|along|null",
  "value": 3658, "text": "12'", "measure": "clear|centre|outer",
  "source": "ocr|user|default", "confidence": 0.8, "status": "confirmed|unconfirmed|conflict" }

// Stair
{ "id": "st_1", "fromLevel": "L0", "toLevel": "L1", "kind": "straight|l_shape|u_shape|dog_leg|spiral",
  "box": [[x,y],[x,y],[x,y],[x,y]], "width": 1000, "upDirection": [0,1],
  "riser": null, "tread": 275, "railing": "ms_simple" }      // riser null = computed

// Column / Beam
{ "id": "c_1", "level": "L0", "center": [0,0], "size": [230, 450], "rotation": 0, "visible": "auto" }
{ "id": "b_1", "level": "L0", "start": [..], "end": [..], "width": 230, "depth": 450, "visible": "auto" }

// Slab (auto from outline unless user-defined)
{ "id": "s_1", "level": "L1", "polygon": [...], "holes": [[...]], "thickness": 150, "auto": true }

// Roof
{ "id": "rf_1", "level": "L2", "kind": "flat|gable|hip|shed|mansard|kerala",
  "polygon": [...], "pitch": 25, "overhang": 600, "parapetHeight": 1000,
  "ridgeAxis": "x|y|auto", "materials": { "cover": "clay_tile_red" } }

// Projection (chajja, canopy, fin, pergola, cladding band)
{ "id": "p_1", "level": "L0", "kind": "chajja|canopy|fin|pergola|band",
  "hostWall": "w_1", "offset": 900, "width": 1500, "depth": 600, "elevation": 2100, "thickness": 100 }

// Site
{ "plot": { "polygon": [...], "source": "user|sketch|default" },
  "setbacks": { "front": 3000, "rear": 1500, "left": 1000, "right": 1000 },
  "roadSides": ["south"], "location": { "lat": 19.07, "lon": 72.88 } | null,
  "compoundWall": { "height": 1500, "gateWidth": 3600, "gateOffset": 1000 } | null,
  "landscape": [ { "kind": "lawn|paving|tree|plant", "polygon|point": ..., "variant": "..." } ] }

// Style
{ "preset": "contemporary_indian", "overrides": { "wall_exterior": "brick_exposed_red_01" } }

// Camera
{ "id": "cam_front", "kind": "perspective|ortho", "position": [..], "target": [..], "fov": 40, "twoPoint": true }

// Meta
{ "createdFrom": ["sk_1","sk_2"], "analysisId": "an_…", "scaleConfirmed": true,
  "solveReport": { "maxResidualMm": 4, "conflicts": [], "unconstrained": [] } }
```

### 1.4 Validation rules (beyond JSON Schema; implemented in `packages/schema/validate.ts` and mirrored in Python)
1. Every `opening.wall` exists; `offset + width ≤ wall length − 50`.
2. `sill + height ≤ wall height` (or level floorToFloor − slab).
3. Openings on the same wall do not overlap (≥ 50 mm apart).
4. Room polygons are simple, closed, counter-clockwise; no overlap between rooms on a level.
5. Level elevations strictly increase.
6. Stairs fit: `riser ≤ 190`, `tread ≥ 250`, steps fit the box (warning otherwise).
7. All ids unique; references resolve.

### 1.5 Versioning
- `schemaVersion` bumps on breaking changes; migrations in `packages/schema/migrations/` (pure functions vN → vN+1), tested with fixtures.
- **Model versions are immutable.** An edit = JSON Patch (RFC 6902) on version N → version N+1 (`parent_id = N`). Undo = move pointer to parent; redo = to child.

---

## 2. Database (PostgreSQL 16, Supabase)

```sql
-- profiles (1:1 with auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, region text not null default 'IN',
  display_units text not null default 'ft_in' check (display_units in ('ft_in','metric')),
  plan text not null default 'free', created_at timestamptz not null default now()
);

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null, branding jsonb not null default '{}', plan text not null default 'studio',
  created_at timestamptz not null default now()
);
create table org_members (
  org_id uuid references organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','member','viewer')),
  primary key (org_id, user_id)
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  org_id uuid references organizations(id),
  name text not null, client_name text, location jsonb,
  current_version_id uuid,               -- fk added after model_versions
  thumbnail_path text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table sketches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  kind text not null check (kind in ('plan','elevation','section','site')),
  level_index int, elevation_side text check (elevation_side in ('front','back','left','right')),
  original_path text not null, processed_path text, vlm_view_path text,
  preprocess_meta jsonb, user_corners jsonb,
  created_at timestamptz not null default now()
);

create table analyses (
  id uuid primary key default gen_random_uuid(),
  sketch_id uuid not null references sketches(id) on delete cascade,
  status text not null check (status in ('queued','running','succeeded','failed')),
  pipeline_version text not null,
  vlm_model text, vlm_raw jsonb, cv_graph jsonb, seg_summary jsonb, fused jsonb,
  metrics jsonb,                          -- timings, token counts, cost_usd, mean confidence
  error text,
  created_at timestamptz not null default now(), finished_at timestamptz
);

create table model_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  parent_id uuid references model_versions(id),
  model jsonb not null,                    -- HouseModel
  patch jsonb,                             -- JSON Patch from parent (null for roots)
  reason text not null,                    -- 'analysis','answer','edit','solve','style','restore'
  author_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table projects add constraint fk_current_version foreign key (current_version_id) references model_versions(id);
create index on model_versions (project_id, created_at desc);

create table questions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  model_version_id uuid not null references model_versions(id),
  kind text not null, priority real not null, required boolean not null,
  payload jsonb not null,                  -- prompt, why, targets, input, default
  status text not null check (status in ('open','answered','skipped','obsolete')),
  answer jsonb, answered_by uuid references auth.users(id), answered_at timestamptz
);
create index on questions (project_id, status);

create table renders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  model_version_id uuid not null references model_versions(id),
  tier text not null check (tier in ('pathtrace','server','ai_enhanced','video')),
  params jsonb not null, status text not null, output_paths jsonb, cost jsonb, error text,
  created_at timestamptz not null default now(), finished_at timestamptz
);

create table exports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  model_version_id uuid not null references model_versions(id),
  format text not null check (format in ('glb','dae','obj','dxf','ifc','pdf','skp')),
  status text not null, output_path text, error text,
  created_at timestamptz not null default now()
);

create table materials (
  id text primary key, org_id uuid references organizations(id),   -- null = global
  category text not null, manifest jsonb not null, active boolean not null default true
);

create table share_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  model_version_id uuid references model_versions(id),   -- null = always latest
  token_hash text not null unique, allow_comments boolean not null default false,
  expires_at timestamptz, created_at timestamptz not null default now()
);

create table usage_events (
  id bigserial primary key, user_id uuid, org_id uuid, project_id uuid,
  kind text not null,                      -- 'conversion','render_server','render_ai','export_ifc',...
  units numeric not null default 1, cost_usd numeric, created_at timestamptz not null default now()
);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid references analyses(id) on delete cascade,
  final_version_id uuid references model_versions(id),
  diff jsonb not null, consent_training boolean not null default false,
  created_at timestamptz not null default now()
);
```

**Row Level Security** (Supabase): enable on every table; policy = user is project owner or member of the project's org (role-based: viewers read only). Workers use the service role.

**Storage buckets**: `sketches/` (private), `renders/` (private, signed URLs), `exports/` (private), `materials/` (public CDN, CC0 textures), `thumbnails/` (private).

---

## 3. REST API (FastAPI, `/v1`)

Auth: Supabase JWT in `Authorization: Bearer`. Errors: RFC 9457 problem+json. All list endpoints paginated (`?cursor=`). Idempotency key header on POSTs that start paid jobs.

### 3.1 Projects
| Method | Path | Body / Notes | Response |
|---|---|---|---|
| POST | `/projects` | `{name, clientName?, location?}` | Project |
| GET | `/projects` | | list |
| GET | `/projects/{id}` | | Project + current version id |
| PATCH | `/projects/{id}` | name, client, location | Project |
| DELETE | `/projects/{id}` | soft delete | 204 |

### 3.2 Sketches & analysis
| Method | Path | Notes |
|---|---|---|
| POST | `/projects/{id}/sketches` | multipart: file, kind, levelIndex?, elevationSide? → Sketch (+ starts preprocess job) |
| PATCH | `/sketches/{id}` | `{userCorners}` → re-run preprocess |
| POST | `/sketches/{id}/analyse` | `{units?: "ft_in"|"metric"|"none"}` → `{analysisId, jobId}` |
| GET | `/analyses/{id}` | status, metrics, resulting `modelVersionId`, debug artefact URLs (admin) |

### 3.3 Model versions
| Method | Path | Notes |
|---|---|---|
| GET | `/models/{versionId}` | HouseModel |
| PATCH | `/models/{versionId}` | body: JSON Patch + `reason` → new version (409 if not current and `force` not set) |
| POST | `/models/{versionId}/solve` | → new version + solveReport + updated questions |
| POST | `/models/{versionId}/restore` | make this version current (creates a 'restore' version) |
| GET | `/projects/{id}/versions` | history |

### 3.4 Questions
| Method | Path | Notes |
|---|---|---|
| GET | `/projects/{id}/questions?status=open` | ordered by priority |
| POST | `/questions/{id}/answer` | `{value}` or `{skip: true}` → applies → returns new version id + re-planned open questions |
| POST | `/projects/{id}/questions/answers` | batch answers |

### 3.5 Renders & exports
| Method | Path | Notes |
|---|---|---|
| POST | `/models/{versionId}/renders` | `{tier, cameraIds[], resolution, options}` → job |
| GET | `/renders/{id}` | status + signed URLs |
| POST | `/models/{versionId}/exports` | `{format, options}` → job |
| GET | `/exports/{id}` | status + signed URL |

### 3.6 Sharing, materials, account
- `POST /projects/{id}/share-links`, `DELETE /share-links/{id}`, `GET /public/share/{token}` (no auth, read-only model + renders).
- `GET /materials?category=&region=`, `POST /orgs/{id}/materials` (custom).
- `GET /me`, `PATCH /me` (units, region), `GET /me/usage`.

### 3.7 Real-time events (WebSocket `/v1/ws?projectId=`)
Server → client messages:
```json
{"type":"job.progress","jobId":"…","stage":"S3_vlm","pct":55,"message":"Reading text"}
{"type":"analysis.completed","analysisId":"…","modelVersionId":"…","openQuestions":7}
{"type":"render.completed","renderId":"…"}
{"type":"job.failed","jobId":"…","error":{"code":"VLM_TIMEOUT","message":"…"}}
```

### 3.8 Rate limits and quotas
- Analyses: plan-based monthly quota (checked via `usage_events`), 10/min burst per user.
- Server renders: queue priority by plan.
- `/solve`: 20/s per user (UI debounced 150 ms).

---

## 4. Job system (arq on Redis)

| Queue | Jobs | Worker type | Concurrency |
|---|---|---|---|
| `cpu` | preprocess, cv_extract, fuse, solve (async path), dxf/ifc export | CPU | n_cores |
| `ai` | vlm_analyse, segmentation | CPU (+ API) | 8–16 (I/O bound) |
| `gpu` | blender_render, ai_enhance, video | GPU | 1 per GPU |

- Every job: `job_id`, `project_id`, `attempt`, timeout, max 2 retries with backoff, progress events published to Redis pub/sub → API WebSocket.
- Analysis orchestration = one parent job that awaits child jobs S1→(S2∥S3∥S4)→S5..S9.
- Solve for interactive edits runs **inline** in the API process (fast), not via queue.
