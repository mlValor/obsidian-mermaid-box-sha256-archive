# MermaidBox 架构说明

## `0.3.0` 实施状态（2026-12-05）

`0.3.0` 在现有 0.2 Viewer 上新增 Visual Mode-only 的经典 flowchart 编辑工作区：

```text
src/ui/visual-editor/workspace.ts
  DOM 编辑控制器、标题工具条、Inspector、选择 overlay、锚点连线、
  内联标签、源码抽屉、保存/冲突交互和大图降级

src/core/visual-editor/flowchart/parser.ts
  14 种 Mermaid 12.4 可渲染经典形状、线型/端点、边标签、
  一层 subgraph、class 保护和不支持语法降级

src/core/visual-editor/flowchart/operations.ts
  节点、边、图方向、分组、多选批量删除和从选择创建分组到 SourceEdit[]

src/adapters/obsidian/visual-mode-modal.ts
  dirty close 拦截、单 Modal 生命周期和工作区销毁
```

运行数据流保持为：

```text
Markdown block
  -> VisualEditorSession 工作副本
  -> flowchart parser / operations
  -> SourceEdit[] + protected-span 检查
  -> 官方 Mermaid parse/render 候选验证
  -> revision 检查
  -> Editor.transaction 或 vault.process
  -> 重新读取并刷新正式 block
```

编辑 overlay 位于 SVG 外部。节点/边/分组命中元素不写入 Mermaid SVG，
并允许 Viewer 在空白、节点和边区域执行既有平移；锚点、按钮、表单和源码行
通过 `data-mermaid-box-block-gesture` 与画布手势互斥。选择框和预览线在 rAF
中根据真实 SVG client bounds 重新计算。

大图策略：超过 150 节点或 250 边关闭锚点；超过 300 节点或 500 边拒绝进入
结构编辑。该阈值只限制编辑 overlay，不影响普通 Mermaid 查看和导出。

Mermaid 12.4 的 `(-Ellipse-)` 语法能通过 parser，但官方图形 handler 缺失，
真实 renderer 会返回 `No such shape: ellipse`。因此 0.3 将其视为受保护只读语法，
不作为可创建或可切换形状；其余 14 种经典形状经浏览器 harness 实际渲染验证。

## `0.2.0` 发布范围修订（2026-12-05）

`0.2.0` 收敛为“Mermaid 交互画布 + 放大查看”版本。阅读视图、Live Preview、
交互画布、复制/导出、源码入口和放大 Modal 属于发布范围；节点/边选择、检查器、
标签编辑、结构增删、撤销重做和保存闭环不进入 `0.2.0`，整体顺延到 `0.3.0`。
仓库中的源码补丁、解析、验证和事务写回模块保留为后续版本的底层基础，但
`0.2.0` 不向用户宣称已提供结构编辑。

## 0. 当前迁移状态（0.2.0 发布候选）

`0.2-02` 至 `0.2-19`（部分）已建立最小共享层、浏览器验证回路、交互画布、缩放/适配控制、工具栏、复制/SVG/PNG 导出、双视图宿主接入、源码补丁基础模型、简单流程图白名单解析、SVG 实体映射、编辑会话、基础源码操作编译、候选验证、Obsidian 事务写回和放大 Visual Mode Modal 双入口：

```text
src/core/i18n/         语言类型、双语文案、纯语言解析
src/core/settings/     设置接口、默认值、未知数据归一化
src/core/renderer/     纯配置、主题变量映射、共享 Mermaid 渲染队列
src/core/visual-editor/源码快照、区间、补丁、解析、会话、操作、候选验证、block 定位和保存协调
src/ui/mermaid/        安全 SVG 解析和流程图 SVG 实体映射等纯 DOM 能力
src/ui/viewer/         无 Obsidian 依赖的 viewer、viewport 状态、平移/缩放/键盘控制
src/ui/export/         SVG 清洗、文件名安全和 SVG -> canvas -> PNG 栅格化
src/types/host.ts      无 Obsidian 类型的宿主动作契约
src/types/editor.ts    无 Obsidian 类型的源码编辑数据结构
src/types/visual-session.ts 编辑会话、选择、操作和状态契约
src/types/visual-save.ts     block 定位、revision、读取、提交和保存结果契约
src/adapters/obsidian/ 阅读/实时视图、共享 surface、host action、放大 Modal、语言适配、事务写回和保存服务
src/adapters/browser/  浏览器 mock host
dev/                   开发期 harness，仅使用共享 core/ui 和 mock host
```

