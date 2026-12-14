export interface GitCommit {
  hash: string
  subject: string
  age: string
}

export interface GitStatusParsed {
  branch: string
  upstream: string
  ahead: number
  behind: number
  staged: number
  modified: number
  untracked: number
  dirty: number
}

export interface GitSnapshot extends GitStatusParsed {
  isRepo: boolean
  repoName: string
  commits: GitCommit[]
}

export function emptyGitSnapshot(cwd: string): GitSnapshot {
  return {
    isRepo: false,
    repoName: basename(cwd),
    branch: '',
    upstream: '',
    ahead: 0,
    behind: 0,
    staged: 0,
    modified: 0,
    untracked: 0,
    dirty: 0,
    commits: [],
  }
}

export function basename(p: string): string {
  const clean = (p || '').replace(/\/+$/, '')
  if (!clean) return ''
  const idx = clean.lastIndexOf('/')
  return idx >= 0 ? clean.slice(idx + 1) : clean
}

export function parseGitStatus(output: string): GitStatusParsed {
  let oid = ''
  let head = ''
  let upstream = ''
  let ahead = 0
  let behind = 0
  let staged = 0
  let modified = 0
  let untracked = 0
  let dirty = 0

  for (const rawLine of output.split('\n')) {
    const line = rawLine.trimEnd()
    if (!line) continue

    if (line.startsWith('# branch.oid ')) {
      oid = line.slice('# branch.oid '.length).trim()
    } else if (line.startsWith('# branch.head ')) {
      head = line.slice('# branch.head '.length).trim()
    } else if (line.startsWith('# branch.upstream ')) {
      upstream = line.slice('# branch.upstream '.length).trim()
    } else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+)\s+-(\d+)/)
      if (m) {
        ahead = Number(m[1]) || 0
        behind = Number(m[2]) || 0
      }
    } else if (line.startsWith('? ')) {
      untracked++
      dirty++
    } else if (line.startsWith('1 ') || line.startsWith('2 ') || line.startsWith('u ')) {
      const xy = line.slice(2, 4)
      const x = xy[0] || '.'
      const y = xy[1] || '.'
      if (x !== '.') staged++
      if (y !== '.') modified++
      dirty++
    }
  }

  let branch = head
  if (!branch || branch === '(detached)') {
    branch = oid && oid !== '(initial)' ? oid.slice(0, 7) : 'detached'
  }

  return { branch, upstream, ahead, behind, staged, modified, untracked, dirty }
}

export function parseGitLog(output: string): GitCommit[] {
  const commits: GitCommit[] = []
  for (const line of output.split('\n')) {
    if (!line.trim()) continue
    const [hash, subject, age] = line.split('\x1f')
    if (hash) {
      commits.push({
        hash: hash.trim(),
        subject: (subject || '').trim(),
        age: compactAge((age || '').trim()),
      })
    }
  }
  return commits
}

function compactAge(age: string): string {
  return age
    .replace(/\s*seconds?\b/, 's')
    .replace(/\s*minutes?\b/, 'm')
    .replace(/\s*hours?\b/, 'h')
    .replace(/\s*days?\b/, 'd')
    .replace(/\s*weeks?\b/, 'w')
    .replace(/\s*months?\b/, 'mo')
    .replace(/\s*years?\b/, 'y')
}

export async function fetchGitSnapshot($: any, cwd: string): Promise<GitSnapshot> {
  if (!cwd) return emptyGitSnapshot('')

  const top = await $.process
    .run(['git', 'rev-parse', '--show-toplevel'], { cwd, timeoutMs: 3000 })
    .catch(() => undefined)

  if (!top || top.exitCode !== 0) {
    return emptyGitSnapshot(cwd)
  }

  const repoRoot = String(top.stdout || '').trim()
  const [statusRes, logRes] = await Promise.all([
    $.process
      .run(['git', 'status', '--porcelain=2', '--branch'], { cwd, timeoutMs: 3000 })
      .catch(() => undefined),
    $.process
      .run(['git', 'log', '-4', '--format=%h%x1f%s%x1f%ar'], { cwd, timeoutMs: 3000 })
      .catch(() => undefined),
  ])

  const parsed = statusRes?.exitCode === 0 ? parseGitStatus(String(statusRes.stdout || '')) : parseGitStatus('')
  const commits = logRes?.exitCode === 0 ? parseGitLog(String(logRes.stdout || '')) : []

  return {
    isRepo: true,
    repoName: basename(repoRoot || cwd),
    ...parsed,
    commits,
  }
}
