# MermaidBox 架构说明

## `0.3.0` 实施状态（2026-12-05）

`0.3.0` 在现有 0.2 Viewer 上新增 Visual Mode-only 的经典 flowchart 编辑工作区：

```text
src/ui/visual-editor/workspace.ts
  DOM 编辑控制器、标题工具条、Inspector、选择 overlay、锚点连线、
  左侧图形库、内联标签、源码抽屉、保存/冲突交互和大图降级

src/core/visual-editor/flowchart/parser.ts
  经典 14 种 bracket 形状、Mermaid 12.4 官方 53 种 metadata shape、
  线型/端点、边标签、一层 subgraph、style/linkStyle 和不支持语法降级
src/core/visual-editor/flowchart/config.ts
  受限解析 YAML frontmatter 中的 flowchart.curve、config.layout 并生成最小源码编辑

src/core/visual-editor/flowchart/operations.ts
  节点、边、图方向、分组、多选批量删除和从选择创建分组到 SourceEdit[]

src/adapters/obsidian/visual-mode-modal.ts
  单 Modal 生命周期、关闭即丢弃工作草稿和工作区销毁
```

0.3.0 收尾进一步固定了跨宿主边界：

```text
src/ui/mermaid/diagram-renderer.ts
  宿主无关的官方 Mermaid SVG 渲染、错误卡片和版本竞态处理

src/adapters/obsidian/mermaid-runtime.ts
  Obsidian CSS 变量采样、host 语言和配色到 MermaidConfig 的适配

mermaid-runtime.ts
  面向历史导入路径的薄兼容 barrel
```

放大 Modal 通过 `gridEnabledByDefault: true` 默认显示网点；普通文档流 Viewer
仍默认关闭。网点仍是瞬时查看状态，不持久化。设置和 `MermaidConfig` 共用
`MERMAID_OFFICIAL_THEMES`：`default`、`dark`、`forest`、`neutral`、`base`、
`neo`、`neo-dark`、`redux`、`redux-dark`、`redux-color`、
`redux-dark-color`。`null` 不是调色板，继续由 `official` 的“无显式主题”
语义覆盖。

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

编辑 overlay 位于 Mermaid SVG DOM 外部，但与 SVG 同处 `.mermaid-box-rendered`
世界变换容器。节点/边/分组命中元素不写入 Mermaid SVG，
并允许 Viewer 在空白、节点和边区域执行既有平移；锚点、按钮、表单和源码行
通过 `data-mermaid-box-block-gesture` 与画布手势互斥。选择框和预览线在 rAF
中根据真实 SVG client bounds 重新计算。

大图策略：超过 150 节点或 250 边关闭锚点；超过 300 节点或 500 边拒绝进入
结构编辑。该阈值只限制编辑 overlay，不影响普通 Mermaid 查看和导出。

Mermaid 12.4 的 `(-Ellipse-)` 语法能通过 parser，但官方图形 handler 缺失，
真实 renderer 会返回 `No such shape: ellipse`。因此 0.3 将其视为受保护只读语法，
不作为可创建或可切换形状；经典 14 种形状和 `shapesDefs` 暴露的 53 个官方
metadata short name 已分别通过浏览器 harness 实际渲染验证。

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

