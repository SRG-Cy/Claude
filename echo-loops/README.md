# Echo Loops

A first-person, browser-based 3D puzzle game set in an abandoned subway station (Three.js / WebGL2).
You are stuck in a 60-second loop. Every loop leaves behind an **echo**, a ghost that replays your exact
movements. Use echoes to hold pressure plates and keep gates open for the next version of you.

## Run it

No build step. Serve the folder over HTTP (ES modules and import maps do not work from `file://`):

```bash
cd echo-loops
python3 -m http.server 8000      # or: npx serve .
# open http://localhost:8000
```

Quality: the default (`auto`) caps resolution at 1.25x and steps quality down by itself if the frame rate drops.
`?q=low` is the lightest (1x, no motion blur, fewer instances), `?q=high` adds 4x MSAA, 1.75x resolution and an area light on every
fixture. `?level=3` jumps to a platform, `?blur=0` starts with motion blur off, `?perf` logs load timings to the console.

## Controls

| Key | Action |
| --- | --- |
| WASD / mouse | move / look (arrow keys also turn) |
| Shift | run |
| R | end the loop early and save your echo |
| Q | restart the level |
| E | read a maintenance log when near a tablet |
| M / V / B | mute / toggle announcer voice / toggle motion blur |

## The seven techniques

1. **Displacement.** The floor skin, gravel track bed, rubble mounds and damaged wall plaster are tessellated planes pushed by height maps, with matching normal maps generated from the same data (`displacedPlane` in `src/main.js`).
2. **Instancing.** Ballast stones, sleepers, litter, rubble stones, pipe brackets and moss are `InstancedMesh`es: thousands of objects in a handful of draw calls (`instanced`).
3. **PBR materials.** Clearcoat ceramic tile with a roughness map, concrete with wet shiny stains, rusty steel from a packed ORM map, standing-water puddles, and a reflection probe baked from the station itself (`captureProbe`).
4. **Subsurface scattering.** A thickness-based translucency and rim-glow term patched into `MeshPhysicalMaterial` (`applySSS` in `src/fx.js`), used on the echoes and the bioluminescent moss.
5. **Physical lights.** Fluorescent tubes are `RectAreaLight`s in real nits, spots in candela, the hemisphere light in lux, and a camera exposure derived from EV100 (`src/fx.js`).
6. **Particles.** A pooled soft-particle system draws vent steam, gate sparks, drips and splashes, echo wakes and the rewind burst (`Particles`).
7. **Motion blur.** A depth-reprojection camera blur (`MotionBlurPass`) that keeps a constant shutter time at any frame rate, plus a zoom-and-twist smear on rewind.

## Story

"Line 7: The Last Train". Announcer lines, four maintenance logs and the ending live in `src/story.js`.

## Files

- `src/main.js` game, levels, rendering
- `src/fx.js` light units, SSS, particles, motion blur, exposure
- `src/textures.js` procedural textures and normal maps (no image assets)
- `src/levels.js` level data, `src/story.js` text, `src/audio.js` synthesized sound
- `vendor/three/` Three.js r188 (MIT) with the few addons used
