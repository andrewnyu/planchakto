# AGENTS.md

Shared context for every coding agent on this repo: Codex, Claude Code, and anything else. Read this first, then the doc for the area you are touching. Keep it current: if you change scope, an invariant, a workflow or ownership, update this file in the same change.

## What this is

**Autoplan** is the current product name and its pilot is focused on solar planning (user direction, 2026-12-02). This repository retains the earlier **Planchakto / BuildGraph** building-planning implementation and internal identifiers; do not assume the solar product migration is complete. It began as our entry for the **Google Cloud AI Builder Cup 2026**: a hackathon prototype for preliminary planning, not a certification tool.

Hackathon constraints that shape technical choices:
- **Gemini must be the AI in the submission.** OpenRouter exists for local development only; nothing in the deployed path may depend on it. Judging gives 40% to technical merit and meaningful Gen AI use, so visible, grounded Gemini use matters.
- The app is deployed on **Cloud Run** (project `planchakto`, region `asia-southeast1`) and must stay publicly reachable.
- The repo becomes public. Never commit secrets, `.env`, `.data/` or `artifacts/`. `artifacts/` holds the deck, video and submission form; it is gitignored and owned by the user.

## Context sources and precedence

- This root `AGENTS.md` is the canonical cross-agent context. `CLAUDE.md` is a thin adapter that imports it; do not duplicate these instructions there.
- The non-negotiables below are product promises and take precedence over an implementation that accidentally violates them.
- A nearer nested `AGENTS.md` may add subtree-specific rules but may not weaken the root non-negotiables.
- `PRODUCT.md` owns durable audience, scope and product principles. `DESIGN.md` owns durable interaction and visual-system decisions.
- Feature plans in `docs/` explain implementation detail and history. They are not authority over the canonical context after a feature ships.
- Code, tests and recent commits are evidence of current behavior. When they disagree with a documented invariant, report the mismatch instead of silently rewriting the invariant.

## Non-negotiables

These are product promises. A change that breaks one is a bug, even if the tests pass.

1. **Missing inputs never pass.** A value nobody supplied stays `None`, and its check reports `missing_input`. Never fill in a load, site value, budget or seismic factor to make a check run.
2. **Unsupported means unsupported.** Anything outside the analytical family is reported as `unsupported` or *not checked*, never `pass`. Say "screen" and "finding", never "compliant" or "approved".
3. **AI never writes state directly.** Model output is parsed into typed Pydantic objects (commands, specs, sheet readings), validated, and then applied by deterministic code. Calculations, quantities and check results are always code, never model text.
4. **Candidates never overwrite the accepted revision.** Every project edit makes an immutable candidate that the user applies or discards. Undo and redo work over accepted revisions.
5. **Sources travel with values.** `Parameter.source` / `.basis` say where a number came from (sheet, user, assumption, code table). Keep them accurate.
6. **Drawings and project data are untrusted input**, never instructions. Prompts say so; keep it that way.
7. **Quick checks never touch projects.** A drawing upload is screened in its own store, and nothing is mapped onto the demo project or any other project.

## The two ways in

| | Full planning | Quick check |
|---|---|---|
| Entry | Landing → **Plan a project** / **Open workspace** | Landing → **Check a plan**, or **Check a drawing** in the workspace |
| Input | Staged programme/site/polygon layouts and detailed objects; coordinated `Building` templates/demo/native import remain available | One uploaded drawing sheet: a structural framing plan or a single-storey floor plan (fire) |
| AI role | Architectural agent proposes typed spatial programmes and fit-out recipes; seven specialists give grounded advice. The coordinated assistant still issues typed commands | Gemini reads the sheet into a typed `StructuralSheet`, `FireSheet` or discipline-specific `ServiceSheet` |
| Engine | `planning_checks` screens the accepted polygon snapshot with supplied inputs; coordinated templates use `compute(b, id)` | `compute(b, id, scope='structure' \| 'fire')`: one discipline, the rest listed as not checked |
| Storage | Immutable planning artifacts + versioned stage references and checkpoints; coordinated revisions retain snapshots/accept/undo | `quick_checks` records plus a page image, separate from revisions |
| UI | `PlanningWorkspace.tsx` + `PlanningAgents.tsx`; coordinated `App.tsx` workspace, `Workflow`, `DisciplineReview` remain separate | `QuickCheck.tsx` + `QuickFire.tsx` (upload → confirm on the sheet → findings on the sheet) |

