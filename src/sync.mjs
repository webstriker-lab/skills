import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { applyTransforms } from './transforms.mjs';

const execFileAsync = promisify(execFile);

async function runGit(args, cwd) {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    maxBuffer: 20 * 1024 * 1024,
  });
  return stdout.trim();
}

async function pathExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function copyDir(src, dest) {
  await fs.rm(dest, { recursive: true, force: true });
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.cp(src, dest, { recursive: true });
}

/**
 * Fetches all skills defined in `manifest` directly from their upstream Git repos,
 * writes them into `outputDir`, and applies configured agent-agnostic transforms.
 *
 * Returns a lock summary object with upstream commit SHAs and resolved skills.
 */
export async function syncFromUpstream(manifest, outputDir, options = {}) {
  const { clean = true, verbose = true } = options;

  // Group sources by (repo, branch) so each upstream repo is cloned only once.
  const repoGroups = new Map();
  for (const source of manifest.sources) {
    const branch = source.branch || 'main';
    const key = `${source.repo}#${branch}`;
    if (!repoGroups.has(key)) {
      repoGroups.set(key, { repo: source.repo, branch, sources: [] });
    }
    repoGroups.get(key).sources.push(source);
  }

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'skills-stack-sync-'));
  const resolvedSkills = new Map(); // skillName -> metadata
  const repoCommits = {};

  if (clean) {
    await fs.rm(outputDir, { recursive: true, force: true });
  }
  await fs.mkdir(outputDir, { recursive: true });

  try {
    let groupIdx = 0;
    for (const [key, group] of repoGroups.entries()) {
      groupIdx += 1;
      const cloneDir = path.join(tmpRoot, `repo-${groupIdx}`);

      // Compute sparse-checkout paths needed for this repo
      const sparsePaths = new Set();
      for (const src of group.sources) {
        if (src.mode === 'directory') {
          sparsePaths.add(src.path);
        } else if (src.mode === 'pick') {
          for (const skill of src.skills || []) {
            sparsePaths.add(`${src.path}/${skill}`);
          }
        }
      }

      if (verbose) {
        console.log(`\nFetching ${group.repo} (${group.branch})...`);
      }

      await runGit([
        'clone',
        '--depth',
        '1',
        '--filter=blob:none',
        '--sparse',
        '--branch',
        group.branch,
        group.repo,
        cloneDir,
      ]);

      await runGit(['sparse-checkout', 'set', ...sparsePaths], cloneDir);
      const commitSha = await runGit(['rev-parse', 'HEAD'], cloneDir);
      repoCommits[key] = commitSha;

      for (const src of group.sources) {
        const basePath = path.join(cloneDir, src.path);
        if (!(await pathExists(basePath))) {
          throw new Error(`Upstream path not found: ${src.path} in ${group.repo}`);
        }

        let skillNames = [];
        if (src.mode === 'directory') {
          const entries = await fs.readdir(basePath, { withFileTypes: true });
          for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const candidateSkillMd = path.join(basePath, entry.name, 'SKILL.md');
            if (await pathExists(candidateSkillMd)) {
              skillNames.push(entry.name);
            }
          }
          skillNames.sort();
        } else if (src.mode === 'pick') {
          skillNames = [...(src.skills || [])];
        } else {
          throw new Error(`Unsupported source mode "${src.mode}" in ${src.id}`);
        }

        for (const skillName of skillNames) {
          const srcSkillDir = path.join(basePath, skillName);
          const srcSkillMd = path.join(srcSkillDir, 'SKILL.md');

          if (!(await pathExists(srcSkillMd))) {
            throw new Error(
              `Skill "${skillName}" in ${src.repo} (${src.path}/${skillName}) is missing SKILL.md`
            );
          }

          if (resolvedSkills.has(skillName)) {
            const prev = resolvedSkills.get(skillName);
            throw new Error(
              `Skill name collision for "${skillName}" between ${prev.sourceId} and ${src.id}`
            );
          }

          const destSkillDir = path.join(outputDir, skillName);
          await copyDir(srcSkillDir, destSkillDir);

          const transformNotes = await applyTransforms(
            src.transforms,
            skillName,
            destSkillDir
          );

          resolvedSkills.set(skillName, {
            sourceId: src.id,
            repo: src.repo,
            branch: group.branch,
            upstreamPath: `${src.path}/${skillName}`,
            commit: commitSha,
            transforms: src.transforms || [],
            transformNotes,
          });

          if (verbose) {
            const suffix =
              transformNotes.length > 0 ? ` [transformed]` : '';
            console.log(`  + ${skillName}${suffix}`);
          }
        }
      }
    }
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }

  // Sort skills alphabetically for deterministic lockfile diffs
  const sortedSkills = {};
  for (const name of [...resolvedSkills.keys()].sort()) {
    sortedSkills[name] = resolvedSkills.get(name);
  }

  return {
    generatedBy: manifest.name,
    syncedAt: new Date().toISOString(),
    skillCount: Object.keys(sortedSkills).length,
    repos: repoCommits,
    skills: sortedSkills,
  };
}
