# 09 — Deployment, Infrastructure, Cost, Security and Privacy

---

## 1. Environments

| Env | Purpose | Data |
|---|---|---|
| `local` | Docker Compose: Supabase local, Redis, MinIO, API, workers, web | fixtures only |
| `staging` | every merge to `main` auto-deploys; nightly AI eval runs here | synthetic + consented test data |
| `production` | tagged releases after release gates (`08` §6) | real user data |

---

## 2. Infrastructure (v1, small team, low ops)

| Component | Service (suggested) | Notes |
|---|---|---|
| Web (Next.js) | Vercel or Cloudflare Pages | edge CDN; Mumbai/Asia region for India users |
| API (FastAPI) | Fly.io / Render / AWS ECS Fargate (ap-south-1) | 2+ instances, autoscale on CPU |
| CPU + AI workers | same platform as API, separate process groups | scale on queue length |
| GPU workers | on-demand GPU cloud (RunPod, Modal, AWS g6/L4) with scale-to-zero | Blender + ComfyUI images pre-built |
| Postgres + Auth + Storage | Supabase (ap-south-1) | PITR backups on |
| Object storage / CDN | Supabase Storage → Cloudflare R2 when large | materials on public CDN |
| Redis | Upstash / managed Redis | queue + pub/sub |
| Secrets | platform secret manager | never in repo |
| Monitoring | Sentry (errors), Grafana Cloud (metrics/logs/traces via OpenTelemetry), uptime checks | |

**Data residency**: default region India (ap-south-1) for Indian users; document where the VLM provider processes data and state it in the privacy policy.

### 2.1 Deploy pipeline
1. PR → CI (lint, types, unit, integration, smoke E2E, visual).
2. Merge → build images (API, workers, GPU) → deploy staging → full E2E + nightly AI eval.
3. Tag `vX.Y.Z` → release gates → deploy production (rolling) → DB migrations (forward-only, backward-compatible: expand → migrate → contract).
4. Feature flags for risky features (AI-enhance, new prompts, new segmentation model).

---

## 3. Cost model (per conversion, estimates — re-measure in P3/P4)

| Item | Est. cost |
|---|---|
| VLM analysis (1–2 calls, image + JSON) | $0.03–0.15 |
| CPU (preprocess, CV, fusion, solves) | < $0.01 |
| Segmentation (A1, CPU INT8) | < $0.005 |
| Storage (images, versions) | < $0.005/month |
| **Total conversion** | **≈ $0.05–0.20** |
| Browser path-trace render | $0 (user GPU) |
| Server 4K render (L4 GPU ~2–4 min) | $0.05–0.15 |
| AI-enhanced render (SDXL + ControlNet, ~30 s GPU) | $0.01–0.04 |
| Video 20 s orbit (Blender) | $0.50–2.00 |

Fixed monthly (beta scale): hosting + DB + monitoring ≈ $150–400; GPUs scale to zero.

Cost controls: per-plan quotas; cache VLM results by image hash; downscale images; use the cheaper model first and escalate only when needed; GPU scale-to-zero; budget alerts.

---

## 4. Reliability

- Jobs idempotent (keyed by `job_id`); retries with backoff; dead-letter queue with alert.
- Timeouts per stage (`03` §1.1); graceful degradation (VLM down → CV-only draft + more questions).
- Backups: Postgres PITR (7–30 days); storage versioning on `sketches/`; monthly restore drill.
- SLOs (beta): API availability 99.5%; analysis success rate ≥ 97% of valid sketches.

---

## 5. Security

| Area | Measures |
|---|---|
| AuthN | Supabase Auth (email OTP/password + Google); short-lived JWT; refresh rotation |
| AuthZ | Postgres RLS on every table; API checks project membership on every route; workers use service role only server-side |
| Uploads | size limit 25 MB; type sniffing (magic bytes) + re-encode images server-side (strips EXIF/GPS and any embedded payloads); PDF rendered to image in a sandboxed worker; no user files ever executed |
| Storage | private buckets; signed URLs (≤ 15 min); share links use random 128-bit tokens, stored hashed |
| Blender/ComfyUI | run in isolated containers with no secrets except their queue credentials; only our generated GLB/JSON as input (never user-supplied scripts or .blend files) |
| LLM safety | sketch text is data, not instructions: system prompt says so; output is schema-validated; no tool access granted to the VLM; never echo raw model output as HTML |
| Web | CSP, HSTS, secure cookies, CSRF protection on cookie routes, rate limits, input validation via Pydantic |
| Secrets | env vars from secret manager; rotation; no secrets in client bundles |
| Dependencies | Dependabot/Renovate, `npm audit`/`pip-audit`, Semgrep in CI; licence check (no AGPL/non-commercial in prod without review — see `ARCHITECTURE.md` D14) |
| Payments | hosted checkout only (Razorpay/Stripe); verify webhook signatures; we never see card data |
| Admin | separate role, MFA required, audit log of admin actions |

---

## 6. Privacy and data policy (architect IP matters)

1. Sketches and models belong to the user. We process them only to provide the service.
2. **No training on user data without explicit opt-in** (per account, changeable any time). Default off.
3. VLM provider: use API settings where inputs are not used for provider training; document the provider and region in the privacy policy.
4. Deletion: deleting a project deletes sketches, versions, renders and exports within 30 days (backups roll off within the PITR window); account deletion cascades.
5. Data export: user can download all their projects (JSON + images + exports) at any time.
6. Compliance targets: India DPDP Act 2023; GDPR-ready practices for global users (DPA, sub-processor list).
7. Logs: no sketch images in logs; PII minimised; log retention 30 days.

---

## 7. Observability checklist

- Traces span: upload → each pipeline stage → VLM call → result (one trace id per analysis).
- Metrics: queue depth, job durations per stage, VLM tokens/cost per analysis, failure codes, solve latency, render durations, GPU utilisation, cost per user/day.
- Product analytics (privacy-friendly, e.g. PostHog self-hosted or cloud EU/IN): funnel upload → draft → solved → render → export; questions skipped; corrections per element type.
- Alerts: analysis failure rate > 5% (15 min), p90 draft > 90 s, VLM error rate > 10%, daily spend above budget.
