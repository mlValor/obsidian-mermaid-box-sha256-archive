# MermaidBox Development Rules

本文件是 MermaidBox 仓库的强制工程规范。开始任何修改前，必须先阅读本文件和 `.agent/README.md`；涉及架构、功能设计或发布时，还要阅读 `.agent/architecture.md` 与 `.agent/quality-gates.md`。

如果任务要求与本文件冲突，以用户本次明确要求为最高优先级，但必须在实现日志中记录冲突、取舍和潜在风险。不得静默绕过这些约束。

## 1. 产品目标与不可破坏的基线

MermaidBox 的目标是：在 Obsidian 中接管标准 `mermaid` fenced code block，并使用插件打包的官方 Mermaid 渲染器完成渲染。

以下行为属于已发布基线，任何改动都不得无故破坏：

1. 只接管标准 `mermaid` 代码块，不引入私有代码块语言或私有语法。
2. 默认使用插件依赖中的官方 Mermaid，不依赖 Obsidian 内置 Mermaid 的具体版本。
3. 提供全局渲染器开关；关闭后必须恢复 Obsidian 自带渲染行为，不能继续吞掉代码块。
4. 阅读视图和实时预览都必须能够渲染标准 Mermaid 代码块。
5. 必须保留 Mermaid 源码编辑入口，不能因为替换渲染而失去可编辑性。
6. 支持跟随 Obsidian 明暗主题，同时允许选择 Mermaid 官方主题。
7. 用户界面支持英文、中文以及跟随 Obsidian 当前语言。
8. 渲染失败时显示可读错误，并保留用户源码和恢复编辑的能力。

`0.1.0` 是首个已发布基线，标签指向 `c686642`。`0.2.0` 标签指向 `94e4701`。
不得移动、删除或重新指向已发布标签。后续版本必须通过新的版本号和新的标签发布。

## 2. 源码是唯一真源

- Mermaid 代码块文本是图表布局和内容的唯一真源。
- 不得把节点坐标、编辑器状态或私有元数据写回用户笔记。
- 不得通过隐藏注释锁死源码，也不得维护与源码不一致的平行图表模型。
- 任何设置、缓存或临时渲染结果都必须可以从源码和设置重新构建。

## 3. 架构边界与演进规则

当前 `0.1.0` 是小型扁平基线：

```text
main.ts             Obsidian 入口、阅读视图接入、设置页和生命周期
live-preview.ts     CodeMirror 实时预览接入
mermaid-runtime.ts  官方 Mermaid 渲染与主题映射
i18n.ts             中英文文案和语言解析
styles.css          插件样式
scripts/            自动验证脚本
test-vault/         Mermaid 回归样例
```

扁平文件是历史兼容结构，不代表可以继续无限扩张。

当任务增加一个独立子系统、复杂交互或跨模块状态时，目标目录必须逐步迁移为：

```text
src/
├── core/                 纯 TypeScript：渲染配置、主题解析、i18n、领域模型
├── ui/                   纯 DOM：不依赖 Obsidian API 的交互组件
├── adapters/obsidian/    唯一允许依赖 Obsidian API 的宿主适配层
├── types/                层间契约和普通数据结构
└── main.ts               最小插件组装入口
```

约束：

1. `core/` 和 `ui/` 不得 `import ... from "obsidian"`。
2. 只有 `adapters/obsidian/` 可以依赖 `App`、`Plugin`、`MarkdownView`、`WorkspaceLeaf` 等 Obsidian API。
3. 核心层接收普通数据和回调，不接收 `this.app` 或 Obsidian UI 对象。
4. UI 层不得直接修改笔记，只通过回调请求宿主执行。
5. `main.ts` 只负责组装和注册；不得继续加入新的独立业务子系统。
6. 因现有扁平文件而存在的导入例外必须视为过渡状态，修改相关模块时应优先拆分，不得新增同类例外。
7. 不进行与本任务无关的大规模重构。架构改进应与当前功能改动保持可审查的边界。

