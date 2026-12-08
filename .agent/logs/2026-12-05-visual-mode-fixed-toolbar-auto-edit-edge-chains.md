# 实现记录：放大视图固定工具条、自动编辑与边链兼容

## 基本信息

- 日期：2026-12-05
- 关联需求：`.agent/requests/2026-12-05-visual-mode-fixed-toolbar-auto-edit-edge-chains.md`
- 目标版本：0.3.0
- 分支/提交：`codex/0.3.0-visual-mode-flowchart-editor`，待提交

## 改动模块

- `src/core/visual-editor/flowchart/`
- `src/ui/viewer/`
- `src/ui/visual-editor/workspace.ts`
- `src/adapters/obsidian/`
- `styles.css`
- `scripts/`、`test-vault/` 与 `.agent/`

## 实现摘要

边链解析已改为节点表达式列表加连接符列表；顶层解析器按 `chainIndex`
生成独立物理边，并保留两端表达式区间。边删除在首段、中段和尾段采用不同
最小编辑：中间段通过换行拆成两条合法语句，不再删除整行。

Visual Mode Modal 现在使用 Viewer `fill` 布局。标题、编辑工具条和状态栏固定，
画布占据剩余高度并自行承接缩放/平移；普通阅读视图和 Live Preview 仍使用自然高度。
兼容 flowchart 自动进入编辑，不兼容图型静默降级到普通查看，标题区铅笔入口已移除。

后续真实宿主验证发现 Live Preview fenced source 会去掉末尾结构换行，但
`sourceTo` 仍指向换行之后，导致自动进入编辑时快照长度校验失败，并让 Modal
停在空白画布。现在由纯函数 `readMermaidSourceSlice()` 统一返回“去掉结构换行后的
文本 + 精确 sourceFrom/sourceTo”，Live Preview 与保存定位共用该契约；自动编辑
创建快照失败时也会静默保留查看态，不再让 Modal 打开过程抛出异常。

非可编辑图型不再创建 `VisualEditorWorkspace`，而是由 `canOpenVisualEditor()`
判定后直接使用普通放大 Viewer。此前 sequenceDiagram 等图型虽然不会真正进入编辑，
仍会进入编辑工作区的 fill 尺寸计算，最终出现 1% 空白画布。现在这类图表复用已经
验证过的 Viewer fill 布局；Modal 外层 overflow、宽高链也增加了明确的 100% 约束。

针对真实宿主中的后续反馈：

- Viewer transform 改为按动画帧合并的 `translate3d + scale`，并在交互停止后执行一次
  不可见尺度的同步重绘；SVG 使用 geometric precision、3D transform 和独立合成层，
  避免平移/缩放期间文字与图形短暂错位。
- 实体命中层移除会触发 Obsidian 黑色悬浮提示的 `aria-label`，改用隐藏
  `aria-labelledby` 文本，既保留键盘/读屏名称，也不显示额外注释框。
- Viewer 同时观察 root 和 viewport；fill 测量以 root 扣除工具条/状态栏作为后备，
  工具条显隐会主动重新布局。保存或取消编辑切回查看态时不再缩到 1% 白屏。
- 移除导致文字在缩放后栅格化变糊的 `will-change`/3D 合成提升，继续使用逐帧 2D
  transform 和停止后的同步重绘，在高倍率下兼顾文字清晰度与对齐。
- flowchart parser 现在识别并保护 Mermaid 文件头 YAML frontmatter，允许
  `config.layout`、`flowchart.curve` 等官方配置存在，同时只编辑其后的
  `flowchart`/`graph` 源码区间。

针对后续真实反馈又完成了两项结构性修复：

- 取消编辑不再只销毁 session。`requestExit()`、Modal 关闭和源码入口会区分
  clean/saved/discarded 结果；除已保存路径外，取消都会读取 session 的
  `originalSource`，先重新渲染并刷新 Viewer，再切回查看态。因此取消会明确撤销
  工作源码，并修复编辑后返回查看态时的空白/1% 画布。
