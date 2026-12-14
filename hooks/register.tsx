import type { Register } from 'claude-code'
import { type GitSnapshot, emptyGitSnapshot, fetchGitSnapshot } from './git'
import { SubagentTracker, type UsageSnapshot, extractUsage } from './state'
import { renderSidebarView } from './view'

export const PANE_ID = 'vsp-sidebar'
const PANE_TITLE = 'SIDEBAR'
const PANE_COLUMNS = 38
const GIT_POLL_MS = 15_000
const TICK_MS = 1_000

let cwd = ''
let maxContextEnv = ''
let hidden = false
let userClosed = false
let paneOpen = false
let gitBusy = false

let usage: UsageSnapshot = { model: '' }
let git: GitSnapshot = emptyGitSnapshot('')
const subagents = new SubagentTracker()

async function openPane($: any): Promise<boolean> {
  const res = await $.ui.open({ id: PANE_ID, title: PANE_TITLE, columns: PANE_COLUMNS }).catch(() => undefined)
  paneOpen = Boolean(res?.isPlaced)
  return paneOpen
}

async function refreshUsage($: any): Promise<void> {
  const raw = await $.session.usage().catch(() => undefined)
  const model = String((await $.session.model().catch(() => '')) || usage.model || '')
  usage = extractUsage(raw, model, maxContextEnv, usage)
}

async function refreshGit($: any): Promise<void> {
  if (gitBusy || !cwd) return
  gitBusy = true
  try {
    git = await fetchGitSnapshot($, cwd)
  } finally {
    gitBusy = false
  }
}

export const register: Register = on => {
  on('session.start', async ($: any, e: any, next: any) => {
    const res = await next(e)

    cwd = String(e?.cwd || (await $.session.cwd().catch(() => '')) || '')
    maxContextEnv = String((await $.env.get('CLAUDE_CODE_MAX_CONTEXT_TOKENS').catch(() => '')) || '')
    hidden = (await $.store.get('hidden').catch(() => false)) === true
    userClosed = false
    paneOpen = false
    gitBusy = false
    usage = { model: '' }
    git = emptyGitSnapshot(cwd)
    subagents.reset()

    await $.command
      .register({
        name: 'sidebar',
        description: 'Toggle the Rosé Pine Noir sidebar (/sidebar [on | off | refresh])',
        argumentHint: '[on | off | refresh]',
        immediate: true,
      })
      .catch(() => undefined)

    await Promise.all([refreshUsage($), refreshGit($)])

    if (!hidden) {
      await openPane($)
    }

    $.clock.every(TICK_MS, () => {
      const nowMs = Date.now()
      const pruned = subagents.prune(nowMs)
      if (subagents.hasActivity() || pruned) {
        $.ui.invalidate('ui.render')
      }
    })

    $.clock.every(GIT_POLL_MS, () => {
      if (hidden || userClosed) return
      if (!paneOpen) {
        void openPane($).then(placed => {
          if (placed) $.ui.invalidate('ui.render')
        })
        return
      }
      void refreshGit($).then(() => $.ui.invalidate('ui.render'))
    })

    $.ui.invalidate('ui.render')
    return res
  })

  on('command.run', { command: 'sidebar' }, async ($: any, e: any) => {
    const arg = String(e?.args || '').trim().toLowerCase()

    if (arg === 'off') {
      hidden = true
      paneOpen = false
      await $.store.set('hidden', true).catch(() => undefined)
      await $.ui.close({ id: PANE_ID }).catch(() => undefined)
      $.ui.invalidate('ui.render')
      return { text: 'Sidebar hidden. Run /sidebar on to reopen.' }
    }

    if (arg === 'on') {
      hidden = false
      userClosed = false
      await $.store.set('hidden', false).catch(() => undefined)
      const placed = await openPane($)
      await Promise.all([refreshUsage($), refreshGit($)])
      $.ui.invalidate('ui.render')
      return {
        text: placed
          ? 'Sidebar open.'
          : 'Sidebar open requested (needs "tui": "fullscreen" and >= 110 columns to dock).',
      }
    }

    if (arg === 'refresh') {
      await Promise.all([refreshUsage($), refreshGit($)])
      $.ui.invalidate('ui.render')
      return { text: 'Sidebar refreshed.' }
    }

    // Default toggle
    if (!hidden && paneOpen) {
      hidden = true
      paneOpen = false
      await $.store.set('hidden', true).catch(() => undefined)
      await $.ui.close({ id: PANE_ID }).catch(() => undefined)
      $.ui.invalidate('ui.render')
      return { text: 'Sidebar hidden. Run /sidebar to reopen.' }
    }

    hidden = false
    userClosed = false
    await $.store.set('hidden', false).catch(() => undefined)
    const placed = await openPane($)
    await Promise.all([refreshUsage($), refreshGit($)])
    $.ui.invalidate('ui.render')
    return {
      text: placed
        ? 'Sidebar open.'
        : 'Sidebar open requested (needs "tui": "fullscreen" and >= 110 columns to dock).',
    }
  })

  on('session.measure', async ($: any, e: any, next: any) => {
    const res = await next(e)
    usage = extractUsage(e, usage.model, maxContextEnv, usage)
    $.ui.invalidate('ui.render')
    return res
  })

  on('agent.spawn', async ($: any, e: any, next: any) => {
    const res = await next(e)
    const agentId = String(res?.agentId || '')
    if (agentId) {
      subagents.spawn({
        key: String(e?.tool_use_id || agentId),
        agentId,
        type: String(e?.subagentType || 'agent'),
        description: String(e?.description || e?.subagentType || 'subagent'),
      })
      $.ui.invalidate('ui.render')
    }
    return res
  })

  on('turn.complete', async ($: any, e: any, next: any) => {
    const res = await next(e)
    if (e?.agentId) {
      subagents.complete(String(e.agentId))
      $.ui.invalidate('ui.render')
      return res
    }
    await Promise.all([refreshUsage($), refreshGit($)])
    $.ui.invalidate('ui.render')
    return res
  })

  on('ui.close', { id: PANE_ID }, ($: any, e: any, next: any) => {
    paneOpen = false
    userClosed = true
    return next(e)
  })

  on('ui.render', { component: 'Pane' }, ($: any, e: any, next: any) => {
    if (e.requestId !== PANE_ID) return next(e)
    try {
      const ui = $.ui.resolve(e)
      const nowMs = Date.now()
      return renderSidebarView({
        ui,
        columns: Number(e.props?.bodyColumns) || PANE_COLUMNS,
        bodyRows: Number(e.props?.scroll?.bodyRows ?? 40),
        usage,
        git,
        activeSubagents: subagents.activeList(),
        finishedSubagentCount: subagents.finishedCount(nowMs),
        nowMs,
      })
    } catch (err) {
      $.ui.log(`vsp-sidebar render error: ${err}`)
      return next(e)
    }
  })
}
