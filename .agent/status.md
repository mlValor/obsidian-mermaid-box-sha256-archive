# 当前状态

## 发布基线

- 最新稳定版本：`0.2.0`
- `0.2.0` 标签提交：`94e4701`
- `0.2.0` Release：https://github.com/mlValor/obsidian-mermaid-box/releases/tag/0.2.0
- 历史稳定版本：`0.1.0`，提交 `c686642`，标签不可移动
- 当前开发版本：产品 `0.3`，Obsidian 技术版本 `0.3.0`
- 当前分支：`codex/0.3.0-visual-mode-flowchart-editor`
- 当前状态：0.3.0 功能与发布自动化已准备；真实 Obsidian 手动矩阵待回填；尚未推送、打标签或发布

## 0.3.0 目标

在不改变普通 Mermaid 查看、平移和缩放体验的前提下，让用户从 Visual Mode
进入 flowchart 编辑状态，通过 Inspector、创建菜单、锚点和内联标签编辑标准
Mermaid 源码，并在官方 Mermaid 验证通过后安全写回原 fenced code block。

## 已完成

- 用户可见展示名改为 `Mermaid Box`；插件 ID、包名、仓库名、安装目录和内部标识保持兼容。
- Visual Mode 对兼容 flowchart 自动进入编辑；不可编辑图型静默保留普通查看，不再要求标题栏铅笔按钮。
- 放大 Modal 使用固定高度 fill 画布，标题、工具条和状态栏固定，外层不产生 Modal 级滚动条。
- 边链解析为独立物理边，支持选择、标签/线型编辑和单段删除；中间段删除会安全拆分语句。
- Live Preview 尾换行已纳入 source slice 契约，修复自动编辑时 `sourceFrom/sourceTo`
  长度不一致导致 Modal 空白的问题。
- 不满足完整编辑条件或超过结构编辑阈值的图型不再创建 Visual Editor Workspace，
  直接使用普通 fill Viewer；sequenceDiagram 等图型的 1% 空白画布问题已消除。
- 缩放/平移 transform 按帧合并并在停止后强制同步重绘；实体悬浮层不再通过
  `aria-label` 触发 Obsidian 黑色注释框；工具条显隐会重新测量 fill 画布。
- 关闭放大面板直接丢弃工作 session，不写入笔记；可编辑 flowchart 在面板存活期间
  始终处于编辑态，保存后仍停留在编辑态，不再出现“保存/放弃/继续编辑”取消对话框。
- Visual Editor 工作区为工具条、画布主体、下方面板调整柄、源码抽屉和状态栏固定了
  `grid-row` `1/2/3/4/5`。查看态隐藏工具条时，画布不再被 CSS Grid 自动排布挤到 `auto` 行，
  修复退出编辑后 viewport 高度变成 `0px`、状态栏贴在顶部的真实宿主空白问题。
- 节点、边和分组命中层已移入 `.mermaid-box-rendered` 世界容器，与 SVG 共用同一
  `translate + scale` transform；滚轮缩放和平移不再依赖逐帧重算独立浮层坐标。
- Mermaid 异步渲染完成后，宿主会显式调用 `refreshRenderedEntities()`；首次打开
  可编辑 flowchart 不再需要点击 Source 才建立节点/边/分组命中层。
- 鼠标/笔在节点上按下时不再提前把 pointer capture 绑到 viewport；只有移动超过
  拖拽阈值、真正开始平移后才捕获，避免原生 click 被 viewport 吞掉导致节点选择
  偶发失效。拖动开始后仍会抑制误触 click。
- Mermaid YAML frontmatter 可作为受限配置区解析，`config.layout` 等官方配置不会
  阻止 flowchart 进入 Visual Mode；图级 Inspector 可最小化编辑
  `config.flowchart.curve`，其余 frontmatter 保持原样。
- 编辑工具条、左侧图形库、右侧 Inspector、窄屏底部 Inspector、源码抽屉和状态栏。
- 兼容 flowchart 的 Visual Mode 直接进入编辑；`Source` 按钮只切换下方只读工作源码
  抽屉，不再承担进入编辑的职责。