- 选择命中层不再 append 到 Viewer viewport 后用 `getBoundingClientRect()` 追着
  camera 重算。overlay 现在位于 `.mermaid-box-rendered` 世界容器内，和官方 SVG
  一起接受相同 `translate + scale`；命中元素只计算一次内容坐标，滚轮和平移不再
  重建 overlay。连接预览和内联输入框也改用 overlay 的局部坐标。
- 真实反馈中的节点点击偶发失效已定位为 pointer capture 时序问题：鼠标在命中层
  pointerdown 时立即把指针捕获到 viewport，后续原生 click 可能以 viewport 为
  目标，节点的 click listener 因而不稳定触发。现在只记录拖动起点，超过 5px
  阈值、确认开始平移后才捕获 pointer；拖动后的误触 click 仍会被抑制。
- 取消编辑空白的真实根因已定位到 Visual Editor 工作区的 CSS Grid 自动排布。
  查看态隐藏编辑工具条后，画布主体成为第一个可见 grid item 并被自动放入
  `auto` 行，状态栏进入 `minmax(0, 1fr)` 行；结果是 viewport 高度为 `0px`，
  “已保存”贴在顶部，Modal 其余区域全空。现在工具条、画布主体、源码抽屉和状态栏
  分别固定 `grid-row: 1/2/3/4`，隐藏任意控件都不会改变其他区域的行位。
- 连线锚点命中区和交互门槛已收紧：圆形按钮从 `0.7rem` 缩至 `0.6rem`，
  透明扩展从四周 `0.65rem` 缩至 `0.28rem`；连接必须拖动至少 `8px`，并且
  目标节点不能等于源节点。误触锚点不再创建自环，也不会因 Mermaid 重排造成
  画布缩放/偏移突跳。

参考 Merlay `selectionHalo`/camera 分层思路，但未复制其源码：本实现保留自有
VisualEditorWorkspace 结构和命中元素，只采用“高亮处于图表同一坐标系”的结构原则。

## 关键决策

- 决策：Modal 使用 Viewer 的可选 `fill` 布局，普通文档流继续使用自然高度。
- 原因：避免“放大”与阅读视图承担相反的高度策略。
- 替代方案：直接给 Modal 子元素加 `overflow: hidden`；会裁切图表且无法形成节点编辑器式画布。
- 风险：需要真实 Obsidian 验证 Modal 内容区高度继承。

- 决策：边链中的每条连接符都成为独立 `FlowchartEdge`。
- 原因：实体映射、选择、标签和线型操作需要物理连线级身份。
- 替代方案：把整条链当作单一实体；无法支持单段编辑。
- 风险：删除中间边必须拆分语句并保持换行、缩进和其余语法。

## 验证结果

```text
npm run build
npm run test:core
npm run test:mermaid
npm run test:visual-editor
git diff --check
```

- 构建：PASS
- Core/Viewer：PASS
- Mermaid 测试：54/54 valid PASS，4/4 expected-invalid PASS
- Visual editor baseline：14 fixtures、3 source variants、3 generated sizes PASS
- Browser harness：固定画布工具栏在 3 次放大后位置不变，页面 `scrollY=0`，
  画布内部 `scrollTop=0`；边链 fixture 为 `mapped (11 nodes, 10 edges)`；
  分组边链 fixture 为 `mapped (7 nodes, 6 edges)`。
- 非流程图 harness：sequenceDiagram 使用普通 fill Viewer，视口 `552 x 473`、
  内容 `850 x 523`、`fit page` 缩放 `59.3%`，没有 1% 空白画布。
- 测试库同步：`main.js`、`manifest.json`、`styles.css` 与工作区构建 SHA-256 一致。
- 新增 Live Preview 尾换行回归：LF、CRLF 两种 source slice 均满足
  `sourceTo - sourceFrom === text.length`。
- 新增取消编辑 DOM 回归：编辑后选择 Discard，恢复原源码、重新调用 renderer
  并退出编辑态。
