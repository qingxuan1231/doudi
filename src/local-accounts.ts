import { AuthError, parseCookieHeader } from './auth.js'
import {
  BridgeIdentityError, BridgeStartupError, bridgeJson, captureBridgeJson, diagnoseBridge, ensureBridge,
  type BridgeCredentialSnapshot, type BridgeJsonOptions, type BridgeJsonResult,
} from './doubao/bridge.js'
import { findDesktopIdentity, type DesktopIdentity } from './doubao/desktop-identity.js'
import { DOUBAO_ORIGIN, PATHS, record } from './doubao/protocol.js'
import { parseUserId } from './identity.js'
import type { DoubaoSessionSecret, OfficialClientKind, SessionIdentity } from './types.js'

export interface LocalAccountBridge {
  ensure(port: number, options: { interactive: boolean; autoRestartRunning: boolean; client?: OfficialClientKind; signal?: AbortSignal }): Promise<boolean>
  diagnose: typeof diagnoseBridge
  json(options: BridgeJsonOptions): Promise<BridgeJsonResult>
  capture(options: BridgeJsonOptions): Promise<{ result: BridgeJsonResult; credentials: BridgeCredentialSnapshot }>
  desktopIdentity(): DesktopIdentity | undefined
}

const liveLocalAccountBridge: LocalAccountBridge = {
  ensure: ensureBridge,
  diagnose: diagnoseBridge,
  json: bridgeJson,
  capture: captureBridgeJson,
  desktopIdentity: findDesktopIdentity,
}

// The personal Doubao client only returns its work model menu when the request
// carries this full version/platform set; a bare aid alone yields an empty menu.
const PERSONAL_WORK_QUERY: Record<string, string> = {
  aid: '582478', real_aid: '582478', channel: 'win', client_platform: 'pc_client',
  version_code: '20800', pc_version: '2.41.16', doubao_pc_version: '2.41.16',
  device_platform: 'web', doubao_device_platform: 'desktop', web_platform: 'desktop',
  os: 'windows', samantha_web: '1',
}
function personalWorkQuery(deviceId: string): Record<string, string> {
  return {
    ...PERSONAL_WORK_QUERY,
    device_id: deviceId, fp: `verify_${deviceId}`, tea_uuid: deviceId,
  }
}

export interface LocalAccountManagerOptions {
  port: number
  client?: OfficialClientKind
  autoRestartRunning: boolean
  bridge?: LocalAccountBridge
}

export type LocalAccountDetection =
  | { restartRequired: true; message: string }
  | { restartRequired: false; account: SessionIdentity & { userId: string } }

export function parseLocalAccount(result: BridgeJsonResult): SessionIdentity & { userId: string } {
  if (result.status === 401 || result.status === 403) throw new AuthError('本地客户端账号已退出或身份查询未获授权，请先在官方客户端重新登录。', 'SESSION_EXPIRED', 401)
  if (result.status === 429) throw new AuthError('豆包暂时限制身份查询，请稍后重试。', 'RATE_LIMITED', 429)
  if (result.status !== 200) throw new AuthError('本地客户端身份查询失败。', 'LOCAL_ACCOUNT_QUERY_FAILED', 502)
  const payload = record(result.text.trim().startsWith('{') ? parseJson(result.text) : undefined)
  const data = record(payload?.data)
  const code = data?.error_code ?? payload?.error_code ?? payload?.code ?? 0
  if (code === 710000034 || code === 710000039 || code === 713000036) throw new AuthError('豆包要求验证或当前账号受到限制，请先在官方客户端处理。', 'RISK_CONTROL', 429)
  if (code !== 0 && code !== 200) throw new AuthError('本地客户端未返回有效登录身份，请在官方客户端重新登录。', 'LOCAL_ACCOUNT_QUERY_FAILED', 409)
  const name = data?.name
  const userId = parseUserId(data?.userId ?? data?.user_id_str ?? data?.user_id ?? data?.uid)
  const avatarUrl = data?.avatarUrl ?? data?.avatar_url
  if (typeof name !== 'string' || !name.trim() || !userId) throw new AuthError('未读取到完整的本地账号身份，请在客户端切换到「工作」或重新登录后再试。', 'IDENTITY_REQUIRED', 409)
  return {
    userId, nickname: name.trim(),
    ...(typeof avatarUrl === 'string' && avatarUrl.startsWith('https://') ? { avatarUrl } : {}),
  }
}

export function clientLabel(client: OfficialClientKind | undefined): string {
  return client === 'doubao-work' ? '豆包工作' : client === 'doubao' ? '豆包' : '官方客户端（自动）'
}

function parseJson(value: string): unknown {
  try { return JSON.parse(value) } catch { throw new AuthError('本地客户端返回了无法解析的身份信息。', 'LOCAL_ACCOUNT_QUERY_FAILED', 502) }
}

export class LocalAccountManager {
  private readonly bridge: LocalAccountBridge
  constructor(private readonly options: LocalAccountManagerOptions) { this.bridge = options.bridge ?? liveLocalAccountBridge }