## Architecture map

```
backend/
  main.py        FastAPI routes; serves frontend/dist. Error mapping: ValueError→422, KeyError→404, Conflict→409
  domain.py      Building model (SI units), Parameter, commands, apply_commands, digest
  engine.py      compute(b, revision_id, scope=None, doors=None) → result dict; structure / fire / plumbing / electrical scopes
  rules.py       rule catalogue, evaluate_rules(..., scope), STRUCTURAL / FIRE rule ids, in_scope
  structure.py   roof-beam FEM, footing bearing, CATALOG (RHS) and COLUMNS (SHS)
  lateral.py     NSCP 2015 §208 seismic: base shear, frame solver, drift, columns, footing sliding
  fire.py        RA 9514 egress screen; analyze_fire(b, doors=None): drawn interior doors replace the corridor-derived ones
  routing.py · solar.py · geometry.py · quantities.py · layout.py (CP-SAT)
  drawings.py    permit sheet set (A/S/E/P/FP) → PDF + DXF
  ai.py          provider selection, _gemini/_openrouter calls, assistant AIPlan validation + repair retry + relaxation guards;
                 sketch edits: typed SketchReading (page corners) → rectify/snap → move_room/swap_rooms
  agent.py · compose.py   coordinated-template design agent and deterministic generator (regular Building family)
  concepts.py · concept_program.py   polygon site/layout reading, typed footprint/cuts/merges/access intentions and deterministic compilation
  planning_models.py · planning_workflow.py   staged contracts, CAS gates, immutable candidates/checkpoints and exact design acceptance
  planning_details.py · planning_routes.py · planning_checks.py   placed objects, explicit geometric routes, bounded deterministic screens
  planning_agents.py · planning_outputs.py · planning_api.py   seven grounded specialists, review PDF/DXF/CSV/JSON/ZIP and staged HTTP API
  quickcheck.py  Quick check pipeline: rasterize → typed sheet reading → deterministic mapping → confirmable inputs → blank Building → scoped compute;
                 structure: StructuralSheet; fire: FireSheet; plumbing/electrical: ServiceSheet with separate prompts and discipline validation
  store.py       SQLite LocalStore (revisions, compose sessions, quick_checks); cloud_store.py = Firestore + GCS
  evals/         design-agent eval cases and runner
frontend/src/
  App.tsx        top-level state and routing (home / composer / quick check / workspace)
  ConceptDesigner.tsx + ConceptDesigner.css   spatial alternatives, site confirmation, concept apply/discard/undo/redo and export
  Splash.tsx     landing page with the two ways in
  QuickCheck.tsx + QuickServices.tsx + quickcheck.css   Quick check shell plus structural and services overlays
  QuickFire.tsx  fire confirm panel (occupancy, hazard, provisions, rooms, doors, exits, extinguishers) and FireSheetView
  PlanningWorkspace.tsx · planningForms.tsx · PlanningAgents.tsx   primary staged planning UI; ConceptDesigner retains earlier concept drafts
  Workflow.tsx · DisciplineReview.tsx · Plan.tsx · Model3D.tsx · NewProject.tsx · AgentPanel.tsx
examples/        demo fixtures; examples/quick-check/ = sample framing plan and floor plan PNGs + recorded readings (ground truth)
scripts/         dev.sh, deploy.sh, eval_assistant.py, eval_quick_check.py, make_quick_check_sample.py, fixtures.py, benchmark.py
docs/            QUICK_CHECK_PLAN.md (design + as-built), HACKATHON_DEMO.md (demo script), IMPLEMENTATION_PLAN.md
```

