# 当前状态

## 发布基线

- 最新稳定版本：`0.2.0`
- `0.2.0` 标签提交：`94e4701`
- `0.2.0` Release：https://github.com/mlValor/obsidian-mermaid-box/releases/tag/0.2.0
- 历史稳定版本：`0.1.0`，提交 `c686642`，标签不可移动
- 当前开发版本：`0.3.0`
- 当前分支：`codex/0.3.0-visual-mode-flowchart-editor`
- 当前状态：0.3.0 功能变更已本地提交；真实 Obsidian 手动矩阵待回填；尚未推送、打标签或发布

## 0.3.0 目标

在不改变普通 Mermaid 查看、平移和缩放体验的前提下，让用户从 Visual Mode
进入 flowchart 编辑状态，通过 Inspector、创建菜单、锚点和内联标签编辑标准
Mermaid 源码，并在官方 Mermaid 验证通过后安全写回原 fenced code block。

## 已完成

- 用户可见展示名改为 `Mermaid Box`；插件 ID、包名、仓库名、安装目录和内部标识保持兼容。
- Visual Mode 默认查看；标题栏铅笔按钮进入编辑；查看态保持 0.2 平移、缩放、适配、复制和导出行为。
- 编辑工具条、右侧 Inspector、窄屏底部 Inspector、源码抽屉和状态栏。
- 节点、边、一层分组选择和 Shift+单击多选。
- 图方向、节点标签/形状、边标签/线型/端点、反向、删除、分组标题/方向和成员编辑。
- 创建节点、连线、空分组；从多选节点创建分组；批量删除。
- 四向锚点拖拽连线、目标高亮、预览线、空白/Escape/pointercancel 取消。
- 双击节点或边标签的内联编辑，覆盖 IME、Enter、Escape 和 blur。
- 只读源码抽屉与实体选择同步、源码行定位、复制工作源码。
- 撤销/重做、自定义保存/放弃/继续编辑对话框、冲突重新加载/复制草稿路径。
- 保存成功刷新正式渲染并返回查看态；保存失败保留 session、选择和草稿。
- Visual Mode 单实例、active leaf 切换、全局开关、插件卸载和资源销毁路径。
- 50/150/300 节点和最多 500 边的生成式测试；大图关闭锚点，超限拒绝结构编辑。
- 0.3 manifest、README、架构、i18n、harness、手动矩阵和中英文文案。

## 0.3.0 支持范围

- 目标图型：经典 `flowchart` / `graph`。
- 可渲染并编辑 14 种 Mermaid 12.4 官方 handler 存在的经典形状。
- Mermaid 12.4 的 `(-Ellipse-)` 虽能 parse，但官方 renderer 返回
  `No such shape: ellipse`；0.3 将其作为受保护只读语法，不暴露创建/切换入口。
- 支持 normal/dotted/thick 线型和 Mermaid 允许的箭头、圆点、交叉、双向配对。
- 支持一层 `subgraph`；嵌套分组、`style/linkStyle`、`click/href`、directive、
  节点组、边链和 metadata/icon/image 节点安全降级或保护。
- 节点 ID 改名、复制粘贴、嵌套分组和完整 class/style 编辑器不在 0.3 范围。

## 架构边界

- Markdown 中的标准 `mermaid` block 是唯一真源。
- 不写回节点坐标、锚点方向、缩放、平移、选择或编辑会话。
- `src/core`、`src/ui`、`src/types` 不导入 Obsidian。
- `core/ui/types` 不使用 `any`、`@ts-ignore` 或 `@ts-nocheck`。
- 所有写操作生成 `SourceEdit[]`，经 session、validation、revision 检查和单次事务写回。
- 选择 overlay 位于 Mermaid SVG 外部；导出继续使用清洗后的官方 SVG。

## 验证结果

```text
npm run build                 PASS
npm run test:core             PASS
npm run test:mermaid          51/51 valid, 4/4 expected-invalid PASS
npm run test:visual-editor    13 fixtures, 3 variants, 3 generated sizes PASS
git diff --check              PASS（仅既有 CRLF 警告）
```

- 浏览器 harness 实测 14 种可渲染形状、连线预设和一层分组。
- 浏览器 harness 实测确认 ellipse 语法存在官方 renderer 缺陷并已降级。
- 300 节点/500 边自动记录：约 3.3ms 解析、7.8ms 单节点编辑（当前机器单次记录）。
- DOM 测试覆盖编辑、选择、多选、内联标签、保存和工作区销毁闭环。

## 未验证项

- 真实 Obsidian 的 `test-vault/visual-editor-0.3-manual.md` 全矩阵尚未执行。
- 需要用户控制的测试库回填 Reading view、Live Preview、保存事务、Modal 焦点、
  多窗格冲突、IME、触控、320px 窄窗格、主题/语言刷新和插件卸载结果。
- 浏览器 harness 不能替代 Obsidian `Editor.transaction`、`vault.process`、
  Modal 生命周期和宿主滚动容器。

## 下一步

1. 将 `0.3.0` 开发构建同步到用户测试库，完全重启 Obsidian 后执行手动矩阵。
2. 修复真实宿主中发现的 P0/P1 问题并回填 `visual-editor-0.3-manual.md`。
3. 手动矩阵通过后执行版本升级、完整发布门槛、不可变 `0.3.0` 标签和 Release。
4. 不移动 `0.1.0` 和 `0.2.0` 标签。
