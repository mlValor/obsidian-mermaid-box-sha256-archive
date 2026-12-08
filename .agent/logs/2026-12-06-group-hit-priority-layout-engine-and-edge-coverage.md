# 2026-12-06 分组命中优先级、布局引擎与连线能力确认

## 实现

- `visual-editor/workspace.ts`：移除空白标题按钮覆盖层；分组完整背景恢复为
  可点击命中区，依靠 group `z-index: 1`、edge `3`、node `4` 实现
  node > edge > group 的选择优先级。
- `styles.css`：删除 `.mermaid-box-visual-editor-group-handle`，分组背景使用
  透明命中层，Mermaid 原生 subgraph 标题不再被遮挡。
- `flowchart/config.ts` 与 `operations.ts`：新增 `config.layout` 编辑计划，
  支持写入、替换、删除 ELK/Dagre 覆盖。
- 图级 Inspector：新增 ELK/Dagre 布局选择。无显式 layout 时有效布局按
  Mermaid 12.4 默认值 ELK 处理。
- `flowchart.curve` 仅在 Dagre 下启用；ELK（包括默认 ELK）下禁用并提示原因。
- 中文布局、curve、stroke、marker 标签保持 `中文(englishValue)` 格式。

## 连线能力结论

Mermaid 12.4 flowchart 的可见端点状态为 none、arrow、circle、cross；可见
线型为 normal、dotted、thick。插件生成器覆盖这些组合，并按 Mermaid renderer
限制把非空起止 marker 作为同类型双端 marker 处理。`~~~` 是不可见的布局连线，
不会产生可选择 SVG path，因此不作为可视编辑线型暴露。

## 验证

- `npm run build`：PASS
- `npm run test:core`：PASS
- `npm run test:mermaid`：PASS
- `npm run test:visual-editor`：PASS
- `git diff --check`：PASS（仅既有 CRLF 警告）

## 未验证

- 真实 Obsidian 中分组标题的视觉位置和 node/edge/group 点击手感需用户手动确认。
- Obsidian 当前主题下 Dagre/ELK 切换后的布局宽度和页面高度需手动确认。
