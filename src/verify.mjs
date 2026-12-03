import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Verifies that every skill directory in `skillsDir` has valid SKILL.md frontmatter
 * and passes agent-agnostic checks.
 */
export async function verifySkills(skillsDir) {
  const entries = await fs.readdir(skillsDir, { withFileTypes: true });
  const skillDirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

  const errors = [];
  const warnings = [];

  for (const name of skillDirs) {
    const skillMdPath = path.join(skillsDir, name, 'SKILL.md');
    let content;
    try {
      content = await fs.readFile(skillMdPath, 'utf8');
    } catch {
      errors.push(`${name}: missing SKILL.md`);
      continue;
    }

    const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fmMatch) {
      errors.push(`${name}: missing YAML frontmatter in SKILL.md`);
      continue;
    }

    const fm = fmMatch[1];
    if (!/^name:\s*\S+/m.test(fm)) {
      errors.push(`${name}: frontmatter missing "name"`);
    }
    if (!/^description:\s*\S+/m.test(fm)) {
      errors.push(`${name}: frontmatter missing "description"`);
    }
    if (/^hidden:\s*true\s*$/m.test(fm)) {
      errors.push(`${name}: still has "hidden: true" in frontmatter`);
    }

    if (content.includes('.cursor/skills/verify-')) {
      // Allow only when listed alongside .agents/skills/verify-
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (
          lines[i].includes('.cursor/skills/verify-') &&
          !lines[i].includes('.agents/skills/verify-')
        ) {
          errors.push(
            `${name}: hardcoded Cursor-only path at line ${i + 1}: ${lines[i].trim()}`
          );
        }
      }
    }

    if (content.includes('../statechart/SKILL.md')) {
      errors.push(`${name}: broken relative link to ../statechart/SKILL.md`);
    }

    if (name === 'git-guardrails-claude-code') {
      warnings.push(
        `${name}: upstream skill is specifically for configuring Claude Code hooks (kept as requested)`
      );
    }
  }

  return {
    total: skillDirs.length,
    skills: skillDirs,
    errors,
    warnings,
  };
}
