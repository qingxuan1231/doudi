import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { GenerateOptions, HostChunk } from './adapter.js'
import { guardOrigin, readBody } from './http.js'
import { HttpError, publicError } from './service.js'
import type { ModelConfig } from './types.js'

const MAX_CHAT_BODY_BYTES = 4 * 1024 * 1024
const MAX_MESSAGES = 1000
const MAX_TOOLS = 128

type Message = NonNullable<GenerateOptions['messages']>[number]
type Tool = NonNullable<GenerateOptions['tools']>[number]
type Block = Extract<Message['content'], unknown[]>[number]

export interface OpenAIService {
  readonly signal: AbortSignal
  getModels(): ModelConfig[]
}

export interface OpenAIAdapter {
  stream(options: GenerateOptions): AsyncGenerator<HostChunk>
}

export interface OpenAIOptions {
  apiKey?: string
}

export interface ParsedChatRequest {
  options: GenerateOptions
  stream: boolean
}

function object(value: unknown, message = '请求必须是 JSON 对象。'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, message, 'INVALID_REQUEST')
  return value as Record<string, unknown>
}

function contentText(value: unknown, allowNull = false): string {
  if (typeof value === 'string') return value
  if (allowNull && value === null) return ''
  if (!Array.isArray(value)) throw new HttpError(400, '消息 content 必须是字符串或文本内容数组。', 'INVALID_MESSAGE')
  return value.map(part => {
    const item = object(part, '消息内容项必须是对象。')
    if (item.type !== 'text' || typeof item.text !== 'string') throw new HttpError(400, '独立接口目前只接受 type=text 的文本内容；图片等内容不会被静默丢弃。', 'UNSUPPORTED_CONTENT')
    return item.text
  }).join('')
}

function assistantCalls(value: unknown): Block[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new HttpError(400, 'assistant.tool_calls 必须是数组。', 'INVALID_TOOL_CALL')
  return value.map(raw => {
    const call = object(raw, '历史工具调用必须是对象。')
    const fn = object(call.function, '历史工具调用缺少 function。')
    if (call.type !== undefined && call.type !== 'function') throw new HttpError(400, '仅支持 function 类型的历史工具调用。', 'INVALID_TOOL_CALL')
    if (typeof call.id !== 'string' || !call.id || typeof fn.name !== 'string' || !fn.name || typeof fn.arguments !== 'string') {
      throw new HttpError(400, '历史工具调用必须包含 id、function.name 和字符串形式的 function.arguments。', 'INVALID_TOOL_CALL')
    }
    return { type: 'tool-call', id: call.id, name: fn.name, arguments: fn.arguments }
  })
}

function parseMessage(value: unknown): Message {
  const message = object(value, 'messages 中的每一项都必须是对象。')
  const role = message.role
  if (!['system', 'developer', 'user', 'assistant', 'tool'].includes(String(role))) throw new HttpError(400, '消息 role 仅支持 system、developer、user、assistant 或 tool。', 'INVALID_MESSAGE')
  const content = contentText(message.content, role === 'assistant')
  if (role === 'assistant') {
    const calls = assistantCalls(message.tool_calls)
    const blocks: Block[] = [...(content ? [{ type: 'text', text: content }] : []), ...calls]
    return { role, content: blocks.length ? blocks : content }
  }
  if (role === 'tool') {
    if (typeof message.tool_call_id !== 'string' || !message.tool_call_id) throw new HttpError(400, 'tool 消息必须包含 tool_call_id。', 'INVALID_MESSAGE')
    return { role, content, toolCallId: message.tool_call_id }
  }
  return { role: role as 'system' | 'developer' | 'user', content }
}