- Delete/Backspace 快速删除当前节点、连线或分组；文本输入控件聚焦时不拦截。
- “移出分组/移除成员”与“删除分组”语义区分并在 Inspector 中显示说明。
- 左侧图形库、右侧 Inspector、下方源码抽屉均可拖动调整尺寸，并设置合理上下限。
- 线型、起点、终点和箭头统一为符号按钮，新建连线对话框也不再使用文字下拉框。
- 图形库覆盖 Mermaid 12.4 `shapesDefs` 的 53 个官方 flowchart shape short name；
  经典 14 种 bracket 形状继续兼容，全部官方 shape 已通过真实浏览器 SVG 渲染。
- 节点、连线和分组 Inspector 支持填充色、边框/线条色、文字颜色和线条宽度；
  写回标准 `style`/`linkStyle`，不引入第二套样式模型。
- 连线选择 ID 统一使用解析结果的全局边索引；同一 from/to 的多条边、边链和
  self-loop 均可独立选择、修改颜色/粗细/线型并 Delete 删除。
- 节点锚点拖回自身可创建标准 Mermaid self-loop；未越过 8px 阈值的静止点击仍
  不创建边。
- 新增/连线/样式操作重新渲染后使用 `refreshLayoutPreservingView()` 保留当前
  缩放、fit mode 和平移，不再跳回居中视图。
- 线型、起点和终点改为紧凑符号下拉；左侧 64 个形状按钮改为内联 SVG 图标，
  不再因 `clip-path` 丢失边框。
- 节点悬浮/选中时显示分组成员拖拽柄，可拖入分组、拖出到空白或直接移动到另一个
  分组；所有移动仍只生成标准 Mermaid 源码编辑。
- 分组 Inspector 移除不稳定的方向下拉；图级方向仍保留。
- 节点和分组 ID 可编辑；节点 ID 改名级联更新声明、引用、边端点、`style` target
  和已解析的 `class` 引用，并作为单个 Undo 操作。
- `linkStyle default` 作为可继承的默认连线样式解析；单边覆盖会创建独立
  `linkStyle N`，不会删除默认规则。
- 连线线型、起点 marker 和终点 marker 使用完整的 Mermaid 12.4 合法组合生成；
  非空起点与终点会成对使用相同 marker，因为 Mermaid 只在这种组合下绘制
  start marker；终点单边 arrow/circle/cross 仍可独立配置。
- 渲染错误卡片新增错误文本复制按钮。
- 源码抽屉开关会保留当前 scale、fit mode 和 translation。
- 分组成员拖拽增加 grabbing 光标和跟随指针的虚线节点 ghost。
- 放大 Modal 标题栏支持指针拖动，关闭按钮仍保持独立交互。
- 分组、边、节点命中层使用显式层级，按节点 > 连线 > 分组选择；分组完整背景
  可点击，Mermaid 原生分组标题保持可见。
- 图级 Inspector 支持全部 Mermaid 12.4 flowchart curve 值，并可恢复 Mermaid 默认。
- 跨组边命中宽度增加并围绕细线居中扩展；单轴尺寸为 0 的水平/垂直路径仍可建立
  命中层，避免分组覆盖或细线命中框偏侧导致无法选中。
- 鼠标左键和滚轮键按住都可拖动画布。
- 中文 curve/stroke/marker 选项使用 `中文(englishValue)` 格式；当
  `config.layout: elk` 时 curve 控件禁用并说明 Mermaid ELK 会忽略该配置。
- 图级 Inspector 可选择 Mermaid 默认 ELK 或 Dagre；未显式写 layout 时按
  Mermaid 12.4 默认 ELK 处理，仅 Dagre 启用 curve。`TB` 与 `TD` 是同一
  自上而下方向的别名。
- Viewer 与 Visual Editor 工具栏提供共享的背景网点开关；网点只属于查看状态，
  不写入 Markdown。外层导出菜单和画布右键菜单均提供 MMD，右键 Copy 区域只包含
  Mermaid 源码与 2× PNG 图表图片。
- 放大 Visual Mode 默认开启网点；普通 Reading view 和 Live Preview 文档流仍默认
  关闭，用户可在两处用同一按钮切换。
- Diagram colors 已补齐 Mermaid 12.4 官方 `neo`、`neo-dark`、`redux`、
  `redux-dark`、`redux-color` 和 `redux-dark-color`，并保留自动明暗的
  Official Mermaid default。类型定义中的 `null` 不是调色板，不作为独立选项。
- Mermaid SVG 渲染器已拆为宿主无关的 `src/ui/mermaid/diagram-renderer.ts`；
  Obsidian CSS 采样和主题适配仅存在于 `src/adapters/obsidian/mermaid-runtime.ts`，
  根目录 runtime 只保留兼容导出。
