/**
 * The address rules for the explorer's guard. No dependencies, so studio/shared can hold it and both the API (the 400 on
 * POST /projects) and the runner's proxy use one copy.
 *
 * canonHost: one host string as a URL parser sees it (case, percent-escapes, IDNA, fullwidth digits, decimal / hex / octal /
 *            short IPv4, compressed IPv6), trailing dots gone, zone id gone.
 * classify:  deny by default for IPv6 (only 2000::/3 can be public); IANA special-purpose blocks for IPv4.
 */
export type AddrClass =
  | 'public' | 'loopback' | 'private' | 'link-local' | 'cgnat' | 'multicast' | 'reserved' | 'unspecified' | 'documentation' | 'metadata' | 'invalid';

type Rule4 = [string, number, AddrClass];

const V4_RULES: Rule4[] = [
  ['0.0.0.0', 8, 'unspecified'],
  ['10.0.0.0', 8, 'private'],
  ['100.64.0.0', 10, 'cgnat'],
  ['127.0.0.0', 8, 'loopback'],
  ['169.254.0.0', 16, 'link-local'],
  ['172.16.0.0', 12, 'private'],
  ['192.0.0.0', 24, 'reserved'],       // includes 192.0.0.192 (Oracle metadata)
  ['192.0.2.0', 24, 'documentation'],
  ['192.31.196.0', 24, 'reserved'],
  ['192.52.193.0', 24, 'reserved'],
  ['192.88.99.0', 24, 'reserved'],
  ['192.168.0.0', 16, 'private'],
  ['192.175.48.0', 24, 'reserved'],
  ['198.18.0.0', 15, 'reserved'],      // benchmarking
  ['198.51.100.0', 24, 'documentation'],
  ['203.0.113.0', 24, 'documentation'],
  ['224.0.0.0', 4, 'multicast'],
  ['240.0.0.0', 4, 'reserved'],        // includes 255.255.255.255
  ['168.63.129.16', 32, 'metadata'],   // Azure wireserver: inside public space, answers only from inside
];

/** Strict dotted quad only: canonHost has already reduced every other spelling to this. */
export function v4ToInt(s: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  let n = 0;
  for (let i = 1; i <= 4; i++) {
    const p = Number(m[i]);
    if (p > 255 || (m[i].length > 1 && m[i][0] === '0')) return null; // no octal ambiguity here
    n = n * 256 + p;
  }
  return n;
}

function classifyV4(n: number): AddrClass {
  for (const [base, bits, cls] of V4_RULES) {
    const b = v4ToInt(base)!;
    const size = 2 ** (32 - bits);
    if (n >= b && n < b + size) return cls;
  }
  return 'public';
}

const intToV4 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');

/** Eight 16-bit groups, or null. Takes an embedded dotted quad; a zone id must be gone. */
export function v6ToGroups(input: string): number[] | null {
  let s = input.toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(':')) return null;
  const dot = s.lastIndexOf('.');
  if (dot >= 0) {
    const colon = s.lastIndexOf(':');
    const q = v4ToInt(s.slice(colon + 1));
    if (q === null) return null;
    s = `${s.slice(0, colon + 1)}${(q >>> 16).toString(16)}:${(q & 0xffff).toString(16)}`;
  }
  const parts = s.split('::');
  if (parts.length > 2) return null;
  const read = (x: string) => (x === '' ? [] : x.split(':'));
  const head = read(parts[0]);
  const tail = parts.length === 2 ? read(parts[1]) : [];
  if (parts.length === 1 && head.length !== 8) return null;
  if (parts.length === 2 && head.length + tail.length > 7) return null;
  const fill = 8 - head.length - tail.length;
  const groups = [...head, ...Array(fill).fill('0'), ...tail];
  const out: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out.push(parseInt(g, 16));
  }
  return out;
}

function classifyV6(g: number[]): AddrClass {
  const zeroTo = (n: number) => g.slice(0, n).every((x) => x === 0);
  const embedded = () => g[6] * 65536 + g[7];
  if (g.every((x) => x === 0)) return 'unspecified';
  if (zeroTo(7) && g[7] === 1) return 'loopback';
  if (zeroTo(5) && g[5] === 0xffff) return classifyV4(embedded());        // ::ffff:a.b.c.d mapped
  if (zeroTo(4) && g[4] === 0xffff && g[5] === 0) return 'reserved';       // ::ffff:0:a.b.c.d translated (SIIT)
  if (zeroTo(6)) return 'reserved';                                        // ::a.b.c.d compatible, deprecated
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return classifyV4(embedded()); // NAT64 well known
  if ((g[0] & 0xffc0) === 0xfe80) return 'link-local';
  if ((g[0] & 0xffc0) === 0xfec0) return 'private';                        // site-local, deprecated
  if ((g[0] & 0xfe00) === 0xfc00) return 'private';                        // ULA, includes fd00:ec2::254 and Railway's fd12::
  if ((g[0] & 0xff00) === 0xff00) return 'multicast';
  if ((g[0] & 0xe000) !== 0x2000) return 'reserved';                       // only 2000::/3 is global unicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return 'documentation';
  if (g[0] === 0x3fff && (g[1] & 0xf000) === 0) return 'documentation';    // 3fff::/20
  if (g[0] === 0x2001 && g[1] < 0x0200) return 'reserved';                 // 2001::/23: Teredo, benchmarking, ORCHID
  if (g[0] === 0x2002) return 'reserved';                                  // 6to4 embeds any IPv4
  return 'public';
}

/** The class of one IP literal, with or without brackets and zone id. Anything unparsable is `invalid`. */
export function classify(ip: string): AddrClass {
  const s = ip.replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  if (s.includes(':')) {
    const g = v6ToGroups(s);
    return g ? classifyV6(g) : 'invalid';
  }
  const n = v4ToInt(s);
  return n === null ? 'invalid' : classifyV4(n);
}

/** A public mapped or NAT64 address, as the IPv4 to dial. Anything else unchanged. */
export function dialable(ip: string): string {
  const s = ip.replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const g = s.includes(':') ? v6ToGroups(s) : null;
  if (g && g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return intToV4(g[6] * 65536 + g[7]);
  return s;
}

export type Canon = { host: string; ip: string | null };

/** A host as a browser would read it, or null if no browser would. `ip` is set when the host is an IP literal. */
export function canonHost(raw: string): Canon | null {
  let h = String(raw ?? '').trim();
  if (!h) return null;
  // bare IPv6 from an authority or a DNS answer: bracket it for the parser, and drop a zone id it would refuse
  if (!h.startsWith('[') && (h.match(/:/g) ?? []).length >= 2) h = `[${h.replace(/%.*$/, '')}]`;
  else if (h.startsWith('[')) h = h.replace(/%.*\]$/, ']');
  let host: string;
  try {
    host = new URL(`http://${h}/`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.+$/, '');
  if (!host) return null;
  if (host.startsWith('[')) return { host, ip: host.slice(1, -1) };
  return { host, ip: v4ToInt(host) !== null ? host : null };
}

/** Names that are local whatever DNS says. Addresses are still checked for everything else. */
export function localName(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || !host.includes('.');
}