function parseTools(value: unknown, disabled: boolean): Tool[] {
  if (value === undefined || disabled) return []
  if (!Array.isArray(value) || value.length > MAX_TOOLS) throw new HttpError(400, `tools 必须是最多 ${MAX_TOOLS} 项的数组。`, 'INVALID_TOOLS')
  const names = new Set<string>()
  return value.map(raw => {
    const tool = object(raw, '工具声明必须是对象。')
    const fn = object(tool.function, '工具声明缺少 function。')
    if (tool.type !== 'function' || typeof fn.name !== 'string' || !fn.name.trim() || fn.name.length > 128 || /[\u0000-\u001f\u007f]/.test(fn.name)) {
      throw new HttpError(400, '每个工具都必须是 function，并提供有效且唯一的名称。', 'INVALID_TOOLS')
    }
    if (names.has(fn.name)) throw new HttpError(400, `工具名称重复：${fn.name}`, 'INVALID_TOOLS')
    names.add(fn.name)
    if (fn.description !== undefined && typeof fn.description !== 'string') throw new HttpError(400, '工具 description 必须是字符串。', 'INVALID_TOOLS')
    if (fn.parameters !== undefined && (!fn.parameters || typeof fn.parameters !== 'object' || Array.isArray(fn.parameters))) throw new HttpError(400, '工具 parameters 必须是 JSON Schema 对象。', 'INVALID_TOOLS')
    return { name: fn.name, ...(fn.description === undefined ? {} : { description: fn.description }), ...(fn.parameters === undefined ? {} : { parameters: fn.parameters }) }
  })
}

function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new HttpError(400, `${name} 必须是有限数字。`, 'INVALID_REQUEST')
  return value
}

export function parseChatRequest(value: unknown): ParsedChatRequest {
  const body = object(value)
  if (typeof body.model !== 'string' || !body.model.trim() || body.model.length > 256) throw new HttpError(400, '请提供有效的 model。', 'INVALID_MODEL')
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > MAX_MESSAGES) throw new HttpError(400, `messages 必须包含 1–${MAX_MESSAGES} 条消息。`, 'INVALID_MESSAGE')
  if (body.stream !== undefined && typeof body.stream !== 'boolean') throw new HttpError(400, 'stream 必须是布尔值。', 'INVALID_REQUEST')
  if (body.n !== undefined && body.n !== 1) throw new HttpError(400, '豆包工作接口每次只支持一个候选回复（n=1）。', 'UNSUPPORTED_REQUEST')
  if (body.reasoning_effort !== undefined && (typeof body.reasoning_effort !== 'string' || body.reasoning_effort.length > 32)) throw new HttpError(400, 'reasoning_effort 必须是短字符串。', 'INVALID_REQUEST')
  if (body.stop !== undefined && typeof body.stop !== 'string' && (!Array.isArray(body.stop) || body.stop.some(item => typeof item !== 'string'))) throw new HttpError(400, 'stop 必须是字符串或字符串数组。', 'INVALID_REQUEST')
  const maxTokens = optionalNumber(body.max_tokens ?? body.max_completion_tokens, 'max_tokens')
  const temperature = optionalNumber(body.temperature, 'temperature')
  const options: GenerateOptions = {
    model: body.model.trim(),
    messages: body.messages.map(parseMessage),
    tools: parseTools(body.tools, body.tool_choice === 'none'),
    ...(body.reasoning_effort === undefined ? {} : { reasoningEffort: body.reasoning_effort as string }),
    ...(maxTokens === undefined ? {} : { maxTokens }),
    ...(temperature === undefined ? {} : { temperature }),
    ...(body.stop === undefined ? {} : { stop: typeof body.stop === 'string' ? [body.stop] : body.stop as string[] }),
  }
  return { options, stream: body.stream === true }
}

function failure(chunk: Extract<HostChunk, { type: 'finish' }>): HttpError | undefined {
  if (chunk.reason.kind !== 'error' && chunk.reason.kind !== 'aborted') return undefined
  const detail = chunk.reason.failure
  return new HttpError(detail?.status ?? 502, detail?.message ?? '豆包工作请求失败。', detail?.code ?? 'UPSTREAM_ERROR')
}

function finishReason(chunk: Extract<HostChunk, { type: 'finish' }>): string {
  return chunk.reason.kind === 'tool-calls' ? 'tool_calls' : 'stop'
}

function completion(id: string, created: number, model: string, chunks: HostChunk[]) {
  let content = '', reasoning = ''
  const calls: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }> = []
  let finish = 'stop', finished = false
  for (const chunk of chunks) {
    if (chunk.type === 'block-end') {
      if (chunk.block.type === 'text') content += chunk.block.text ?? ''
      if (chunk.block.type === 'reasoning') reasoning += chunk.block.text ?? ''
      if (chunk.block.type === 'tool-call' && typeof chunk.block.id === 'string' && typeof chunk.block.name === 'string' && typeof chunk.block.arguments === 'string') {
        calls.push({ id: chunk.block.id, type: 'function', function: { name: chunk.block.name, arguments: chunk.block.arguments } })
      }
    }
    if (chunk.type === 'finish') {
      const error = failure(chunk)
      if (error) throw error
      finish = finishReason(chunk)
      finished = true
    }
  }
  if (!finished) throw new HttpError(502, '豆包工作响应在完成标记前结束。', 'STREAM_CLOSED')
  return {
    id, object: 'chat.completion', created, model,
    choices: [{ index: 0, message: {
      role: 'assistant', content: content || (calls.length ? null : ''),
      ...(reasoning ? { reasoning_content: reasoning } : {}),
      ...(calls.length ? { tool_calls: calls } : {}),
    }, finish_reason: finish }],
  }
}

