# Release 规则与 Obsidian 社区目录准备

## 用户需求

1. 正式版本对外使用两段式 `x.y`。
2. 普通小修复默认进入 `main`，积累后再进入下一个 `x.y` 版本。
3. 准备提交 0.3.0 版本并开始 Obsidian 社区插件目录上架流程。

## 平台约束

Obsidian 官方要求 manifest version、GitHub Release tag 使用 `x.y.z`，且两者
必须完全一致。采用两层版本策略：产品显示 `x.y`，技术发布使用 `x.y.0`。
普通小修复不单独发 patch Release；只有紧急兼容或安全修复可例外使用 `x.y.z`。

## 验收条件

- 工程规则、ADR、README 和发布文档记录版本策略及平台例外。
- 增加 release metadata 校验脚本。
- 增加 CI 和 tag 触发的 GitHub Release 工作流。
- 工作流生成含 `main.js`、`manifest.json`、`styles.css` 的草稿 Release。
- 本地构建、测试和发布元数据校验全部通过。
- 提交最终 0.3.0 源码，不移动已有 `0.1.0`、`0.2.0` 标签。
