# South lawn reference pass (December)

This is a local reconstruction pass, not a measured survey. The gameplay lawn,
guardian/power-ring staging, clear central area, and sign position are retained.
Original frames and private recordings are not part of this worktree or release.

| Atlas IDs | Landed in this pass | Acceptance |
|---|---|---|
| V62-04.01–03, V62-12.01–02/.04, V62-16.03 | Continuous granite shoulder and join; local opening with two shallow modelled treads. | Same sampled edge in mesh, foot support and map. Sample each tread, the intact curb on both ends, and traverse in each direction. |
| V63-01.01–02, V63-06.01 | Path follows the stone edge; large transverse pale/dark bands, finer joints underneath. | Match the near-ground game view and verify pavement height and no overlap with site driving paths. The suspected road arrow was not added. |
| V62-20.01–03, OUT-13.01–04 | Separate solid H/K/U profiles inferred from the front reference with a genuine reverse side, foot-to-turf contact, and no added plinth. | Bound and ray-check the sign against its existing collider; keep the battle route clear. |
| V62-16.01–02, V62-22.01–02 | Young trees use clustered supports in the existing beds; matched lens/spot positions on the sign, no scene-wide light added. | Check all support feet meet terrain; confirm sign lamps are present and that non-lawn lights are unchanged. |

Tests: `npm run check:scale`, `npm run check:sign-roads`,
`npm run check:video-followup`, `npm run check:campaign`,
`npm run check:live-guardian-browser`, `npm run build:strict`.
Further work: independent same-angle checks on the entrance, stone sign, keyboard
lounge and other atlas images, and better measured dimensions for the lawn entry.

## Ground-level turf revision

After the review of the first pass, the flat nearest-filtered green pattern was
replaced with local color and normal textures for mown lawn. The 1.4 m repeat
describes fine turf detail; a separate broad world-space tint breaks repetition.
Within 7–10 m of the camera an original instanced short-blade layer fades into
that surface. Its roots stay inside the existing terrain footprint and it adds
no physics; distant and overview views use the flat texture only. See
`THIRD-PARTY-NOTICES.md` for the CC0 texture origin.
