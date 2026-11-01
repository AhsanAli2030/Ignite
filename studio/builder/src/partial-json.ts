/**
 * JSON still being written (a streamed tool input): the complete part of a prefix, as a value. It cuts at the
 * last complete value and closes what is open, so `{"a":1,"b":[{"c":2},{"d"` reads as `{ a: 1, b: [{ c: 2 }] }`.
 * An item of a list shows only once it is whole (a state, a page, a block); the keys of an object show one by
 * one (a palette filling in). A string, number or key still arriving is left out; `undefined` before anything.
 */
type Frame = { close: '}' | ']'; key: boolean; item: boolean };

export function partialJson(text: string): unknown {
  const stack: Frame[] = [];
  let safe = -1; // where the text can be cut and closed
  let closers = '';
  const mark = (at: number) => {
    if (stack.some((f) => f.item)) return; // inside a list item that isn't whole yet
    safe = at;
    closers = stack.map((f) => f.close).reverse().join('');
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      if (j >= text.length) break; // a string still arriving
      const top = stack[stack.length - 1];
      if (top?.close === '}' && top.key) top.key = false; // a key: its value is still to come
      else mark(j + 1);
      i = j + 1;
    } else if (ch === '{' || ch === '[') {
      stack.push({ close: ch === '{' ? '}' : ']', key: ch === '{', item: stack[stack.length - 1]?.close === ']' });
      mark(i + 1);
      i++;
    } else if (ch === '}' || ch === ']') {
      stack.pop();
      mark(i + 1);
      i++;
    } else if (ch === ',') {
      const top = stack[stack.length - 1];
      if (top?.close === '}') top.key = true;
      i++;
    } else if (/[-0-9tfn]/.test(ch)) {
      // a number or a literal: complete only once something follows it
      let j = i;
      while (j < text.length && /[-+.0-9eEtruefalsn]/.test(text[j])) j++;
      if (j >= text.length) break;
      mark(j);
      i = j;
    } else {
      i++; // whitespace and colons
    }
  }
  if (!stack.length && safe === text.trimEnd().length) {
    try { return JSON.parse(text); } catch { /* fall through to the cut */ }
  }
  if (safe < 0) return undefined;
  try {
    return JSON.parse(text.slice(0, safe).replace(/,\s*$/, '') + closers);
  } catch {
    return undefined;
  }
}
