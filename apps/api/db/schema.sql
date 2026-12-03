-- SketchForge 3D PostgreSQL 16 Schema (Supabase-compatible)
create table if not exists profiles (
  id uuid primary key,
  full_name text,
  region text not null default 'IN',
  display_units text not null default 'ft_in' check (display_units in ('ft_in','metric')),
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  branding jsonb not null default '{}',
  plan text not null default 'studio',
  created_at timestamptz not null default now()
);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  org_id uuid references organizations(id),
  name text not null,
  client_name text,
  location jsonb,
  current_version_id uuid,
  thumbnail_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists sketches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  kind text not null check (kind in ('plan','elevation','section','site')),
  level_index int,
  elevation_side text check (elevation_side in ('front','back','left','right')),
  original_path text not null,
  processed_path text,
  vlm_view_path text,
  preprocess_meta jsonb,
  user_corners jsonb,
  created_at timestamptz not null default now()
);

create table if not exists analyses (
  id uuid primary key default gen_random_uuid(),
  sketch_id uuid not null references sketches(id) on delete cascade,
  status text not null check (status in ('queued','running','succeeded','failed')),
  pipeline_version text not null,
  vlm_model text,
  vlm_raw jsonb,
  cv_graph jsonb,
  seg_summary jsonb,
  fused jsonb,
  metrics jsonb,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists model_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  parent_id uuid references model_versions(id),
  model jsonb not null,
  patch jsonb,
  reason text not null,
  author_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_model_versions_proj on model_versions (project_id, created_at desc);

create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  model_version_id uuid not null references model_versions(id),
  kind text not null,
  priority real not null,
  required boolean not null,
  payload jsonb not null,
  status text not null check (status in ('open','answered','skipped','obsolete')),
  answer jsonb,
  answered_by uuid,
  answered_at timestamptz
);

create table if not exists renders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  model_version_id uuid not null references model_versions(id),
  tier text not null check (tier in ('pathtrace','server','ai_enhanced','video')),
  params jsonb not null,
  status text not null,
  output_paths jsonb,
  cost jsonb,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists exports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  model_version_id uuid not null references model_versions(id),
  format text not null check (format in ('glb','dae','obj','dxf','ifc','pdf','skp')),
  status text not null,
  output_path text,
  error text,
  created_at timestamptz not null default now()
);
