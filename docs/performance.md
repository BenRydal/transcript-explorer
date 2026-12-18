# Performance

How the app stays responsive on long transcripts, and how to check that it still does. The largest bundled example is the multi-agent AI session, about 100,000 words.

## What keeps it fast

| Area                          | What the app does                                                                                                                                                                                           | Where                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Idle canvas                   | Repaints only when something it shows has changed: a store update, the mouse moving over the canvas, a resize, a theme change, a font finishing loading, or playback. Otherwise each frame returns at once. | `src/lib/p5/igsSketch.ts`                                                                  |
| Hover state                   | Compares hover results by content, so an unchanged hover does not count as a change.                                                                                                                        | `src/lib/draw/draw.ts`                                                                     |
| Font height                   | Measured once per font and scaled by text size. p5 measures height through a hidden page element, which is slow when asked per word.                                                                        | `textHeights` in `src/lib/draw/draw-utils.ts`                                              |
| Word Rain                     | Counts, filters and places words only when the words or a setting change.                                                                                                                                   | `src/lib/draw/word-rain.ts`                                                                |
| Heatmap, Word Journey, Garden | Bins, word occurrences and turn counts are kept between frames.                                                                                                                                             | `memo` in `src/lib/draw/viz-cache-registry.ts`, `derive` in `src/lib/core/dynamic-data.ts` |
| Contribution Cloud            | Draws to an offscreen buffer and stops laying out once the buffer is full.                                                                                                                                  | `src/lib/draw/contribution-cloud.ts`                                                       |
| Speech-to-text                | The library loads when auto-transcription starts, not on page load.                                                                                                                                         | `src/lib/components/TranscriptionModal.svelte`                                             |
| Autosave                      | Words are stored by turn, so a 100,000 word session fits in browser storage.                                                                                                                                | `src/lib/core/persistence.ts`                                                              |
| Claude Code logs              | A 38 MB session converts in about 60 ms.                                                                                                                                                                    | `src/lib/core/ai-session`                                                                  |

## Rules for new drawing code

- A view's class is rebuilt every frame. Anything that loops over all words belongs behind `memo` or `derive`, keyed on every input it reads.
- Do not call `textAscent` or `textDescent` per item. Use `textHeights`.
- Anything outside the stores that changes the picture must call `requestDraw` in `igsSketch.ts`, or the canvas will show a stale frame.
- `resetVizCaches` clears every cache when a transcript loads. Register new module-level caches with `registerVizCacheReset`.

## Measured results

Headless Chrome on one laptop, December 2026. Use them to compare before and after, not as absolute speeds.

|                                                  | Before                                  | After              |
| ------------------------------------------------ | --------------------------------------- | ------------------ |
| Contribution Cloud, opening the 90 minute debate | about 10 s frozen                       | 0.2 s              |
| Word Rain, 100,000 words                         | 17 frames a second, one core fully busy | 60 frames a second |
| Idle page, 100,000 words                         | 8 to 37% of one core, by view           | 1 to 2%            |
| Hovering in Word Journey, 100,000 words          | 53% of one core                         | 19%                |
| Hovering in Heatmap, 100,000 words               | 29% of one core                         | 15%                |
| Main page script, compressed                     | 354 KB                                  | 149 KB             |

Every view holds 60 frames a second on all three test transcripts. Loading examples twelve times in a row does not grow memory or load time.

## Not yet done

- Speaker Garden uses about a third of one core while hovering on a session with 25 speakers. The cost is drawing the flowers themselves.
- p5 is about 260 KB compressed and loads on first visit.
- Nothing here has been measured on a slow device such as a school Chromebook.
