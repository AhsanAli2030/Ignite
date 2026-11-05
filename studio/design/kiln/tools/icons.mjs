import fs from 'node:fs';
const N = 'node_modules/';
const MAP = {
  'chev-l':['chevron-left','caret-left','chevron-left','nav-arrow-left'],
  'chev-d':['chevron-down','caret-down','chevron-down','nav-arrow-down'],
  'check':['check','check','check','check'],
  'arrow-up':['arrow-up','arrow-up','arrow-up','arrow-up'],
  'arrow-r':['arrow-right','arrow-right','arrow-right','arrow-right'],
  'mic':['mic','microphone','microphone','microphone'],
  'search':['search','magnifying-glass','search','search'],
  'swap':['arrow-left-right','arrows-left-right','arrows-left-right','arrow-separate'],
  'users':['users','users','users','group'],
  'keeps':['archive','archive','archive','archive'],
  'move':['route','path','route','path-arrow'],
  'rules':['scale','scales','scale','clipboard-check'],
  'screens':['app-window','app-window','app-window','app-window'],
  'palette':['palette','palette','palette','palette'],
  'alert':['triangle-alert','warning','alert-triangle','warning-triangle'],
  'database':['database','database','database','database'],
  'monitor':['monitor','monitor','device-desktop','computer'],
  'phone':['smartphone','device-mobile','device-mobile','smartphone-device'],
  'undo':['undo-2','arrow-u-up-left','arrow-back-up','undo'],
  'history':['history','clock-counter-clockwise','history','clock-rotate-right'],
  'settings':['settings','gear-six','settings','settings'],
  'copy':['copy','copy','copy','copy'],
  'external':['external-link','arrow-square-out','external-link','open-new-window'],
  'play':['play','play','player-play','play'],
  'x':['x','x','x','xmark'],
  'plus':['plus','plus','plus','plus'],
  'terminal':['terminal','terminal-window','terminal','terminal'],
  'file':['file','file','file','page'],
  'globe':['globe','globe','world','globe'],
  'mail':['mail','envelope-simple','mail','mail'],
  'image':['image','image','photo','media-image'],
  'lock':['lock','lock-simple','lock','lock'],
};
const LIBS = [
  ['lucide', n => N+`lucide-static/icons/${n}.svg`],
  ['phosphor', n => N+`@phosphor-icons/core/assets/light/${n}-light.svg`],
  ['tabler', n => N+`@tabler/icons/icons/outline/${n}.svg`],
  ['iconoir', n => N+`iconoir/icons/regular/${n}.svg`],
];
const out = {}; const missing = [];
LIBS.forEach(([lib, path], li) => {
  out[lib] = Object.entries(MAP).map(([id, names]) => {
    const f = path(names[li]);
    if (!fs.existsSync(f)) { missing.push(`${lib}:${names[li]}`); return ''; }
    const s = fs.readFileSync(f, 'utf8');
    const vb = s.match(/viewBox="([^"]+)"/)[1];
    let inner = s.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<!--[\s\S]*?-->/g, '');
    inner = inner.replace(/\s(stroke-width|class)="[^"]*"/g, '').replace(/\s*\n\s*/g, ' ').trim();
    return `<symbol id="${id}" viewBox="${vb}">${inner}</symbol>`;
  }).join('');
});
console.log('missing:', missing.join(' ') || 'none');
fs.writeFileSync('icons.json', JSON.stringify(out));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
