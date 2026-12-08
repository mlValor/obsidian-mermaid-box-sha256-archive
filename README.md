# Mermaid Box

An interactive Mermaid canvas and source workspace for Obsidian, powered by the
bundled official Mermaid renderer.

Release history and maintainer instructions are documented in
[RELEASING.md](RELEASING.md). Product milestones use `x.y`; the matching
Obsidian manifest and release tag use the platform-required `x.y.0`.

## How it works

Mermaid Box bundles the official `mermaid` npm package and renders standard
`mermaid` code blocks through two host integrations:

- Reading view: a Markdown post-processor with sort order `-100` replaces the
  built-in Mermaid output before Obsidian's own post-processor runs.
- Live preview: a CodeMirror editor extension detects Mermaid widgets, reads
  the fenced source from the editor state, and presents the shared interactive
  surface while preserving the native source-edit path.

Obsidian 1.15 renders Mermaid through an internal `pele` closure. Replacing
`window.pele` alone does not intercept those two code paths, which is why the
plugin uses the integrations above instead.

- Standard `mermaid` code blocks use the bundled official Mermaid version.
- No custom code block language is required.
- The global renderer switch redraws open notes immediately.
- Turning the switch off restores Obsidian's built-in renderer.
- Mermaid graph-like diagrams use Mermaid 12.4's ELK default layout.
- Reading view and live preview expose Mermaid source editing from the same
  viewer toolbar; live preview hides Obsidian's duplicate embedded-block action.
- Diagram colors can follow Obsidian light/dark theme variables, use Mermaid's
  automatic official defaults, or force any built-in Mermaid theme exposed by
  version 12.4.
- The plugin UI supports English, Chinese, or following Obsidian's language.
- Interactive diagram surfaces mirror Mermaid's default `width: 100%;
  max-width: intrinsic width` sizing: wide diagrams shrink to the editor width,
  narrow diagrams stay at native size, and height follows the rendered aspect
  ratio. An explicit per-viewer interaction switch enables plain wheel/pinch
  zoom and left-button pan; it is off by default so wheel input continues to
  scroll the surrounding note. Fit-width, actual-size, copy-source, SVG export,
  and PNG 1x-5x export remain available. Keyboard zoom shortcuts remain
  available while the canvas has focus.
- Reading view and live preview use the same viewer implementation; live preview
  resolves the current editor through `editorInfoField` so split panes do not
  steal the wrong source file.
- `0.3.0` exposes Mermaid Box Visual Mode from Reading view and Live Preview. The
  enlarged view uses a fixed-height node-editor canvas with pan/zoom interaction
  enabled and starts with the dot-grid background visible. Compatible flowcharts
  enter structural editing automatically; other Mermaid diagrams remain in the
  normal enlarged viewer without an edit error.
- Visual Mode editing is built around the standard fenced Mermaid source. A
  fixed editor toolbar, left shape library, selectable SVG entities, a right-side
  Inspector, blank-canvas context menu, four connection anchors, and a
  synchronized read-only source drawer work together without writing
  coordinates or editor state back to the note. The toolbar has Undo/Redo
  buttons and supports `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, and `Ctrl/Cmd+Y`.
- Compatible flowcharts enter editing immediately; the Source button only opens
  or closes the bottom source drawer. The redundant toolbar Create button is
  removed, leaving the shape library and blank-canvas context menu as the
  creation entry points.
- Compatible flowcharts stay in editing mode until the enlarged panel is closed.
  Save writes the current working source and keeps the editor open; closing the
  panel without saving discards the working session. There is no separate
  Cancel/Continue dialog. Button actions clear the current canvas selection so
  the Inspector always reflects an explicit current target. Delete/Backspace
  remove the selected entity, and the left library, right Inspector, and bottom
  source drawer are all resizable within bounded limits.
- Edge Inspector data uses the global parsed edge index, so duplicate edges and
  self-loops are selectable, styleable, and deletable. Self-loops can be created
  by dragging an anchor back to its source. Stroke and marker controls use
  compact symbol dropdowns instead of a flat row of buttons. Start and end
  markers are paired when a non-empty start marker is used because Mermaid 12.4
  preserves start markers only for same-type double-ended connectors. End-only
  arrows, circles, and crosses remain independent.
- Node membership handles appear on hover/selection for one-level groups. Drag a
  node onto a group to add it, drag it to blank canvas to remove it, or drag it
  directly between groups. A dashed node ghost and grabbing cursor make the
  active drag visible. Re-rendering after a structural edit and toggling the
  source drawer preserve the current scale, fit mode, and translation.
- Group backgrounds remain selectable without covering the Mermaid title.
  Hit testing follows node > edge > group priority through explicit layers, so
  nodes and cross-group edges stay selectable above the group background.