- 新增选择 overlay 结构回归：命中层父元素必须是与 SVG 共用 transform 的
  `.mermaid-box-rendered`，不再挂在 viewport 独立坐标系中。
- 真实 Chromium + 官方 Mermaid SVG 回归：节点命中框在初始、滚轮缩放后和左键
  平移后的相对位置/尺寸差均为 `0px`；取消编辑后编辑态关闭、原标签恢复，渲染 SVG
  尺寸为 `552 × 64`，没有空白画布。
- 真实 Chromium 物理鼠标单击回归：修复前为 `selectedAfter: false`、Inspector
  为 `Diagram`；修复后为 `selectedAfter: true`、Inspector 为 `Node: A`。自动测试
  同时断言 pointerdown 捕获次数为 0、越过拖拽阈值后才变为 1。
- Modal 高度链 Chromium 回归：修复前取消编辑后 workspace rows 为
  `42.78px 303.89px 0px 0px`，viewport 高度为 `0px`；固定 `grid-row` 后完整
  回归通过，取消后 SVG、viewport、缩放选择框和查看态工具条均保持正常。
- 自动测试新增锚点静止点击和同节点释放回归，并验证源码中的自环边仍可通过
  `deleteFlowchartEdge()` 正常删除。
- 未验证项：真实 Obsidian Modal 滚动容器、触控板、移动端窄屏；需完整重启后回填
  `visual-editor-0.3-manual.md` 的 C02、C06、C19-C22、C24、C27、C28。

## 遗留问题

- 完整重启 Obsidian 后回填真实宿主手动矩阵。

## 回滚说明

- 回退本次独立改动即可；不涉及版本元数据、设置结构或用户数据迁移。

## 2026-12-06 持续编辑与 draw.io 手感重构

本轮把 Visual Editor 从“查看态/编辑态切换”收敛为持续节点编辑器：

- `VisualEditorWorkspace` 只在兼容 flowchart 中创建；`autoEnterEdit` 打开后直接
  进入编辑态。源码由工具条 Source 开关展开为只读工作源码抽屉，不再在 Inspector
  重复放置原生源码按钮。
- 删除取消编辑入口和保存/放弃/继续编辑对话框。保存成功后调用 `markSaved()`、
  清空选择并保持编辑态；关闭 Modal 由宿主直接销毁 session，等同丢弃工作草稿。
- 工具条新增/保留 Undo/Redo 按钮，并在 document 捕获阶段处理
  `Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z`、`Ctrl/Cmd+Y`；输入框、文本域、可编辑区域
  聚焦时跳过拦截。撤销/重做后同步重绘 SVG 和工具条禁用状态。
- 按钮点击通过捕获阶段记录一次清除事务；操作完成后清空选择，保证 Inspector
  不会长期保留一个已经结束的选中模式。空白画布点击也回到 Diagram Inspector。
- 左侧 shape library 暴露 14 种可渲染 flowchart 形状和分组入口；右侧 Inspector
  在节点、边、分组、多选和空选择之间切换。所有操作仍编译为 `SourceEdit[]`。
- 空白画布右键菜单已预埋 New node / New edge / New group；实体右键被排除。
- 参考 draw.io 的选择/Inspector/图形库/连线交互结构，但未复制其源码。Mermaid
  布局仍由官方渲染器决定，不写节点坐标，不创建第二套图形数据模型。

### 新增验证

- DOM 回归：保存后保持编辑态且 dirty=false；关闭回调不走旧对话框；按钮操作清空
  Inspector；Source 开关不影响工作草稿；Undo/Redo 按钮和快捷键均可恢复源码。
- DOM 回归：左侧图形库数量、空白右键菜单、实体右键不误触、节点选择与 pointer
  capture 阈值、同节点连线不产生自环。
- 独立无头 Chrome 在默认宽度、760px 和 320px 下回归：Visual Editor 自动进入编辑，
  无旧 Cancel 按钮；Source 开关会打开工作源码并清空选择；空白右键可打开菜单且
  实体右键不误触；节点选中框在 wheel zoom 和 pan 后与 SVG 节点保持亚像素级相对
  位置/尺寸差；保存后仍在编辑态，`isDirty=false`，并保留新标签。
