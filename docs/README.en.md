<div align="center">

<h1>Doubao Local Bridge</h1>

<sub>DouDi (豆地) · 那叫一个地地豆豆~</sub>

# Doubao Local Bridge

**Run your Doubao Work account locally and expose it to other AI clients through an OpenAI-compatible API.**

Local account import · Isolated browser login · Model and quota management · Streaming · Visible reasoning · Tool-call forwarding

[![Node.js](https://img.shields.io/badge/Node.js-22.19%2B-339933?logo=node.js&logoColor=white)](../package.json)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

[简体中文](../README.md) · English · [GitHub](https://github.com/qingxuan1231/doudi)

</div>

Doubao Local Bridge (DouDi / 豆地) is a standalone local service. It uses your own signed-in Doubao Work account to provide model discovery and chat capabilities to other AI clients on the same machine. DeepSeek Harness is not required, and neither your account nor the service needs to be deployed to the public internet.

> Unofficial third-party software, not affiliated with Doubao, ByteDance, or DeepSeek. A valid account with Doubao Work access is required. Real conversations may consume account allowance, and upstream API or campaign changes may affect functionality.

## Features

- **Two ways to add an account:** import the current account from the official Doubao/Doubao Work client, or sign in yourself in an isolated official Chrome/Edge page.
- **Selectable signing client:** explicitly choose Doubao Work or Doubao, with separate debug ports so both clients can remain open.
- **Verified local import:** review the nickname and confirm a second user-ID check before an account is saved.
- **Model management:** synchronize the online catalog and expose only enabled models to AI clients.
- **Quota and check-in information:** refresh account quotas, view check-in status, and opt into automatic check-in.
- **OpenAI-compatible API:** model listing, regular responses, SSE streaming, visible reasoning, and standard tool-call forwarding.
- **Local-only by default:** listens on `127.0.0.1`; on Windows, saved credentials are sealed with the current user's DPAPI.

## Quick start

### Requirements

- Windows, macOS, or Linux.
- Node.js, npm, and npx. The launchers use Node.js `22.19.0` and pnpm `10.18.3` through npx.
- Chrome or Edge for browser login.
- The official Doubao or Doubao Work client for local account import.

### 1. Clone the source

```bash
git clone https://github.com/qingxuan1231/doudi.git
cd doudi
```

### 2. Launch

On Windows, double-click `start-local.cmd`, or run it from the project directory:

```bat
start-local.cmd
```

On macOS / Linux:

```bash
sh scripts/start-local.sh
```

The first run downloads dependencies. The launcher installs the locked dependency versions, builds the project, and starts the service. Keep the terminal open while using it and press `Ctrl+C` to stop.

Then open:

- Management UI: <http://127.0.0.1:8765/>
- OpenAI Base URL: `http://127.0.0.1:8765/v1`

### Manual launch

With Node.js 22.19+ and pnpm already installed:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

## Add an account and enable models

### Import from the local client

1. Select **豆包工作** or **豆包** under **签名客户端** in the management UI.
2. Sign in to that official client and select the intended account.
3. Click **读取本地客户端当前账号**.
4. Verify the displayed nickname and click **确认导入这个账号**.
5. Click **同步在线模型**, enable the models you need, and save.

Ordinary detection is read-only. If debug signing is disabled, the page offers **退出并重启（带调试端口）**. Save your work in the client before choosing that option. After switching accounts in the official client, repeat these steps to add another account.

### Keep both clients open

- **自动** preserves legacy discovery, prefers Doubao Work, and uses `9222`; choose an explicit client when both are running.
- **豆包工作** uses `9222` and only detects, connects to, or restarts Doubao Work.
- **豆包** uses `9223` and only detects, connects to, or restarts Doubao.

The selection is stored locally and applies to subsequent account imports, model synchronization, quota refreshes, and signed conversations. Select a specific client before restarting; the other client is left open. The official client's current account must still match the active account in the management UI, or the identity check blocks the request.

### Sign in through an isolated browser

1. Click **使用浏览器添加账号**.
2. Complete QR-code or phone sign-in yourself in the new official Chrome/Edge page.
3. If work-request identity is missing, switch that window to Doubao Work and send one message manually.
4. Return to the management UI to synchronize and enable models.

After adding an account, you can refresh its quota and view check-in status. Automatic check-in is off by default; eligibility and rewards depend on Doubao campaigns and account state.

## Connect another local AI client

Use any client that supports a custom OpenAI-compatible provider:

| Setting | Value |
| --- | --- |
| Base URL | `http://127.0.0.1:8765/v1` |
| API Key | No validation by default, so `local` is acceptable; if `DOUBAO_DOCK_API_KEY` is set, use that exact value |
| Model | A complete model ID enabled in the management UI |

List models:

```bash
curl http://127.0.0.1:8765/v1/models
```

Send a text conversation:

```bash
curl http://127.0.0.1:8765/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"replace-with-an-enabled-model-id","messages":[{"role":"user","content":"Hello"}],"stream":false}'
```

Set `stream:true` for SSE responses. Declared tools are forwarded to Doubao and returned to the client for execution; the local service does not execute model-suggested commands itself.

The standalone endpoint currently accepts text messages and explicitly rejects image content. Send the required conversation history with each request, as expected by OpenAI-compatible clients.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DOUBAO_DOCK_PORT` | `8765` | Local HTTP port |
| `DOUBAO_DOCK_API_KEY` | empty | Optional Bearer API key |
| `DOUBAO_DOCK_BRIDGE_PORT` | `9222` | Base port for auto/Doubao Work; explicit Doubao uses this value +1 (normally `9223`) |
| `DOUBAO_DOCK_AUTO_RESTART` | `false` | Restart a running client automatically; may interrupt other sessions |
| `DOUBAO_DOCK_HOME` | OS config directory | Custom account/settings directory |
| `DOUBAO_DOCK_BROWSER` | automatic | Select Edge or Chrome for browser login |
| `DOUBAO_DOCK_CLIENT_PATH` | automatic | Official client executable override |

## Security and privacy

- The management UI and OpenAI API listen only on the local loopback address by default and enforce same-origin checks.
- The management UI has no separate sign-in system. Do not expose it through port forwarding, a reverse proxy, or a public tunnel.
- Credentials are not rendered in the UI, included in OpenAI responses, or intentionally written to logs.
- Never share the configuration directory, account exports, cookies, session snapshots, API keys, or sensitive logs.
- Publishing source code on GitHub does not publish your local accounts, configuration directory, or running service.

See [Security](SECURITY.md) for data handling and trust boundaries.

## Development and packaging

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm start
```

`pnpm check` runs type checking, a build, and package-entry checks. `pnpm pack` optionally creates `doubao-local-bridge-0.1.0.tgz`; publishing the source on GitHub does not imply that the npm package has been published.

## License and attribution

Doubao Local Bridge is released under the [MIT License](../LICENSE), permitting use, modification, and distribution provided that the copyright and license notices are retained.

The source is derived from the MIT-licensed [Jensen0925/dsh-doubao-dock](https://github.com/Jensen0925/dsh-doubao-dock), whose copyright and license notices are retained. See [third-party notices](THIRD_PARTY_NOTICES.md) for additional references.