  private async inspect(signal?: AbortSignal): Promise<string | undefined> {
    const diagnosis = await this.bridge.diagnose(this.options.port, undefined, undefined, { signal, client: this.options.client })
    return diagnosis?.code
  }

  private async ready(signal?: AbortSignal, restartApproved = false): Promise<void> {
    let ready: boolean
    try {
      ready = await this.bridge.ensure(this.options.port, { interactive: restartApproved, autoRestartRunning: this.options.autoRestartRunning || restartApproved, client: this.options.client, signal })
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof BridgeStartupError) throw new AuthError(error.message, error.code, 409)
      throw new AuthError('无法启动或连接本地豆包客户端，请先打开官方客户端后重试。', 'LOCAL_CLIENT_UNAVAILABLE', 503)
    }
    if (!ready) throw new AuthError('未连接到有调试签名的豆包客户端。请打开官方客户端；如果已打开，请按页面提示重启一次后再试。', 'LOCAL_CLIENT_UNAVAILABLE', 503)
  }

  private identityUrl(): string {
    const desktop = this.bridge.desktopIdentity()
    if (!desktop) throw new AuthError('未读取到豆包客户端的稳定设备身份。请先启动并完成一次官方客户端登录，或改用浏览器添加账号。', 'DESKTOP_IDENTITY_NOT_FOUND', 409)
    const url = new URL(PATHS.identity, DOUBAO_ORIGIN)
    url.searchParams.set('aid', '497858')
    url.searchParams.set('device_id', desktop.deviceId)
    url.searchParams.set('device_platform', 'web')
    url.searchParams.set('web_platform', 'browser')
    url.searchParams.set('samantha_web', '1')
    return url.href
  }

  async detect(signal?: AbortSignal): Promise<LocalAccountDetection> {
    if (await this.inspect(signal) === 'debug-port-off' && !this.options.autoRestartRunning) {
      return { restartRequired: true, message: `已检测到「${clientLabel(this.options.client)}」正在运行（端口 ${this.options.port}），但调试签名端口尚未开启。请保存${clientLabel(this.options.client)}中的内容，再点击页面里的“退出并重启（带调试端口）”；若重启提示退出失败，请手动退出${clientLabel(this.options.client)}后直接点「检测」，服务会自动带调试端口启动它。` }
    }
    await this.ready(signal)
    try {
      const result = await this.bridge.json({ url: this.identityUrl(), port: this.options.port, signal, protocol: 'json', client: this.options.client })
      return { restartRequired: false, account: parseLocalAccount(result) }
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof AuthError) throw error
      if (error instanceof BridgeIdentityError) throw new AuthError(error.message, error.code, 409)
      throw new AuthError('读取本地客户端账号失败，请确认客户端已登录后重试。', 'LOCAL_ACCOUNT_QUERY_FAILED', 502)
    }
  }

  async restartAndDetect(signal?: AbortSignal): Promise<LocalAccountDetection> {
    await this.ready(signal, true)
    return this.detect(signal)
  }

  async capture(expectedUserId: string, signal?: AbortSignal): Promise<{ identity: SessionIdentity; session: DoubaoSessionSecret }> {
    if (!parseUserId(expectedUserId)) throw new AuthError('导入请求缺少有效用户 ID。', 'INVALID_IDENTITY', 400)
    if (await this.inspect(signal) === 'debug-port-off' && !this.options.autoRestartRunning) throw new AuthError(`「${clientLabel(this.options.client)}」（端口 ${this.options.port}）需要先开启调试签名端口。请返回管理页完成重启确认后再导入。`, 'LOCAL_RESTART_REQUIRED', 409)
    await this.ready(signal)
    try {
      const { result, credentials } = await this.bridge.capture({ url: this.identityUrl(), port: this.options.port, signal, expectedUserId, protocol: 'json', client: this.options.client })
      const identity = parseLocalAccount(result)
      if (identity.userId !== expectedUserId) throw new AuthError('本地客户端当前账号已变化，已取消导入。请重新检测。', 'ACCOUNT_CHANGED', 409)
      if (!credentials.query.aid || !credentials.query.device_id) throw new AuthError('本地身份请求缺少 aid 或 device_id，已拒绝保存。', 'IDENTITY_REQUIRED', 409)
      const session: DoubaoSessionSecret = {
        cookie: parseCookieHeader(credentials.cookie),
        userAgent: credentials.userAgent,
        referer: 'https://www.doubao.com/chat/',
        ...(credentials.secChUa ? { secChUa: credentials.secChUa } : {}),
        query: this.options.client === 'doubao'
          ? personalWorkQuery(credentials.query.device_id)
          : credentials.query,
        capturedAt: new Date().toISOString(),
      }
      signal?.throwIfAborted()
      return { identity, session }
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof AuthError) throw error
      if (error instanceof BridgeIdentityError) throw new AuthError(error.message, error.code, 409)
      throw new AuthError('本地账号会话核验失败，未保存任何凭据。', 'LOCAL_ACCOUNT_CAPTURE_FAILED', 502)
    }
  }
}
