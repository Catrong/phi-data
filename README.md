# phi-data

只在 `data/` 维护 Phigros 公共曲库。`package.json` 的 private 禁止误发 npm，不影响 GitHub 仓库公开。

## 本地使用

使用 Node.js 24.12+ 和 pnpm 11.28.5。将三个仓库放在同级目录，在本仓库运行：

```sh
pnpm install --frozen-lockfile
pnpm validate
pnpm test
pnpm build
pnpm sync --check
pnpm sync
```

`--check` 只读，有差异返回 1，首次缺少清单也算差异。单独同步：`pnpm sync --only phi-plugin` 或 `pnpm sync --only phi-plugin-api`，可加 `--target-dir <目标仓库根目录>`。执行前确认目标工作区无未保存的曲库修改；同步会覆盖对应副本，不会提交。

- 插件：同步公共文件（含头像名称列表 `avatar.txt` 和 TapTap 版本索引 `taptap-updates.json`）到 `resources/info/`。帮助、公告、图片和配置不参与。原 `#phi更新` 拉取插件提交，纯曲库改动走串行重载。
- API：仅分发 `resources/info/info.csv`。编号、标签和版本仍由 API 维护，新曲编号需另外核对。推送到 GitHub 不等于部署或重启 API。
- 网页：构建到 `dist/site/`，按网站的无表头制表符格式生成 `info.tsv`、`difficulty.tsv`，并复制 `infolist.json`。头像、提示和曲绘沿用旧资源地址。

两个 Git 目标各自生成 `resources/info/.phi-data.json`，version 是该目标文件清单的 SHA-256 摘要，不是提交号。只有先前受管且内容未被改动的过期文件才允许删除。本地逐文件替换，中断后重新同步并检查。不要同时运行多个本地写入任务。

## 首次发布

1. 确认曲库及第三方列表允许公开再创建空的 `Catrong/phi-data` 公共仓库，默认分支 main。先合并插件更新逻辑到插件 main。两个目标的清单可由首次发布自动提交，不要让未跟踪的本地清单阻挡拉取。
2. 创建 GitHub App，仅安装至 `Catrong/phi-plugin` 和 `Catrong/phi-plugin-api`，仅需 Contents 读写及默认 Metadata 读取。确保分支策略允许该应用推送 main，不要为此关闭全局保护。
3. 在数据仓库 Settings → Environments 创建 `catalog-sync`，仅允许 main 部署。添加环境密钥 `PHI_SYNC_APP_ID`（应用 ID）和 `PHI_SYNC_PRIVATE_KEY`（完整 PEM 私钥）。私钥勿入库。保护 main 并审查脚本、工作流和锁文件的修改。公开工作流日志可能显示目标仓库名和提交号。
4. Settings → Pages → Source 选 GitHub Actions；限制 `github-pages` 环境仅从 main 部署。首次推送后检查 Publish catalog 的三个分发结果。若空仓库无法预设 Pages，在首次推送后配置并重跑最新 main。
5. 确认 Pages 输出地址下的三份文件可访问。在 phib19 设置 `NEXT_PUBLIC_PHIGROS_INFO_BASE_URL=https://catrong.github.io/phi-data`（以实际部署地址为准，不加 `/info`），合并网站改动并重新构建部署。未设置时完全沿用旧地址。后续更新受浏览器和站点缓存影响。

## 日常发布与恢复

Pull Request 只执行校验、构建和测试。合并 main 后按目标申请短期凭证，分别同步到两个 main，另行部署 Pages。各端不是跨仓库事务；某个目标失败不阻断其他端。修复权限或冲突后在 Actions 对最新 main 手动运行 Publish catalog，未变更的数据不会重复提交。不强推，旧提交不允许重发。要回退请在数据仓库撤销对应变更并发布新的 main 提交。

当前 DLC/maimai.json 有三个空字符串，按原始第三方列表保留并告警；未推测或补填曲名。