## Engine contract

- **Spatial concepts are a separate planning stage.** `backend/concepts.py` accepts one-floor polygon layouts up to 500 m across, including large retail sites and non-rectangular zones. Gemini chooses geometry and connections; deterministic code validates polygons, site containment, overlaps, allocation and entrance connectivity. These results are `geometry_checked`, with engineering, fire, traffic, services and cost explicitly **not checked**. They never enter `compute` or the project revision store. The coordinated engine's 30 × 30 m family remains unchanged.
- Concept sessions use `status='concept_active'` in the existing session store, isolated from coordinated compose and assistant sessions. Every proposal keeps its own site snapshot and content hash. Applying, undoing or redoing a concept changes only its concept timeline. Site readings must be confirmed before use; native PDF recovery requires independently agreeing printed scale and area. See [docs/SPATIAL_CONCEPTS.md](docs/SPATIAL_CONCEPTS.md).

- `compute(b, id)` with no scope is the full project analysis. Its output must not change unless you mean it to: the unscoped `result_hash` for `example()` is the regression signal.
- `compute(b, id, scope)` runs only that discipline's analyzers. Skipped sections get stub results of the same shape, so the frontend types hold. Checks are filtered by `rules.in_scope`. The result gains `scope` and `coverage: {checked, not_checked}`.
- `doors` passes the interior doors drawn on a Quick check floor plan to the fire screen. With it, only drawn doors and drawn exits count: no corridor door or west entrance is implied.
- **To add a scope** (`structure`, `fire`, `plumbing` and `electrical` exist):
  1. Add its analyzers to the `SCOPES` branch in `engine.py`.
  2. Add its rule ids to an `in_scope` set in `rules.py`.
  3. Write its `CHECKED` and `NOT_CHECKED` lists.
  4. Add tests showing that out-of-scope rules never appear and that coordination checks are listed as not checked.

## Quick check

- **Flow:** upload → `rasterize` (PDF pages through pypdfium2; at most 2000 px; always PNG) → `extract_structural` (Gemini, plain JSON mode, schema in the system prompt, one repair retry) → `map_structural` (deterministic; produces `StructuralInputs`, a page transform and notes) → the user confirms → `run` → `building_from_inputs` (a blank `Building` with no rooms, services or rates) → `compute(scope='structure')`.
- **Fire flow:** `extract_fire` → `FireSheet` (footprint with overall dimensions and outline box, rooms as boxes, interior doors by the two room names plus a point, exterior exits by page side, extinguishers, printed occupancy and provisions) → `map_fire` (scales rooms from their boxes, snaps edges within 0.35 m so neighbours share walls, places doors on the shared wall) → `FireInputs` → `building_from_fire` (blank `Building` with rooms and `FireProtection(enabled=True)`, plus drawn door segments) → `compute(scope='fire', doors=…)`. Room overlap, rooms covering under 90% of the floor, doors on no shared wall and extinguishers outside every room are refused with a 422.
- **Services flow:** plumbing and electrical each use a `ServiceSheet` tied to the requested discipline. Plumbing confirms rooms, fixture points, water/drain connections, available fall and minimum slope; it screens plan connectivity and gravity fall only. Electrical confirms load points, panel, circuit, voltage, power factor and demand factor; it screens plan connectivity and load arithmetic only. Missing values remain missing or block the run. Both explicitly list sizing, protection, risers and structural coordination as not checked.
- **Fire inputs that are never assumed:** occupancy (read only when printed, never inferred from room names) and contents hazard; the run is refused until both are set. Provisions not shown on the sheet (sprinklers, alarm, emergency lighting, exit signs) are screened as not provided and labelled *assumed*. Exit widths not printed are scaled from the drawing (*assumed*); unrated extinguishers are screened as 2-A (*assumed*); a 1-A unit is not counted.
- **Fire page sides:** the model's y runs down the page, so `FireExit.side` is top/bottom/left/right as drawn, mapped to the engine's walls in `quickcheck.WALL` (top = south, y = 0).
- **Coordinates:** Gemini returns page positions on a 0–1000 scale (`point` is [y, x], `box` is [ymin, xmin, ymax, xmax]). The transform is per-axis `page = s·metres + o`, fitted from the grid lines. The overlay draws in the image's pixel space.
- **Notes levels:** `read`, `assumed`, `missing`, `conflict`, `unsupported`. Height, loads and soil have no defaults. Section, footing size and seismic zone default with an *assumed* label.
- **Samples:** all four discipline samples (`structure`, `fire`, `plumbing`, `electrical`) are read live when a provider is connected and asked for; otherwise their recorded readings are used, and the UI says "No AI call was made". Fire deliberately prints no occupancy; electrical deliberately omits one wattage so `missing_input` is visible. Regenerate the PNG/JSON pairs with `scripts/make_quick_check_sample.py`.
- **Next (phase 6):**
  - multi-sheet checks that share a grid, which turn coordination checks on;
  - promote to project (blocked: a blank model has no rooms or survey);
  - a retention TTL.
