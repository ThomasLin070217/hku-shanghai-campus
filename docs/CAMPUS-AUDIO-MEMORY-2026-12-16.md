# Game runtime memory: score cache

Compared with `c6b5f3e`, the next and fallback scores stay compressed until playback
needs PCM. A directly resumed chapter no longer decodes its already skipped prologue,
invitation or dinner. The current score and fading sources keep the same PCM fidelity,
transport and gain; the old score continues if the next one is still decoding. A
retired soundtrack's decoded buffer is released; a bounded compressed cache can be
used to decode it again without fetching it. Recent active chase music stays ready
during danger. No rendering, movement, collision, or story parameters changed.

Isolated headless Chrome on the same Mac / ANGLE Metal, fresh process each run,
1200×800 at 1×, automatic quality, same checkpoints and poses, active game audio.
All six measurements played the intended current score and reported no failed audio
or page errors. Units are decimal MB. V8 values are after GC.

| Checkpoint | Mixer-held decoded audio | V8 used heap | V8 backing storage | Largest renderer process RSS | GPU process RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Building 6 | 139.40 → 46.82 | 50.28 → 50.37 | 34.86 → 38.52 | 508 → 355 | 179 → 172 |
| B4 interior | 179.44 → 64.47 | 54.98 → 54.99 | 38.68 → 44.94 | 609 → 534 | 204 → 237 |
| Lawn | 205.87 → 90.90 | 55.83 → 55.67 | 39.27 → 46.81 | 784 → 611 | 240 → 234 |

Decoded audio is computed from each retained Web Audio buffer's sample length,
channels and four-byte PCM size. The Chrome process IDs come from CDP; the RSS
readings are macOS snapshots, not exclusive tab memory or attributable GPU
allocations, and must not be added together. The larger retained V8 backing
storage is expected for compressed audio staging. Scene geometry and texture
image estimates were identical before/after (B6 17.38 MB and 10.00 MB). No evidence
here supports replacing Three.js merely to solve the measured decoded-audio retention.

Verify with `npx tsx scripts/check-story-audio.ts`: covers checkpoint-only decoding,
reusing prefetched compressed score data, uninterrupted crossfades, retired-buffer
release, UI/foley, mute, pause, restart and retry.
