# 背景网点、右键复制/下载与 MMD 导出

## 用户需求

1. 在 Viewer/Visual Editor 工具栏增加背景网点开关。
2. 右键菜单增加复制源码、复制图片、下载 PNG/SVG/MMD 和重置视图。
3. 外层导出菜单也必须提供 `.mmd` 下载。
4. 确认 Mermaid Live Editor 中的 `theme: redux-color` 是否属于官方能力。

## 设计边界

- 网点只属于查看器交互状态，不写入 Markdown，也不改变 Mermaid 配置。
- 复制图片使用当前渲染 SVG 生成 2× PNG，并通过宿主剪贴板 API 写入图片。
- MMD 下载内容就是当前 Mermaid 源码，不重新生成或改写图表。
- 右键菜单的复制区只保留源码和图片；下载区提供 PNG、SVG、MMD。
- `redux-color` 是 Mermaid 12.4 官方主题值，不是 Mermaid Live Editor 私有功能。

## 验收条件

- Viewer 工具栏和 Visual Editor 工具栏均有网点按钮，状态同步。
- 点击网点按钮会显示/隐藏点阵背景，不改变缩放、平移或源码。
- 外层导出菜单包含 MMD、SVG、PNG。
- 右键菜单包含 Copy（源码、图片）、Download（PNG、SVG、MMD）、Create 和 Reset view。
- 复制图片调用宿主 `copyImage`，下载 MMD 使用 `text/plain` 和 `.mmd`。
- 中英文文案完整，自动门槛全部通过。
