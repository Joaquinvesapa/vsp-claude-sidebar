import type { GitSnapshot } from './git'
import { NOIR } from './palette'
import {
  type ActiveSubagent,
  type UsageSnapshot,
  formatCost,
  formatDuration,
  formatTokens,
  shortModel,
  splitBar,
  truncate,
  usageTone,
} from './state'

export interface SidebarViewProps {
  ui: { Box: any; Text: any }
  columns: number
  bodyRows: number
  usage: UsageSnapshot
  git: GitSnapshot
  activeSubagents: ActiveSubagent[]
  finishedSubagentCount: number
  nowMs: number
}

export function renderSidebarView(props: SidebarViewProps) {
  const { ui, columns, bodyRows, usage, git, activeSubagents, finishedSubagentCount, nowMs } = props
  if (bodyRows <= 0) return null

  const { Box, Text } = ui
  const innerWidth = Math.max(18, columns - 6)
  const barWidth = Math.max(8, innerWidth - 10)

  const renderMeterRow = (label: string, percent: number | undefined) => {
    const tone = usageTone(percent)
    const { filled, empty } = splitBar(percent, barWidth)
    const pctText = percent !== undefined ? `${percent}%` : '—'
    const paddedLabel = label.padEnd(3, ' ')
    const paddedPct = pctText.padStart(4, ' ')

    return (
      <Box flexDirection="row" justifyContent="space-between" width="100%">
        <Text color={NOIR.subtle}>{paddedLabel}</Text>
        <Text>
          {filled ? <Text color={tone}>{filled}</Text> : null}
          {empty ? <Text color={NOIR.muted}>{empty}</Text> : null}
        </Text>
        <Text color={percent !== undefined ? tone : NOIR.muted} bold={percent !== undefined && percent >= 85}>
          {paddedPct}
        </Text>
      </Box>
    )
  }

  return (
    <Box
      flexDirection="column"
      width="100%"
      minHeight={bodyRows}
      backgroundColor={NOIR.base}
      paddingX={1}
      paddingY={0}
      gap={1}
    >
      {/* Header */}
      <Box flexDirection="row" justifyContent="space-between" width="100%">
        <Text color={NOIR.rose} bold>
          ◆ SIDEBAR
        </Text>
        <Text color={NOIR.subtle}>{truncate(git.repoName || 'session', Math.max(8, innerWidth - 11))}</Text>
      </Box>

      {/* USAGE CARD */}
      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor={NOIR.border}
        backgroundColor={NOIR.surface}
        paddingX={1}
        width="100%"
      >
        <Box flexDirection="row" justifyContent="space-between" width="100%">
          <Text color={NOIR.rose} bold>
            USAGE
          </Text>
          <Text color={NOIR.iris}>{truncate(shortModel(usage.model), Math.max(10, innerWidth - 6))}</Text>
        </Box>

        <Box flexDirection="column" width="100%" marginTop={1}>
          {renderMeterRow('CTX', usage.context?.percent)}
          {usage.context ? (
            <Text color={NOIR.subtle}>
              {`    ${formatTokens(usage.context.tokens)} / ${formatTokens(usage.context.window)} tok`}
            </Text>
          ) : null}
          {renderMeterRow('5H', usage.fiveHour)}
          {renderMeterRow('7D', usage.sevenDay)}
        </Box>

        <Box flexDirection="row" justifyContent="space-between" width="100%" marginTop={1}>
          <Text color={NOIR.subtle}>COST</Text>
          <Text color={NOIR.gold}>{formatCost(usage.costUsd)}</Text>
        </Box>
      </Box>

      {/* GIT CARD */}
      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor={NOIR.border}
        backgroundColor={NOIR.surface}
        paddingX={1}
        width="100%"
      >
        <Box flexDirection="row" justifyContent="space-between" width="100%">
          <Text color={NOIR.rose} bold>
            GIT
          </Text>
          {git.isRepo ? (
            <Text color={git.dirty === 0 ? NOIR.green : NOIR.gold}>
              {git.dirty === 0 ? 'clean' : `${git.dirty} changed`}
            </Text>
          ) : (
            <Text color={NOIR.muted}>no repo</Text>
          )}
        </Box>

        {git.isRepo ? (
          <Box flexDirection="column" width="100%">
            <Box flexDirection="row" justifyContent="space-between" width="100%">
              <Text color={NOIR.text} bold>
                {`⎇ ${truncate(git.branch, Math.max(8, innerWidth - 12))}`}
              </Text>
              {git.ahead > 0 || git.behind > 0 ? (
                <Text color={NOIR.subtle}>
                  {git.ahead > 0 ? <Text color={NOIR.blue}>{`+${git.ahead}`}</Text> : null}
                  {git.ahead > 0 && git.behind > 0 ? ' ' : null}
                  {git.behind > 0 ? <Text color={NOIR.love}>{`-${git.behind}`}</Text> : null}
                </Text>
              ) : null}
            </Box>

            {git.dirty > 0 ? (
              <Box flexDirection="row" gap={1} width="100%">
                {git.staged > 0 ? <Text color={NOIR.green}>{`S:${git.staged}`}</Text> : null}
                {git.modified > 0 ? <Text color={NOIR.gold}>{`M:${git.modified}`}</Text> : null}
                {git.untracked > 0 ? <Text color={NOIR.foam}>{`?:${git.untracked}`}</Text> : null}
              </Box>
            ) : null}

            {git.commits.length > 0 ? (
              <Box flexDirection="column" width="100%" marginTop={1}>
                {git.commits.map(c => (
                  <Box key={c.hash} flexDirection="row" justifyContent="space-between" width="100%">
                    <Text color={NOIR.subtle}>
                      <Text color={NOIR.iris}>{c.hash}</Text>{' '}
                      <Text color={NOIR.text}>
                        {truncate(c.subject, Math.max(8, innerWidth - c.hash.length - c.age.length - 3))}
                      </Text>
                    </Text>
                    <Text color={NOIR.muted}>{c.age}</Text>
                  </Box>
                ))}
              </Box>
            ) : null}
          </Box>
        ) : (
          <Text color={NOIR.subtle}>Not a git repository</Text>
        )}
      </Box>

      {/* SUBAGENTS CARD */}
      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor={NOIR.border}
        backgroundColor={NOIR.surface}
        paddingX={1}
        width="100%"
      >
        <Box flexDirection="row" justifyContent="space-between" width="100%">
          <Text color={NOIR.rose} bold>
            SUBAGENTS
          </Text>
          {activeSubagents.length > 0 ? (
            <Text color={NOIR.green} bold>
              {`${activeSubagents.length} active`}
            </Text>
          ) : (
            <Text color={NOIR.muted}>idle</Text>
          )}
        </Box>

        {activeSubagents.map(agent => {
          const elapsed = formatDuration(nowMs - agent.startedAt)
          const label =
            agent.description && agent.description !== agent.type
              ? `${agent.type}: ${agent.description}`
              : agent.description || agent.type
          return (
            <Box key={agent.key} flexDirection="row" justifyContent="space-between" width="100%">
              <Text color={NOIR.text}>
                <Text color={NOIR.rose}>● </Text>
                {truncate(label, Math.max(8, innerWidth - elapsed.length - 4))}
              </Text>
              <Text color={NOIR.subtle}>{elapsed}</Text>
            </Box>
          )
        })}

        {finishedSubagentCount > 0 ? (
          <Text color={NOIR.green}>{`✓ ${finishedSubagentCount} finished`}</Text>
        ) : null}

        {activeSubagents.length === 0 && finishedSubagentCount === 0 ? (
          <Text color={NOIR.subtle}>No active subagents</Text>
        ) : null}
      </Box>

      {/* Fill remaining pane height with the dark base background */}
      <Box flexGrow={1} />
    </Box>
  )
}
