# 实现记录：Flowchart 可视化编辑器连线、分组与 ID 编辑闭环

## 基本信息

- 日期：2026-12-06
- 关联需求：`.agent/requests/2026-12-06-flowchart-editor-configuration-and-id-editing.md`
- 目标版本：0.3.0
- 分支/提交：`codex/0.3.0-visual-mode-flowchart-editor`（未提交）

## 改动模块

- `src/ui/mermaid/entity-map.ts`
- `src/ui/visual-editor/workspace.ts`
- `src/ui/viewer/diagram-viewer.ts`
- `src/adapters/obsidian/diagram-surface.ts`
- `src/core/visual-editor/flowchart/parser.ts`
- `src/core/visual-editor/flowchart/operations.ts`
- `src/types/visual-operations.ts`
- `styles.css`
- 自动测试、fixtures、i18n、README 和 `.agent` 文档

## 实现摘要

- 连线命中 ID 改为使用 `parsed.edges` 的全局索引；实体映射、Inspector、样式和 Delete 使用同一身份。
- 连线 Inspector 恢复线型、起点、终点、颜色、线宽、反向和删除操作，并显示生成的只读连线 ID。
- `VisualEditorWorkspace` 新增渲染后实体刷新入口；`ObsidianDiagramSurface` 在异步 Mermaid 渲染完成后主动通知工作区。
- 移除工具条重复 Create 按钮；保留右键菜单和左侧图形库作为创建入口。
- 锚点允许拖回源节点创建 self-loop，同时保留 8px 拖动阈值，避免静止点击误建边。
- 线型、起点、终点改为带当前符号的 `<details>` 下拉菜单。
- 图形库图标改为内联 SVG 几何图形，避免 `clip-path` 裁掉边框。
- Viewer 新增 `preserveViewForNextLayout()` 和 `refreshLayoutPreservingView()`；新增/连线/样式重渲染保留 scale、fitMode 和 translation。
- 新增分组成员拖拽柄，支持拖入、拖出和跨分组移动；分组方向字段从 Inspector 移除。
- 新增节点/分组 ID 改名操作；节点改名级联声明、引用、边端点、`style` target 和 `class` 引用。
- 解析 `linkStyle default` 为默认继承样式，单边覆盖生成独立 `linkStyle`。
- 修复 subgraph header 中 `idRange/titleRange` 未加绝对 offset 的源码定位错误。
- 增加 workspace 延迟实体刷新、分组成员拖拽、self-loop、全局边 ID、ID 改名和默认样式回归测试。

## 关键决策

- 决策：连线选择 ID 使用解析结果全局边索引，不再使用同一 from/to 分组内的局部索引。
- 原因：当前 entity-map 与 workspace 对 `#N` 的含义不一致，导致 Inspector 和 Delete 找不到边。
- 替代方案：从 Mermaid data-id 反向猜测源码索引。
- 风险：Mermaid 对同一 from/to 多边的渲染顺序仍需由回归测试锁定。

- 决策：渲染完成后由宿主显式通知 Workspace 刷新实体命中层。
- 原因：Workspace 构造和异步 Mermaid render 之间存在时序竞态。
- 替代方案：继续用定时器或反复 rAF 轮询。
- 风险：真实 Obsidian 的 MutationObserver/render 完成时点仍需要手动验证。

- 决策：节点/分组 ID 改名作为单个 `FlowchartOperationResult`，包含所有级联 `SourceEdit`。
- 原因：满足一次 Undo，并保持源码是唯一真源。
- 替代方案：在 UI 层逐个提交引用。
- 风险：受保护的 class/未知引用可能无法安全重写；当前完整编辑白名单会拒绝或保护此类图。

## 验证结果

```text
npm run build
npm run test:core
npm run test:mermaid
npm run test:visual-editor
git diff --check
```

- 构建：PASS
- core/UI/host 测试：PASS
- Mermaid 测试：55/55 valid，4/4 expected-invalid PASS
- visual-editor 基线：15 fixtures、3 source variants、3 generated sizes PASS
- `git diff --check`：PASS，仅有既有 CRLF 换行提示
- 手动验证：待用户在不关闭 Obsidian 的前提下重载插件后验证
- 未验证项：真实 Obsidian GUI 的异步渲染时点、宿主滚动容器、IME、触控和插件生命周期

## 遗留问题

- 真实 Obsidian 中仍需回填 `visual-editor-0.3-manual.md` 的新增 C40-C46 项。
- 连线没有 Mermaid 源码级私有 ID，Inspector 显示的是由全局解析索引生成、只读的稳定显示 ID。

## 回滚说明

- 回退本日志对应的源码改动；不修改用户笔记、不移动发布标签。
