# ADR：两段式产品版本与 Obsidian 发布版本

## 状态

Accepted

## 背景

产品希望使用 `x.y` 作为面向用户的 Release 版本号，例如 `0.3`。但 Obsidian
官方发布规范明确要求 `manifest.json` 的 `version` 使用 `x.y.z`，GitHub
Release tag 必须与 manifest version 完全一致，社区目录也会按该 tag 下载
`main.js`、`manifest.json` 和 `styles.css`。

## 决策

1. 产品里程碑使用两段式 `x.y` 命名，例如 `0.3`、`0.4`。
2. 为满足 Obsidian 和语义化版本要求，里程碑的 Git tag、manifest version
   和 GitHub Release tag 使用 `x.y.0`，例如 `0.3.0`。
3. GitHub Release 的展示标题使用两段式产品版本，例如 `Mermaid Box 0.3`。
4. 普通小修复默认合并到 `main`，不单独创建 patch Release 或 tag；积累到足够
   规模后发布下一个里程碑 `x.(y+1).0`。
5. 仅当已上架版本需要紧急兼容或安全修复时，允许例外发布 `x.y.z`（`z > 0`）；
   它仍必须满足 tag 与 manifest 完全一致。

## 影响

- 用户主要看到 `0.3`、`0.4` 这样的产品版本。
- Obsidian 内部和 GitHub tag 会出现 `0.3.0`、`0.4.0`，这是平台强制格式，
  不代表采用持续 patch 发布策略。
- 发布 tag 一旦公开不可移动；任何修复都必须使用新的版本号。

## 参考

- https://docs.obsidian.md/plugins/releasing/submit-plugin
- https://docs.obsidian.md/manifest
- https://docs.obsidian.md/plugins/releasing/github-actions
