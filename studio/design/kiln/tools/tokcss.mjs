// local stand-in for the page's tokens.css compiler (format.md: tokens.css as compiled)
import fs from 'node:fs';
const t = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const themes = t.color.themes.map(x => x.id), first = themes[0];
const val = (tok, th) => typeof tok.value === 'string' ? tok.value : (tok.value[th] ?? tok.value[first]);
let css = `:root, [data-theme="${first}"] {\n`;
for (const k of t.color.tokens) css += `  --${k.name}: ${val(k, first)};\n`;
for (const k of t.shadow.tokens) css += `  --${k.name}: ${val(k, first)};\n`;
css += '}\n';
for (const th of themes.slice(1)) { css += `[data-theme="${th}"] {\n`; for (const k of [...t.color.tokens, ...t.shadow.tokens]) css += `  --${k.name}: ${val(k, th)};\n`; css += '}\n'; }
css += ':root {\n';
for (const fam of ['spacing', 'radius', 'size', 'duration', 'easing', 'layer']) for (const k of t[fam].tokens) css += `  --${k.name}: ${k.value};\n`;
for (const [k, v] of Object.entries(t.type.families)) css += `  --font-${k}: ${v};\n`;
css += '}\n';
fs.writeFileSync(process.argv[3], css);
