# BIM Viewer: Studio design

**Date:** 2026-12-22
**Status:** Implemented, awaiting owner's acceptance test
**Owner:** Sonu (requirements) / Claude (design and implementation)
**Parent spec:** `2026-07-02-bim-viewer-design.md`

## 1. Why

The owner asked for changes that give a "wow feeling" to them and to anyone else
who opens the viewer, and left the choice of features to Claude. The review
tools already worked. What was missing was a reason to say "look at this": the
model looked flat, and nothing could be shown to a client.

**Goals:** the owner's own exports look good with no setup; every effect answers a
real question about the building; there is something to send afterwards.

**Non-goals:** photoreal rendering, material editing, real construction
programmes, any online service.

The zero-cost rule is unchanged: client-side only, no accounts, no CDN.

## 2. What the user sees

| Feature | Question it answers |
| --- | --- |
| Daylight | Where does the sun fall on this date, at this place? |
| Floors | How do the storeys stack, and what is on this one? |
| Build | In what order could this go up? |
| Colours | What is this made of, and where? |
| X-ray | Where are these elements inside the building? |
| Walk | What is it like to stand in there? |
| Film | How do I show this to someone who will not open a viewer? |
| Ask | How do I do any of this without learning the buttons? |

The model also assembles itself once when it opens. Any input skips this, and it
does not run when the system asks for reduced motion.

## 3. Approaches considered

1. **Restyle the library's own meshes.** Least code. The library streams and
   replaces its tiles, so per-element motion and shadows would fight it.
2. **Draw a merged copy ("twin")** *(chosen)*. One geometry per model, with each
   element's state in small textures. Lifting floors, fading and colouring
   6,000 elements costs one texture update. The price is graphics memory for the
   second copy, and care wherever the library expects its own meshes.
3. **Path tracing.** Best pictures, but seconds per frame.

## 4. How it is built

- `sun.ts`: solar position from date, time, latitude, longitude and north.
- `schedule.ts`: the estimated build order. `ask.ts`: turns a sentence into a
  command, by matching words against the model. All three are pure and unit tested.
- `twin.ts`: the merged copy and its shaders. `stage.ts`: sun, sky, ground,
  shadows and post-processing. `index.ts`: the `Studio` class that joins them.
- `walk.ts`: eye-height movement with collisions, against a search tree built in
  `bvh.worker.ts`.
- `film.ts`: a 38-second film as a function of time, drawn at 1920x1080 and
  encoded frame by frame with `mediabunny`.
- `src/ui/studio.ts`, `ask.ts`, `commands.ts`, `tour.ts`: the panels and bars.

New dependencies: `three-mesh-bvh` (MIT) and `mediabunny` (MPL-2.0, no
dependencies of its own). Both are bundled.

## 5. Known limits

- Room lighting at night is an estimate of what is indoors, not a lighting study.
- The build order is inferred and labelled as an estimate in the panel.
- Sun position needs the file's site location. Without one, the user picks a city.
- Films need a browser with a video encoder. Others play the film without saving.
- Ask understands a fixed set of requests. It says so when nothing matches.
