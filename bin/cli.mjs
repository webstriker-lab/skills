#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installStack } from '../src/install.mjs';
import { syncFromUpstream } from '../src/sync.mjs';
import { verifySkills } from '../src/verify.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function printHelp() {
  console.log(`
my-agent-skills-stack — Curated, live-updating, agent-agnostic AI skills stack

Usage:
  npx github:<owner>/<repo> [command] [options]
  npm run install-stack -- [options]
  npm run sync
  npm run verify

Commands:
  install (default)   Fetch latest skills live from upstream repos, apply
                      agent-agnostic transforms, install into your agents,
                      and install/update companion CLIs (agent-browser).
  sync                Sync upstream skills into this repo's ./skills/ directory
                      and update ./skills-lock.json.
  verify              Validate all skills in ./skills/ for frontmatter and
                      agent-agnostic compatibility.
  list                Print all sources configured in stack.json.
  help                Show this help message.

Options (for install):
  --project           Install into ./.agents/skills (project-local) instead of global ~/.agents/skills
  --agents <list>     Comma-separated targets: universal,claude,cursor,antigravity,codex,all
                      (default: universal + auto-detected claude/cursor)
  --offline           Install from the repo's vendored ./skills/ without fetching upstream
  --skip-cli          Skip installing/updating companion CLIs (e.g., agent-browser)
  --dry-run           Show what would be installed without writing files
`);
}

function parseArgs(argv) {
  const positional = [];
  const flags = {
    project: false,
    offline: false,
    skipCli: false,
    dryRun: false,
    agents: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--project' || arg === '-p') {
      flags.project = true;
    } else if (arg === '--offline') {
      flags.offline = true;
    } else if (arg === '--skip-cli') {
      flags.skipCli = true;
    } else if (arg === '--dry-run') {
      flags.dryRun = true;
    } else if (arg === '--agents') {
      const val = argv[++i];
      if (!val) throw new Error('--agents requires a comma-separated value');
      flags.agents = val.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg.startsWith('--agents=')) {
      flags.agents = arg
        .slice('--agents='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === '-h' || arg === '--help') {
      positional.push('help');
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  return { command: positional[0] || 'install', flags };
}

async function loadManifest() {
  const manifestPath = path.join(repoRoot, 'stack.json');
  const raw = await fs.readFile(manifestPath, 'utf8');
  return JSON.parse(raw);
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));

  if (command === 'help') {
    printHelp();
    return;
  }

  const manifest = await loadManifest();

  if (command === 'list') {
    console.log(`Stack: ${manifest.name}\n`);
    for (const src of manifest.sources) {
      const detail =
        src.mode === 'directory'
          ? `${src.path}/* (all skills)`
          : `${src.path}/{${src.skills.join(', ')}}`;
      console.log(`- ${src.id}`);
      console.log(`  Repo: ${src.repo} (${src.branch || 'main'})`);
      console.log(`  Path: ${detail}`);
      if (src.transforms?.length) {
        console.log(`  Transforms: ${src.transforms.join(', ')}`);
      }
    }
    return;
  }

  if (command === 'sync') {
    const skillsDir = path.join(repoRoot, 'skills');
    const lock = await syncFromUpstream(manifest, skillsDir, {
      clean: true,
      verbose: true,
    });
    const lockPath = path.join(repoRoot, 'skills-lock.json');
    await fs.writeFile(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
    console.log(`\nSynced ${lock.skillCount} skills into ./skills/ and updated skills-lock.json.`);

    const report = await verifySkills(skillsDir);
    if (report.errors.length > 0) {
      console.error('\nVerification errors:');
      for (const e of report.errors) console.error(`  x ${e}`);
      process.exitCode = 1;
      return;
    }
    console.log(`Verified ${report.total} skills: 0 errors.`);
    return;
  }

  if (command === 'verify') {
    const skillsDir = path.join(repoRoot, 'skills');
    const report = await verifySkills(skillsDir);
    console.log(`Verified ${report.total} skills in ./skills/`);
    for (const w of report.warnings) {
      console.warn(`  ! ${w}`);
    }
    if (report.errors.length > 0) {
      console.error('\nErrors:');
      for (const e of report.errors) console.error(`  x ${e}`);
      process.exitCode = 1;
      return;
    }
    console.log('All skills passed agent-agnostic verification.');
    return;
  }

  if (command === 'install') {
    await installStack(manifest, repoRoot, flags);
    return;
  }

  throw new Error(`Unknown command "${command}". Run with --help for usage.`);
}

main().catch((err) => {
  console.error(`\nError: ${err.message}`);
  process.exitCode = 1;
});
