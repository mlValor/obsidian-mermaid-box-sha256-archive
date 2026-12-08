# 2026-12-06 背景网点、右键复制/下载与 MMD 导出

## 实现

- `DiagramViewer` 新增 toolbar 网点按钮、共享网格状态、`resetView()` 和
  `onExportMmd`。Viewer 工具栏与外层导出菜单可直接操作这些能力。
- `VisualEditorWorkspace` 工具栏复用 Viewer 的网格状态；右键菜单增加
  Copy（源码、图片）、Download（PNG、SVG、MMD）、Create 和 Reset view。
- `HostActions` 新增 `copyImage(Blob)`；Obsidian 宿主使用
  `navigator.clipboard.write` + `ClipboardItem`，浏览器 mock 记录复制图片。
- `ObsidianDiagramSurface` 新增 2× PNG 图片复制和 MMD 源码下载。
- 网点只改变 viewport CSS 背景，不写入 Markdown，也不触碰 camera state。

## 官方主题核验

打包的 Mermaid 12.4 类型定义和运行时代码包含 `redux-color`、
`redux-dark-color`，并明确把它们作为画像调色板主题处理。因此它是 Mermaid
官方主题配置，不是 Mermaid Live Editor 独有功能。

## 验证

- `npm run build`：PASS
- `npm run test:core`：PASS
- `npm run test:mermaid`：PASS
- `npm run test:visual-editor`：PASS
- `git diff --check`：PASS（仅既有 CRLF 警告）

## 未验证

- 真实 Obsidian Electron 环境是否允许 `ClipboardItem` 写入 PNG，需要在测试库中
  右键“图表图片”确认；若宿主拒绝，会显示复制失败且不修改图表。