根目录 `i18n.ts` 与 `mermaid-runtime.ts` 仅作为兼容导出。Obsidian CSS 采样、
主题配置和语言适配位于 `src/adapters/obsidian/mermaid-runtime.ts`，渲染生命周期
与错误展示位于宿主无关的 `src/ui/mermaid/diagram-renderer.ts`，Mermaid 队列与
SVG 解析继续复用共享 core/ui 模块。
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
Modal 使用 Viewer 的 `fill` 布局：标题、工具条和状态栏固定，画布占用剩余高度，
初始按可用宽高适配且不放大超过 100%。外层 Modal 不滚动，缩放和平移只在画布内部
改变 transform，Inspector 与源码抽屉各自建立局部滚动。普通文档流仍使用自然高度。
鼠标左键可从任意非交互 SVG 元素开始拖拽，链接和表单控件保留原行为。工具栏空白
区域、画布空闲、左键拖动和滚轮缩放时都保持普通箭头光标，不再切换抓取或其他手势
光标；pointer/wheel 在 document 捕获阶段先判断事件是否属于当前 Viewport，避免
CodeMirror 抢占有效画布手势，鼠标左键和滚轮键都可进入平移并阻止中键自动滚动。画布保留
`tabindex` 和键盘缩放能力，但已移除 pointerdown 时的程序化 focus，鼠标点击不再
主动制造紫色焦点轮廓；只有键盘产生的 `focus-visible` 继续显示轮廓。拖动阈值、
指针捕获、重入保护和销毁边界不变。链接、按钮、表单和 contenteditable
的阻塞判断只在当前 Viewport 边界内生效；`closest()` 不能因为匹配到 CodeMirror
外部的 contenteditable 祖先而吞掉整个图表手势。鼠标和笔在 pointerdown 时只记录
起点，不立即设置 pointer capture；只有移动越过拖拽阈值后才捕获 pointer，确保节点、
边和分组仍能收到原生 click，同时拖动开始后的误触 click 继续被抑制。
Viewer 工具栏还提供不持久化的网点背景开关；Visual Editor 工具条复用同一状态。
网点只改变 viewport CSS 背景，不进入 Markdown、Mermaid 配置或 camera state。
结构编辑和源码写回不在该层发生。
Visual Editor 工作区使用显式网格行位：工具条 `grid-row: 1`、画布主体 `2`、
下方面板调整柄 `3`、源码抽屉 `4`、状态栏 `5`。不能依赖 CSS Grid 自动放置，
因为查看态隐藏工具条后，自动放置会把画布主体推到 `auto` 行并把 viewport 高度压成 0。
Visual Editor 的工具栏负责撤销/重做、保存和源码开关；左侧图形库按 Mermaid
可表达的节点形状创建源码片段，右侧 Inspector 随节点、连线、分组或空选择切换，
并提供节点/连线/分组的颜色和线宽样式。左侧、右侧和下方抽屉均支持 pointer resize，
线型与箭头使用紧凑的符号下拉。可编辑 flowchart 自动进入编辑态，Source 只切换
下方源码抽屉。左侧图形库图标使用内联 SVG，避免 `clip-path` 裁掉边框。节点悬浮/
选中时显示分组成员拖拽柄；拖动到分组、空白或其他分组分别完成添加、移除和移动。
分组矩形使用完整、透明的 group 命中层，节点和连线通过更高的显式 z-index 优先命中；
因此空白分组区域和 Mermaid 原生标题都可选中分组，同时不会遮挡跨组连线。跨组边
扩大最小命中宽度并围绕真实路径居中。Mermaid 12.4 默认布局是 ELK，ELK 忽略
`flowchart.curve`；图级 Inspector 可写入图表级 `config.layout: dagre` 后启用 curve，
这样布局选择仍由 Markdown 源码表达。Mermaid 只保留同类型双端 marker，因此
Inspector 在设置非空起点时同步终点。
结构编辑后 Viewer 以 `refreshLayoutPreservingView()` 保留当前 scale、fitMode 和
translation，Mermaid 异步渲染完成后由宿主显式调用 `refreshRenderedEntities()`，
避免首次打开必须点击 Source 才建立命中层。
按钮操作完成后清空选择；空白画布右键菜单提供源码/图片复制、PNG/SVG/MMD 下载、
创建操作和重置视图，不引入节点坐标或第二套图表模型。PNG 图片复制使用宿主
`copyImage(Blob)`，MMD 直接保存当前 Mermaid 源码。交互手感参考 Merlay 与 draw.io，
但实现、DOM 结构和样式均为本项目自有。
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
`src/core/visual-editor/flowchart/parser.ts` 是纯函数白名单解析器：保留 UTF-16 区间、行号/列号、注释、空行和原始文本，识别 flowchart/graph 的图头、经典形状与 metadata 形状、隐式节点、四种基础边、边标签、node chain 和多段物理连线；`style`/`linkStyle` 可解析为可编辑属性，包括 `linkStyle default` 继承样式，`class` 语句会保留节点引用区间供 ID 改名级联。嵌套分组、指令、`classDef` 和交互语句仍按保护策略降级。边链中的每个连接符生成独立 `FlowchartEdge`，携带 `chainIndex`、`chainSize` 和两端表达式区间；删除中间段时把一条链安全拆成两条语句，不把布局信息写回源码。终点单边 marker 可独立配置；非空 start marker 必须与终点 marker 同类型，以匹配 Mermaid renderer 实际支持的 `double_arrow_*` 表达。`flowchart/config.ts` 只读取和编辑 YAML frontmatter 中的 `config.flowchart.curve`，同时读取 `config.layout` 供 UI 判断 ELK 限制，其余 frontmatter 保持原样。兼容级别固定为 `full`/`partial`/`preview`/`invalid`，不生成完整 Mermaid AST。
`src/ui/mermaid/entity-map.ts` 只接受 `full` 解析结果，用窄选择器把节点和边映射到 Mermaid 12.4 SVG；连线 source ID 使用解析结果的全局边索引，节点/边数量、身份或标签不一致时整体返回 `degraded`，不根据 DOM 顺序猜测。
`src/core/visual-editor/session.ts` 持有工作源码、解析结果、选择、操作记录和撤销/重做栈；操作通过 `applySourceEdits()` 原子应用，失败不污染历史，保存成功后由宿主调用 `markSaved()` rebase。
`src/core/visual-editor/flowchart/operations.ts` 把节点/边标签、边类型、新增/删除、连接、分组成员移动、节点/分组 ID 改名和样式操作编译为 `SourceEdit[]`，只修改必要区间，不直接写回源码。ID 改名将声明、引用、边端点、`style` target 和已解析 `class` 引用合并为一个原子操作，因此一次 Undo 即可恢复。
`src/core/visual-editor/block-location.ts` 只通过纯字符串扫描标准 fenced `mermaid` block，支持反引号/波浪线 fence、LF/CRLF、字符区间和阅读视图行区间；`replaceLocatedMermaidBlock()` 只替换目标源码区间并重新定位验证。`save.ts` 在读取当前 block 后再执行官方候选验证，验证成功才发起一次事务提交；revision、取消、会话销毁、写入失败或写后校验失败都会保留草稿且不覆盖原文。
`src/adapters/obsidian/block-transaction.ts` 是唯一直接接触 `Editor`/`Vault` 的写回层：有打开的编辑器时使用一次 `Editor.transaction`，无编辑器时使用原子 `vault.process`；写前重新定位并检查 revision，写后重新读取完整文档，只允许目标 block 变化。`visual-editor-save.ts` 将官方 Mermaid parse/render 回调与事务端口组合，不把 Obsidian 对象传入 core。
`visual-mode-modal.ts` 是 Obsidian 模态适配层：从阅读视图或实时预览收到同一个 `OpenVisualModeRequest` 后创建独立 `ObsidianDiagramSurface`，关闭时销毁 viewer、renderer 和观察器；Modal 内的 surface 禁用递归 Visual Mode action，不复制 SVG 或另建编辑状态。放大 surface 使用固定高度 fill 布局，并在满足完整 flowchart 编辑条件时自动进入编辑；不可编辑图型静默保留普通查看，不制造错误状态。编辑会话持续到面板关闭，关闭等同丢弃工作草稿，保存成功后仍保留编辑态；`main.ts` 保持单实例 Modal 并在主题、语言、配色、全局开关和插件卸载时同步处理。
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
