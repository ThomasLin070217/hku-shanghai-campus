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
