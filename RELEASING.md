# 发布 Windows 版

Nexus OS 通过 [GitHub Releases](https://github.com/RJL816/NexusOS/releases) 分发正式版。请保留 `local.nexus.os`、应用名称和 NSIS 安装类型，以便升级时沿用工作区。版本号采用三个非负整数，标签必须是 `v` 加 package.json 的完整版本。不要覆盖已发布版本。

## 发布前

1. 在 Windows x64 用 Node.js 24 执行 `npm ci`。配置本机 Python 3。
2. 用 `npm version patch --no-git-tag-version`（或 minor）同步更新 package.json 和锁文件。执行 `npm run test:updates`、`npm run test:dock`、`npm run test:interior`、`npm test` 和 `npm run test:triple`。
3. 用 `node tests/adaptive.cjs`、`node tests/course-memory.cjs`、`node tests/display-mode.cjs`、`node tests/research-flow.cjs` 回归课堂与科研流程。前三项可以加 `--online`，用匿名公开课验证真实播放。
4. 在 Windows x64 运行 `npm run pack`、`npm run verify:release`。再执行 `node tests/release.cjs` 和 `node tests/release-lecture.cjs`。上述课堂和科研用例追加 `--packaged` 可针对免安装目录运行。
5. 提交修改并推送 main。确认准备发布同一个提交后再推送版本标签。

发布前再用免安装目录跑 `tests/interior-*.cjs` 与 `tests/handout.cjs`，附加 `--packaged`。选用 `--hidpi` 或 `--native-dpi` 检查菜单边界、分隔线、资料预览和键盘焦点。核对两扇窗口的排列预览与还原，并单独验证绿点全屏覆盖程序坞。

## 用版本标签自动发布

提交并推送版本号后，在 main 上执行 `git tag "v$(node -p "require('./package.json').version")"`，再用 `git push origin <刚创建的标签>` 推送这一个标签。GitHub Actions 会在 Windows 上构建、运行更新单测、核对清单，最后将安装包、blockmap 和 latest.yml 作为同一个 Release 发布。工作流使用内置的 GITHUB_TOKEN，无需额外密钥。已经存在的发布不会被覆盖。

## 由维护者发布已验证的本地安装包

需要发布指定的本机构建时，先不要推版本标签。在项目根目录运行 `./scripts/publish.ps1`。脚本要求当前分支对应远程 main、工作区干净、测试过的构建在 release 目录、GitHub CLI 已登录并拥有本仓库发布权限。它会验证清单与哈希，先创建草稿并上传三个文件，核对远程大小后才公开。无需在项目里放置访问令牌。若上传中断，先检查 Releases 的草稿，确认齐全再发布。

## 发布后验证

先检查 Releases 的最新版本、文件名和散列。以下命令使用临时工作区，不启动安装。第二条会通过更新器下载整个安装包，需要预留磁盘空间。

1. `node tests/update-feed.cjs --packaged` 在当前发行版点击「设置 → 关于 → 检查更新」，确认可以连接公开发布源。
2. `npx --no-install electron tests/update-download.cjs` 在单独进程中模拟较低版本，下载正式包并校验。测试环境使用临时缓存目录。若本机 release 下有同一版本的安装包，会额外逐字节对比，请使用实际发布的那份构建。

3. 保留前一个版本的免安装目录后，可执行 `node tests/update-from-installed.cjs .tests/previous --cached`，把 `.tests/previous` 替换为该目录。先核对 `release` 下旧版安装包和 blockmap 与已发布文件的散列。没有旧包可省略 `--cached`。测试会在临时工作区创建研究笔记，下载并逐字节比对新版，取消重启，再用新版打开同一工作区验证内容。不会更新日用安装版。

## 客户端

启动约 12 秒后检查，以后每 6 小时检查一次。只接受当前仓库的稳定 Windows NSIS 安装包，禁用预发布和降级。用户在「设置 → 关于」选择下载，再确认重启。安装前保存工作区并再次校验 SHA-512。附件沿用本机库，工作区快照不能替代完整的导出备份。在线更新不会保存 Python 进程或外部程序状态。当前构建未使用代码签名证书，请妥善保护仓库写入权限。