模块责任必须单一。文件持续变大、同时承担渲染、设置、DOM、编辑器接入等多个职责时，应在当前任务内拆分。

## 4. Obsidian 接管规范

- 阅读视图使用 Markdown 代码块处理器或 Markdown post-processor。
- 实时预览使用 CodeMirror 扩展或 Obsidian 支持的编辑器接入点。
- 不以替换 `window.pele`、篡改内部闭包或依赖未公开全局对象作为主要实现方案。
- 如确需访问 Obsidian 内部 DOM，选择器必须尽量窄，必须允许失败降级，并添加说明原因的注释。
- 优先使用 Obsidian 注册 API：`registerEvent`、`registerDomEvent`、`registerInterval`、`addChild`、`registerMarkdownPostProcessor`、`registerEditorExtension`。
- 已由 Obsidian 注册 API 管理的资源不要重复手动清理；自行创建的资源必须在卸载时释放。
- 全局开关关闭时，插件必须停止接管并把渲染控制权交还 Obsidian。

## 5. 设置、主题与国际化

- 所有持久化设置必须使用明确的 TypeScript 接口和默认值。
- 读取旧设置时必须归一化未知值，必要时提供最小的向前迁移。
- 同一设置在内存中只能有一个权威状态源，禁止多个模块保存互相独立的副本。
- 设置变化后，已打开的相关视图应即时刷新；不得要求用户重启 Obsidian 才能生效。
- 语言设置至少包含 `auto`、`en`、`zh`。`auto` 必须读取 Obsidian 当前语言。
- 所有用户可见文案必须同时提供英文和中文；禁止只给其中一个语言新增文案。
- 主题适配由 Obsidian 适配层读取 CSS 变量，并转换成普通数据快照传给纯核心逻辑。
- 核心层不得直接查询 Obsidian 的 `document.body` 类名作为长期耦合接口。

## 6. TypeScript 与代码风格

- 必须通过严格 TypeScript 检查。
- 禁止 `any`、`@ts-ignore`、`@ts-nocheck`。未知数据使用 `unknown` 并在边界收窄。
- 使用字符串联合类型，不新增 `enum`。
- 输入输出优先使用普通对象、只读快照、纯函数和显式回调。
- 不新增隐藏全局变量；跨模块状态必须有明确所有权。
- 避免不必要依赖。新增依赖前说明必要性、体积、许可证和维护风险。
- 函数和模块名称必须表达业务含义，禁止无意义的 `helper`、`utils` 大杂烩。
- 注释解释“为什么”和约束，不复述代码表面行为。
- 不为了“以后可能用到”提前搭建抽象；优先删除不再使用的代码。

## 7. 安全与资源生命周期

- Mermaid 初始化必须保持 `securityLevel: "strict"`，未经明确评估和测试不得放宽。
- 不信任来自 Markdown、主题、剪贴板或外部 URL 的数据。
- 不把用户内容拼接进可执行 HTML。需要处理 SVG 时，优先通过 `DOMParser` 解析并导入 DOM 节点。
- 异步渲染必须带版本号、取消标记或等价保护，避免旧结果覆盖新结果。
- 所有自行创建的监听器、`AbortController`、`ResizeObserver`、`MutationObserver`、定时器和全局 DOM 节点都必须可销毁。
- 组件卸载后不得继续异步写入 DOM。
- 单个图表渲染失败不得导致整个笔记视图报错或源码丢失。
- 交互控件必须提供可访问名称、键盘焦点和可用提示，不得只依赖鼠标悬浮。

## 8. 测试与完成标准

每次源码、构建配置或插件行为改动至少执行：

```powershell
npm run build
npm run test:mermaid
git diff --check
```

要求：