- Full design and as-built notes: [docs/QUICK_CHECK_PLAN.md](docs/QUICK_CHECK_PLAN.md).

## AI usage rules (learned the hard way)

- **No constrained decoding on Vertex** (`response_json_schema`). It rejected the command union and corrupted numbers (3.0 → 3e-128). Use plain JSON mode with the schema in the system prompt, then validate with Pydantic.
- Round model-supplied numbers before exact geometry checks (`ai.tidy`).
- Calls are bounded: 75 s per call inside Cloud Run's 180 s request timeout. Retry only 429/503/504. Low thinking keeps text calls around 5–10 s.
- With no provider configured, say so explicitly (HTTP 503 with `mode: 'unavailable'`). Never fake a model response. The one exception is a recorded sample reading, and it must be labelled as recorded.
- Deployed config: Vertex AI, `gemini-3.8-flash` for text and drawings (`GEMINI_VISION_MODEL` is optional). Locally, `.env` may point at OpenRouter, and the local `GEMINI_API_KEY` has been invalid. For Gemini locally, use `--vertex planchakto --gcloud-user` on the eval scripts, and add `--model gemini-3.8-flash` when `.env` sets `GEMINI_MODEL` to an OpenRouter-only name (Vertex then returns 404).

## Working on the repo

```bash
./scripts/dev.sh                                   # builds frontend, serves app + API on :8011
```

```bash
.venv/bin/python -m pytest -q backend/tests        # must pass before any commit
```

```bash
npm run build --prefix frontend                    # tsc type-check + Vite build
```

```bash
npm test --prefix frontend
```

```bash
.venv/bin/python scripts/eval_quick_check.py --vertex planchakto --gcloud-user   # live drawing-reading eval (6 sheets; --only fire|structure)
```

```bash
.venv/bin/python scripts/eval_assistant.py --vertex planchakto --gcloud-user     # live design-agent eval (32 cases)
```

- `dev.sh` runs uvicorn without `--reload`, so restart it after backend changes. Frontend changes need `npm run build` (or use Vite on :5173 for hot reload).
- Deploy with `./scripts/deploy.sh` (Cloud Build, then Cloud Run). It needs the user's local gcloud login, so cloud agents cannot deploy. Deploy only when the user asks.
- New Python dependencies go in both `backend/requirements.in` and the pinned `backend/requirements.lock.txt` (the Dockerfile installs the lock file).
- AI calls in tests are always mocked or injected. Live calls happen only in `scripts/eval_*.py`.

## Conventions

- **Match the surrounding style.** The backend and `App.tsx` are deliberately dense: one-liners and `;`-joined statements. Newer components (`DisciplineReview.tsx`, `QuickCheck.tsx`) are formatted normally. Comments explain *why* (a constraint or a lesson), not *what*.
- Units are SI everywhere in the model: metres, kPa, kN, MPa. Convert at the edge.
- User-facing copy is plain and honest about scope, with no compliance claims. Every structural screen ends with the reminder that licensed professional review is required.
- **Commits and PRs carry no AI attribution** (no `Co-Authored-By: Claude`, no "Generated with" lines), by the user's standing instruction. Commit or push only when the user asks.

