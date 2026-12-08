# 2026-12-06 Flowchart 编辑器连线、配置与交互修补

## 改动范围

- `src/core/visual-editor/flowchart/parser.ts`
- `src/core/visual-editor/flowchart/operations.ts`
- `src/core/visual-editor/flowchart/config.ts`
- `src/types/visual-operations.ts`
- `src/ui/visual-editor/workspace.ts`
- `src/ui/mermaid/entity-map.ts`
- `src/adapters/obsidian/visual-mode-modal.ts`
- `mermaid-runtime.ts`
- `src/core/i18n/strings.ts`
- `styles.css`
- 自动测试与 `test-vault` 手动矩阵

## 关键决策

- connector 使用明确的 Mermaid 合法组合规则生成，不再假设起点和终点标记必须相同。
- 错误复制按钮只复制原始 Mermaid 错误文本，不修改错误内容。
- YAML frontmatter 不再整体作为不可编辑保护区；可视化操作仍只提供受限的
  `flowchart.curve` 编辑，其他配置保持字节不变。
- 选择命中层使用显式层级：group < edge < node。
- Modal 拖动只作用于标题栏空白区域，并排除关闭按钮和交互控件。

## 验证结果

- `npm run build`：PASS。
- `npm run test:core`：PASS。
- `npm run test:mermaid`：56/56 valid，4/4 expected-invalid PASS。
- `npm run test:visual-editor`：15 fixtures、3 source variants、3 generated sizes PASS。
- `git diff --check`：PASS，仅既有 CRLF 警告。
- 测试库同步完成，源/目标 SHA-256 一致：
  - `main.js 6B290D805CC7DC0A8D3D2247499C10765A58F2D3FE557977E39AAE3C86780BB6`
  - `styles.css EBA9E0E127B88A06BBCF4FB549D9080DC1B56DB1253A71715A644EFA99105B6F`
  - `manifest.json 59B2C07A15BD859AA55DD3F9AAF2717402CDA972B21DE2B9DE32C18FEB755A38`

## 未验证项

- 真实 Obsidian 中的 Modal 标题栏拖动、错误卡片剪贴板权限和跨分组边点击仍需
  完全重启后在测试库回填 C47-C54。
- 本轮没有关闭或重启用户的 Obsidian 进程。
