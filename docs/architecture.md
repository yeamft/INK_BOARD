# InkFlow architecture (Phases 1 to 3)

## Layers

```
React UI (features/, components/)  →  EditorSession  →  Engine (engine/)
         ↑ editor-store mirror          ↓
         preferences-store          Autosave → BoardRepository ─┐
Dashboard (features/dashboard)  →  TanStack Query → WorkspaceRepository ─┴→ IndexedDB ⇄ SyncEngine ⇄ API → PostgreSQL, picture storage
```

- `src/engine` has no React or store imports. It owns the scene, camera, history, tools, input and rendering, and reports through typed events.
- `src/features/editor/session.ts` is the only place that connects the engine to storage and stores.
- React never renders on pointer movement. The selection toolbar and text editor follow the camera by writing styles directly.

## Decisions

**Custom Canvas 2D renderer instead of Fabric.js.** Fabric's mutable object model works against cheap history, per-element persistence and dirty-rectangle rendering.

**Immutable elements.** An edit replaces an element object. Undo entries hold references to old and new versions, and render caches key on identity.

**Commands.** Every change goes through `Engine.begin/commit` (or `run`), which diffs touched elements into one `EditCommand`. A drag, eraser swipe or text edit is one undo step. Rapid nudges and slider moves merge.

**Tools are state machines** with `down`, `move`, `up` and `cancel`. `cancel` restores the earlier state, so Escape and a second finger landing are always safe.

**Ink.** `InkInput` resamples the pointer at a fixed on-screen distance and then stabilises it, so the feel does not depend on the device's event rate or the zoom. Results, including velocity-simulated pressure, are stored in the stroke. Later edits such as partial erasing therefore never change its shape. perfect-freehand builds the outline; calligraphy uses a separate broad-nib sweep.

**Rendering.** Three canvases: content, stroke in progress, selection chrome.
- Edits repaint only their dirty rectangles, found through a hierarchical hash grid.
- Pans shift existing pixels and paint the exposed strips.
- If a full redraw is slow, zooming shows a scaled snapshot and sharpens about 110 ms after it stops.
- Thin strokes and tiny text switch to cheaper drawing.

**Persistence.** One IndexedDB record per element, saved 400 ms after a change (at most 2 s during continuous drawing). If the page closes earlier, pending changes go to a localStorage journal that is replayed on the next load.

**Colours.** `auto` ink is dark on a light canvas and light on a dark one, so boards work in both themes.

**Editor and dashboard write different fields.** The editor saves name, background, camera and elements; the dashboard saves favorite, folder and trash state. Each write merges, so neither overwrites the other. Panning does not count as an edit.

**Previews** are drawn from saved content by the dashboard whenever the stored preview does not match the board's `updatedAt`. There is no second path to keep in step, and closing a tab abruptly cannot leave a preview outdated.

**Frames own what lies inside them.** Membership is geometric (the centre of an element is inside), not stored, so there are no parent links to repair or merge. Moving, copying or deleting a frame includes its contents. Frames do not rotate.

**A PDF page is a frame with a locked picture.** Ink on top is ordinary ink that moves and exports with its page. Adaptive ink drawn on fixed paper is stored in a fixed readable colour, so it does not vanish in the dark theme.

**Images are content-addressed.** The same picture is stored once. Files embed their pictures, and ids are recomputed on import, so a file cannot replace an existing picture. Deleting a board forever removes pictures no other board uses.

**File formats.** `.inkflow` is the JSON document compressed with gzip. PDF pages are written as JPEG images by a small built-in writer rather than a PDF library.

**Schema version 2** adds `locked` and `hidden` to all elements and `flipY` to shapes. Stored elements are upgraded when read, files through `MIGRATIONS`.

**Templates** are functions that return ordinary elements; their previews draw those same elements.

**Tab** toggles focus mode only while the canvas has focus. Shift+Tab moves from the canvas into the toolbars, which keep normal Tab navigation.

## Cloud

**Local-first.** The editor and dashboard only ever talk to IndexedDB. `SyncEngine` (`src/services/cloud`) copies changes to and from the server, so a slow or missing connection never delays drawing. Each account has its own local database; signing out uploads what is left and deletes it.

**Sync works per element.** Every board has a revision that goes up with each accepted change. A device sends what it changed plus the last revision it knows, and gets back what others changed since. If two people change the same element, the last upload wins; different elements always merge. Deleted elements leave a marker so other devices learn about it. Local changes wait in an outbox. Each entry has a stamp, so an edit made during its own upload stays queued. A run can stop anywhere and be repeated.

**News arrives by asking** every 10 seconds while a board is open and every minute otherwise, and about a second after a local change. One tab per account syncs, and tabs tell each other what changed. Arriving elements never enter the undo history and wait while a gesture or text edit is under way.

**Lost access keeps unsent work.** If a board was deleted or access withdrawn while changes were waiting, they are saved as your own board named "… (recovered)".

**Permissions** are checked in one function, `requireRole` in `server/boards/access.ts`. People without access get "not found", so they cannot learn which boards exist.

| | Viewer | Editor | Admin | Owner |
| --- | --- | --- | --- | --- |
| View, export, favorite | yes | yes | yes | yes |
| Edit, version history | | yes | yes | yes |
| Add and remove editors and viewers | | | yes | yes |
| Appoint admins, trash, delete forever | | | | yes |

A Commenter role exists in the data model and behaves like Viewer. It is not offered until comments exist.

