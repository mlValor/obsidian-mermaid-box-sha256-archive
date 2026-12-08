# 2026-12-06 连线端点、跨分组命中、中键平移与 curve 可用性修补

## 关键改动

- `flowchart/operations.ts`：拒绝 Mermaid 无法保留的非对称 start/end marker 组合。
- `visual-editor/workspace.ts`：非空起点或终点修改时自动配对，增加 marker 提示；
  分组命中层初版只保留标题区域可交互，后续修订为完整透明背景加显式选择优先级；
  跨组 edge 命中尺寸增大。
- `mermaid/entity-map.ts`：允许水平/垂直线的一个 bounds 轴为 0，避免整条 SVG
  path 被误判为不可测量。
- `visual-editor/workspace.ts`：把细线的最小命中框围绕路径居中扩展，而不是只向
  右或向下扩大；增加回归断言覆盖零宽垂直 edge。
- `viewport-controller.ts`：鼠标中键与左键使用相同的拖拽平移路径，并阻止浏览器
  中键自动滚动。
- `flowchart/config.ts` 与 `visual-operations.ts`：解析 `config.layout`，用于识别
  Mermaid ELK 对 `flowchart.curve` 的限制。
- `strings.ts`：中文 curve/stroke/marker 名称改为 `中文(english)`。
- `styles.css`：分组容器 `pointer-events: none`，新增独立标题命中按钮。

## 验证结果

- `npm run build`：PASS。
- `npm run test:core`：PASS。
- `npm run test:mermaid`：57/57 valid，4/4 expected-invalid PASS。
- `npm run test:visual-editor`：15 fixtures、3 source variants、3 generated sizes PASS。
- `git diff --check`：PASS，仅既有 CRLF 警告。

## Mermaid 行为核验

- 使用 bundled Mermaid 12.4 parser 检查 marker 数据：`<--o`、`o-->` 等非对称
  组合只会保留终点类型；`<-->`、`o--o`、`x--x` 才会得到
  `double_arrow_*`。因此 start marker 必须与终点同类型。
- 使用 bundled Mermaid 12.4 renderer 对比默认、`linear`、`stepBefore`：
  `stepBefore` 的 edge path 会变化；存在 `config.layout: elk` 时三者 path
  完全相同，确认 ELK 忽略 `flowchart.curve`。