根目录 `i18n.ts` 仅作为兼容导出；`mermaid-runtime.ts` 继续负责 Obsidian CSS
采样、渲染器生命周期和错误展示，但 Mermaid 队列与 SVG 解析已复用共享模块。
`DiagramViewer` 管理 `.mermaid-box-viewer`、toolbar、viewport、rendered 和 footer
外壳，以及复制、SVG/PNG 导出和状态反馈；官方 Mermaid 仍渲染到
`.mermaid-box-rendered`，源码与错误卡片保持可见。viewer 用 `ResizeObserver` 更新
内存中的 `default`/`actual`/`fit-width`/`manual` 视口状态；默认
`default` 复现 Mermaid 12.4 的 `width: 100%; max-width: intrinsic-width` 语义：
宽图按编辑区域等比缩小，窄图保持固有尺寸，高度由比例后的 SVG 内容决定。
`actual` 表示 SVG 固有像素大小，`fit-width` 只在用户主动选择时执行，
不持久化尺寸或写回 Markdown。
`ViewportController` 独占 scale/translate、pointer 平移、普通 wheel 锚点缩放、pinch、
适配、复位和键盘缩放状态。每个 Viewer 工具栏都有一个本地交互开关，默认关闭：
关闭时 wheel 不阻止默认行为，左键不启动平移，输入交还给 Markdown 页面；开启后才
启用画布手势，关闭时立即取消未完成 pointer 状态。开关不持久化，也不写回源码。
放大的 Visual Mode 使用 Viewer 的独立交互配置，初始化即开启手势并隐藏该开关；
普通阅读视图和 Live Preview 继续保留默认关闭、可手动切换的策略。
鼠标左键可从任意非交互 SVG 元素开始拖拽，链接和表单控件保留原行为。工具栏空白
区域、画布空闲、左键拖动和滚轮缩放时都保持普通箭头光标，不再切换抓取或其他手势
光标；pointer/wheel 在 document 捕获阶段先判断事件是否属于当前 Viewport，避免
CodeMirror 抢占有效画布手势，中键在交互开启时被吞掉但不进入平移。画布保留
`tabindex` 和键盘缩放能力，但已移除 pointerdown 时的程序化 focus，鼠标点击不再
主动制造紫色焦点轮廓；只有键盘产生的 `focus-visible` 继续显示轮廓。拖动阈值、
指针捕获、重入保护和销毁边界不变。链接、按钮、表单和 contenteditable
的阻塞判断只在当前 Viewport 边界内生效；`closest()` 不能因为匹配到 CodeMirror
外部的 contenteditable 祖先而吞掉整个图表手势。
结构编辑和源码写回不在该层发生。
`src/ui/export/svg-export.ts` 从克隆 SVG 移除 MermaidBox 交互节点和属性，并补全独立
SVG 所需的命名空间、尺寸和可选背景；PNG 导出继续使用该清洗结果，但在栅格化路径中
把 Mermaid 的 `foreignObject` 标签转换为 SVG `text`，避免浏览器将 canvas 标记为
tainted。PNG 通过 Blob URL + Image + canvas 生成，1x-5x 尺寸来自 SVG viewBox，
固定使用当前 Obsidian 主题背景，不读取 viewer 的 scale/translate，并在完成或失败后
释放 URL、Image 和 canvas。
`src/adapters/obsidian/reading-view.ts` 负责阅读视图识别、`getSectionInfo()` 和
block 生命周期；`src/adapters/obsidian/live-preview.ts` 负责 widget 扫描、fenced
source 定位、原生输出守卫和当前编辑器源码选择。两者共享
`ObsidianDiagramSurface`，因此平移、缩放、工具栏、复制和导出只有一套实现。
实时预览通过 `editorInfoField` 取得当前编辑器文件路径，源码按钮在同一个
CodeMirror 文档中选区，不依赖活动 leaf。阅读视图和 Live Preview 共用紧凑的顶部
停靠工具栏；工具栏在正常文档流中占据独立高度，画布从其下方开始，因此不会覆盖顶部
节点。Live Preview 隐藏原生 `.embed-actions`，横条中的 `</>` 是唯一
源码入口。Visual Mode、宽度适配和交互开关使用 Viewer 内部创建的内联 SVG 图标；
缩小、百分比和放大组成独立缩放控制组。Live Preview 的源码入口把光标放到源码
起点并恢复点击前的 CodeMirror `scrollTop`，避免展开源码时跳到 block 底部。
非按钮画布状态使用隐藏文本和 `aria-labelledby`，不使用会触发黑色悬浮
提示的 `title` 或 `aria-label`；只有真实按钮显示 Obsidian 标准提示。
`src/core/visual-editor/source-model.ts` 只处理 UTF-16 字符偏移和纯数据补丁：
快照固定原文、EOL、末尾换行和 block 范围；补丁应用是原子的，重叠/越界或修改
保护片段会返回错误且不产生部分结果，不持久化任何布局或会话状态。
`src/core/visual-editor/flowchart/parser.ts` 是纯函数白名单解析器：保留 UTF-16 区间、行号/列号、注释、空行和原始文本，识别 flowchart/graph 的图头、基础节点形状、隐式节点、四种基础边和边标签；子图、指令、样式、扩展形状、边链、组边和多语句进入保护片段并降级。兼容级别固定为 `full`/`partial`/`preview`/`invalid`，不生成完整 Mermaid AST，也不把解析结果写回源码。
`src/ui/mermaid/entity-map.ts` 只接受 `full` 解析结果，用窄选择器把节点和边映射到 Mermaid 12.4 SVG；节点/边数量、身份或标签不一致时整体返回 `degraded`，不根据 DOM 顺序猜测。
`src/core/visual-editor/session.ts` 持有工作源码、解析结果、选择、操作记录和撤销/重做栈；操作通过 `applySourceEdits()` 原子应用，失败不污染历史，保存成功后由宿主调用 `markSaved()` rebase。
`src/core/visual-editor/flowchart/operations.ts` 把节点/边标签、边类型、新增/删除和连接操作编译为 `SourceEdit[]`，只修改必要区间，不直接写回源码。
`src/core/visual-editor/block-location.ts` 只通过纯字符串扫描标准 fenced `mermaid` block，支持反引号/波浪线 fence、LF/CRLF、字符区间和阅读视图行区间；`replaceLocatedMermaidBlock()` 只替换目标源码区间并重新定位验证。`save.ts` 在读取当前 block 后再执行官方候选验证，验证成功才发起一次事务提交；revision、取消、会话销毁、写入失败或写后校验失败都会保留草稿且不覆盖原文。
`src/adapters/obsidian/block-transaction.ts` 是唯一直接接触 `Editor`/`Vault` 的写回层：有打开的编辑器时使用一次 `Editor.transaction`，无编辑器时使用原子 `vault.process`；写前重新定位并检查 revision，写后重新读取完整文档，只允许目标 block 变化。`visual-editor-save.ts` 将官方 Mermaid parse/render 回调与事务端口组合，不把 Obsidian 对象传入 core。
`visual-mode-modal.ts` 是 Obsidian 模态适配层：从阅读视图或实时预览收到同一个 `OpenVisualModeRequest` 后创建独立 `ObsidianDiagramSurface`，关闭时销毁 viewer、renderer 和观察器；Modal 内的 surface 禁用递归 Visual Mode action，不复制 SVG 或另建编辑状态。`main.ts` 保持单实例 Modal 并在主题、语言、配色、全局开关和插件卸载时同步处理。
main.ts 只通过纯函数 `normalizeSettings()` 处理 `loadData()` 返回值，持久化
字段名没有改变。浏览器 harness 不会进入 `main.js`，也不能替代 Obsidian
CodeMirror、Editor.transaction、主题和生命周期手动验证。

