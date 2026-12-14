import { NOIR } from './palette'

export const FINISHED_TTL_MS = 30_000

export interface ContextUsage {
  percent: number
  tokens: number
  window: number
}

export interface UsageSnapshot {
  model: string
  context?: ContextUsage
  fiveHour?: number
  sevenDay?: number
  costUsd?: number
}

export interface ActiveSubagent {
  key: string
  agentId: string
  type: string
  description: string
  startedAt: number
}

interface FinishedSubagent {
  id: string
  finishedAt: number
}

export function extractUsage(
  raw: any,
  fallbackModel = '',
  maxContextEnv = '',
  prev?: UsageSnapshot,
): UsageSnapshot {
  const base: UsageSnapshot = {
    model: fallbackModel || prev?.model || '',
    context: prev?.context,
    fiveHour: prev?.fiveHour,
    sevenDay: prev?.sevenDay,
    costUsd: prev?.costUsd,
  }

  if (!raw || typeof raw !== 'object') return base

  const src = raw.usage && typeof raw.usage === 'object' ? raw.usage : raw

  if (typeof src.model === 'string' && src.model.trim()) {
    base.model = src.model.trim()
  }

  const envWindow = Number(maxContextEnv)
  const overrideWindow = Number.isFinite(envWindow) && envWindow > 0 ? envWindow : undefined

  if (src.context && typeof src.context === 'object') {
    const tokens = Number(src.context.tokens)
    const rawWindow = Number(src.context.window)
    const windowSize = overrideWindow ?? (Number.isFinite(rawWindow) && rawWindow > 0 ? rawWindow : 0)
    let percent = Number(src.context.percent)

    if (overrideWindow && Number.isFinite(tokens) && overrideWindow > 0) {
      percent = Math.round((tokens / overrideWindow) * 100)
    } else if (!Number.isFinite(percent) && Number.isFinite(tokens) && windowSize > 0) {
      percent = Math.round((tokens / windowSize) * 100)
    }

    if (Number.isFinite(percent)) {
      base.context = {
        percent: clampPercent(percent),
        tokens: Number.isFinite(tokens) ? tokens : 0,
        window: windowSize,
      }
    }
  }

  if (Array.isArray(src.rateLimits)) {
    for (const limit of src.rateLimits) {
      if (!limit || typeof limit !== 'object') continue
      const pct = Number(limit.percentUsed)
      if (!Number.isFinite(pct)) continue
      if (limit.kind === 'five_hour') base.fiveHour = clampPercent(pct)
      if (limit.kind === 'seven_day') base.sevenDay = clampPercent(pct)
    }
  }

  const usd = Number(src.cost?.usd)
  if (Number.isFinite(usd)) {
    base.costUsd = usd
  }

  return base
}

export function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function shortModel(model: string): string {
  if (!model) return '—'
  return model
    .replace(/^claude-/, '')
    .replace(/-\d{8}$/, '')
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(Math.round(n))
}

export function formatCost(usd: number | undefined): string {
  if (usd === undefined || !Number.isFinite(usd)) return '—'
  if (usd < 0.01 && usd > 0) return `$${usd.toFixed(4)}`
  return `$${usd.toFixed(2)}`
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${min}:${String(sec).padStart(2, '0')}`
}

export function splitBar(
  percent: number | undefined,
  width = 14,
): { filled: string; empty: string } {
  const safeWidth = Math.max(4, width)
  if (percent === undefined || !Number.isFinite(percent) || percent <= 0) {
    return { filled: '', empty: '▱'.repeat(safeWidth) }
  }
  if (percent >= 100) {
    return { filled: '▰'.repeat(safeWidth), empty: '' }
  }
  const filledCount = Math.max(1, Math.min(safeWidth - 1, Math.round((percent / 100) * safeWidth)))
  return {
    filled: '▰'.repeat(filledCount),
    empty: '▱'.repeat(safeWidth - filledCount),
  }
}

export function formatBar(percent: number | undefined, width = 14): string {
  const { filled, empty } = splitBar(percent, width)
  return filled + empty
}

export function usageTone(percent: number | undefined): string {
  if (percent === undefined || !Number.isFinite(percent)) return NOIR.subtle
  if (percent >= 100) return NOIR.love
  if (percent >= 85) return NOIR.gold
  return NOIR.green
}

export function truncate(text: string, max: number): string {
  if (max <= 1) return text.slice(0, Math.max(0, max))
  if (text.length <= max) return text
  return text.slice(0, max - 1) + '…'
}

export class SubagentTracker {
  private active = new Map<string, ActiveSubagent>()
  private agentIdToKey = new Map<string, string>()
  private finished: FinishedSubagent[] = []

  reset(): void {
    this.active.clear()
    this.agentIdToKey.clear()
    this.finished = []
  }

  spawn(input: {
    key: string
    agentId: string
    type?: string
    description?: string
    nowMs?: number
  }): void {
    const nowMs = input.nowMs ?? Date.now()
    const key = input.key || input.agentId
    const entry: ActiveSubagent = {
      key,
      agentId: input.agentId,
      type: (input.type || 'agent').trim(),
      description: (input.description || input.type || 'subagent').trim(),
      startedAt: nowMs,
    }
    this.active.set(key, entry)
    if (input.agentId) {
      this.agentIdToKey.set(input.agentId, key)
    }
  }

  complete(agentId: string, nowMs = Date.now()): boolean {
    const key = this.agentIdToKey.get(agentId) || agentId
    const existed = this.active.delete(key)
    this.agentIdToKey.delete(agentId)
    if (!existed) return false
    this.finished.push({ id: agentId, finishedAt: nowMs })
    return true
  }

  prune(nowMs = Date.now()): boolean {
    if (this.finished.length === 0) return false
    const before = this.finished.length
    this.finished = this.finished.filter(item => nowMs - item.finishedAt < FINISHED_TTL_MS)
    return this.finished.length !== before
  }

  activeList(): ActiveSubagent[] {
    return [...this.active.values()]
  }

  finishedCount(nowMs = Date.now()): number {
    this.prune(nowMs)
    return this.finished.length
  }

  hasActivity(): boolean {
    return this.active.size > 0 || this.finished.length > 0
  }
}
