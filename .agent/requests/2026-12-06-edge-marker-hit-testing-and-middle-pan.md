# 连线端点、跨分组命中、中键平移与 curve 可用性修补

## 用户问题

1. 将连线起点设置为箭头、终点设置为圆点时，渲染结果只有终点生效。
2. 分组 A 的末节点连接到分组 B 的首节点时，连线仍然无法选中。
3. 希望鼠标左键和鼠标中键按住时都能平移画布。
4. 切换全局 `curve` 时部分图表没有视觉变化；中文选项需要显示
   `中文译名(英文值)`，方便直接对应 Mermaid 配置值。

## 根因与边界

- Mermaid 12.4 的 flowchart 只有起点和终点 marker 类型相同时，才会把非空
  start marker 保留为 `double_arrow_*`；非对称组合虽然能 parse，但 renderer
  只使用终点 marker。因此可视化编辑器必须配对起止 marker，不能承诺 Mermaid
  无法表达的非对称结果。
- 分组命中层覆盖整个 subgraph 内部，会抢走跨组连线的点击。初版改为只让分组
  标题区域接收指针事件；后续实现修订为完整透明 group 命中层加显式 z-index，
  同时保留原生标题显示与 node > edge > group 优先级。
- 纯垂直或纯水平 SVG path 的 client bounds 可能有一个维度为 0；旧的 bounds
  校验会直接丢弃整条线，且最小命中框只向右/向下扩展。现在允许单轴为 0，
  并围绕真实路径居中扩展最小命中区域。
- `config.layout: elk` 下 Mermaid 12.4 会忽略 `flowchart.curve`。UI 需要明确提示，
  避免把官方 ELK 布局的限制误认为插件未生效。

## 验收条件

- 设置非空 start marker 时，另一端自动配对，并渲染出双端 marker。
- 无起点的终点 marker 继续支持普通单端箭头、圆点或交叉。
- 跨分组边命中目标不再被 group 内部命中层遮挡。
- 分组可通过标题区域选中，分组 drop 检测保持可用。
- 鼠标左键和滚轮键按住都可拖动画布。
- 中文 curve、stroke、marker 选项使用 `中文(english)` 格式。
- ELK 布局中 curve 控件禁用并显示原因。
- 构建、核心、Mermaid、visual-editor 和 diff 检查通过。
