<div align="center">
  <img src="web/assets/product-icon.svg" width="88" alt="ReverseTrace Next logo" />
  <h1>ReverseTrace Next</h1>
  <p><strong>See through the layers. Keep every original.</strong></p>
  <p>A local-first PCB photo reverse-engineering workbench.</p>
  <p><a href="#quick-start">Quick start</a> · <a href="#features">Features</a> · <a href="#optional-agent-automation">Agent automation</a> · <a href="docs/publishing.md">Host on GitHub Pages</a> · <a href="docs/README.zh-CN.md">简体中文</a></p>
  <p><code>Browser-based</code> · <code>Local-first</code> · <code>CLI + MCP</code> · <a href="LICENSE">MIT License</a></p>
</div>

<p align="center"><a href="https://abone16.github.io/PCBReverseTrace/"><img src="docs/images/online-preview.webp" width="100%" alt="Launch ReverseTrace Next online - Try it now" /></a></p>

![ReverseTrace Next — an interactive exploded PCB layer stack](docs/images/hero.webp)

ReverseTrace Next turns photographs of a circuit board into a workspace where you can outline, align, compare and annotate its layers. Work on the board instead of juggling images in a general-purpose editor. Every project keeps its original photographs and editable geometry together.

## Features

| | |
| :--- | :--- |
| **01 · Non-destructive crop** | Trace a board with Bézier curves, rectangle or lasso selections. Refine the mask without damaging the source photo. |
| **02 · Layer registration** | Assign matching numbered landmarks independently on each layer. Align, mirror and refine with visual verification. |
| **03 · Side-by-side inspection** | Drag a wipe divider between any two layers, with independent opacity controls. |
| **04 · Interactive 3D stack** | Orbit the layer stack freely, adjust spacing and highlight via locations through the board. |
| **05 · Measurement & markup** | Calibrate a unitless ruler, measure distances, draw strokes and add text attached to a photo layer. |
| **06 · Portable projects** | Autosave sessions in the browser, revisit edit history and export an editable `.rtproject` archive. |

![Actual workbench views: crop, align, wipe and 3D stack](docs/images/workflow.webp)

*The screenshots show the real application using a synthetic demonstration board. Visual alignment and via projections are not verified electrical connections.*

## Quick start