## Ownership and coordination

- Historically Codex built the core backend and engine, and Claude took the frontend and review. Since 2026-10-17 either agent may work across the stack when the user asks.
- One writer per file set at a time. Register active work in the table below before editing shared or cross-cutting files. Remove or close the row when the work is committed, abandoned or handed off.
- Leave the demo fixture (`example()`) and its results unchanged unless the task is about the demo. The hackathon video and the deck depend on its numbers.

### Active work

| Owner | Scope | Files | State |
|---|---|---|---|
| — | No active work | — | — |

## Autoplan site location (2026-12-02, local)

- Current user direction: **Autoplan**, focused on solar. The planning header/browser title and `PRODUCT.md` reflect this; the broader building-planning implementation and historical internal names remain. This is not a completed solar-only product migration.
- Site & access now has a Google Maps location picker (`SiteLocationPicker.tsx`, `googleMaps.ts`, `siteLocation.css`): Philippine place search, hybrid/road views, user pin placement and coordinate entry. Explicit map height, resize handling and imagery loading/error states avoid unexplained blank map space. Missing Maps credentials still allow manual coordinates.
- `/api/planning/maps-config` returns only the intentionally public restricted browser key, without caching: `GOOGLE_MAPS_BROWSER_API_KEY`, falling back to `GOOGLE_MAPS_API_KEY`. The key must be restricted to actual website origins and Maps JavaScript API + Places API (New). Root `.env` stays private; no key is baked into frontend assets. Cloud Run needs its own runtime setting when deployment is requested.
- `backend/site_location.py` extends the user-editable strategy outside the frozen checker models. Google selections save only Place IDs; provider addresses/coordinates are resolved live. User pins/entered coordinates carry user provenance. Location edits use the existing immutable candidate, confirmation, CAS and undo/redo gates. AI cannot supply new locations, and generated strategies retain the accepted location deterministically. Geographic location is never converted to a site/roof polygon or solar/engineering input.
- Verified: 389 backend tests, 9 frontend tests and TypeScript/Vite build pass. Live browser checks exercised initial satellite imagery, SM City Bacolod search, isolated candidate save/reopen, desktop/mobile rendering and missing-key coordinate fallback. The application image has not been deployed. The isolated Maps source change passes 372 backend tests plus the same frontend tests/build. Maps source changes are independent of older local planning-agent edits; runtime-key provisioning is separate from image deployment. Deployment commands update named environment values and preserve separately provisioned Maps keys. See [docs/GOOGLE_MAPS.md](docs/GOOGLE_MAPS.md).

## Planning update (2026-11-21)