- 同步测试库并通过源/目标 SHA-256 核对：
  `main.js 1A1D3693B2509ABAD4592B868FFAB96CA985FAF18A0679E6876A86E5C41F9660`、
  `styles.css FD66364843A02DB3652816A52BDD87EB829F6A0383C4326F673E4039CB60647A`、
  `manifest.json 59B2C07A15BD859AA55DD3F9AAF2717402CDA972B21DE2B9DE32C18FEB755A38`。
- 完整门槛仍为 `npm run build`、`npm run test:core`、`npm run test:mermaid`、
  `npm run test:visual-editor` 和 `git diff --check`。

## 2026-12-06 直接编辑、全图形与 Inspector 样式补齐

本轮继续按用户反馈补齐持续编辑体验：

- 兼容 flowchart 的 Visual Mode 继续由 `autoEnterEdit: true` 直接进入编辑；
  `Source` 工具条按钮只切换底部只读工作源码抽屉。非 flowchart 继续使用普通
  fill Viewer，不创建编辑工作区。
- document 捕获阶段新增 Delete/Backspace 快速删除。节点删除会连带删除相连连线，
  连线删除只删除目标边，分组删除只删除容器；文本输入、下拉框和 contenteditable
  聚焦时不拦截快捷键。
- Inspector 将节点/分组操作明确区分为“移出分组”和“删除分组”，并增加可见说明；
  分组成员行改为“移除成员”，避免把“移出成员”误解成删除节点。
- 左侧图形库、右侧 Inspector、下方源码抽屉加入 pointer capture 拖拽调整尺寸，
  分别限制在 128-288px、240-448px、128-448px；CSS Grid 固定工具条、画布、
  下方调整柄、源码抽屉和状态栏为 `1/2/3/4/5` 行，隐藏控件不会压缩画布。
- 线型、起点、终点、箭头在工具条、Inspector 和新建连线对话框中统一为符号按钮；
  创建连线不再使用文字 `<select>`。
- `src/core/visual-editor/flowchart/shapes.ts` 以 Mermaid 12.4 `shapesDefs` 的 53 个
  官方 short name 为基准，加上 14 种经典 bracket 形状去重后形成可创建集合。
  metadata 节点使用 `A@{ shape: fork, label: "Fork" }` 写回，经典形状继续使用原有
  bracket 语法；`ellipse` 仍因官方 renderer 缺少 handler 保持受保护。
- Inspector 增加节点、分组、连线的填充色、边框/线条色、文字颜色和线条宽度。
  写回使用 `style ID ...` 和 `linkStyle index ...`，不增加节点坐标或第二套图形模型。
- 新增 `visual-editor-0.3-all-shapes.md`，覆盖全部 53 个官方 shape；core 测试逐项
  执行 shape 切换和重解析。

验证记录：

```text
npm run build                 PASS
npm run test:core             PASS
npm run test:mermaid          55/55 valid，4/4 expected-invalid PASS
npm run test:visual-editor    15 fixtures、3 variants、3 generated sizes PASS
git diff --check              PASS（仅 CRLF 警告）
```

- 浏览器 harness `allShapes` fixture 实际渲染 53 个节点，诊断结果为
  `visual mapping: mapped (53 nodes, 0 edges)`，无 mapping reason。
- 浏览器 harness 实际验证 `style A ...` 和 `linkStyle 0 ...`：节点 shape 元素获得
  `fill:#ffeedd`、`stroke:#334455`、`stroke-width:3px`，边 path 获得
  `stroke:#cc3300`、`stroke-width:4px`，渲染状态为 `Rendered successfully.`。
- 自动 DOM 回归新增 Delete 快捷键、左侧 resize handle、Source drawer 行位和
  所有官方 shape 的可解析/可切换覆盖。
- 未验证项：真实 Obsidian 中的面板拖拽、Delete 焦点行为、53 个图形按钮逐项点击，
  以及用户测试库中样式保存后的视觉回填。