- 节点、边、一层分组选择和 Shift+单击多选。
- 图方向、节点标签/形状、边标签/线型/端点、反向、删除、分组标题/方向和成员编辑。
- 创建节点、连线、空分组；从多选节点创建分组；批量删除。
- 四向锚点拖拽连线、目标高亮、预览线、空白/Escape/pointercancel 取消。
- 双击节点或边标签的内联编辑，覆盖 IME、Enter、Escape 和 blur。
- 只读源码抽屉与实体选择同步、源码行定位、复制工作源码。
- 撤销/重做按钮与 `Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z`、`Ctrl/Cmd+Y` 快捷键。
- 空白画布右键菜单；任意按钮操作后清除当前选择，选中态不会无限保留。
- 保存成功刷新正式渲染并保持编辑态；保存失败保留 session、选择和草稿；关闭面板等同丢弃。
- 冲突时仍支持重新加载当前源码或复制工作草稿。
- Visual Mode 单实例、active leaf 切换、全局开关、插件卸载和资源销毁路径。
- 50/150/300 节点和最多 500 边的生成式测试；大图关闭锚点，超限拒绝结构编辑。
- 0.3 manifest、README、架构、i18n、harness、手动矩阵和中英文文案。

## 0.3.0 支持范围

- 目标图型：经典 `flowchart` / `graph`。
- 可渲染并编辑经典 14 种 bracket 形状，以及 Mermaid 12.4 `shapesDefs` 暴露的
  53 个官方 metadata shape short name；去重后图形库共 64 个形状按钮。
- Mermaid 12.4 的 `(-Ellipse-)` 虽能 parse，但官方 renderer 返回
  `No such shape: ellipse`；0.3 将其作为受保护只读语法，不暴露创建/切换入口。
- 支持 normal/dotted/thick 线型和 Mermaid 允许的箭头、圆点、交叉、双向配对。
- 四向连线锚点缩小了可视按钮和透明命中区；按下后必须拖动至少 `8px`。拖动
  回到起点会创建 self-loop，静止误触不会创建边。
- 支持一层 `subgraph` 与 node chain；`style`/`linkStyle` 可由 Inspector 创建和更新；
  嵌套分组、`classDef/class`、`click/href`、directive、节点组和 icon/image 等复杂
  metadata 仍安全降级或保护。
- YAML frontmatter `config` 可被识别并交给官方 Mermaid 渲染；当前只提供
  `config.flowchart.curve` 的可视化编辑，不提供 themeVariables 或其他 YAML 配置
  编辑器。节点、边颜色和线宽可通过 Inspector 写回 `style`/`linkStyle`；
  `classDef/class` 仍受保护。
- 复制粘贴、嵌套分组、完整 `classDef` 样式编辑器和连线私有 ID 不在 0.3 范围。

## 架构边界

- Markdown 中的标准 `mermaid` block 是唯一真源。
- 不写回节点坐标、锚点方向、缩放、平移、选择或编辑会话。
- `src/core`、`src/ui`、`src/types` 不导入 Obsidian。
- `core/ui/types` 不使用 `any`、`@ts-ignore` 或 `@ts-nocheck`。
- 所有写操作生成 `SourceEdit[]`，经 session、validation、revision 检查和单次事务写回。
- 选择 overlay 不写入 Mermaid SVG，但与 SVG 同处 `.mermaid-box-rendered`
  变换容器；导出继续使用清洗后的官方 SVG。

## 验证结果

```text
npm run build                 PASS
npm run test:core             PASS
npm run test:mermaid          58/58 valid, 4/4 expected-invalid PASS
npm run test:visual-editor    15 fixtures, 3 variants, 3 generated sizes PASS
npm run test:release          PASS
git diff --check              PASS（仅既有 CRLF 警告）
```

- 浏览器 harness 实测全部 53 个官方 Mermaid 12.4 metadata shape，诊断结果为
  `mapped (53 nodes, 0 edges)`；同时实测 `style` 和 `linkStyle` 的颜色/线宽写入
  官方 SVG。
- 浏览器 harness 实测固定画布放大 3 次后页面与画布滚动位置均保持为 0；
  边链为 `mapped (11 nodes, 10 edges)`，分组边链为 `mapped (7 nodes, 6 edges)`。
