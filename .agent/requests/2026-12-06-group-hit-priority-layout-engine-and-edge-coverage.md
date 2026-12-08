# 分组命中优先级、布局引擎与连线能力确认

## 用户问题

1. 跨分组连线修复后，分组只能通过很小的标题命中区选中，且覆盖层把标题显示成空白块。
2. 全局 `flowchart.curve` 在多数图表中没有视觉变化。
3. `TB` 与 `TD` 显示相同效果。
4. 需要确认当前线型和 marker 是否覆盖 Mermaid 12.4 flowchart 的全部可见能力。
5. 需要决定 ELK/传统布局应放在插件设置还是图表的 Mermaid 配置中。

## 根因

- 分组被设为 `pointer-events: none` 后，额外标题按钮覆盖了 Mermaid 原生标题；
  应改回完整分组背景命中，并用显式 z-index 实现节点 > 连线 > 分组。
- Mermaid 12.4 默认布局是 ELK；ELK 会忽略 `flowchart.curve`。旧 UI 只识别
  显式 `config.layout: elk`，因此把“没有 layout”误认为 curve 可用。
- `TB` 和 `TD` 在 Mermaid 中都是自上而下方向，parser 会把 `TD` 规范化为
  `TB`，不是插件 bug。

## 期望行为

- 分组标题保持 Mermaid 原样可见，节点、连线和分组均按
  node > edge > group 的优先级选择。
- 图级 Inspector 提供 ELK 与 Dagre 布局选择；默认无 layout 覆盖时显示 ELK。
- ELK 下禁用 curve 并解释原因；切换到 Dagre 后可编辑 curve。
- 布局优先写入图表 `config.layout`，使 Markdown 在其他 Mermaid 工具中保持
  相同语义；插件不另建第二套不可移植的布局状态。

## 验收条件

- 分组标题不再被插件按钮遮挡，空白分组区域和标题都可选中分组。
- 节点和连线在重叠时仍优先于分组命中。
- 默认 ELK 和显式 ELK 都禁用 curve；Dagre 启用 curve。
- 切换 Dagre 只新增/更新一个 `config.layout`，切回 ELK 删除该覆盖。
- `TB`/`TD` 等价行为有自动回归断言。
- 现有 3 种可见线型、4 种端点状态和 Mermaid 合法双端组合继续通过测试。
- build、core、Mermaid、visual-editor 与 diff 检查通过。
