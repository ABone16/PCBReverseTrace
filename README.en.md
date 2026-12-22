# PCB ReverseTrace Next

[简体中文](README.md) · English

A local workbench for reconstructing and comparing PCB photos. Each board has its own session. No sample board, private images, fixed canvas, or former Git history ships with the project.

## Start on Windows

Run **Launch.cmd** with Python 3 installed, then open http://127.0.0.1:8770/. The server listens only on your machine and serves the application files. It has no upload endpoint. Node is only needed for tests. Don't open index.html as a file: browser data is scoped by address and profile, so keep using the same port and browser profile.

On first visit, the interface uses Chinese only if it is your browser’s primary language; otherwise it uses English. Click **English** or **简体中文** at the top to switch. Your manual choice is remembered. Changing the UI language doesn't rename your sessions or photos or move them to another storage area.

Use the top-left button to collapse the session sidebar and drag the divider at the right of the canvas to resize settings and layers; drag it all the way right to close or left to reopen. Your browser remembers both preferences. Use the eye button to toggle a layer’s visibility. The GitHub icon at the top right opens the source repository in a new tab.

## Workflow

1. **Start a session.** Use one session per board. Add JPG, PNG, or WebP photos and name the session. The sidebar shows recently used sessions first.
2. **Crop with the pen.** Click for a corner anchor or click and drag for Bézier handles. Click the first anchor again or press Enter to close the path. After previewing the mask, show the anchors to adjust them. Alt-click removes an anchor, Shift-drag pans the canvas, and the mouse wheel zooms. Undo and redo are available. PNG export keeps the original dimensions and makes the area outside the path transparent without changing the source photo. Crop shows visible layers in order, with the visible selected layer on top. Preview visibility and opacity do not affect the single-layer PNG export.
3. **Align layers.** Choose a global reference, then mark each layer independently. Give the same physical feature the same number on each layer. Press A for the landmark tool, click or press N to mark, use 1–9 or [ ] to select a number, and Delete to remove that number from the active layer. Apply alignment once the layer and reference share at least three non-collinear marks. **Auto-align** adds reliable matches and applies alignment in one undoable step, mirroring the photo if needed. Look for the green **Aligned** badge. Type a point number or step it up and down, and use **Alignment points** in the right sidebar to select or delete points on each layer. Free transform, pen, marquee and lasso work in Align without modifying the source. Verify unmarked features in Wipe comparison.
4. **Inspect.** Reorder layers by dragging. Overlay, wipe comparison between any two photos, and a 3D stack are available. Overlay and wipe let you move nonreference layers and mark vias; the 3D stack is for inspection and highlighting. Orbit freely to see the top, underside, or edge without changing magnification. Use the wheel to zoom. Dashed projections indicate corresponding visual positions, not verified electrical connections.
5. **Resume or export.** Sessions autosave original photos, pen paths, alignment, layer order, view settings, annotations, and the activity log. Use Save to commit immediately. Data lives in IndexedDB in this browser profile; clearing site data removes the local sessions. Export a project before moving to another browser or machine, then import it as a separate copy. An archive **contains the full original photos**, not just cropped previews. The undo stack isn't included.

In Crop, Align, Overlay or Wipe, select the ruler icon or press **U**. Drag a reference line and enter its known length as a number without a unit. Subsequent lines display lengths using that calibration. The scale and measurement lines are saved with the session; zoom, pan and layer switching do not change measured lengths. Align layers before comparing measurements between photos. Recalibrate by drawing a new reference line; existing measurements update. Clear measurements retains the calibration. Expand Measurements in the ruler palette to hide, show or delete individual lines. Undo/redo are supported. Esc exits the ruler; select it again to show the saved measurements. Perspective distortion can affect physical accuracy.

Use Brush **B**, Eraser **E** or Text **X**. The floating palette configures size and color. Drag to draw, click to type into an inline bubble (Enter confirms, Esc cancels), or drag an eraser to cut strokes and remove text. Annotations belong to the active photo in original-image coordinates and follow its translation, rotation, scaling and mirroring. Only the active visible layer shows annotations in Crop, Align, Overlay, Wipe and the read-only 3D view. Legacy project-wide annotations migrate to the active layer of the saved session. Undo/redo is supported; source images and cropped PNG exports remain unmodified.

## Agent automation (CLI / MCP)

