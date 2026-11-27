# 来源与许可

本项目的以下文件移植自 [zai-org/ZCode](https://github.com/zai-org/ZCode)（Apache License 2.0）：

- `src/layout/layoutAlgorithm.ts` ← `packages/ui/src/git-graph/layoutAlgorithm.ts`
- `src/layout/layout.ts` ← `packages/ui/src/git-graph/layout.ts`
- `server/gitGraph.ts` ← `packages/services/src/git/repo/gitCliRepo.ts` 中的
  `getCommitGraph` 与 `parseGitGraphRecords` 等解析函数

已修改：调整类型导入路径、移除依赖注入与 workspace 解析层、去除与产品相关的内部 ref 过滤注释。

原始项目版权归 Z.ai 及其贡献者所有，许可全文随本仓库提供，见
[`LICENSE-APACHE-2.0`](LICENSE-APACHE-2.0)；官方文本亦可在
<https://www.apache.org/licenses/LICENSE-2.0> 获取。

本仓库其余部分以 MIT 许可证发布，见 `LICENSE`；上列移植文件沿用 Apache-2.0，
并保留原始版权与许可声明。
