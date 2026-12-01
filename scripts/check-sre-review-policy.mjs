// Static, offline review of the repository's advisory SRE policy.
// No external dependencies, network, secrets, database, or repository writes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const file = resolve(root, '.claude/skills/portaria-security-review/SKILL.md');
const content = readFileSync(file, 'utf8');

const required = [
  ['frontmatter', /^---\nname:\s*portaria-security-review\n[\s\S]*?\n---\n/],
  ['protecao RLS', /\bRLS\b/],
  ['RPCs e privilegios', /SECURITY DEFINER/],
  ['controle de concorrencia', /FOR UPDATE/],
  ['conflito versionado', /P0001/],
  ['autorizacao', /42501/],
  ['falha indeterminada', /indeterminad/],
  ['rollback', /rollback/i],
  ['rastreabilidade', /commit SHA/],
  ['isolamento Verify', /Chromium\/Preview/],
  ['dados ficticios', /fixtures fict[ií]cias/],
  ['revisao consultiva', /consultiva/],
  ['classificacao P0', /\*\*P0:\*\*/],
  ['classificacao P1', /\*\*P1:\*\*/],
  ['classificacao P2', /\*\*P2:\*\*/],
];

const missing = required.filter(([, pattern]) => !pattern.test(content)).map(([name]) => name);
if (missing.length) {
  console.error('SRE review policy incomplete: ' + missing.join(', '));
  process.exitCode = 1;
} else {
  console.log('SRE review policy: ' + required.length + ' static checks passed (offline, no database access).');
}
