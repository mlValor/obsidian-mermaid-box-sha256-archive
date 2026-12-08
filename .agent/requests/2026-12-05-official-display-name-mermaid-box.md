# 功能需求：正式展示名调整为 Mermaid Box

## 基本信息

- 日期：2026-12-05
- 负责人：MermaidBox 维护者
- 目标版本：`0.3.0`
- 关联 Issue/讨论：`0.2.0` 发布后的产品命名确认

## 用户问题

`0.2.0` 已按 `MermaidBox` 发布。用户确认后续正式展示名应使用带空格的
`Mermaid Box`，以提升品牌可读性，并与自然英文产品名保持一致。

## 目标行为

- Obsidian 社区插件列表、已安装插件详情、设置页标题、启动提示和插件内用户可见文案
  统一显示为 `Mermaid Box`。
- README、下一版本发行说明和面向用户的文档使用 `Mermaid Box`。
- 插件升级后保留原有设置、代码块接管行为和安装目录，不要求用户重新安装。

## 范围

### 包含

- 修改 `manifest.json` 的 `name` 为 `Mermaid Box`。
- 更新 `src/core/i18n/strings.ts` 中的中英文用户可见品牌文案。
- 更新 README 标题、安装说明和面向用户的品牌表述。
- 更新开发 harness 中会展示给维护者的品牌标题。
- 更新下一版本发行说明和发布检查清单中的展示名。

### 不包含

- 不修改插件 ID `mermaid-box`。
- 不修改 npm 包名 `mermaid-box`。
- 不修改 GitHub 仓库名 `obsidian-mermaid-box` 或远程 URL。
- 不重命名 `MermaidBoxPlugin`、`MermaidBoxSettings` 等内部 TypeScript 标识符。
- 不修改 `mermaid-box-*` CSS class、`data-mermaid-box-*` 属性或存储目录。
- 不改写 `0.2.0` 标签、Release 资产和历史发行说明。
- 不为纯命名调整单独发布补丁版本；命名变更随 `0.3.0` 正式发布。

## 与现有基线的关系

- 是否影响全局渲染器开关：否。
- 是否影响阅读视图：仅更新用户可见品牌文案。
- 是否影响实时预览：仅更新用户可见品牌文案。
- 是否影响源码编辑：否。
- 是否影响主题：否。
- 是否影响 i18n：是，中英文品牌文案必须同步更新。
- 是否影响设置迁移：否；插件 ID 和设置键保持不变。

## 验收条件

- [ ] `manifest.json` 的 `id` 仍为 `mermaid-box`，`name` 为 `Mermaid Box`。
- [ ] 插件设置页、启动提示、状态提示和工具栏可见品牌文案均使用 `Mermaid Box`。
- [ ] 英文和中文文案同步更新，没有单语遗漏。
- [ ] README、下一版本发行说明和开发 harness 使用 `Mermaid Box`。
- [ ] 现有 `MermaidBox` 仅保留在内部代码标识、历史文档和历史 Release 中。
- [ ] 从 `0.2.0` 升级时，设置、启用状态、代码块渲染和源码写回均保持正常。

## 测试计划

### 自动测试

- 搜索并审查所有 `MermaidBox` 残留，逐项确认属于内部标识或历史记录。
- 校验 `manifest.json`、`package.json` 和 `versions.json` 的版本及插件的稳定 ID。
- 运行 `npm run build`、`npm run test:core`、`npm run test:mermaid`、
  `npm run test:visual-editor` 和 `git diff --check`。

### Obsidian 手动验证

- 在独立测试库中从 `0.2.0` 升级到包含改名的新版本，确认插件仍被视为同一个插件。
- 检查社区插件列表、插件详情、设置页、启动提示和命令/功能区中的展示名。
- 打开阅读视图与实时预览样例，确认 Mermaid 渲染和源码入口不受影响。

## 风险与回滚

- 主要风险：误改插件 ID、安装目录或设置键会导致 Obsidian 将插件视为新插件，并丢失
  用户的启用状态或设置。
- 回滚方式：只回退用户可见品牌文案和 `manifest.json` 的 `name`；不得通过移动已发布
  标签来回滚。
