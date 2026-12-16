# Runtime memory pass for the local campus game

Based on feature build `0cffbb1`; no change to the map, draw detail, graphics presets,
collisions, timing, or save schema.

- Defer the standalone B05 model-gallery model until someone opens it. The same
  building and its gameplay rooms remain in the campus scene.
- Store only exact axis normals as normalized signed bytes. Keep curved normals,
  transforms, positions, geometry groups, triangle order and the authoring index.
  Preserve distinct Three.js attribute ownership while sharing byte-identical
  static buffers. Re-expand normals before GLB export or applying transforms to
  merged render proxies.
- Runtime diagnostics count unique typed-array backing buffers rather than
  assuming every element is 32 bits or counting shared memory twice.

Replay against the same local Mac using Chrome, 1200×800, 1× scale and automatic
desktop quality. Compare the Chapter B4 inside checkpoint, the handoff towards
the lawn, and a return to B4. Sample rAF p95 during settled gameplay; use CDP's
post-GC backing storage at the same checkpoint. These are geometry and renderer
metrics, not browser-wide RSS or a guarantee of frame rate on other computers.

## 2026-12-16: lossless lounge-floor pass

Baseline `e030079` already includes the changes above. The observed CDS-1 lounge floor
previously copied the same 160×160-grid vertices into unindexed triangle streams
by floor finish. It now keeps the original vertex buffers and groups only the
16-bit index stream; face order, groups, winding, normals, UVs and physics
are unchanged. Gameplay requests either the furnished lounge or the interactive
keyboard panel, so it no longer allocates the discarded half of the reference scene.
The model gallery still builds both.

Same Mac/Chrome, 1200×800 at 1×, Chapter checkpoints in fresh browser contexts;
measured after rendering and GC, with identical player poses and zero page errors.
Values below are decimal MB. Chrome's backing storage is not total browser RSS.

| Checkpoint | Scene geometry, before → after | Chrome backing storage, before → after |
| --- | ---: | ---: |
| Building 6 entrance | 21.16 → 17.38 | 38.00 → 34.22 |
| B4 interior | 24.97 → 21.19 | 41.81 → 38.03 |
| Lawn | 25.44 → 21.66 | 42.40 → 38.62 |

`check:scene` verifies all 51,200 triangles against the prior unindexed triangle
stream and checks both partial builders; `check:campaign-b4` covers the staged room
and interactive keyboard.
