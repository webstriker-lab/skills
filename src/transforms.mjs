import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Deterministic, idempotent transforms that keep upstream skills agent-agnostic
 * across Claude Code, Antigravity, Cursor, Codex, and any Agent Skills-compatible tool.
 */
const TRANSFORMS = {
  /**
   * Adapts Cursor P-Stack verification skills to be agent-agnostic:
   * - Replaces hardcoded `.cursor/skills/verify-*` paths with `.agents/skills/verify-*`
   *   (noting compatibility with `.claude/skills/`, `.cursor/skills/`, `.agent/skills/`).
   * - Replaces the pstack-only `../statechart/SKILL.md` link in
   *   `create-formal-verification-skill` with self-contained TLA+ trace reporting guidance.
   */
  'pstack-agnostic': async (skillName, skillDir) => {
    const skillMdPath = path.join(skillDir, 'SKILL.md');
    let content = await fs.readFile(skillMdPath, 'utf8');
    const original = content;

    if (skillName === 'create-verification-skill') {
      content = content.replace(
        '(`.cursor/skills/verify-<app>/`)',
        '(`.agents/skills/verify-<app>/`, or the repo\'s configured agent skills directory such as `.claude/skills/`, `.cursor/skills/`, or `.agent/skills/`)'
      );
      content = content.replaceAll(
        '`.cursor/skills/verify-<app>/',
        '`.agents/skills/verify-<app>/'
      );
    }

    if (skillName === 'maintain-verification-skill') {
      content = content.replace(
        '(usually `.cursor/skills/verify-*/`)',
        '(usually `.agents/skills/verify-*/`, `.claude/skills/verify-*/`, `.cursor/skills/verify-*/`, or `.agent/skills/verify-*/`)'
      );
    }

    if (skillName === 'create-formal-verification-skill') {
      content = content.replace(
        /If the check is a TLA\+ model, tell the next agent to read every result with the pstack \[`\/statechart`\]\(\.\.\/statechart\/SKILL\.md\) skill\.[^\n]*/g,
        'If the check is a TLA+ model, tell the next agent to translate every model-checker result into plain words: when an invariant fails, summarize the counterexample trace as the shortest step-by-step sequence of state transitions leading to the violation; when the check passes, summarize the reachable states and key transitions that were explored.'
      );
    }

    // Fallback: replace any remaining hardcoded `.cursor/skills/` references
    content = content.replaceAll('.cursor/skills/', '.agents/skills/');

    if (content !== original) {
      await fs.writeFile(skillMdPath, content, 'utf8');
      return ['Adapted Cursor/pstack references to agent-agnostic paths'];
    }
    return [];
  },

  /**
   * Adapts vercel-labs/agent-browser SKILL.md so it is discoverable by all agents:
   * - Removes `hidden: true` from YAML frontmatter.
   */
  'agent-browser-agnostic': async (_skillName, skillDir) => {
    const skillMdPath = path.join(skillDir, 'SKILL.md');
    let content = await fs.readFile(skillMdPath, 'utf8');
    const original = content;

    content = content.replace(/^hidden:\s*true\r?\n/m, '');

    if (content !== original) {
      await fs.writeFile(skillMdPath, content, 'utf8');
      return ['Removed `hidden: true` frontmatter for cross-agent discoverability'];
    }
    return [];
  },
};

export async function applyTransforms(transformNames, skillName, skillDir) {
  const notes = [];
  if (!Array.isArray(transformNames) || transformNames.length === 0) {
    return notes;
  }
  for (const name of transformNames) {
    const fn = TRANSFORMS[name];
    if (!fn) {
      throw new Error(`Unknown transform "${name}" for skill "${skillName}"`);
    }
    const result = await fn(skillName, skillDir);
    if (Array.isArray(result)) {
      notes.push(...result);
    }
  }
  return notes;
}
