import { expect, mock, test } from 'claude-code/testing'
import { parseGitLog, parseGitStatus } from './git'
import { NOIR } from './palette'
import { PANE_ID } from './register'
import { FINISHED_TTL_MS, SubagentTracker, extractUsage, splitBar, usageTone } from './state'

const PANE_PROPS = {
  title: 'SIDEBAR',
  isFocused: false,
  bodyColumns: 38,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 45, contentRows: 45 },
  view: {},
}

function procResult(exitCode: number, stdout = '', stderr = '') {
  return {
    value: {
      exitCode,
      stdout,
      stderr,
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }
}

test('parseGitStatus extracts branch, upstream, ahead/behind, and staged/modified/untracked counts', () => {
  const output = [
    '# branch.oid 0123456789abcdef',
    '# branch.head feat/sidebar',
    '# branch.upstream origin/feat/sidebar',
    '# branch.ab +3 -1',
    '1 M. N... 100644 100644 100644 abc def src/staged.ts',
    '1 .M N... 100644 100644 100644 abc def src/modified.ts',
    '1 MM N... 100644 100644 100644 abc def src/both.ts',
    '? src/new.ts',
    '? src/other.ts',
  ].join('\n')

  const parsed = parseGitStatus(output)
  expect(parsed.branch).toBe('feat/sidebar')
  expect(parsed.upstream).toBe('origin/feat/sidebar')
  expect(parsed.ahead).toBe(3)
  expect(parsed.behind).toBe(1)
  expect(parsed.staged).toBe(2)
  expect(parsed.modified).toBe(2)
  expect(parsed.untracked).toBe(2)
  expect(parsed.dirty).toBe(5)
})

test('parseGitStatus handles detached HEAD', () => {
  const output = ['# branch.oid abcdef1234567890', '# branch.head (detached)'].join('\n')

  const parsed = parseGitStatus(output)
  expect(parsed.branch).toBe('abcdef1')
  expect(parsed.dirty).toBe(0)
})

test('parseGitLog parses recent commits cleanly', () => {
  const raw = [
    'a1b2c3d\x1ffeat: add sidebar layout\x1f5 minutes ago',
    'e4f5a6b\x1ffix: handle detached head\x1f2 hours ago',
  ].join('\n')

  const commits = parseGitLog(raw)
  expect(commits).toEqual([
    { hash: 'a1b2c3d', subject: 'feat: add sidebar layout', age: '5m ago' },
    { hash: 'e4f5a6b', subject: 'fix: handle detached head', age: '2h ago' },
  ])
})

test('extractUsage reads context, 5h/7d quotas, cost, and model override', () => {
  const usage = extractUsage(
    {
      model: 'claude-sonnet-4-5-20250929',
      context: { percent: 42, tokens: 84000, window: 200000 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 31 },
        { kind: 'seven_day', percentUsed: 18 },
      ],
      cost: { usd: 0.42 },
    },
    'claude-sonnet-4-5-20250929',
  )

  expect(usage.model).toBe('claude-sonnet-4-5-20250929')
  expect(usage.context).toEqual({ percent: 42, tokens: 84000, window: 200000 })
  expect(usage.fiveHour).toBe(31)
  expect(usage.sevenDay).toBe(18)
  expect(usage.costUsd).toBe(0.42)
})

test('usageTone switches color at 85% (warning gold) and 100% (danger love)', () => {
  expect(usageTone(undefined)).toBe(NOIR.subtle)
  expect(usageTone(0)).toBe(NOIR.green)
  expect(usageTone(84)).toBe(NOIR.green)
  expect(usageTone(85)).toBe(NOIR.gold)
  expect(usageTone(99)).toBe(NOIR.gold)
  expect(usageTone(100)).toBe(NOIR.love)
  expect(usageTone(120)).toBe(NOIR.love)
})

test('splitBar keeps 0% empty, 1%-99% partial, and 100% full', () => {
  expect(splitBar(0, 10)).toEqual({ filled: '', empty: '▱'.repeat(10) })
  expect(splitBar(1, 10)).toEqual({ filled: '▰', empty: '▱'.repeat(9) })
  expect(splitBar(50, 10)).toEqual({ filled: '▰'.repeat(5), empty: '▱'.repeat(5) })
  expect(splitBar(99, 10)).toEqual({ filled: '▰'.repeat(9), empty: '▱' })
  expect(splitBar(100, 10)).toEqual({ filled: '▰'.repeat(10), empty: '' })
})

test('SubagentTracker tracks active subagents and expires finished count individually after 30s', () => {
  expect(FINISHED_TTL_MS).toBe(30_000)
  const tracker = new SubagentTracker()

  tracker.spawn({ key: 'tu-1', agentId: 'ag-1', type: 'Explore', description: 'Map auth flow', nowMs: 1_000 })
  tracker.spawn({ key: 'tu-2', agentId: 'ag-2', type: 'Plan', description: 'Design API', nowMs: 2_000 })
  expect(tracker.activeList()).toHaveLength(2)
  expect(tracker.finishedCount(2_000)).toBe(0)

  // First subagent finishes at t = 10s
  tracker.complete('ag-1', 10_000)
  expect(tracker.activeList()).toHaveLength(1)
  expect(tracker.finishedCount(10_000)).toBe(1)

  // Second subagent finishes at t = 25s
  tracker.complete('ag-2', 25_000)
  expect(tracker.activeList()).toHaveLength(0)
  expect(tracker.finishedCount(25_000)).toBe(2)

  // At t = 39.999s both are still within their 30s windows
  expect(tracker.prune(39_999)).toBe(false)
  expect(tracker.finishedCount(39_999)).toBe(2)

  // At t = 40s first subagent expires (10s + 30s), count drops to 1
  expect(tracker.prune(40_000)).toBe(true)
  expect(tracker.finishedCount(40_000)).toBe(1)

  // At t = 55s second subagent expires (25s + 30s), count drops to 0
  expect(tracker.prune(55_000)).toBe(true)
  expect(tracker.finishedCount(55_000)).toBe(0)
})