function writeEvent(res: ServerResponse, value: unknown): void {
  res.write(`data: ${JSON.stringify(value)}\n\n`)
}

async function streamCompletion(res: ServerResponse, stream: AsyncGenerator<HostChunk>, id: string, created: number, model: string, signal: AbortSignal): Promise<void> {
  let started = false, finished = false
  const toolIndices = new Map<number, number>()
  const send = (delta: Record<string, unknown>, reason: string | null = null): void => {
    if (!started) {
      started = true
      res.statusCode = 200
      res.setHeader('content-type', 'text/event-stream; charset=utf-8')
      res.setHeader('cache-control', 'no-cache')
      res.setHeader('x-accel-buffering', 'no')
      res.flushHeaders()
      writeEvent(res, { id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }] })
    }
    writeEvent(res, { id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta, finish_reason: reason }] })
  }
  for await (const chunk of stream) {
    signal.throwIfAborted()
    if (chunk.type === 'block-start' && chunk.blockType === 'tool-call' && !toolIndices.has(chunk.index)) toolIndices.set(chunk.index, toolIndices.size)
    if (chunk.type === 'text-delta') send({ content: chunk.text })
    if (chunk.type === 'reasoning-delta') send({ reasoning_content: chunk.text })
    if (chunk.type === 'tool-call-delta') {
      if (!toolIndices.has(chunk.index)) toolIndices.set(chunk.index, toolIndices.size)
      send({ tool_calls: [{ index: toolIndices.get(chunk.index), id: chunk.id, type: 'function', function: { name: chunk.name ?? '', arguments: chunk.argumentsDelta } }] })
    }
    if (chunk.type === 'finish') {
      const error = failure(chunk)
      if (error) throw error
      send({}, finishReason(chunk))
      finished = true
    }
  }
  if (!finished) throw new HttpError(502, '豆包工作响应在完成标记前结束。', 'STREAM_CLOSED')
  res.end('data: [DONE]\n\n')
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  if (res.destroyed || res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(value))
}

function errorBody(error: unknown) {
  const safe = publicError(error)
  const type = safe.status === 401 ? 'authentication_error' : safe.status === 429 ? 'rate_limit_error' : safe.status >= 500 ? 'server_error' : 'invalid_request_error'
  return { status: safe.status, body: { error: { message: safe.error, type, code: safe.code } } }
}

function authorize(req: IncomingMessage, apiKey?: string): void {
  if (!apiKey) return
  if (req.headers.authorization !== `Bearer ${apiKey}`) throw new HttpError(401, '请使用 Bearer API Key 访问本地豆包接口。', 'INVALID_API_KEY')
}

