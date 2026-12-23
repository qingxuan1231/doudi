<div align="center">

<h1>豆地 · DouDi</h1>

<sub>那叫一个地地豆豆~</sub>

# Doubao Local Bridge

**在本机运行豆包「工作」账号，为其他 AI 客户端提供 OpenAI / Anthropic 兼容接口。**

本地账号导入 · 独立浏览器登录 · 模型与额度管理 · 流式回复 · 可见思考 · 工具调用回传

[![Node.js](https://img.shields.io/badge/Node.js-22.19%2B-339933?logo=node.js&logoColor=white)](package.json)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

简体中文 · [English](docs/README.en.md) · [GitHub 仓库](https://github.com/qingxuan1231/doudi)

</div>

Doubao Local Bridge（豆地 DouDi）是一个独立运行的本地服务。它使用你自己登录的豆包「工作」账号，把模型列表和对话能力提供给本机其他 AI 客户端，不需要安装 DeepSeek Harness，也不需要把账号或服务部署到公网。

> 非官方第三方项目，与豆包、字节跳动及 DeepSeek 无关联。需要有效账号和「工作」模式权限。真实对话可能消耗账号额度，上游接口或活动规则变化可能影响功能。

## 功能

- **两种账号添加方式**：读取官方豆包/豆包工作客户端的当前账号，或打开独立 Chrome/Edge 官方页面自行登录。
- **可选签名客户端**：明确选择豆包工作或豆包；两者使用独立调试端口，可同时运行。
- **账号核对后导入**：本地导入前显示昵称并再次核验用户 ID，避免保存错账号。
- **模型管理**：同步账号可用的在线模型，只向 AI 客户端暴露已启用的模型。
- **额度与签到信息**：刷新各账号额度，查看签到状态，并按需开启自动签到。
- **OpenAI 兼容接口**：支持模型列表、普通响应、SSE 流式响应、可见思考及标准工具调用回传。
- **默认仅本机访问**：服务监听 `127.0.0.1`；Windows 使用当前用户 DPAPI 密封保存账号凭据。

## 快速开始

### 环境要求

- Windows、macOS 或 Linux。
- 已安装 Node.js、npm 和 npx。启动脚本会通过 npx 使用 Node.js `22.19.0` 与 pnpm `10.18.3`。
- 浏览器登录需要 Chrome 或 Edge。
- 读取本地账号需要官方豆包或豆包工作客户端。

### 1. 获取源码

```bash
git clone https://github.com/qingxuan1231/doudi.git
cd doudi
```

### 2. 一键启动

Windows 直接双击 `start-local.cmd`，或在项目目录执行：

```bat
start-local.cmd
```

macOS / Linux：

```bash
sh scripts/start-local.sh
```

首次运行需要联网下载依赖。脚本会依次安装锁定版本的依赖、构建并启动服务。运行期间请保持命令窗口打开，按 `Ctrl+C` 停止。

启动后访问：

- 管理页面：<http://127.0.0.1:8765/>
- OpenAI Base URL：`http://127.0.0.1:8765/v1`

### 手动启动

已经安装 Node.js 22.19+ 和 pnpm 时，也可以执行：

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

## 添加账号与启用模型

### 读取本地客户端账号

1. 在管理页的 **签名客户端** 中选择“豆包工作”或“豆包”。
2. 在所选官方客户端中登录，并切换到要使用的账号。
3. 点击 **读取本地客户端当前账号**。
4. 核对页面显示的昵称，点击 **确认导入这个账号**。
5. 点击 **同步在线模型**，勾选需要的模型并保存。

普通检测是只读的。如果客户端未开启调试签名，页面会显示 **退出并重启（带调试端口）**；请先保存客户端中的工作内容，再自行决定是否点击。切换官方客户端账号后，可重复上述步骤添加另一个账号。

### 同时打开两个客户端

- **自动**：保留旧版发现顺序，优先豆包工作，使用 `9222`；两个客户端同时运行时建议改用明确选项。
- **豆包工作**：使用 `9222`，只检测、连接和重启豆包工作。
- **豆包**：使用 `9223`，只检测、连接和重启豆包。

选择会保存在本机，并用于后续账号导入、模型同步、额度刷新和对话签名。重启前请在上方明确选择客户端；另一个客户端不会被关闭。官方客户端中的当前账号仍须与管理页的当前账号一致，身份不匹配会阻止请求。

### 使用独立浏览器登录

1. 点击 **使用浏览器添加账号**。
2. 在新打开的 Chrome/Edge 官方页面中自行完成扫码或手机号登录。
3. 如果提示缺少工作请求身份，在该窗口切到豆包「工作」并手动发送一条消息。
4. 返回管理页同步并启用模型。

添加账号后，可以在管理页刷新额度、查看签到状态。自动签到默认关闭，是否可签到及奖励内容由豆包活动和账号状态决定。

## 接入其他本地 AI

在支持自定义 OpenAI 提供方的客户端中填写：

| 配置 | 值 |
| --- | --- |
| Base URL | `http://127.0.0.1:8765/v1` |
| API Key | 默认未启用校验，可填 `local`；设置 `DOUBAO_DOCK_API_KEY` 后必须填写相同值 |
| Model | 管理页中已启用模型的完整 ID |

检查模型列表：

```bash
curl http://127.0.0.1:8765/v1/models
```

发送文本对话：

```bash
curl http://127.0.0.1:8765/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"替换成实际模型 ID","messages":[{"role":"user","content":"你好"}],"stream":false}'
```

设置 `stream:true` 可接收 SSE 流式响应。客户端声明的工具会转发给豆包，工具调用只回传给客户端执行，本地服务不会自行执行模型建议的命令。

当前独立接口接受文本消息；图片内容会明确报错。每次请求应按 OpenAI 客户端的通常方式携带所需对话历史。

## 配置

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `DOUBAO_DOCK_PORT` | `8765` | 本地 HTTP 端口 |
| `DOUBAO_DOCK_API_KEY` | 空 | 可选的 Bearer API Key |
| `DOUBAO_DOCK_BRIDGE_PORT` | `9222` | 自动/豆包工作的基础端口；明确选择豆包时使用该值 +1（默认 `9223`） |
| `DOUBAO_DOCK_AUTO_RESTART` | `false` | 是否自动重启已运行的客户端；可能中断其他会话 |
| `DOUBAO_DOCK_HOME` | 系统配置目录 | 自定义账号与设置存储目录 |
| `DOUBAO_DOCK_BROWSER` | 自动 | 指定浏览器登录使用 Edge 或 Chrome |
| `DOUBAO_DOCK_CLIENT_PATH` | 自动发现 | 指定官方客户端可执行文件路径 |

## 安全与隐私

- 管理页和 OpenAI 接口默认只允许本机回环地址，并带同源检查。
- 管理页没有独立登录系统，不要通过端口转发、反向代理或隧道把它暴露到公网。
- 凭据不会显示在管理页或 OpenAI 响应中，也不会有意写入日志。
- 不要分享配置目录、账号备份、Cookie、会话快照、API Key 或包含敏感信息的日志。
- GitHub 上公开的是源码，不是你的本地账号、配置目录或运行中的服务。

更多数据处理和边界说明见[安全说明](docs/SECURITY.md)。

## 开发与打包

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm start
```

`pnpm check` 执行类型检查、构建和包入口检查。可选执行 `pnpm pack` 生成 `doubao-local-bridge-0.1.0.tgz`；公开 GitHub 源码不表示该 npm 包已经发布。

## 开源授权与来源

本项目采用 [MIT License](LICENSE) 开源授权，允许在保留版权与许可声明的前提下使用、修改和分发。

源码衍生自 MIT 许可的 [Jensen0925/dsh-doubao-dock](https://github.com/Jensen0925/dsh-doubao-dock)，保留原版权和许可声明。第三方参考见[第三方声明](docs/THIRD_PARTY_NOTICES.md)。