- `npm run build` 必须通过 TypeScript 检查和 esbuild 构建。
- `npm run test:mermaid` 必须验证 `test-vault/` 中的全部 Mermaid 代码块。
- 新增渲染、实时预览、主题、设置或源码定位行为时，必须增加相应回归样例或明确记录无法自动化的验证步骤。
- 仅在测试库中手动观察而不保留样例，不算完整回归覆盖。
- 不能只依据“构建通过”声称交互功能正常。
- 文档改动至少运行 `git diff --check`；如果文档同时涉及构建或行为说明，仍应运行完整门槛。
- 交付时必须如实报告命令、结果和未验证项。

## 9. Git、版本与发布

提交者固定为：

```text
mlValor <37582945+mlValor@users.noreply.github.com>
```

仓库默认工作流：

```powershell
git config user.name "mlValor"
git config user.email "37582945+mlValor@users.noreply.github.com"
```

规则：

1. 功能分支默认使用 `codex/` 前缀。
2. 用户未明确授权时，不强制推送、不重写远程历史、不删除远程分支或标签。
3. 产品里程碑对外使用两段式 `x.y`，例如 `0.3`、`0.4`。
4. Obsidian 要求 manifest、Git tag 和 GitHub Release tag 使用 `x.y.z` 且完全一致；里程碑使用 `x.y.0`，Release 标题可使用 `x.y`。
5. 普通小修复默认进入 `main`，不单独创建 patch Release 或 tag，积累后发布下一个 `x.(y+1).0`。仅紧急兼容或安全修复可例外使用 `x.y.z`。
6. 已发布标签不可移动。版本变化遵循语义化版本。
7. 版本发布使用仓库现有 `npm version` 流程，确保 `package.json`、`manifest.json` 和 `versions.json` 一致，并运行 `npm run test:release`。
8. GitHub Release 至少包含 `main.js`、`manifest.json`、`styles.css`。
9. 提交前检查暂存内容，禁止提交 `node_modules/`、构建缓存、日志、密钥或机器专属配置。
10. 提交信息应说明用户可感知的变化，不写“update files”之类无意义描述。

## 10. 第三方代码、参考与许可证

- 默认只读参考其他项目，不在参考目录中修改或提交。
- 不直接复制第三方源码、交互实现、CSS 或测试。
- 需要借鉴接口、交互思想或数据流时，先记录来源、许可证、边界和取舍。
- 若经用户明确批准复制代码，必须保留版权声明、许可证文本并更新 `THIRD-PARTY-NOTICES.md`（如仓库尚无该文件则一并创建）。
- 不得把来源不明或许可证不兼容的代码合入仓库。

## 11. `.agent` 协作流程

任何非平凡功能都必须遵循以下顺序：

1. 在 `.agent/requests/` 建立需求文档，说明用户场景、范围和验收条件。
2. 在 `.agent/logs/` 建立实现日志，记录改动模块、关键决策和验证结果。
3. 涉及架构边界、持久化格式、第三方依赖或发布策略时，在 `.agent/decisions/` 新增 ADR。
4. 实现过程中同步更新文档，不做事后补写的“形式文档”。
5. 完成任务后更新 `.agent/status.md`，保持当前版本、已知问题和下一步状态准确。

小修复可以使用简化流程，但仍必须在提交说明和最终回复中说明验证结果。`.agent` 中不得存放访问令牌、密码、私钥或其他秘密。

## 12. 明确禁止

- 禁止新增 `mermaid-box` 或其他自定义代码块语言来替代标准 `mermaid`。
- 禁止关闭全局开关后仍吞掉 Mermaid 代码块。
- 禁止删除或隐藏源码编辑入口而不提供等价能力。
- 禁止在 `core/`、`ui/` 中导入 `obsidian`。
- 禁止把 `this.app` 传入纯核心逻辑。
- 禁止把布局坐标写回用户笔记。
- 禁止使用未释放的监听器、观察器、定时器或全局弹层。
- 禁止用 `any`、忽略 TS 错误或关闭严格检查来“解决”类型问题。
- 禁止未经授权强制推送或移动已发布标签。
- 禁止把猜测写成已验证事实。