export async function handleOpenAI(service: OpenAIService, adapter: OpenAIAdapter, req: IncomingMessage, res: ServerResponse, options: OpenAIOptions = {}): Promise<void> {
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
    authorize(req, options.apiKey)
    const path = new URL(req.url || '/', 'http://localhost').pathname
    if (path === '/v1/models') {
      if (req.method !== 'GET') throw new HttpError(405, '请使用 GET 获取模型列表。', 'METHOD_NOT_ALLOWED')
      sendJson(res, 200, { object: 'list', data: service.getModels().filter(model => model.enabled && model.mode === 'work').map(model => ({ id: model.id, object: 'model', created: 0, owned_by: 'doubao' })) })
      return
    }
    if (path === '/v1/messages') {
      if (req.method !== 'POST') throw new HttpError(405, '请使用 POST 发送消息。', 'METHOD_NOT_ALLOWED')
      const parsed = parseAnthropicRequest(await readBody(req, MAX_CHAT_BODY_BYTES))
      const id = `msg_${randomUUID().replace(/-/g, '')}`
      const stream = adapter.stream({ ...parsed.options, signal })
      if (parsed.stream) await streamAnthropic(res, stream, id, parsed.options.model, signal)
      else {
        const chunks: HostChunk[] = []
        for await (const chunk of stream) { signal.throwIfAborted(); chunks.push(chunk) }
        sendJson(res, 200, anthropicCompletion(id, parsed.options.model, chunks))
      }
      return
    }
    if (path !== '/v1/chat/completions') throw new HttpError(404, '接口不存在。', 'NOT_FOUND')
    if (req.method !== 'POST') throw new HttpError(405, '请使用 POST 发送对话。', 'METHOD_NOT_ALLOWED')
    const parsed = parseChatRequest(await readBody(req, MAX_CHAT_BODY_BYTES))
    const id = `chatcmpl-${randomUUID()}`, created = Math.floor(Date.now() / 1000)
    const stream = adapter.stream({ ...parsed.options, signal })
    if (parsed.stream) await streamCompletion(res, stream, id, created, parsed.options.model, signal)
    else {
      const chunks: HostChunk[] = []
      for await (const chunk of stream) { signal.throwIfAborted(); chunks.push(chunk) }
      sendJson(res, 200, completion(id, created, parsed.options.model, chunks))
    }
  } catch (error) {
    const safe = errorBody(error)
    if (res.headersSent) {
      if (!res.destroyed && !res.writableEnded) { writeEvent(res, safe.body); res.end('data: [DONE]\n\n') }
    } else sendJson(res, safe.status, safe.body)
  } finally {
    req.removeListener('aborted', abort)
    res.removeListener('close', disconnected)
  }
}

// ===== Anthropic Messages 兼容层 =====
// 把 Anthropic Messages API 的请求体翻译成内部 GenerateOptions，
// 再把内部 HostChunk 流转回 Anthropic 非流式响应或 SSE 事件流。

interface AnthropicTextBlock { type: 'text'; text: string }
interface AnthropicToolUseBlock { type: 'tool_use'; id: string; name: string; input: unknown }
interface AnthropicToolResultBlock { type: 'tool_result'; tool_use_id: string; content: unknown }
type AnthropicContentBlock = AnthropicTextBlock | AnthropicToolUseBlock | AnthropicToolResultBlock

function anthropicContentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(part => {
    if (!part || typeof part !== 'object') return ''
    const block = part as Record<string, unknown>
    if (block.type === 'text' && typeof block.text === 'string') return block.text
    return ''
  }).join('')
}

function parseAnthropicMessage(value: unknown): Message[] {
  const message = object(value, 'messages 中的每一项都必须是对象。')
  const role = message.role
  if (role !== 'user' && role !== 'assistant') throw new HttpError(400, 'Anthropic 消息 role 仅支持 user 或 assistant。', 'INVALID_MESSAGE')
  const content = message.content
  if (typeof content === 'string') return [{ role, content }]
  if (!Array.isArray(content)) throw new HttpError(400, 'Anthropic content 必须是字符串或内容块数组。', 'INVALID_MESSAGE')

  // 拆分工具结果（tool_result）为独立的 tool role 消息
  const blocks: AnthropicContentBlock[] = []
  const toolResults: Array<{ tool_use_id: string; text: string }> = []
  for (const raw of content) {
    if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Anthropic 内容块必须是对象。', 'INVALID_MESSAGE')
    const block = raw as Record<string, unknown>
    if (block.type === 'text') {
      if (typeof block.text !== 'string') throw new HttpError(400, 'text 块必须包含字符串 text。', 'INVALID_MESSAGE')
      blocks.push({ type: 'text', text: block.text })
    } else if (block.type === 'tool_use') {
      if (typeof block.id !== 'string' || typeof block.name !== 'string') throw new HttpError(400, 'tool_use 块必须包含 id 和 name。', 'INVALID_MESSAGE')
      blocks.push({ type: 'tool_use', id: block.id, name: block.name, input: block.input ?? {} })
    } else if (block.type === 'tool_result') {
      if (typeof block.tool_use_id !== 'string') throw new HttpError(400, 'tool_result 块必须包含 tool_use_id。', 'INVALID_MESSAGE')
      toolResults.push({ tool_use_id: block.tool_use_id, text: anthropicContentToText(block.content) })
    } else {
      throw new HttpError(400, `暂不支持的 Anthropic 内容块类型：${String(block.type)}`, 'UNSUPPORTED_CONTENT')
    }
  }

  // 把 tool_use 块转成内部 tool-call block
  const textContent = blocks.filter(b => b.type === 'text').map(b => (b as AnthropicTextBlock).text).join('')
  const toolCalls: Block[] = blocks.filter(b => b.type === 'tool_use').map(b => ({
    type: 'tool-call',
    id: (b as AnthropicToolUseBlock).id,
    name: (b as AnthropicToolUseBlock).name,
    arguments: typeof (b as AnthropicToolUseBlock).input === 'string'
      ? (b as AnthropicToolUseBlock).input as string
      : JSON.stringify((b as AnthropicToolUseBlock).input ?? {}),
  }))

  const result: Message[] = []
  if (toolCalls.length || (role === 'assistant' && textContent)) {
    const assistantBlocks: Block[] = [
      ...(textContent ? [{ type: 'text' as const, text: textContent }] : []),
      ...toolCalls,
    ]
    result.push({ role: 'assistant', content: assistantBlocks })
  } else if (role === 'user' && textContent) {
    result.push({ role: 'user', content: textContent })
  }
  for (const tr of toolResults) {
    result.push({ role: 'tool', content: tr.text, toolCallId: tr.tool_use_id })
  }
  if (!result.length) throw new HttpError(400, 'Anthropic 消息内容为空，未产生任何可发送内容。', 'INVALID_MESSAGE')
  return result
}

