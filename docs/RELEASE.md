# 版本与发布

本项目是本地 API 服务，通过 GitHub 源码分发，不发布到 npm，也没有插件索引。

## 版本号

版本只存在于 `package.json` 的 `version` 字段（当前 `0.1.0`）。日常提交不改版本号；有用户可见变化时，在 [CHANGELOG.md](CHANGELOG.md) 增加条目并同步升一位补丁或次版本号。

## 发布步骤

```bash
pnpm install --frozen-lockfile
pnpm check        # 类型检查 + 构建
git commit -m "..."
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin main vX.Y.Z
```

使用者通过 `git clone` 或下载源码后运行 `start-local.cmd`（Windows）或 `sh scripts/start-local.sh`（macOS/Linux）使用，不依赖任何发布包。

## 上游说明

本项目衍生自 [Jensen0925/dsh-doubao-dock](https://github.com/Jensen0925/dsh-doubao-dock)（MIT）。上游仓库保留其自身的发布与插件索引流程；本仓库不维护、不代表或镜像上游的发布记录。
