# My Agent Skills Stack

A curated, **agent-agnostic** AI engineering skills stack that stays automatically up to date with every upstream skill creator's repository. Works across **Claude Code**, **Antigravity**, **Cursor**, **Codex**, **OpenCode**, and any [Agent Skills](https://agentskills.io)-compatible tool.

## Quick Install (Always Fresh from Upstream)

Run this from **any machine**:

```bash
npx github:webstriker-lab/skills
```

Every time you run it, the installer:
1. Fetches the **latest** versions directly from all 4 upstream repositories (`mattpocock/skills`, `vercel-labs/agent-browser`, `cursor/plugins`, `pbakaus/impeccable`).
2. Applies deterministic **agent-agnostic transforms** so upstream updates never re-introduce tool-specific paths or hidden flags.
3. Installs all 40 skills into `~/.agents/skills` (read natively by Antigravity, Codex, OpenCode) and links them into `~/.claude/skills` and `~/.cursor/skills` when detected.
4. Installs/updates the companion `agent-browser` CLI (`npm install -g agent-browser@latest`).

> **Note:** You can also install via [skills.sh](https://skills.sh):
> ```bash
> npx skills add webstriker-lab/skills
> ```
> A daily GitHub Action (`.github/workflows/sync-upstream.yml`) keeps the committed `./skills/` directory fresh automatically.

## CLI Options

```bash
# Default: fetch latest from upstream, install globally + update agent-browser CLI
npx github:webstriker-lab/skills

# Install into the current project (./.agents/skills) instead of global
npx github:webstriker-lab/skills install --project

# Target specific agents explicitly (universal, claude, cursor, antigravity, codex, all)
npx github:webstriker-lab/skills install --agents universal,claude,cursor

# Skip installing/updating the global agent-browser npm CLI
npx github:webstriker-lab/skills install --skip-cli

# Install from the repo's vendored ./skills/ without hitting upstream GitHub
npx github:webstriker-lab/skills install --offline

# Preview what would be installed without writing files
npx github:webstriker-lab/skills install --dry-run
```

## Included Sources (`stack.json`)

| Source | Upstream Repo | Included Skills | Agent-Agnostic Notes |
| --- | --- | --- | --- |
| **Engineering** | `mattpocock/skills` (`skills/engineering/*`) | All 20 skills (auto-tracks new additions) | Already agent-agnostic |
| **In-Progress** | `mattpocock/skills` (`skills/in-progress`) | `chief-of-staff`, `software-factory`, `perfect-docs` | Already agent-agnostic |
| **Misc** | `mattpocock/skills` (`skills/misc/*`) | All 4 skills (auto-tracks new additions) | `git-guardrails-claude-code` is Claude Code hook-specific by design |
| **Productivity** | `mattpocock/skills` (`skills/productivity/*`) | All 7 skills (auto-tracks new additions) | Already agent-agnostic |
| **Agent Browser** | `vercel-labs/agent-browser` (`skills/agent-browser`) | `agent-browser` + global CLI | Transform removes `hidden: true` so all agents discover it |
| **P-Stack Verification** | `cursor/plugins` (`pstack/skills`) | `create-formal-verification-skill`, `create-verification-skill`, `maintain-formal-verification-skill`, `maintain-verification-skill` | Transform adapts `.cursor/skills/verify-*` to `.agents/skills/verify-*` (with multi-agent fallback) and replaces the pstack-only `../statechart/SKILL.md` reference |
| **Impeccable** | `pbakaus/impeccable` (`.agents/skills/impeccable`) | `impeccable` | Already agent-agnostic |

## Local Maintenance Commands

```bash
# Sync upstream skills into ./skills/ and update skills-lock.json
npm run sync

# Verify frontmatter and agent-agnostic rules across all skills
npm run verify

# Install the stack locally (pulls live from upstream)
npm run install-stack

# List configured upstream sources
node ./bin/cli.mjs list
```