## 1. 当前基线与 0.2 迁移结构

```text
main.ts
  插件入口、设置、工作区刷新和最小组装

src/adapters/obsidian/reading-view.ts
  阅读视图 post-processor、block 生命周期和共享交互表面

src/adapters/obsidian/live-preview.ts
  CodeMirror 实时预览接管、代码块源码定位和编辑入口

src/adapters/obsidian/diagram-surface.ts
  共享 viewer/renderer 表面和宿主 action 接线

mermaid-runtime.ts
  官方 Mermaid 初始化、SVG 渲染和主题映射

i18n.ts
  中英文词典与语言选择

styles.css
  阅读视图、实时预览和错误状态样式

scripts/validate-mermaid-tests.mjs
  test-vault 中 Mermaid 代码块解析验证
```

### 当前数据流

1. Obsidian 打开标准 `mermaid` fenced code block。
2. 阅读视图 post-processor 或实时预览 CodeMirror 扩展识别该代码块。
3. 适配代码从 Markdown 源读取 Mermaid 文本，并构造普通数据位置/快照。
4. `parseFlowchart()` 以纯函数解析可编辑白名单并返回源码区间、trivia 和兼容级别。
5. `mermaid-runtime.ts` 使用打包的官方 Mermaid 生成 SVG。
6. `DiagramViewer` 提供平移、缩放、复制和导出；阅读视图与实时预览的 Visual Mode 入口由宿主适配层汇聚到同一个放大 Modal。
7. 视觉操作只生成 `SourceEdit[]`，由 `source-model.ts` 原子验证和应用。
8. 工作源码经过白名单重解析、保护片段检查、官方 Mermaid parse/render 和 revision 检查后，才进入 block transaction；写回提交后重新读取并刷新正式渲染。
9. 设置中的全局开关关闭时，插件停止接管，Obsidian 恢复默认渲染。

