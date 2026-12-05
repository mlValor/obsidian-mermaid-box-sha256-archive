# Mermaid Box

An interactive Mermaid canvas and source workspace for Obsidian, powered by the
bundled official Mermaid renderer.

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
- Diagram colors can follow Obsidian light/dark theme variables or use Mermaid's official defaults.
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
  enlarged view starts with pan/zoom interaction enabled and keeps structural
  editing off until the title-bar pencil button is activated.
- Visual Mode editing is built around the standard fenced Mermaid source. A title
  toolbar, selectable SVG entities, a right-side Inspector, four connection
  anchors, create menus, undo/redo, a synchronized source drawer, and the native
  save transaction work together without writing coordinates or editor state
  back to the note.
- The 0.3 editor covers classic flowchart nodes, solid/dotted/thick edges, all
  Mermaid-supported endpoint markers, labels, one-level groups, and safe
  read-only degradation for protected or unsupported syntax.
- Every change is re-parsed against the local whitelist, rendered by the bundled
  official Mermaid renderer, checked for source revision conflicts, and written
  through one editor transaction or atomic vault update.
- Reading view and Live Preview share one compact docked toolbar. Live Preview
  removes the native embedded-block edit action and reserves `</>` for Mermaid source.
- Viewer actions use compact inline icons for expand, fit-width, and pan/zoom;
  `-`, the live percentage, and `+` form one right-aligned zoom control.
- The `</>` action opens the Mermaid source at its original Live Preview
  location without forcing the block to scroll toward its bottom.
- Canvas target filtering is bounded to the viewer itself, so CodeMirror's outer
  `contenteditable` ancestor cannot block pointer dragging or wheel zoom.
- Canvas hovering, dragging, and wheel zoom keep the ordinary arrow cursor;
  Mermaid links retain their pointer cursor.

## Requirements

- Obsidian desktop 1.8.7 or newer
- Node.js LTS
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
all classic node-shape, edge-preset, group, and protected-syntax fixtures, and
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
edge, group, and protected-syntax fixtures, LF/CRLF/trailing-whitespace source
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
- `Enable Visual Mode diagram editing`: shows the title-bar editor in Visual Mode.
  Turning it off keeps the enlarged read-only viewer available.
- `Language`: follows Obsidian by default, with English and Chinese overrides.
- `Show startup notice`: shows the active Mermaid version when the plugin loads.

## Project structure

```text
manifest.json            Obsidian plugin metadata
main.ts                  Plugin entry point, settings UI, and lifecycle assembly
i18n.ts                  Compatibility barrel for the migrated i18n module
mermaid-runtime.ts       Official Mermaid rendering plus Obsidian CSS sampling
src/core/                Pure i18n, settings, renderer, source-edit models, flowchart parser, session, operations, validation, and save coordination
src/ui/                  Pure DOM SVG mapping, DiagramViewer, viewport controls, Visual Mode editor, and exports
src/adapters/obsidian/   Reading/live views, shared surface, host actions, block transactions, save service, and language adapters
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
