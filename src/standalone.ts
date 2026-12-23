import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createDoubaoAdapter } from './adapter.js'
import { bridgeRestartAllowed } from './doubao/bridge.js'
import { guardOrigin, handleHttp, readBody } from './http.js'
import { LocalAccountManager } from './local-accounts.js'
import { handleOpenAI } from './openai.js'
import { DockService, HttpError, publicError, ROUTE_PREFIX } from './service.js'
import { standalonePage } from './standalone-page.js'

const envBoolean = (key: string, fallback: boolean): boolean => {
  const value = process.env[key]
  return value === undefined ? fallback : !/^(0|false|off|no)$/i.test(value.trim())
}
const envPort = (key: string, fallback: number): number => {
  const value = Number(process.env[key])
  return Number.isInteger(value) && value > 0 && value < 65536 ? value : fallback
}
const bridgePort = envPort('DOUBAO_DOCK_BRIDGE_PORT', 9222)
const port = envPort('DOUBAO_DOCK_PORT', envPort('PORT', 8765))
const apiKey = process.env.DOUBAO_DOCK_API_KEY?.trim() || undefined
const clientOptions = {
  desktopIdentity: envBoolean('DOUBAO_DOCK_DESKTOP_IDENTITY', true),
  bridge: envBoolean('DOUBAO_DOCK_SIGNED_BRIDGE', true),
  bridgePolicy: 'strict' as const,
  bridgePort,
  autoRestartRunning: envBoolean('DOUBAO_DOCK_AUTO_RESTART', bridgeRestartAllowed()),
}
const service = new DockService({ clientOptions })
const adapter = createDoubaoAdapter({
  signal: service.signal,
  clientOptions,
  allowAllTools: true,
  createClient: service.createGenerationClient,
  getAccount: service.getAccount,
  getModels: service.getModels,
  getModelProfileId: service.getModelProfileId,
  isAccountCurrent: service.isAccountCurrent,
  bindAccountPool: service.bindAccountPool,
  project: service.project,
  resolveProject: service.resolveProject,
  onError: (error, account) => {
    try { if (account) service.reportAccountError(account, error) } catch { /* 保留原始请求错误。 */ }
    try { service.recordRequestError(error, account) } catch { /* 活动记录不能替换原始请求错误。 */ }
  },
})
const localAccounts = (): LocalAccountManager => {
  const selection = service.clientSettings()
  return new LocalAccountManager({ port: selection.port, client: selection.client, autoRestartRunning: clientOptions.autoRestartRunning })
}

let restartInFlight = false

async function handleLocalAccount(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  const controller = new AbortController()
  const signal = AbortSignal.any([service.signal, controller.signal])
  const abort = (): void => controller.abort(new DOMException('请求已取消。', 'AbortError'))
  const disconnected = (): void => { if (!res.writableEnded) abort() }
  req.on('aborted', abort)
  res.on('close', disconnected)
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  try {
    guardOrigin(req)
    if (req.method !== 'POST') throw new HttpError(405, '本地账号操作请使用 POST。', 'METHOD_NOT_ALLOWED')
    const body = await readBody(req)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, '请求必须是 JSON 对象。', 'INVALID_REQUEST')
    if (path === '/local/detect' || path === '/local/restart') {
      let detection: Awaited<ReturnType<LocalAccountManager['detect']>>
      if (path === '/local/restart') {
        if ((body as Record<string, unknown>).confirm !== true) throw new HttpError(400, '必须在管理页明确确认重启。', 'RESTART_CONFIRMATION_REQUIRED')
        if (service.clientSettings().client === 'auto') throw new HttpError(409, '两个客户端同时使用时，请先在下拉框中明确选择“豆包工作”或“豆包”，再重启所选客户端。', 'CLIENT_SELECTION_REQUIRED')
        if (restartInFlight) throw new HttpError(409, '已有一次客户端重启正在进行，请等待其结束后再试。', 'RESTART_IN_PROGRESS')
        restartInFlight = true
        try { detection = await localAccounts().restartAndDetect(signal) } finally { restartInFlight = false }
      } else {
        detection = await localAccounts().detect(signal)
      }
      const result = detection.restartRequired ? { ok: true, ...detection } : {
        ok: true, ...detection,
        alreadySaved: service.store.snapshot('accounts').accounts.some(saved => saved.identity?.userId === detection.account.userId),
      }
      res.statusCode = 200; res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(result))
      return
    }
    if (path === '/local/import') {
      const request = body as Record<string, unknown>
      if (typeof request.expectedUserId !== 'string') throw new HttpError(400, '请先检测当前账号。', 'INVALID_IDENTITY')
      if (request.label !== undefined && typeof request.label !== 'string') throw new HttpError(400, '账号备注必须是字符串。', 'INVALID_REQUEST')
      const { identity, session } = await localAccounts().capture(request.expectedUserId, signal)
      const state = await service.importLocalSession(session, identity, request.label)
      res.statusCode = 200; res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify({ ok: true, state }))
      return
    }
    throw new HttpError(404, '本地账号接口不存在。', 'NOT_FOUND')
  } catch (error) {
    if (res.destroyed || res.writableEnded) return
    const safe = publicError(error)
    res.statusCode = safe.status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify({ error: safe.error, code: safe.code }))
  } finally {
    req.removeListener('aborted', abort)
    res.removeListener('close', disconnected)
  }
}

const page = standalonePage(ROUTE_PREFIX)
const server = createServer((req, res) => {
  const path = new URL(req.url || '/', 'http://localhost').pathname
  if (path.startsWith('/local/')) { void handleLocalAccount(req, res, path); return }
  if (path.startsWith(ROUTE_PREFIX + '/')) { void handleHttp(service, req, res); return }
  if (path.startsWith('/v1/')) { void handleOpenAI(service, adapter, req, res, { apiKey }); return }
  if (req.method !== 'GET') { res.writeHead(405).end(); return }
  if (path === '/') {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:",
    })
    res.end(page)
    return
  }
  if (path === '/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ ok: true, accounts: service.store.publicAccounts().length, models: service.getModels().filter(model => model.enabled).length, apiKeyRequired: Boolean(apiKey) }))
    return
  }
  res.writeHead(404).end()
})
// 生成时限由现有 WorkTimeouts 统一管理，不使用 Node 默认的较短请求时限。
server.requestTimeout = 0
server.on('error', error => { console.error(`独立服务启动失败：${error.message}`); process.exitCode = 1 })
server.listen(port, '127.0.0.1', () => {
  const address = server.address()
  const actualPort = address && typeof address === 'object' ? address.port : port
  console.log(`Doubao Local Bridge（豆地 DouDi）: http://127.0.0.1:${actualPort}`)
  console.log(`Base URL: http://127.0.0.1:${actualPort}/v1`)
  console.log(apiKey ? 'API Key 认证：已启用' : 'API Key 认证：未启用（仅监听本机回环地址）')
})
let stopping = false
const shutdown = (): void => {
  if (stopping) return
  stopping = true
  server.close()
  void service.dispose().finally(() => process.exit(0))
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