function parseAnthropicMessages(value: unknown): Message[] {
  if (!Array.isArray(value) || !value.length) throw new HttpError(400, 'messages 必须是非空数组。', 'INVALID_MESSAGE')
  const out: Message[] = []
  for (const raw of value) out.push(...parseAnthropicMessage(raw))
  return out
}

function parseAnthropicTools(value: unknown): Tool[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new HttpError(400, 'tools 必须是数组。', 'INVALID_TOOLS')
  return value.map(raw => {
    const tool = object(raw, '工具声明必须是对象。')
    if (typeof tool.name !== 'string' || !tool.name.trim()) throw new HttpError(400, '每个工具必须提供 name。', 'INVALID_TOOLS')
    // Anthropic 用 input_schema，内部用 parameters
    const parameters = tool.input_schema !== undefined ? tool.input_schema : tool.parameters
    return {
      name: tool.name,
      ...(typeof tool.description === 'string' ? { description: tool.description } : {}),
      ...(parameters !== undefined ? { parameters } : {}),
    }
  })
}

function parseAnthropicRequest(value: unknown): ParsedChatRequest {
  const body = object(value)
  if (typeof body.model !== 'string' || !body.model.trim()) throw new HttpError(400, '请提供有效的 model。', 'INVALID_MODEL')
  if (typeof body.max_tokens !== 'number' || !Number.isFinite(body.max_tokens) || body.max_tokens <= 0) {
    throw new HttpError(400, 'Anthropic 协议要求提供有效的 max_tokens（正整数）。', 'INVALID_REQUEST')
  }
  const systemText = typeof body.system === 'string' && body.system.trim() ? body.system : undefined
  const options: GenerateOptions = {
    model: body.model.trim(),
    messages: parseAnthropicMessages(body.messages),
    tools: parseAnthropicTools(body.tools),
    maxTokens: body.max_tokens,
    ...(systemText ? { system: systemText } : {}),
    ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
    ...(Array.isArray(body.stop_sequences) && body.stop_sequences.every((s: unknown) => typeof s === 'string') ? { stop: body.stop_sequences as string[] } : {}),
  }
  return { options, stream: body.stream === true }
}

function anthropicCompletion(id: string, model: string, chunks: HostChunk[]) {
  let content = ''
  const toolUses: Array<{ id: string; name: string; input: unknown }> = []
  let stopReason: 'end_turn' | 'tool_use' = 'end_turn'
  let finished = false
  for (const chunk of chunks) {
    if (chunk.type === 'block-end') {
      if (chunk.block.type === 'text') content += chunk.block.text ?? ''
      if (chunk.block.type === 'tool-call' && typeof chunk.block.id === 'string' && typeof chunk.block.name === 'string') {
        let input: unknown = {}
        try { input = JSON.parse(chunk.block.arguments || '{}') } catch { input = {} }
        toolUses.push({ id: chunk.block.id, name: chunk.block.name, input })
      }
    }
    if (chunk.type === 'finish') {
      const error = failure(chunk)
      if (error) throw error
      stopReason = chunk.reason.kind === 'tool-calls' ? 'tool_use' : 'end_turn'
      finished = true
    }
  }
  if (!finished) throw new HttpError(502, '豆包工作响应在完成标记前结束。', 'STREAM_CLOSED')
  const contentBlocks: Array<Record<string, unknown>> = []
  if (content) contentBlocks.push({ type: 'text', text: content })
  for (const toolUse of toolUses) contentBlocks.push({ type: 'tool_use', id: toolUse.id, name: toolUse.name, input: toolUse.input })
  return {
    id, type: 'message', role: 'assistant', model,
    content: contentBlocks,
    stop_reason: toolUses.length ? 'tool_use' : 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  }
}

