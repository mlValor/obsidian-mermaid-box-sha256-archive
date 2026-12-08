# ADR 0002：Visual Mode-only 编辑界面与 SVG 覆盖层

- 状态：已接受
- 日期：2026-12-05
- 决策者：Mermaid Box 维护者
- 补充/修订：ADR 0001 中关于 0.3 内嵌编辑的规划

## 背景

`0.2.0` 已经提供默认 Mermaid Viewer 和放大 Visual Mode。查看态的平移、缩放、
适配和尺寸策略经过多轮用户验收，继续修改会同时影响阅读视图、Live Preview、
CodeMirror 事件和 Modal。

`0.3.0` 需要提供 flowchart 结构编辑，但产品范围已经确认：

- 编辑只发生在 Visual Mode。
- 默认 Viewer 和 Markdown 文档流不出现结构化编辑入口。
- 不重写 Viewer 的缩放、平移和适配数学。
- 用户需要点击节点、边和一层分组，并在右侧 Inspector 修改参数。

## 决策

### 1. 编辑容器

Visual Mode Modal 是唯一编辑容器：

- 打开时默认为查看状态。
- 标题区的编辑按钮切换到编辑状态。
- 编辑工具条位于标题下方。
- 画布复用现有 `DiagramViewer` 和 `ViewportController`。
- Inspector 位于画布右侧；窄屏改为底部抽屉。

不新增 Markdown 文档流内嵌编辑器，也不增加 `visualEditorOpenMode`。

### 2. 工作源码所有权

`VisualEditorSession` 是编辑工作副本的唯一真源：

- parser、selection、UI 和 Inspector 都读取同一 session state。
- UI 只发送普通命令或 `SourceEdit[]` 请求。
- 保存前使用现有 validation 和 Obsidian transaction。
- 不持久化选择、缩放、锚点方向或节点坐标。

### 3. SVG 选择覆盖层

选择框、边高亮、分组边框、锚点和连线预览位于 Mermaid SVG 外部：

- Mermaid SVG 只负责官方图和语义节点。
- overlay 使用 `getClientBounds()`/viewport 坐标计算屏幕位置。
- 缩放、平移、resize 和重新渲染后在 `requestAnimationFrame` 中更新。
- 不对 Mermaid SVG 写入编辑器私有属性和坐标。
- 实体映射失败时降级为只读，不按 DOM 顺序猜测。

### 4. Viewer 手势边界

保留 `ViewportController` 现有缩放、平移和适配算法。只增加以下窄接口：

- 带有显式 `data-mermaid-box-block-gesture` 标记的编辑控件不启动画布拖动。
- 锚点、Inspector、工具条、按钮、输入框和源码抽屉使用该标记或已有交互目标规则。
- 点击未超过拖动阈值可选择实体；超过阈值继续执行原有平移。
- 不新增选择/移动工具模式，不修改光标策略。

### 5. 守护条件

- 同一 Markdown 视图同一时间只允许一个活动 Visual Mode 编辑会话。
- 编辑控件销毁时移除 overlay、监听器、observer、rAF 和异步任务。
- 关闭 Modal、切换文件/leaf、关闭全局渲染器或 `visualEditorEnabled` 时不自动保存。

## 备选方案

### 方案 A：在 Markdown block 内嵌编辑

- 优点：上下文最近。
- 缺点：与 CodeMirror widget、滚动容器、源码定位和双视图生命周期强耦合。
- 结论：不采用。

### 方案 B：直接把 overlay 写入 Mermaid SVG

- 优点：坐标变换简单。
- 缺点：污染 SVG、导出清理复杂、Mermaid DOM 升级易破坏。
- 结论：不采用。

### 方案 C：新增选择/移动工具切换

- 优点：编辑手势更明确。
- 缺点：改变已验证的查看交互，增加状态和用户学习成本。
- 结论：不采用；使用拖动阈值区分点击与平移。

## 影响

- 架构：新增纯 DOM 编辑 UI 和普通数据命令契约；核心仍不依赖 Obsidian。
- 交互：Viewer 行为保持，编辑控件显式阻止画布手势。
- 测试：必须同时覆盖查看态回归、点击/拖动阈值、锚点拖动和销毁。
- 发布：0.3 只发布 Visual Mode 编辑，不宣称文档流内嵌编辑。