- The enlarged Modal title bar can be dragged without changing the diagram
  camera. Mermaid render errors expose a copy action for the complete error
  text.
- Viewer and Visual Editor toolbars share a local dot-grid background toggle.
  The grid is presentation-only: it is never written into Markdown and does not
  alter the camera state. The canvas context menu provides Copy (Mermaid source
  or a 2× PNG image), Download (PNG, SVG, MMD), Create, and Reset view. MMD is
  also available from the normal export menu and downloads the current source
  unchanged.
- The 0.3 editor covers the classic bracket node shapes plus all 53 public
  Mermaid 12.4 metadata shape short names, solid/dotted/thick edges, all
  Mermaid-supported endpoint markers, labels, chained edges, one-level groups,
  and safe read-only degradation for protected or unsupported syntax. Mermaid
  flowchart provides no additional visible marker vocabulary beyond no marker,
  arrow, circle, and cross; draw.io-only markers would require non-standard
  rendering and are intentionally not written into the Mermaid source. Its
  invisible `~~~` edge is layout-only and has no selectable visible SVG path.
  Mermaid YAML frontmatter such as `config.layout` is preserved. The graph Inspector can
  switch between Mermaid's default ELK layout and Dagre while writing the choice
  to diagram-level `config.layout`. Mermaid 12.4 defaults to ELK, and ELK ignores
  `flowchart.curve`, so the curve control is disabled with an explanation for
  both omitted layout and explicit ELK; selecting Dagre enables it. Curve editing
  can insert, update, or remove only `config.flowchart.curve` while leaving other
  frontmatter unchanged. Chinese option labels include the English config value
  in parentheses. Node,
  edge, and group fill/stroke/text colors and stroke widths are
  editable through standard `style`/`linkStyle` statements, including
  `linkStyle default` inheritance. Node and group IDs are editable; node ID
  rename updates declarations, references, edge endpoints, style targets, and
  parsed `class` references in one Undo step. `classDef` remains protected. The
  global Diagram colors setting is separate from source styling.
- Every change is re-parsed against the local whitelist, rendered by the bundled
  official Mermaid renderer, checked for source revision conflicts, and written
  through one editor transaction or atomic vault update.
- The interaction model was reviewed against Merlay and draw.io for selection,
  Inspector switching, shape-library placement, and connection-drag ergonomics.
  No third-party implementation is copied; Mermaid source patches remain the
  only persistence path.
- Reading view and Live Preview share one compact docked toolbar. Live Preview
  removes the native embedded-block edit action and reserves `</>` for Mermaid source.
- Viewer actions use compact inline icons for expand, fit-width, and pan/zoom;
  `-`, the live percentage, and `+` form one right-aligned zoom control.
- The `</>` action opens the Mermaid source at its original Live Preview
  location without forcing the block to scroll toward its bottom.
- Canvas target filtering is bounded to the viewer itself, so CodeMirror's outer
  `contenteditable` ancestor cannot block pointer dragging or wheel zoom.
- Holding either the left mouse button or the wheel button pans the interactive
  canvas; the wheel button's browser auto-scroll gesture is suppressed.
- Canvas hovering, dragging, and wheel zoom keep the ordinary arrow cursor;
  Mermaid links retain their pointer cursor.

## Requirements

- Obsidian desktop 1.8.7 or newer
- Node.js 22.12 or newer (CI and Release use Node 24 LTS)
- npm

## Install dependencies

```powershell
npm install
```

## Develop

```powershell
npm run dev
```

Keep the process running. Esbuild rebuilds `main.js` whenever `main.ts` changes.

Put the development build in a test vault:

```text
TestVault/.obsidian/plugins/mermaid-box/
```

Copy these files into that folder after each build:

- `main.js`
- `manifest.json`
- `styles.css`

Then enable the plugin in Obsidian:

```text
Settings -> Community plugins -> Turn off restricted mode -> Enable Mermaid Box
```

Open Obsidian developer tools with `Ctrl+Shift+I` to inspect errors.

## Browser harness

```powershell
npm run dev:harness
```

Open `http://127.0.0.1:4173/`. The harness renders with the bundled Mermaid 12.4
package, the shared core renderer configuration, the shared SVG parser, and the
shared `DiagramViewer` shell. It provides fixture selection, source editing,
light/dark and language switching, responsive container controls, left-button
panning from diagram elements after enabling canvas interaction,
plain-wheel pointer-anchored zooming that ignores middle-button drag,
  fit-width/reset controls,
keyboard zoom shortcuts, copy-source,
SVG export, PNG 1x-5x export with the current theme background,
SVG entity-mapping diagnostics, layout and observer diagnostics, lifecycle cycling,
  classic and all-shape fixtures, edge-preset, group, style, and protected-syntax fixtures, and
mock host actions.

