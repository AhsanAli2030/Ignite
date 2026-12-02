/** Reading a tool's input while it is still streaming in (the Build page shows a section's code as it is typed). */

/**
 * The string under `key` in a tool's input as it streams in (partial JSON: `{"code": "import …\n…` with no end yet), decoded as far as it is
 * complete; null before the key has begun.
 */
export function partialString(input: string, key: string): string | null {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(input);
  if (!m) return null;
  let raw = input.slice(m.index + m[0].length);
  // the string's end, when it has come: the first quote no backslash escapes
  for (let i = 0, esc = false; i < raw.length; i++) {
    if (esc) { esc = false; continue; }
    if (raw[i] === '\\') esc = true;
    else if (raw[i] === '"') { raw = raw.slice(0, i); break; }
  }
  // a cut escape at the very end (a lone backslash, half a \uXXXX) waits for the rest
  raw = raw.replace(/\\u[0-9a-fA-F]{0,3}$|\\$/, '');
  try { return JSON.parse(`"${raw}"`) as string; } catch { return raw.replace(/\\n/g, '\n').replace(/\\"/g, '"'); }
}
