# vsp-claude-sidebar

An informative, lightweight **Rosé Pine Noir** sidebar mod for Claude Code. It docks a clean read-only status pane next to your conversation without interfering with existing message or code-block mods.

<p align="center">
  <img src="docs/sidebar-preview.svg" alt="vsp-claude-sidebar preview" width="420" />
</p>

## What it shows

- **Usage**: active model, aligned consumption bars + percentages for **CTX** (with token count), **5H** and **7D** rate limits, and session **COST** in USD.
  - Bars shift color automatically at **85%** (warning `gold`) and **100%** (limit `love`):

<p align="center">
  <img src="docs/usage-thresholds.svg" alt="Usage meter color thresholds" width="720" />
</p>

- **Git**: current branch, ahead/behind counts (`+N` / `-M`), staged/modified/untracked file counts (`S:` / `M:` / `?:`), and the last 4 commits for the active working directory.
- **Subagents**: currently running subagents with elapsed duration (`0:14`), plus a summary counter of recently finished subagents (`✓ N finished`) where each completed subagent automatically clears 30 seconds after finishing.

## Requirements

- **Claude Code `>= 2.1.287`**
- **`"tui": "fullscreen"`** in `~/.claude/settings.json`
- **Terminal width**: at least **110 columns** to dock the sidebar (**144+** to auto-open on startup)
- **Truecolor dark theme recommended** (e.g. `/theme` → Dark or a custom theme like Omarchy): Claude Code's `dark-ansi` theme paints the outer `Pane` chrome using ANSI 8, which can look bright/grey depending on your terminal palette.

## Installation & Usage

### 1. Clone the repository

```bash
git clone https://github.com/Joaquinvesapa/vsp-claude-sidebar.git ~/vsp-claude-sidebar
```

### 2. Try it in a single session (with hot-reload)

```bash
claude --plugin-dir ~/vsp-claude-sidebar
```

### 3. Enable it in every Claude Code session

Add `"tui": "fullscreen"` and `CLAUDE_CODE_PLUGIN_DIRS` to `~/.claude/settings.json`:

```json
{
  "tui": "fullscreen",
  "env": {
    "CLAUDE_CODE_PLUGIN_DIRS": "/absolute/path/to/vsp-claude-sidebar"
  }
}
```

> If you already load other mods via `CLAUDE_CODE_PLUGIN_DIRS`, separate paths with `:`.

## Commands

Inside Claude Code:

| Command | Action |
| --- | --- |
| `/sidebar` | Toggle the sidebar open or hidden |
| `/sidebar on` | Open the sidebar and persist preference |
| `/sidebar off` | Hide the sidebar and persist preference |
| `/sidebar refresh` | Refresh Git status and usage immediately |

## Development

Validate the manifest/hooks and run the test suite:

```bash
claude plugin validate .
claude plugin test .
```

## License

MIT
