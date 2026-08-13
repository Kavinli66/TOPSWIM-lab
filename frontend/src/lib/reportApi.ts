import { apiBase } from './audit'

export async function publicApiFetch(path: string, init: RequestInit = {}) {
  const base = apiBase()
  if (!base) throw new Error('尚未配置报告数据接口地址。')
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(`${base}/${path.replace(/^\//, '')}`, {
    ...init,
    headers,
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    const firstFieldError =
      payload && typeof payload === 'object'
        ? Object.entries(payload)
            .filter(([key]) => key !== 'detail')
            .flatMap(([key, value]) =>
              (Array.isArray(value) ? value : [value]).map((item) => `${key}：${String(item)}`),
            )[0]
        : null
    const detail = payload?.detail ?? firstFieldError ?? `请求失败（状态码 ${response.status}）`
    throw new Error(Array.isArray(detail) ? detail.join('；') : String(detail))
  }
  return response.json()
}

export function formatSeconds(value: number) {
  const minutes = Math.floor(value / 60)
  const seconds = value - minutes * 60
  return minutes
    ? `${minutes}:${seconds.toFixed(2).padStart(5, '0')}`
    : seconds.toFixed(2)
}