1. Run **Setup_Agent.cmd** once using Python 3.11+. It creates the project-local .agent_venv, Agent_Workspace, and .codex/config.toml without changing user-level configuration. If a different project configuration exists, setup writes a separate fragment instead of overriding it.
2. Open the project in local Codex and start a new session. Project-level MCP configuration requires trusting this project. The server only runs over stdio; there is no network listener. If you move or copy the checkout, rerun setup and follow its guidance to update the local absolute paths.
3. For local Agent cropping, use an example from [AGENT_DEMO.md](AGENT_DEMO.md). MCP clients that expose prompts can call **pcb_demo** or **pcb_batch** with **locale=en**. Omitting locale keeps the original Simplified Chinese default. Tool names, parameters, and report keys don't change with the prompt language.
4. Put only selected copies in Agent_Workspace. MCP accepts relative paths inside that workspace, creates a new output directory, and returns filenames and diagnostics, not image bytes. It doesn't modify originals or use cloud recognition. Don't commit the workspace or .rtproject archives to Git.
5. Import the resulting review.rtproject to open a new workbench session. You can also pass an existing .rtproject as base_project to retain closed hand-drawn outlines, recorded alignments, the original reference coordinate system, and via annotations without modifying the original archive.

From the project root in PowerShell:

    .\ReverseTrace.cmd --workspace .\Agent_Workspace demo --output demo-input
    .\ReverseTrace.cmd --workspace .\Agent_Workspace process --images demo-input/reference.png demo-input/rotated.png demo-input/mirrored.png demo-input/blank.png --reference 0 --output demo-result
    .\ReverseTrace.cmd --workspace .\Agent_Workspace inspect --output demo-result

Exit **0** means a run with nothing flagged for review; **2** means artifacts were produced but review is needed; **1** is an execution error. On an error, retry with a new output directory. A completed run has report.json. Output may also include transparent cropped PNGs, PNGs aligned in reference coordinates, and the editable review.rtproject.

Automatic cropping finds an outer contour when it is clear. Alignment compares affine feature fits and can account for mirror transforms; it isn't a substitute for correcting strong perspective. The automatic holdout score uses algorithm-matched points excluded from fitting. It is not an independent physical measurement and does not establish that two photos show the same board. Use wipe comparison to check board edges, holes, and key pads. Findings marked review aren't accepted alignments.

The runtime uses the official MCP SDK if installed, or the project's tested local stdio implementation. You can optionally install the SDK with python -B setup_agent.py --with-mcp-sdk.

## Limits and tests

- The workbench accepts up to 64 photos, 32 MiB each, and 384 MiB of originals per session. Images and sessions are local-only, with no cross-device sync or automatic migration of older applications.
- Agent automation reads JPEG, PNG, WebP, BMP, and static GIF/AVIF supported by Pillow. It rejects animations, images over 8192 pixels on either side or 32 megapixels, and batches above its total output pixel limit.
- Run node --test geometry.test.cjs storage.test.cjs foreground.test.cjs ink.test.cjs for JavaScript unit tests and node browser.test.cjs for the Windows Edge test with temporary synthetic photos.
- Run .agent_venv\Scripts\python.exe -B -m unittest agent_vision_test agent_cli_test agent_mcp_test -v for the local automation tests.
- Geometry, archive/session storage, and UI live in geometry.js, storage.js, and app.js respectively. serve.py is the loopback static server. Before sharing source code, check tracked files for photos or archives.

## Manual editing shortcuts

- **V** Move Layer (left-click and drag), **P** Pen, **M** Rectangular Marquee, **L** Lasso. Press **Enter** to turn a selection into a non-destructive mask, or **Esc** to clear it. Click the first pen anchor or press **Enter** to close a pen path.
- **T** Free Transform: drag inside to move, drag any edge or corner handle to scale proportionally, or drag outside any side or corner to rotate. **Ctrl-click** to set a common pivot for rotation and scaling. Arrow keys nudge by 1 pixel; **Shift** plus an arrow nudges by 10 pixels. **Enter** applies; **Esc** cancels. You can also use the Free Transform icon on the left.
- **Ctrl+Z / Ctrl+Y** undo / redo. The floating History panel uses tool icons for its entries and supports dragging, collapsing and jumping to an edit. Undo states are scoped to the open session. Reorder photo layers by dragging them.

Completing a selection, closing a pen path, or applying a transform returns to the Move tool. Press Enter to turn a retained selection into a mask.

Unapplied transforms stay available in the current page when switching windows, layers, or views. They are only committed when you apply them.

Use Wipe compare in the Crop toolbar to compare the active layer on the left with a chosen layer on the right without leaving Crop. It defaults to the next visible layer, wrapping to the top if needed. Drag the divider. Turn it off to return to the all-layer preview. Autosave is silent.
