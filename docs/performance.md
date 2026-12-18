# Performance

How the app stays responsive on long transcripts, and how to check that it still does. The largest bundled example is the multi-agent AI session, about 100,000 words.

## What keeps it fast

| Area                  | What the app does                                                                                                                                                                                           | Where                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Idle canvas           | Repaints only when something it shows has changed: a store update, the mouse moving over the canvas, a resize, a theme change, a font finishing loading, or playback. Otherwise each frame returns at once. | `src/lib/p5/igsSketch.ts`                                                                  |
| Hover state           | Compares hover results by content, so an unchanged hover does not count as a change.                                                                                                                        | `src/lib/draw/draw.ts`                                                                     |
| Font height           | Measured once per font and scaled by text size. p5 measures height through a hidden page element, which is slow when asked per word.                                                                        | `textHeights` in `src/lib/draw/draw-utils.ts`                                              |
| Word Rain             | Counts, filters and places words only when the words or a setting change.                                                                                                                                   | `src/lib/draw/word-rain.ts`                                                                |
| Heatmap, Word Journey | Bins and word occurrences are kept between frames.                                                                                                                                                          | `memo` in `src/lib/draw/viz-cache-registry.ts`, `derive` in `src/lib/core/dynamic-data.ts` |
| Speaker Garden        | Flowers are painted once into an offscreen picture and reused while the mouse moves.                                                                                                                        | `src/lib/draw/speaker-garden.ts`                                                           |
| Transcript editor     | Rows are built only while the editor is shown, and rows off screen are skipped by the browser. The editor itself stays mounted, so undo keeps working from the charts.                                      | `src/routes/+page.svelte`, `.turn-slot` in `TranscriptEditor.svelte`                       |
| Contribution Cloud    | Draws to an offscreen buffer and stops laying out once the buffer is full.                                                                                                                                  | `src/lib/draw/contribution-cloud.ts`                                                       |
| Speech-to-text        | The library loads when auto-transcription starts, not on page load.                                                                                                                                         | `src/lib/components/TranscriptionModal.svelte`                                             |
| Autosave              | Words are stored by turn, so a 100,000 word session fits in browser storage.                                                                                                                                | `src/lib/core/persistence.ts`                                                              |
| Claude Code logs      | A 38 MB session converts in about 60 ms.                                                                                                                                                                    | `src/lib/core/ai-session`                                                                  |

## Rules for new drawing code

- A view's class is rebuilt every frame. Anything that loops over all words belongs behind `memo` or `derive`, keyed on every input it reads.
- Do not call `textAscent` or `textDescent` per item. Use `textHeights`.
- Anything outside the stores that changes the picture must call `requestDraw` in `igsSketch.ts`, or the canvas will show a stale frame.
- `resetVizCaches` clears every cache when a transcript loads. Register new module-level caches with `registerVizCacheReset`.

## Measured results

Headless Chrome on one laptop, December 2026. Use them to compare before and after, not as absolute speeds.

|                                                  | Before                                  | After                 |
| ------------------------------------------------ | --------------------------------------- | --------------------- |
| Contribution Cloud, opening the 90 minute debate | about 10 s frozen                       | 0.2 s                 |
| Word Rain, 100,000 words                         | 17 frames a second, one core fully busy | 60 frames a second    |
| Idle page, 100,000 words                         | 8 to 37% of one core, by view           | 1 to 2%               |
| Hovering in Word Journey, 100,000 words          | 53% of one core                         | 19%                   |
| Hovering in Heatmap, 100,000 words               | 29% of one core                         | 15%                   |
| Main page script, compressed                     | 354 KB                                  | 149 KB                |
| Hovering in Speaker Garden, 25 speakers          | 35% of one core                         | 9%                    |
| Importing a 2,600 turn Claude Code log           | 0.9 s frozen, 75,000 page elements      | 0.2 s, 3,000 elements |
| Loading the 100,000 word example                 | 275 ms                                  | about 100 ms          |

Every view holds 60 frames a second on all three test transcripts. Loading examples twelve times in a row does not grow memory or load time.

## On a slow device

With the processor slowed six times in Chrome, to stand in for a school Chromebook, every view still holds 60 frames a second once drawn, including hovering in Speaker Garden (25 before). One-off waits on the largest data: opening Contribution Cloud takes about 1 s, Word Rain 0.5 s, loading the 100,000 word example 0.4 s, and importing a 420,000 word log 1.4 s.

## Not yet done

- The one-off waits above run on the main thread. Cutting them further means moving counting and layout to a worker.
- p5 is about 260 KB compressed and loads on first visit.
- The slow-device numbers are simulated. Nothing has been measured on a real Chromebook.
