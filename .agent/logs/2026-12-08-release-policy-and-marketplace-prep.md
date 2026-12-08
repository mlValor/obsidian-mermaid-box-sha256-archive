# 2026-12-08 Release 规则与 Obsidian 社区目录准备

## 实现

- 新增两段式产品版本策略和 Obsidian `x.y.z` 技术版本 ADR。
- 新增 `RELEASING.md`，记录里程碑、紧急 patch、GitHub Release 和社区目录提交步骤。
- 新增 `scripts/validate-release.mjs`，校验 package、manifest、versions 和必要发布文件。
- 新增 GitHub Actions：
  - `ci.yml`：main push 和 PR 执行完整自动门槛。
  - `release.yml`：版本 tag 触发构建、测试、attestation 和草稿 Release。
- GitHub Release 标题使用两段式产品版本，tag 保持 Obsidian 要求的 `x.y.0`。
- CI 与 Release checkout 使用完整历史抓取，避免新合并提交在新仓库首次推送时
  因远端 ref 传播延迟导致按 SHA 抓取失败。

## 平台结论

根据 Obsidian 官方文档：

- manifest version 只支持 `x.y.z`。
- Release tag 必须与 manifest version 一致。
- Release 至少上传 `main.js` 和 `manifest.json`，`styles.css` 可选。
- 首次提交通过 `community.obsidian.md` 关联 GitHub 账号并添加插件。
- 目录读取默认分支 HEAD 的 manifest，并从匹配 tag 的 Release 下载插件文件。

## 验证

- `npm run build`：PASS
- `npm run test:core`：PASS
- `npm run test:mermaid`：58/58 valid，4/4 expected-invalid PASS
- `npm run test:visual-editor`：15 fixtures，3 source variants，3 generated sizes PASS
- `npm run test:release`：PASS
- `git diff --check`：待最终检查

## 未完成

- 推送 main、创建 `0.3.0` tag 和发布 GitHub Release 需要用户确认。
- 社区目录表单提交需要用户 Obsidian 账号登录与人工确认。