## 2. 必须保持的宿主边界

当前扁平文件是 0.1.0 的兼容基线。后续新增复杂能力时，不得继续扩大“一个文件同时处理 Obsidian、DOM、渲染和业务状态”的模式。

目标结构：

```text
src/
├── core/
│   ├── renderer/          Mermaid 渲染与 SVG 规范化
│   ├── settings/          设置模型、默认值和迁移
│   ├── theme/             纯数据主题解析
│   └── i18n/              文案和语言解析
├── ui/                    原生 DOM 组件、工具栏、弹窗和交互状态
├── adapters/obsidian/     Obsidian 生命周期、编辑器、工作区和设置页
├── types/                 层间接口
└── main.ts                最小组装入口
```

### 依赖方向

```text
main -> adapters -> core
                  -> types
main -> ui       -> types
core -> types
adapters -> types
```

禁止反向依赖：

- `core` 不得依赖 `ui` 或 `adapters`
- `ui` 不得依赖 `adapters` 或 `obsidian`
- `adapters` 不得要求 `core` 读取 Obsidian 对象

### 数据传递

- 核心层输入：字符串、普通对象、只读配置、`AbortSignal` 或显式回调。
- 适配层负责将 Obsidian 的 CSS 变量、编辑器位置和文件状态转换为普通数据。
- UI 层通过回调请求编辑源码、保存设置或关闭弹窗，不直接访问笔记。

## 3. 渲染与实时预览

- 阅读视图和实时预览必须共享同一套 Mermaid 渲染配置，避免两种视图颜色或布局不一致。
- 渲染器必须区分每次渲染任务；新任务开始时使旧任务失效。
- SVG 进入 DOM 前必须按安全规则解析和清理。
- 实时预览必须继续保留源码编辑入口。
- 插件关闭全局接管后，任何替换节点和守卫样式都必须撤除。

## 4. 设置模型

设置模型必须满足：

- 有明确默认值
- 有权威内存实例
- 从 `data.json` 读取后进行未知值归一化
- 保存失败可观察
- 修改后可通知已打开视图刷新

推荐的设置分组：

```text
renderer.enabled
renderer.themeMode
ui.language
ui.showStartupNotice
```

设置字段不得散落在多个模块中各自持久化。

## 5. 错误模型

渲染错误分为：

- 源码语法错误
- Mermaid 初始化错误
- SVG 转换错误
- Obsidian 宿主接入失败

错误展示必须可读、可关闭或可重试，并且不得清空源码。技术细节可输出到控制台，但用户界面文案必须经过 i18n。