Optional query parameters make headless checks repeatable:

```text
?fixture=comments&theme=dark&language=zh&colors=obsidian&width=760
?fixture=wide&width=320&lifecycle=20
```

`width` controls the rendered container from 320 to 1200 CSS pixels. `lifecycle`
mounts and destroys the viewer repeatedly after the initial render, then checks
that exactly one resize observer remains active. The harness is development-only;
it is not part of the production plugin bundle.

The dev bundle is written to ignored `dev-dist/` output and is not imported by
the production `main.ts` entry point.

## Build and test

```powershell
npm run build
npm run test:core
npm run test:mermaid
npm run test:visual-editor
```

`npm run test:core` checks settings normalization, bilingual dictionary parity,
language resolution, pure Mermaid renderer configuration, host contracts,
viewer Mermaid-default/fit-width/zoom calculations, interaction-switch input
routing, non-button tooltip regressions, source snapshot/edit range
invariants, flowchart whitelist parsing and compatibility classification, all
classic node shapes, edge markers and labels, one-level groups, protected class
statements, SVG entity mapping, visual-editor session and multi-selection
undo/redo behavior, source operations, large-diagram tiers, the DOM Visual Mode
workspace workflow, block location/replacement, transaction-save coordination,
export filename safety, SVG cleanup, and the foreignObject-to-text conversion
used for rasterization-safe PNG exports without loading Obsidian.

`npm run test:mermaid` parses every Mermaid block under `test-vault/` with the
bundled official Mermaid package. Notes marked
`<!-- mermaid-box-test: expected-invalid -->` are asserted to fail instead of
being treated as regressions. The suite also includes complex Flowchart, Grid
Layout, UML, chart, beta, and railroad templates.

`npm run test:visual-editor` validates the 0.2 viewing fixtures, the 0.3 shape,
all-shape, edge, group, style, and protected-syntax fixtures, LF/CRLF/trailing-whitespace source
variants, and generated 50/150/300-node performance sources. The manual
checklists in `test-vault/visual-editor-0.2-baseline-manual.md` and
`test-vault/visual-editor-0.3-manual.md` cover Obsidian behavior that cannot be
proved by the Node test runner.

`main.js` is generated by esbuild and is intentionally ignored by Git.
Attach it to a GitHub Release when publishing the plugin.

## Settings

- `Use bundled official Mermaid renderer globally`: enabled by default.
  Turning it off restores Obsidian's built-in Mermaid renderer.
- `Diagram colors`:
  - `Follow Obsidian` uses the current Obsidian light/dark palette.
  - `Official Mermaid default` uses Mermaid 12.4's official light/dark themes.
  - `Default`, `Dark`, `Forest`, `Neutral`, `Base`, `Neo`, `Neo Dark`, `Redux`,
    `Redux Dark`, `Redux Color`, and `Redux Dark Color` force the corresponding
    built-in Mermaid 12.4 theme.
- `Enable Visual Mode diagram editing`: automatically opens compatible flowcharts
  in the Visual Mode editor. Turning it off keeps the enlarged read-only viewer
  available for every diagram type.
- `Language`: follows Obsidian by default, with English and Chinese overrides.
- `Show startup notice`: shows the active Mermaid version when the plugin loads.

## Project structure

```text
manifest.json            Obsidian plugin metadata
main.ts                  Plugin entry point, settings UI, and lifecycle assembly
i18n.ts                  Compatibility barrel for the migrated i18n module
mermaid-runtime.ts       Compatibility barrel for the Obsidian Mermaid adapter
src/core/                Pure i18n, settings, renderer, source-edit models, flowchart parser, session, operations, validation, and save coordination
src/ui/                  Pure DOM Mermaid renderer, SVG mapping, DiagramViewer, viewport controls, Visual Mode editor, and exports
src/adapters/obsidian/   Obsidian CSS/theme runtime, Reading/live views, shared surface, host actions, block transactions, save service, and language adapters
src/adapters/browser/    Browser-side mock host for the dev harness
src/types/               Shared host, source-editor, visual-session, visual-operation, validation, and save contracts without Obsidian types
dev/                     Development-only browser harness
styles.css               Plugin styles
scripts/                 Mermaid, core config, harness, and visual baseline tooling
test-vault/              Mermaid and manual regression fixtures
esbuild.config.mjs       Build configuration
version-bump.mjs         Keeps manifest/version metadata in sync
versions.json            Minimum app version for each plugin release
```

## Release checklist

1. Update `minAppVersion` if needed.
2. Run `npm version minor`.
3. Run the full build and test suite.
4. Push the version commit and immutable version tag.
5. Create a GitHub Release with `main.js`, `manifest.json`, and `styles.css`.
6. Do not publish this Obsidian plugin to GitHub Packages.