**Accounts.** Passwords are hashed with scrypt. Sessions last 30 days from last use. The browser holds a random token in an HttpOnly cookie and the database only its hash. Writes from other origins are refused. Sign-in is limited to 10 attempts per address and minute, and answers identically for unknown addresses and wrong passwords.

**Pictures** are named by a hash of their content. The server recomputes the hash, accepts only PNG, JPEG, GIF and WebP by content, and serves a picture only through a board that uses it.

**Version history** stores compressed snapshots. Automatic ones hold the state *before* work resumed after ten minutes, and before a deletion of more than half the board. The newest 100 automatic ones are kept, named ones for good. Restoring first saves the current state, then counts as an ordinary change that syncs everywhere.

**Element data is `json`, not `jsonb`,** because `jsonb` rejects some characters people can type or paste.

**Redis and BullMQ are not used.** Nothing in this phase needs a queue or a second server process. Rate limits are kept in memory, per process.

## Handwriting to text

`DrawTool` reports finished pen strokes through the `drawn` event. `HandwritingConverter` (`src/features/handwriting`) collects them, splits them into notes by distance and starts reading 0.1 seconds after each stroke. Once the pen has rested for 0.4 seconds the text replaces the ink in one undo step. The reader is loaded when the board opens, and lines that did not change are not read again.

**Notes keep growing.** The ink behind recent text is remembered, so writing that goes on next to it is read together with it and replaces that text. This keeps words, lists and headings whole despite the short pause. Text that was edited, moved or undone is left alone.

**Reading happens on the device.** A small TrOCR model runs in a worker: the encoder on the graphics chip through WebGPU if there is one, the rest with WebAssembly. A line takes about 0.25 s, or 1 to 2 s without a graphics chip. On 24 lines of the IAM test set plus six drawn ones, an 8-bit encoder got 52 of 245 words wrong, this one 43, and the five times slower base model also 43 (its 8-bit version was unusable). It and its runtime are served by the app itself, so no ink leaves the device. `npm run handwriting-model` puts the model into `public/models`, which is not in the repository; without it the setting turns itself off with an explanation.

**Lines are redrawn for reading** with a pen 5 % as wide as the line is high, because the real pen is far too thick for small writing. They lean to the right, and unclear ones are read again leaning to the left; the more confident reading wins. On 62 lines of the IAM test set that were not used for tuning, reduced to thin strokes, this got 65 of 480 words wrong, against 82 with a normal pen width and 141 with small writing.

**The model only reads single lines of words**, so `structure.ts` works out the rest from the strokes: lines, underlines, bullets, boxes and wrapped paragraphs.

Ink is left alone if any line reads with low confidence, which is how drawings are told apart, or if the ink was changed or undone meanwhile. Results wait while the pen moves or a text box is open. Highlighter, pasted and older ink never convert.

## Benchmark

10,000 mixed objects, 1920×1080, headless Chrome on a 12-thread Linux machine. CPU time per frame, median:

| Scenario | CPU | Frame interval |
| --- | --- | --- |
| Pan, zoom or drag one object, all 10,000 visible | 0.2 ms | 16.7 ms |
| Pan at 100% | 0.3 ms | 16.7 ms |
| Full redraw, all visible | 24 ms | 33 ms |
| Drag all 10,000 at once | 20 ms | 50 ms |
| Hit test | 0.004 ms | |

## Limitations

- Dragging thousands of selected objects at once falls below 60 FPS.
- Zooming a very dense board is briefly soft until it settles.
- Text has one style per element. Rich text, lists and links are not implemented.
- Handwriting is read in English only. Joined-up lists, boxes drawn in several strokes and strongly slanted lines can be misread. List markers in the result are characters.
- Undo history does not survive a refresh.
- Sync is not real-time. Others' changes take up to about 10 seconds, and simultaneous edits to the same element, including text, do not merge.
- Without an email service, addresses are not verified and a forgotten password cannot be reset. Sharing works only with people who already have an account.
- S3 storage is tested against a small stand-in, not a real provider.
- There are no storage quotas per account.
- Sign-out while offline is refused, because the session could not be ended. Someone with access to the computer can read boards of a signed-in account.
- Undo restores an element as it was before your own edit, even if someone changed it since.
- Browsers may evict site data under storage pressure. Settings can request protection; `.inkflow` files are the backup.
- Imported PDF pages are pictures at 2.5 times their size, at most 100 pages. Their text cannot be selected or searched. Exported PDFs are also pictures.
- SVG files refer to fonts by name and do not embed them.
- Pictures removed from a board stay in storage until that board is deleted forever, because undo may need them.
- The trash is not emptied automatically.
- Lines do not stay attached to shapes; smart connectors are not implemented.
- Stylus pressure, touch and pinch are tested with simulated input. Tilt, palm rejection and the pen's eraser button are implemented but untested on hardware. Safari and Firefox are untested.
- No worker or OffscreenCanvas rendering yet; measurements did not justify it.

## Not built yet

The specification lists rich text, a minimap, shape recognition, smart connectors, teams and a landing page without assigning them to a phase. None is implemented or shown. Comments, invite links and live cursors belong to Phase 4.

## Where later phases attach

| Phase | Extension point |
| --- | --- |
| 4: collaboration | `Scene.apply` is the single write path and `scene.events` the single change feed: bind both to a Yjs map keyed by element id. `Engine.applyRemote` already keeps others' work out of undo. Check access to a live connection with `requireRole`; `SyncEngine` can remain the offline path. |
| 5: AI | Validate model output with the element schema and apply it inside `Engine.run`, which makes it previewable and undoable. |