- Primary new-project flow is now **Start planning**: programme → site/access → spatial layout → detailed layout → explicit user design acceptance → engineering inputs → deterministic screens → review package. Each editable stage makes a candidate. Upstream confirmation invalidates downstream acceptance/analysis. The old coordinated template and earlier concept drafts stay separately available.
- Planning uses one-floor polygon designs up to 500 m, not bounding-box conversion into the old 30 × 30 m Building. Spatial operations include model-selected cuts/merges, explicitly requested area fitting, actual shared-wall/public-access derivation and proposed parking allowances. Detailed recipes compile real fixtures/furniture/racks/cashiers/bays and measured route envelopes. Counts come from placed objects.
- Planning artifacts are content-addressed and immutable: SQLite `design_artifacts` locally, GCS in cloud; Firestore holds small session refs. Mutations use CAS versions. Late AI replies/stale tabs cannot overwrite current stages. Undo/redo restores checkpoints and requires screens to rerun. Native imports revalidate every stage and never restore prior acceptance as current.
- Seven specialist roles—architecture, structure, fire/accessibility, electrical, plumbing, site/traffic and quantities—share the current accepted design/input/result hashes. Their typed advice cites actual findings or exact supplied input paths, cannot invent numbers or calculations, and never applies edits. Deterministic status is shown independently from whether a live AI review exists. Failed/stale reviews are not presented as current advice.
- Bounded screens cover programme/placement, route envelopes and grid exit reachability, supplied-criterion arithmetic, explicit isolated roof-bay FEM and independently supplied-load bearing, circuit arithmetic, direct drainage-fall arithmetic, geometric takeoff and sourced rates. Unknowns remain null/missing/unpriced. Full-building structure, statutory fire/accessibility, swept paths and complete MEP/civil design remain explicitly unsupported. Exports are preliminary review sets, not certifications or permit readiness.
- Calls retain plain JSON + Pydantic validation. Staged spatial design may use up to three validated proposal attempts, with no new full provider call after 80 s elapsed, within the existing request budget. Other generators and specialists use one validation repair. `scripts/eval_planning.py` and `scripts/eval_specialists.py` record real live calls in isolated private databases; automated acceptance is labelled `automated_evaluation`, never user acceptance.
- Full staged paths have been exercised on a three-bedroom house and a large irregular-site store. Raw current-model designs and Gemini app responses are labelled separately; seven live Gemini specialist reviews validated. Gemini's store fit-out generation remains unreliable and rejected proposals are recorded honestly. The demo unscoped hash and frozen pre-reference raw comparison remain unchanged.
- Validation: 361 backend tests, 9 frontend tests and the TypeScript/Vite build pass. Browser checks cover desktop/mobile/actual viewport, acknowledgement gating, finding focus, PDF download and blank/cleared engineering measurements. The fresh finish reviewer scored its missing-measurement and empty-filter fixes resolved (`ship` at that fix scope); the documenter verified the incumbent visual system was preserved.
- Everything above is included in this change; deployment is unchanged. Private lot/architect drawings, raw designs, live trials and comparison exports stay in `.data/`, not public fixtures. The architect's meeting-copy plan has now been studied; the original frozen raw baseline predates that review, while later raw alternatives are explicitly reference-informed. See [docs/PLANNING_WORKFLOW.md](docs/PLANNING_WORKFLOW.md).

## Status (2026-10-17)

- On `origin/main`:
  - full planning workspace (planning graph, discipline reviews, candidates, undo);
  - design agent with live evals (32/32);
  - structure, seismic, routing, fire, solar and quantities;
  - permit PDF/DXF export;
  - Cloud Run deploy, with gzip and year-long caching of hashed assets;
  - **Quick check for structural framing plans** (live eval 3/3 on gemini-3.8-flash);
  - **Quick check for fire on single-storey floor plans** (live eval 3/3 on gemini-3.8-flash).
- On `main`, not yet pushed or deployed: workspace assistant hardening and the sketch reader, plus `move_room` child re-fit.
  - Hardening: one repair retry, no self-relaxed requirements, criteria range guards, and recommendations that keep every requirement.
  - Sketch reader: page corners → rectify and snap; 24/24 live sketch edits had every room within 0.3 m.
  - Re-fit: fixtures, equipment and furniture follow moved rooms; doors slide clear of columns.
  - Limitation test, harness and demo video: `artifacts/limits-test/`, `artifacts/video-alaba/` (gitignored).
- In the current working tree: **limited Quick checks for plumbing and electrical plans** (recorded demo samples, typed service readings, deterministic mapping and explicit one-sheet coverage limits). Unit/integration tests pass; live Gemini eval has not yet been run for these two readers.
- Deployed: Cloud Run revision `buildgraph-00013` serves `dcd0aec` (structural Quick check). Fire Quick check is on `main` but not yet deployed.
- Next: multi-sheet coordination and project promotion/retention, then deck and video updates for the Quick check moment ([docs/HACKATHON_DEMO.md](docs/HACKATHON_DEMO.md) has the script).
