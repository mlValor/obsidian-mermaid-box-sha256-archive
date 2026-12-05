# Visual Editor 0.3 Manual Regression Matrix

Use a development build in the Obsidian test vault. Do not close Obsidian from an
automated test process while filling this matrix.

| ID | Area | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| C01 | Viewing regression | Open the 0.2 simple and tall fixtures in Reading view and Live Preview. | Existing 0.2 pan, zoom, fit, copy, and SVG/PNG export remain unchanged. | 待执行 |
| C02 | Edit entry | Open Visual Mode and activate the pencil button in the title. | The title toolbar appears below the title, the Inspector appears on the right, and the normal viewer toolbar is hidden only while editing. | 待执行 |
| C03 | Node selection | Select every node shape in `visual-editor-0.3-shapes.md`. | Each node gets a selection outline and its Inspector shows label, shape, and read-only ID. | 待执行 |
| C04 | Inline label | Double-click a node and an edge label. Type Chinese and English text, confirm with Enter, then repeat with Escape. | Enter applies one undoable edit; Escape makes no edit; IME composition is not interrupted. | 待执行 |
| C05 | Edge presets | Change stroke, start marker, and end marker in the edge Inspector. | Constructor combinations accepted by Mermaid render and can be undone/redone. | 待执行 |
| C06 | Anchors | Hover a node, drag each of the four anchors to another node, release once over blank space, and press Escape during a drag. | Dropping on a node creates one selected edge; blank release and Escape create no edit and do not pan the canvas. | 待执行 |
| C07 | Create menu | Create every node shape, an edge with a label, and an empty group. | New IDs are unique, Mermaid chooses layout, and each creation is one undo step. | 待执行 |
| C08 | Group membership | Create a group from two Shift-selected nodes, move a standalone node into it, and remove a member. | Member nodes keep their edges and the source reparses as full compatibility. | 待执行 |
| C09 | Multi-select | Shift-click nodes and edges, inspect the selection summary, batch-delete them, and undo. | The Inspector reports counts and impact; deletion is one undo step. | 待执行 |
| C10 | Source drawer | Open the source drawer, select entities, click selectable source lines, and copy the working source. | Highlighting and entity selection stay synchronized without storing a second source copy. | 待执行 |
| C11 | Save | Change a label, save, and close/reopen the note. | The fenced block is updated once, the modal returns to view mode, and the official renderer refreshes. | 待执行 |
| C12 | Unsaved close | Make a change, close the modal, and try Save, Discard, and Continue. | Save writes once; Discard leaves the note unchanged; Continue keeps the draft and modal open. | 待执行 |
| C13 | Conflict | Change the same block in another pane, then save from Visual Mode. | The editor shows Reload, Copy draft, and Continue; it never offers an implicit overwrite. | 待执行 |
| C14 | Protected syntax | Open `visual-editor-0.3-protected.md` and try edit mode. | `classDef/class` remain byte-identical after unrelated edits; protected structural syntax is read-only with a visible reason. | 待执行 |
| C15 | Theme and language | Switch Chinese/English and light/dark themes while editing. | Labels, controls, status text, and colors update without losing the working draft. | 待执行 |
| C16 | Narrow layout | Resize the window to about 320px and complete select, edit, and save using the keyboard. | Inspector becomes a bottom panel, save/cancel remain reachable, and focus stays in the modal. | 待执行 |
| C17 | Lifecycle | Close/edit/reopen 20 times, switch files, disable the global editor setting, and unload the plugin. | No duplicate overlays, observers, pointer listeners, pending validation, or stale modal remain. | 待执行 |
| C18 | Large diagram | Open the generated 50/150/300-node sources. | Selection stays responsive; from 150 nodes/250 edges anchors are disabled; above 300 nodes/500 edges structural editing is rejected safely. | 待执行 |