**Hosted version:** [Launch ReverseTrace Next online](https://abone16.github.io/PCBReverseTrace/). The workbench runs entirely in a browser. No local Python, Node.js, server deployment or account is needed when using a static hosted copy. See [publishing on GitHub Pages](docs/publishing.md).

**Local version:** on Windows, install Python 3 and double-click **Launch.cmd**. Or run from the repository root:

```powershell
python -B serve.py
```

Open [http://127.0.0.1:8770/](http://127.0.0.1:8770/). The local server only serves application files on loopback and has no upload endpoint. Node.js is only needed for tests.

Choose **English** or **简体中文** in the top bar. The workbench remembers your selection.

### A complete workflow

1. **Import** photos of one board and create a new session.
2. **Outline** each board using the pen or selection tools; preview the transparent mask.
3. **Register** layers to a reference using at least three shared, non-collinear landmarks. Check other physical features in Wipe view before accepting the fit.
4. **Inspect** layer overlap, order and spacing. Mark vias and compare the same region across photos.
5. **Measure and annotate** important traces or components, then save or export the project.

### A closer look: measurement and annotation

![Calibrated ruler, measurement management and layer-local annotation in the workbench](docs/images/annotation.webp)

The retractable annotation palette offers quick-select color swatches, a custom color picker, freehand and click-to-route drawing, named same-layer trace networks, and a collapsible operation history with undo, redo and state selection.

The pencil opens Line mode by default. Click successive vertices to create network-aware traces, or switch to Brush for independent freehand annotations without network assignment, snapping or merging. In Line mode, Tab toggles network settings; Esc exits and prompts for a name if new traces remain unassigned (Esc again keeps them). Named traces display network IDs directly along the route, with font size proportional to the actual rendered trace width at every zoom and projection. Move is the default tool: click for the physically connected same-name network component in the current layer, double-click for an individual segment, drag to reposition the selection, Delete to remove it, or Esc to deselect. Select a trace and open Properties (or press Enter) to edit its width, color and network; double-click first to edit only one segment. Connected-net conflicts are rejected. Via markers can be renamed individually in the via manager. Moves, property changes, renames and deletions are undoable. Create or select a network, pick a connected trace and assign the group. Unassigned touching routes inherit a named net; connections between different named nets are blocked. Rename or remove network labels without deleting geometry. This is manual same-layer annotation, not verified electrical connectivity or automatic via mapping.

Draw a reference segment and enter its known length without a unit. Later measurements use the same calibration. Review, hide or delete measurements in the ruler palette. Layer opacity applies to the photo and its annotations, including in Alignment view. Annotations follow the active photo's translation, rotation, scaling and mirroring, and render with their owning visible photo, in layer order. The pinned transparent Global drawing layer is shared across photos and views, with independent visibility, opacity, networks and undo/redo. Perspective distortion can reduce measurement accuracy.

## Optional agent automation

The graphical workbench is independent of the agent tooling. For local automation, run **Setup_Agent.cmd** with Python 3.11+ to create an isolated project environment, an Agent_Workspace and project-level MCP configuration.

Run the synthetic demonstration:

```powershell
.\ReverseTrace.cmd --workspace .\Agent_Workspace demo --output demo-input
.\ReverseTrace.cmd --workspace .\Agent_Workspace process --reference 0 --output demo-result --images demo-input/reference.png demo-input/rotated.png demo-input/mirrored.png demo-input/blank.png
.\ReverseTrace.cmd --workspace .\Agent_Workspace inspect --output demo-result
```

Import the generated `review.rtproject` into the workbench. The agent reports uncertain crops and alignments for review; the blank negative control is deliberately included. Exit 0 indicates no review flags, 2 indicates output with review flags, and 1 indicates an error.

Local MCP runs through stdio, not a network listener. Its tools operate on selected workspace-relative files and can generate reviewable projects. Setup avoids changing user-level configuration. See [agent examples and prompts](docs/agent-demo.md) for independent check points, existing-project workflows and MCP usage.

The automatic contour and registration routines are not electrical verification or a substitute for manual review. AI integrations for the hosted browser itself are not required for, or included in, this local automation.

## Keyboard controls

| Tool | Shortcut | Tool | Shortcut |
| :--- | :--- | :--- | :--- |
| Move | `M` | Free transform | `T` |
| Pen | `P` | Rectangle | `R` |
| Lasso | `L` | Alignment points | `A` / `N` |
| Via | `V` | Ruler | `U` |
| Brush | `B` | Eraser | `E` |
| Text | `X` | Undo / redo | `Ctrl+Z` / `Ctrl+Y` |

Use the wheel to zoom, Shift-drag to pan, and Enter / Esc to apply or cancel an edit. In Free Transform, Ctrl-click sets the pivot; arrow keys move by 1 pixel, Shift+arrow by 10 pixels.

## Data stays with you

- All browser sessions are local to the current browser profile and site origin. No automatic cross-device synchronization.
- Export a project before changing browser, origin or computer. Archives contain the **full original photographs**, not just cropped previews. The undo stack is not included.
- A session supports up to 64 photos, 32 MiB each, and 384 MiB of originals. The agent has separate, stricter image limits; see the agent guide.
- The public repository contains only code, documentation, and synthetic demonstration images. Do not commit private photographs, projects or local agent workspaces.

## Project structure

```text
ReverseTrace_Next/
├── index.html          Browser entry point
├── agent-guide.html    Built-in agent guide
├── web/
│   ├── assets/         Product icon
│   ├── js/             UI, geometry, ink, storage, localization
│   └── styles/         Workbench stylesheet
├── agent/              CLI, MCP, local vision, environment setup
├── tests/
│   ├── web/            JS unit and Edge integration tests
│   └── agent/          Python automation tests
├── docs/
│   ├── images/         Synthetic workbench screenshots
│   ├── README.zh-CN.md Chinese documentation
│   ├── agent-demo.md   CLI/MCP recipes
│   └── publishing.md   Static hosting
├── serve.py            Loopback static server
├── Launch.cmd          Windows launcher
├── ReverseTrace.cmd    Local CLI launcher
└── Setup_Agent.cmd     Local agent setup
```

### Development and testing

Run from the project root (Node.js 22+ for web tests):

```powershell
node --test tests/web/geometry.test.cjs tests/web/storage.test.cjs tests/web/ink.test.cjs tests/web/i18n.test.cjs
node tests/web/browser.test.cjs
.\.agent_venv\Scripts\python.exe -B -m unittest discover -s tests/agent -p "*_test.py" -v
```

The Windows browser integration test uses Edge and temporary synthetic boards. The Python agent suite checks the CLI and stdio transport; the optional official MCP SDK test requires the SDK.

## License

[MIT](LICENSE) © 2026 ABone