function writeAnthropicEvent(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\n`)
  res.write(`data: ${JSON.stringify(data)}\n\n`)
}

async function streamAnthropic(res: ServerResponse, stream: AsyncGenerator<HostChunk>, id: string, model: string, signal: AbortSignal): Promise<void> {
  let headersSent = false
  let textStarted = false
  let textBlockIndex = -1
  let toolIndex = 0
  const toolStarts = new Map<number, { id: string; name: string; arguments: string }>()

  const ensureHeaders = (): void => {
    if (headersSent) return
    headersSent = true
    res.statusCode = 200
    res.setHeader('content-type', 'text/event-stream; charset=utf-8')
    res.setHeader('cache-control', 'no-cache')
    res.setHeader('x-accel-buffering', 'no')
    res.flushHeaders()
    writeAnthropicEvent(res, 'message_start', {
      type: 'message_start',
      message: { id, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } },
    })
  }

  try {
    for await (const chunk of stream) {
      signal.throwIfAborted()
      if (chunk.type === 'text-delta') {
        ensureHeaders()
        if (!textStarted) {
          textStarted = true
          textBlockIndex = 0
          writeAnthropicEvent(res, 'content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
        }
        writeAnthropicEvent(res, 'content_block_delta', { type: 'content_block_delta', index: textBlockIndex, delta: { type: 'text_delta', text: chunk.text } })
      }
      if (chunk.type === 'block-start' && chunk.blockType === 'tool-call' && !toolStarts.has(chunk.index)) {
        toolStarts.set(chunk.index, { id: '', name: '', arguments: '' })
      }
      if (chunk.type === 'tool-call-delta') {
        ensureHeaders()
        const existing = toolStarts.get(chunk.index) ?? { id: '', name: '', arguments: '' }
        if (chunk.id) existing.id = chunk.id
        if (chunk.name) existing.name = chunk.name
        existing.arguments += chunk.argumentsDelta
        toolStarts.set(chunk.index, existing)
        // 如果文本块还没结束，先关闭它
        if (textStarted) {
          writeAnthropicEvent(res, 'content_block_stop', { type: 'content_block_stop', index: textBlockIndex })
          textStarted = false
        }
        const thisIndex = ++toolIndex
        writeAnthropicEvent(res, 'content_block_start', {
          type: 'content_block_start',
          index: thisIndex,
          content_block: { type: 'tool_use', id: existing.id || `toolu_${randomUUID().slice(0, 8)}`, name: existing.name || '', input: {} },
        })
      }
      if (chunk.type === 'block-end' && chunk.block.type === 'tool-call') {
        ensureHeaders()
        // tool_call-delta 已经发了 content_block_start，这里把 input 以 JSON delta 形式发出
        let input: unknown = {}
        try { input = JSON.parse(chunk.block.arguments || '{}') } catch { input = {} }
        const thisIndex = toolIndex
        writeAnthropicEvent(res, 'content_block_delta', {
          type: 'content_block_delta',
          index: thisIndex,
          delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) },
        })
        writeAnthropicEvent(res, 'content_block_stop', { type: 'content_block_stop', index: thisIndex })
      }
      if (chunk.type === 'finish') {
        const error = failure(chunk)
        if (error) throw error
        ensureHeaders()
        if (textStarted) {
          writeAnthropicEvent(res, 'content_block_stop', { type: 'content_block_stop', index: textBlockIndex })
        }
        const hasTools = chunk.reason.kind === 'tool-calls'
        writeAnthropicEvent(res, 'message_delta', {
          type: 'message_delta',
          delta: { stop_reason: hasTools ? 'tool_use' : 'end_turn', stop_sequence: null },
          usage: { output_tokens: 0 },
        })
        writeAnthropicEvent(res, 'message_stop', { type: 'message_stop' })
      }
    }
    if (!headersSent) throw new HttpError(502, '豆包工作响应在完成标记前结束。', 'STREAM_CLOSED')
  } finally {
    res.end()
  }
}
