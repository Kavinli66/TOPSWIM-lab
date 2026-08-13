import { reactive } from 'vue'

type AuditPayload = {
  event_type: string
  target_ref?: string
  previous_value?: unknown
  value?: unknown
  context?: Record<string, unknown>
}

type QueuedAuditEvent = AuditPayload & {
  session_id: string
  sequence: number
  client_timestamp: string
}

const queueKey = 'topswim.input-audit.queue.v1'
const sessionKey = 'topswim.input-audit.session.v1'
const sequenceKey = 'topswim.input-audit.sequence.v1'

export const auditState = reactive({
  authenticated: false,
  username: '',
  isProfessional: false,
  pending: 0,
  syncing: false,
  lastError: '',
})

export function apiBase() {
  const configured = import.meta.env.VITE_API_BASE_URL
  if (configured) return configured.replace(/\/$/, '')
  if (['127.0.0.1', 'localhost'].includes(window.location.hostname)) {
    return 'http://127.0.0.1:8000/api'
  }
  return ''
}

export function backendAdminUrl() {
  const base = apiBase()
  return base ? `${base.replace(/\/api$/, '')}/admin/` : '#'
}

function sessionId() {
  let value = localStorage.getItem(sessionKey)
  if (!value) {
    value = crypto.randomUUID()
    localStorage.setItem(sessionKey, value)
  }
  return value
}

function nextSequence() {
  const value = Number(localStorage.getItem(sequenceKey) ?? 0) + 1
  localStorage.setItem(sequenceKey, String(value))
  return value
}

function readQueue(): QueuedAuditEvent[] {
  try {
    return JSON.parse(localStorage.getItem(queueKey) ?? '[]')
  } catch {
    return []
  }
}

function writeQueue(queue: QueuedAuditEvent[]) {
  localStorage.setItem(queueKey, JSON.stringify(queue))
  auditState.pending = queue.length
}

export function csrfToken() {
  const cookie = document.cookie
    .split('; ')
    .find((item) => item.startsWith('csrftoken='))
  return cookie ? decodeURIComponent(cookie.split('=').slice(1).join('=')) : ''
}

export type ProfessionalSession = {
  authenticated: boolean
  username: string | null
  is_professional: boolean
}

export async function getProfessionalSession(): Promise<ProfessionalSession> {
  const base = apiBase()
  if (!base) {
    return { authenticated: false, username: null, is_professional: false }
  }
  const response = await fetch(`${base}/session/`, { credentials: 'include' })
  if (!response.ok) throw new Error('无法检查专业工作台登录状态。')
  const session = (await response.json()) as ProfessionalSession
  auditState.authenticated = session.authenticated
  auditState.username = session.username ?? ''
  auditState.isProfessional = session.is_professional
  return session
}

export async function loginProfessional(username: string, password: string) {
  const base = apiBase()
  if (!base) throw new Error('尚未配置后端数据接口地址。')
  await getProfessionalSession()
  const response = await fetch(`${base}/session/`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken(),
    },
    body: JSON.stringify({ username, password }),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.detail ?? '登录失败。')
  auditState.authenticated = true
  auditState.username = payload.username ?? username
  auditState.isProfessional = Boolean(payload.is_professional)
  return payload as ProfessionalSession
}

export async function logoutProfessional() {
  const base = apiBase()
  if (!base) return
  await getProfessionalSession()
  await fetch(`${base}/session/`, {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'X-CSRFToken': csrfToken() },
  })
  auditState.authenticated = false
  auditState.username = ''
  auditState.isProfessional = false
}

export async function authenticatedApiFetch(path: string, init: RequestInit = {}) {
  const base = apiBase()
  if (!base) throw new Error('尚未配置后端数据接口地址。')
  const sessionResponse = await fetch(`${base}/session/`, { credentials: 'include' })
  if (!sessionResponse.ok) throw new Error('无法检查后端登录状态。')
  const session = await sessionResponse.json()
  auditState.authenticated = Boolean(session.authenticated)
  auditState.username = session.username ?? ''
  auditState.isProfessional = Boolean(session.is_professional)
  if (!auditState.authenticated) throw new Error('请先登录 Django 后台。')

  const headers = new Headers(init.headers)
  if (!(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  headers.set('X-CSRFToken', csrfToken())
  const response = await fetch(`${base}/${path.replace(/^\//, '')}`, {
    ...init,
    credentials: 'include',
    headers,
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`数据库保存失败（状态码 ${response.status}）：${detail.slice(0, 240)}`)
  }
  return response
}

export function recordInput(payload: AuditPayload) {
  const event: QueuedAuditEvent = {
    ...payload,
    session_id: sessionId(),
    sequence: nextSequence(),
    client_timestamp: new Date().toISOString(),
    context: {
      page: window.location.pathname,
      ontology_version: '1.1.0',
      ...(payload.context ?? {}),
    },
  }
  writeQueue([...readQueue(), event])
  void flushAuditQueue()
}

export async function flushAuditQueue() {
  const base = apiBase()
  const queue = readQueue()
  auditState.pending = queue.length
  if (!base || !queue.length || auditState.syncing) return

  auditState.syncing = true
  auditState.lastError = ''
  try {
    const sessionResponse = await fetch(`${base}/session/`, { credentials: 'include' })
    if (!sessionResponse.ok) throw new Error('后端会话检查失败')
    const session = await sessionResponse.json()
    auditState.authenticated = Boolean(session.authenticated)
    auditState.username = session.username ?? ''
    auditState.isProfessional = Boolean(session.is_professional)
    if (!auditState.authenticated) {
      auditState.lastError = '请先登录 Django 后台，待同步记录会保留在本机。'
      return
    }

    const remaining = [...queue]
    for (const event of queue) {
      const response = await fetch(`${base}/input-events/`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': csrfToken(),
        },
        body: JSON.stringify(event),
      })
      if (!response.ok) {
        throw new Error(`审计写入失败（状态码 ${response.status}）`)
      }
      remaining.shift()
      writeQueue(remaining)
    }
  } catch (error) {
    auditState.lastError = error instanceof Error ? error.message : '审计同步失败'
  } finally {
    auditState.syncing = false
    auditState.pending = readQueue().length
  }
}
