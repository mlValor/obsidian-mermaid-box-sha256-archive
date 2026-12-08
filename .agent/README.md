# `.agent` 协作目录

本目录保存 MermaidBox 的开发流程、架构说明、需求、实现记录和重要决策。它服务于人类开发者与 AI 协作，不是构建产物。

开始任务前先阅读：

1. `../AGENTS.md`
2. `status.md`
3. `architecture.md`
4. `quality-gates.md`

## 当前基线

- 插件产品版本：`0.3`
- Obsidian 技术版本：`0.3.0`
- 首个基线提交：`c686642`（`0.1.0`）
- 上一个稳定版本：`0.2.0`（`94e4701`）
- 核心能力：使用插件打包的官方 Mermaid 接管标准 `mermaid` 代码块
- 已有能力：交互画布、Visual Mode flowchart 编辑、全局渲染器开关、阅读视图、实时预览、源码编辑入口、Obsidian 主题适配、中英文
- 不包含：自定义代码块语言、把布局坐标写回源码、与源码不一致的平行图表模型
- 发布规则：产品使用 `x.y`，Obsidian manifest/tag 使用 `x.y.0`

## 目录约定

```text
.agent/
├── README.md             本说明和协作入口
├── architecture.md       当前模块和目标架构
├── quality-gates.md      验证、测试和发布门槛
├── status.md             当前版本、已知问题和下一步
├── requests/             需求与验收条件
├── logs/                 实现记录
├── decisions/            ADR（架构决策记录）
└── templates/            标准模板
```

## 标准工作流

### 1. 需求

复制 `templates/feature-request.md` 到 `requests/YYYY-MM-DD-short-name.md`，至少写清：

- 用户问题和场景
- 期望行为
- 不做什么
- 验收条件
- 对现有基线的影响

### 2. 设计与决策

涉及以下内容时必须先写 ADR：

- 新目录或架构边界变化
- 持久化设置结构变化
- 新的第三方依赖
- 渲染、编辑器接管或安全策略变化
- 会改变已发布行为的兼容性取舍

ADR 使用 `templates/adr.md`。

### 3. 实现记录

复制 `templates/implementation-log.md` 到 `logs/YYYY-MM-DD-short-name.md`，记录：

- 改了哪些模块
- 关键实现选择
- 与计划的偏差
- 执行的命令和结果
- 未验证项或后续工作

### 4. 完成

任务结束前：

1. 更新 `status.md`
2. 运行 `quality-gates.md` 中要求的命令
3. 检查 `git diff --check`
4. 检查提交中不含秘密、临时文件或机器专属路径
5. 向用户如实报告验证结果

## 文档原则

- 文档描述当前事实时必须可验证。
- 计划与已完成事项分开记录。
- 不把临时推测写成长期规范。
- 不记录令牌、密码、私钥和隐私信息。
- 规格变化时同步修改需求、日志或 ADR，避免文档互相矛盾。
