# Flowchart 编辑器连线、配置与交互修补

## 用户场景

用户在 0.3.0 的真实 Obsidian 测试中发现：切换连线线型会生成非法 Mermaid；
渲染错误文本无法快速复制；源码抽屉开关会重置画布视图；分组成员拖拽缺少反馈；
放大 Modal 标题栏不能拖动；跨分组连线有时无法选中；起点与终点标记被错误联动。
用户还希望可视化修改 Mermaid flowchart 的全局 `curve` 配置。

## 期望行为

1. 任意合法线型、起点标记和终点标记组合都能生成可被 Mermaid 12.4 接受的源码。
2. Mermaid 渲染错误卡片提供复制错误文本按钮。
3. 开关源码抽屉不改变 scale、fit mode、translate。
4. 拖动节点到分组时显示抓取光标和跟随指针的虚线节点虚影。
5. 放大 Modal 的标题栏可拖动，关闭按钮仍正常工作。
6. 跨分组连线具有高于分组容器的选择命中层，可稳定选中。
7. 修改起点或终点标记时，不自动修改另一端。
8. 图级 Inspector 可选择 Mermaid flowchart `curve`，写回标准 YAML frontmatter
   `config.flowchart.curve`；选择默认值时移除该覆盖项。

## 不做

- 不写回节点坐标、画布缩放、平移或选择状态。
- 不重写整个 YAML frontmatter，只对 `curve` 做最小源码编辑。
- 不关闭或重启用户的 Obsidian 进程。

## 验收条件

- 48 种线型/起点/终点组合均通过官方 Mermaid 解析。
- `-.->`、`-.-o` 等 dotted connector 可正确生成和重解析。
- 修改起点/终点标记时另一端保持原值。
- 源码抽屉开关前后的 camera state 不变。
- 跨分组边命中层 z-index 高于分组命中层。
- 有/无 frontmatter 的图表均可设置和移除 `curve`。
- 构建、核心测试、Mermaid 测试、visual-editor 测试和 diff 检查通过。
