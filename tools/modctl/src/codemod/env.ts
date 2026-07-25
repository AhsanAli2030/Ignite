/**
 * env pin: ensure `KEY=` exists in a scope's `.env.example` (value left blank —
 * the installer surfaces a warning to fill in the real value). Idempotent inverse.
 */
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function applyEnv(text: string, key: string): string {
  if (new RegExp(`^${escapeRegExp(key)}=`, 'm').test(text)) return text;
  const sep = text.length === 0 || text.endsWith('\n') ? '' : '\n';
  return `${text}${sep}${key}=\n`;
}

export function revertEnv(text: string, key: string): string {
  return text.replace(new RegExp(`^${escapeRegExp(key)}=[^\\n]*\\n?`, 'm'), '');
}
