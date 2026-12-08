# 质量门槛

## 1. 每次代码改动

```powershell
npm run build
npm run test:mermaid
git diff --check
```

要求三项全部通过。只运行 TypeScript 检查或只运行 Mermaid 语法测试都不算完整验证。

## 2. 行为回归重点

涉及以下区域时必须在 `test-vault/` 或自动测试中补充覆盖：

- 标准 `mermaid` 代码块仍被正确识别
- 全局开关关闭后恢复 Obsidian 行为
- 阅读视图渲染
- 实时预览渲染
- 源码编辑入口仍存在
- 主题切换后图表刷新
- 中英文文案完整
- 空代码块、语法错误和渲染异常不会丢失源码
- 旧设置数据能够归一化

## 3. 手动验证清单

自动测试通过后，在 Obsidian 测试库中至少验证：

1. 关闭再启用插件，无控制台异常。
2. 阅读视图中的复杂 Mermaid 图表正常显示。
3. 实时预览中的图表正常显示，且可进入源码编辑。
4. 切换全局渲染器开关后，已打开笔记立即刷新。
5. 切换 Obsidian 明暗主题后，配色和文字对比正常。
6. 切换英文、中文、跟随软件三个语言选项。
7. 故意制造 Mermaid 语法错误，确认错误提示可读且源码仍可编辑。

无法自动化的手动步骤必须记录在实现日志中，不能口头声称已验证。

## 4. 代码审查清单

- 模块职责是否清晰
- 是否新增了跨层依赖
- 是否新增 `any`、类型忽略或未收窄的 `unknown`
- 是否处理异步竞态
- 是否释放监听器、观察器和 DOM
- 是否同时更新中英文文案
- 是否保持 `securityLevel: "strict"`
- 是否更新设置默认值和旧数据迁移
- 是否更新 `.agent/status.md` 与实现日志

## 5. 发布门槛

1. 产品里程碑使用 `x.y`；Obsidian manifest、Git tag 和 Release tag 使用 `x.y.0` 并完全一致。
2. 执行 `npm version` 现有流程。
3. 确认 `package.json`、`manifest.json`、`versions.json` 一致，并运行 `npm run test:release`。
4. 运行完整构建和测试。
5. 生成或更新 `main.js`。
6. 创建不可变 Git 标签。
7. GitHub Release 附带 `main.js`、`manifest.json`、`styles.css`。
8. 普通小修复不单独发布 patch；紧急 patch 必须使用新的 `x.y.z` 标签。
9. 不对已发布标签重新打标签或强制移动。