- 浏览器 harness 实测确认 ellipse 语法存在官方 renderer 缺陷并已降级。
- 真实 Chromium + 官方 Mermaid SVG 回归确认节点选择框在滚轮缩放和左键平移前后
  与节点保持 `0px` 相对位置/尺寸差；取消编辑后恢复原标签，SVG 尺寸 `552 × 64`。
- 真实 Chromium 物理鼠标事件回归确认节点单击从 `selected: false / Diagram`
  变为 `selected: true / Node: A`；拖拽阈值前 `setPointerCapture` 调用数为 0，
  超过阈值后才调用 1 次。
- 使用与 Obsidian Modal 相同的 flex/grid 高度链复现并验证：修复前退出编辑后
  viewport 高度为 `0px`、状态栏顶部等于 viewport 底部；固定网格行位后，完整
  Chromium 回归中的缩放、平移和选择框同步全部通过。
- 300 节点/500 边自动记录：约 3.3ms 解析、7.8ms 单节点编辑（当前机器单次记录）。
- DOM 测试覆盖持续编辑、选择、多选、内联标签、保存后保持编辑态、关闭不弹旧对话框、
  Undo/Redo 按钮与快捷键、Delete 删除、按钮清空选择、左侧图形库、三处 resize
  handle、空白画布右键菜单、选择 overlay 与 SVG 共用父级变换容器，以及工作区销毁闭环。
- 独立无头 Chrome 在默认宽度、760px 和 320px 下已验证 Source 开关、空白右键菜单、
  按钮清空选择、保存后保持编辑态，以及 wheel zoom / pan 前后的选择框相对位置和
  尺寸差保持在亚像素误差内。
- 最新构建已同步到 `E:\Work\Test\.obsidian\plugins\mermaid-box`，源/目标 SHA-256 一致：
  `main.js 15143F57...33D4D`、`styles.css 34D70FA2...40E5`、
  `manifest.json 59B2C07A...5A38`。
- DOM 回归新增延迟 SVG 实体刷新、分组成员拖拽、self-loop、全局边 ID、
  `linkStyle default`、节点/分组 ID 改名和 Viewer 视图保持场景。
- 0.3.0 收尾回归新增放大视图网点默认开启、普通 Viewer 默认关闭、全部 11 个
  强制官方 Mermaid 主题的实际 SVG 渲染、主题设置归一化，以及 `core/ui/types`
  的 Obsidian import 边界检查。
- Release 策略采用产品版本 `x.y`、Obsidian 技术版本 `x.y.0`；普通小修复留在
  `main`，不单独发布 patch，紧急兼容/安全修复除外。
- 新增 release metadata 校验、CI workflow 和 tag 触发的 GitHub Release
  workflow；Release 自动生成 `main.js`、`manifest.json`、`styles.css` 草稿资产。
- `RELEASING.md` 已记录 GitHub Release、artifact attestation 和 Obsidian
  Community Directory 首次提交步骤。
- 新增 48 种 connector 组合、独立起止 marker、curve 配置插入/替换/移除、
  源码抽屉 camera 保持、成员拖拽 ghost、错误文本复制、跨分组边映射和
  group/edge/node 命中层级回归。

## 未验证项

- 真实 Obsidian 的 `test-vault/visual-editor-0.3-manual.md` 全矩阵尚未执行；
  最新构建已同步到 `E:\Work\Test\.obsidian\plugins\mermaid-box`，需完整重启后回填。
- 需要用户控制的测试库回填 Reading view、Live Preview、保存事务、Modal 焦点、
  多窗格冲突、IME、触控、320px 窄窗格、主题/语言刷新和插件卸载结果。
- 浏览器 harness 不能替代 Obsidian `Editor.transaction`、`vault.process`、
  Modal 生命周期和宿主滚动容器。

## 下一步

1. 完全重启 Obsidian，回填 `test-vault/visual-editor-0.3-manual.md`。
2. 修复真实宿主中发现的 P0/P1 问题并重新运行完整门槛。
3. 合并到 `main`，推送并创建不可变 `0.3.0` tag；Release 标题使用 `Mermaid Box 0.3`。
4. 检查 draft Release 的 attestation 和三个附件，发布 Release。
5. 登录 `community.obsidian.md`，关联 GitHub 账号并提交插件。
6. 不移动 `0.1.0` 和 `0.2.0` 标签。
