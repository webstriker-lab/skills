import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { syncFromUpstream } from './sync.mjs';

async function pathExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function runShell(command) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      shell: true,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Command exited with code ${code}: ${command}`));
    });
  });
}

/**
 * Resolves the target skill directories based on flags and installed agent homes.
 *
 * By default (global mode):
 * - Always installs to `~/.agents/skills` (canonical standard read natively by
 *   Antigravity, Codex, OpenCode, and `skills.sh`).
 * - Also mirrors to `~/.claude/skills` if `~/.claude` exists, and `~/.cursor/skills`
 *   if `~/.cursor` exists, so Claude Code and Cursor pick up every skill automatically
 *   without duplicating skills in agents that already read `~/.agents/skills`.
 */
async function resolveTargets(options) {
  const home = os.homedir();
  const cwd = process.cwd();

  if (options.project) {
    const targets = [
      { id: 'universal', dir: path.join(cwd, '.agents', 'skills') },
    ];
    if (options.agents?.includes('claude')) {
      targets.push({ id: 'claude', dir: path.join(cwd, '.claude', 'skills') });
    }
    if (options.agents?.includes('cursor')) {
      targets.push({ id: 'cursor', dir: path.join(cwd, '.cursor', 'skills') });
    }
    return targets;
  }

  const allKnown = {
    universal: path.join(home, '.agents', 'skills'),
    claude: path.join(home, '.claude', 'skills'),
    cursor: path.join(home, '.cursor', 'skills'),
    antigravity: path.join(home, '.gemini', 'antigravity', 'skills'),
    codex: path.join(home, '.codex', 'skills'),
  };

  if (options.agents && options.agents.length > 0) {
    const requested = options.agents.includes('all')
      ? ['universal', 'claude', 'cursor']
      : options.agents;
    const targets = [];
    for (const id of requested) {
      if (!allKnown[id]) {
        throw new Error(
          `Unknown agent target "${id}". Valid targets: ${Object.keys(allKnown).join(', ')}, all`
        );
      }
      targets.push({ id, dir: allKnown[id] });
    }
    return targets;
  }

  // Auto-detect global targets
  const targets = [{ id: 'universal', dir: allKnown.universal }];
  if (await pathExists(path.join(home, '.claude'))) {
    targets.push({ id: 'claude', dir: allKnown.claude });
  }
  if (await pathExists(path.join(home, '.cursor'))) {
    targets.push({ id: 'cursor', dir: allKnown.cursor });
  }
  return targets;
}

async function installSkillToDir(srcDir, destDir, useSymlinkFrom) {
  await fs.rm(destDir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(destDir), { recursive: true });

  if (useSymlinkFrom) {
    try {
      const symlinkType = process.platform === 'win32' ? 'junction' : 'dir';
      await fs.symlink(useSymlinkFrom, destDir, symlinkType);
      return 'symlink';
    } catch {
      // Fall back to direct copy if symlinks/junctions are disallowed
    }
  }

  await fs.cp(srcDir, destDir, { recursive: true });
  return 'copy';
}

export async function installStack(manifest, repoRoot, options = {}) {
  const {
    offline = false,
    dryRun = false,
    skipCli = false,
    project = false,
    agents = null,
  } = options;

  const targets = await resolveTargets({ project, agents });
  console.log('Target skill directories:');
  for (const t of targets) {
    console.log(`  - [${t.id}] ${t.dir}`);
  }

  let sourceSkillsDir;
  let tmpStageDir = null;

  if (offline) {
    sourceSkillsDir = path.join(repoRoot, 'skills');
    if (!(await pathExists(sourceSkillsDir))) {
      throw new Error(
        `Offline mode requested, but ${sourceSkillsDir} does not exist. Run without --offline or run "npm run sync" first.`
      );
    }
    console.log(`\nUsing vendored skills from ${sourceSkillsDir} (--offline)`);
  } else {
    tmpStageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'skills-stack-install-'));
    sourceSkillsDir = tmpStageDir;
    console.log('\nFetching latest skills directly from upstream repositories...');
    const lock = await syncFromUpstream(manifest, sourceSkillsDir, {
      clean: true,
      verbose: true,
    });
    console.log(`\nFetched ${lock.skillCount} up-to-date skills from upstream.`);
  }

  try {
    const entries = await fs.readdir(sourceSkillsDir, { withFileTypes: true });
    const skillNames = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

    if (dryRun) {
      console.log(
        `\n[dry-run] Would install ${skillNames.length} skills into ${targets.length} target(s).`
      );
      return;
    }

    const canonicalTarget = targets[0];
    console.log(
      `\nInstalling ${skillNames.length} skills into ${canonicalTarget.dir}...`
    );
    await fs.mkdir(canonicalTarget.dir, { recursive: true });

    for (const skillName of skillNames) {
      const srcDir = path.join(sourceSkillsDir, skillName);
      const canonicalDest = path.join(canonicalTarget.dir, skillName);
      await installSkillToDir(srcDir, canonicalDest, null);
    }

    for (const mirrorTarget of targets.slice(1)) {
      console.log(`Linking ${skillNames.length} skills into ${mirrorTarget.dir}...`);
      await fs.mkdir(mirrorTarget.dir, { recursive: true });
      for (const skillName of skillNames) {
        const canonicalDest = path.join(canonicalTarget.dir, skillName);
        const mirrorDest = path.join(mirrorTarget.dir, skillName);
        await installSkillToDir(canonicalDest, mirrorDest, canonicalDest);
      }
    }

    console.log(`\nInstalled ${skillNames.length} skills successfully.`);
  } finally {
    if (tmpStageDir) {
      await fs.rm(tmpStageDir, { recursive: true, force: true });
    }
  }

  if (!skipCli && Array.isArray(manifest.cliDependencies) && manifest.cliDependencies.length > 0) {
    console.log('\nInstalling/updating companion CLI tools...');
    for (const dep of manifest.cliDependencies) {
      if (dryRun) {
        console.log(`  [dry-run] Would run: ${dep.installCommand}`);
        continue;
      }
      console.log(`  -> ${dep.installCommand}`);
      try {
        await runShell(dep.installCommand);
        if (dep.postInstallNote) {
          console.log(`     Note: ${dep.postInstallNote}`);
        }
      } catch (err) {
        console.warn(
          `  Warning: Failed to install ${dep.name} (${err.message}). You can install it manually with: ${dep.installCommand}`
        );
      }
    }
  }
}