test('Pane renders Rose Pine Noir palette with usage, git, and subagents, and ignores other pane IDs', async ($, on) => {
  mock.store(on)
  on('clock.every', async () => ({ value: { id: 1 } } as any))
  on('session.model', async () => ({ value: 'claude-sonnet-4-5' }))
  on('session.usage', async () => ({
    value: {
      context: { percent: 38, tokens: 76000, window: 200000 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 24 },
        { kind: 'seven_day', percentUsed: 12 },
      ],
      cost: { usd: 0.35 },
    } as any,
  }))
  on('process.run', async (_$, e) => {
    const argv = e.argv || []
    if (argv.includes('--show-toplevel')) {
      return procResult(0, '/work/vsp-claude-sidebar\n')
    }
    if (argv.includes('--porcelain=2')) {
      return procResult(
        0,
        [
          '# branch.oid 1234567890',
          '# branch.head main',
          '# branch.upstream origin/main',
          '# branch.ab +2 -0',
          '1 .M N... 100644 100644 100644 a b hooks/register.tsx',
          '? hooks/new.ts',
        ].join('\n'),
      )
    }
    if (argv[0] === 'git' && argv[1] === 'log') {
      return procResult(0, 'abc1234\x1finit sidebar\x1f2 minutes ago\n')
    }
    return procResult(1)
  })
  on('session.start', async (_$, e) => ({ cwd: e.cwd }))
  on('session.measure', async () => ({ changed: [] } as any))
  on('agent.spawn', async () => ({ model: 'claude-sonnet-4-5', agentId: 'sub-1' }))
  on('turn.complete', async () => ({ text: '' }))

  await $.session.start({ cwd: '/work/vsp-claude-sidebar', surface: 'terminal', isInteractive: true })

  // Spawn one subagent and verify it renders as active
  await ($ as any).agent.spawn({ tool_use_id: 'call-1', subagentType: 'Explore', description: 'Inspect repo' })

  const pane: any = await ($ as any).ui.mount({
    plugin: 'vsp-sidebar',
    surface: 'terminal',
    component: 'Pane',
    requestId: PANE_ID,
    props: PANE_PROPS,
  })

  const drawnActive = JSON.stringify(await pane.drawn())
  expect(drawnActive).toContain(`"minHeight":${PANE_PROPS.scroll.bodyRows}`)
  expect(drawnActive).toContain(NOIR.surface)
  expect(drawnActive).toContain(NOIR.rose)
  expect(drawnActive).toContain('sonnet-4-5')
  expect(drawnActive).toContain('38%')
  expect(drawnActive).toContain('24%')
  expect(drawnActive).toContain('12%')
  expect(drawnActive).toContain('$0.35')
  expect(drawnActive).toContain('main')
  expect(drawnActive).toContain('+2')
  expect(drawnActive).toContain('abc1234')
  expect(drawnActive).toContain('Inspect repo')

  // Live session.measure updates usage and shifts bar colors at 85% and 100%
  await ($ as any).session.measure({
    context: { percent: 85, tokens: 170000, window: 200000 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 100 },
      { kind: 'seven_day', percentUsed: 85 },
    ],
    cost: { usd: 0.48 },
  })
  const drawnMeasured = JSON.stringify(await pane.drawn())
  expect(drawnMeasured).toContain('85%')
  expect(drawnMeasured).toContain('100%')
  expect(drawnMeasured).toContain(NOIR.gold)
  expect(drawnMeasured).toContain(NOIR.love)
  expect(drawnMeasured).toContain('$0.48')

  // Complete subagent and verify finished count appears while active entry disappears
  await ($ as any).turn.complete({ agentId: 'sub-1', isAborted: false, answer: '' })
  const drawnDone = JSON.stringify(await pane.drawn())
  expect(drawnDone).not.toContain('Inspect repo')
  expect(drawnDone).toContain('1 finished')

  // Other pane IDs pass through untouched
  const other: any = await ($ as any).ui.mount({
    plugin: 'vsp-sidebar',
    surface: 'terminal',
    component: 'Pane',
    requestId: 'another-mod-pane',
    props: PANE_PROPS,
  })
  expect(JSON.stringify(await other.drawn())).not.toContain('SUBAGENTS')
})

test('/sidebar command toggles off, on, and refresh', async ($, on) => {
  mock.store(on)
  on('clock.every', async () => ({ value: { id: 1 } } as any))
  on('process.run', async () => procResult(1))
  on('session.start', async (_$, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/tmp/not-a-repo', surface: 'terminal', isInteractive: true })

  const runCmd = (args: string) =>
    ($ as any).command.run({ command: 'sidebar', args }) as Promise<{ text: string }>

  const offRes = await runCmd('off')
  expect(offRes.text).toContain('hidden')

  const onRes = await runCmd('on')
  expect(onRes.text).toContain('open')

  const refreshRes = await runCmd('refresh')
  expect(refreshRes.text).toContain('refreshed')

  const pane: any = await ($ as any).ui.mount({
    plugin: 'vsp-sidebar',
    surface: 'terminal',
    component: 'Pane',
    requestId: PANE_ID,
    props: PANE_PROPS,
  })
  expect(JSON.stringify(await pane.drawn())).toContain('Not a git repository')
  expect(JSON.stringify(await pane.drawn())).toContain('No active subagents')
})
