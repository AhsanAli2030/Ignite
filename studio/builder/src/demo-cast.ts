/**
 * The invented people of an app's demo, dealt per project (2026-11-29 similarity check). Left to itself the interviewer
 * reaches for the same few names: "Priya Nair" was a demo person in 6 of 11 recent apps and 10 of 30 older ones, "Tomas
 * Reyes" in 8, so two apps for different businesses showed the same customers. Each project now gets its own cast, drawn
 * from a wide pool by a seed of its own, and the interviewer names its demo people from it.
 *
 * STUDIO_VARIETY2=off turns it off (the measurement's "before").
 */
const FIRST = [
  'Abena', 'Adaeze', 'Agnieszka', 'Ahmad', 'Aiko', 'Alejandro', 'Alina', 'Amadou', 'Amara', 'Anders', 'Andrei', 'Annika', 'Ari', 'Astrid',
  'Bea', 'Benedikt', 'Bongani', 'Bronagh', 'Caius', 'Camille', 'Carmen', 'Cian', 'Cosmin', 'Dalia', 'Dafydd', 'Darius', 'Deepa', 'Dorota',
  'Eamon', 'Efua', 'Eilidh', 'Emeka', 'Esme', 'Esra', 'Fergus', 'Fiona', 'Gaurav', 'Gemma', 'Gideon', 'Greta', 'Gwen', 'Halima', 'Hamish',
  'Harriet', 'Hiroshi', 'Ibrahima', 'Idris', 'Ilse', 'Imogen', 'Ivo', 'Jacinta', 'Jamal', 'Jasmin', 'Jun', 'Kasia', 'Kaveh', 'Keira', 'Kofi',
  'Laila', 'Lars', 'Lerato', 'Lorcan', 'Lucia', 'Magnus', 'Mairead', 'Malcolm', 'Marisol', 'Matteo', 'Mehmet', 'Mina', 'Moira', 'Naledi',
  'Nell', 'Niamh', 'Nikhil', 'Odile', 'Oisin', 'Olu', 'Orla', 'Paloma', 'Pedro', 'Petra', 'Quentin', 'Rafael', 'Rania', 'Rhys', 'Rohan',
  'Rosalind', 'Rufus', 'Saoirse', 'Seren', 'Shirin', 'Sipho', 'Soren', 'Stellan', 'Sunita', 'Tadhg', 'Tamsin', 'Teodor', 'Thandiwe', 'Tobias',
  'Una', 'Valentina', 'Vikram', 'Wanjiru', 'Wilf', 'Ximena', 'Yetunde', 'Yusra', 'Zainab', 'Zoltan', 'Bridget', 'Conor', 'Dennis', 'Elsie',
  'Frank', 'Gordon', 'Hazel', 'Ian', 'Janet', 'Keith', 'Linda', 'Martin', 'Norma', 'Pauline', 'Ray', 'Shirley', 'Trevor', 'Wendy',
];
const LAST = [
  'Abara', 'Achterberg', 'Ahern', 'Albescu', 'Amstutz', 'Asante', 'Bajwa', 'Banerjee', 'Barrow', 'Bekele', 'Blackwood', 'Bramley', 'Brennan',
  'Calloway', 'Castellanos', 'Chaudhry', 'Coulter', 'Dahl', 'Delacroix', 'Dimitriou', 'Drummond', 'Duarte', 'Ekwueme', 'Ellery', 'Farrant',
  'Ferreira', 'Fitzgerald', 'Gallagher', 'Garside', 'Gilmour', 'Gonzaga', 'Hallam', 'Haq', 'Hargreaves', 'Holloway', 'Iqbal', 'Ivanova',
  'Jaramillo', 'Jovanovic', 'Kamara', 'Kapoor', 'Kavanagh', 'Kerridge', 'Kimura', 'Kruger', 'Lachance', 'Lindgren', 'Llewellyn', 'Lozano',
  'MacAulay', 'Maddox', 'Mahlangu', 'Marchetti', 'Mbeki', 'McCracken', 'Mirza', 'Morrow', 'Mwangi', 'Nakagawa', 'Nolan', 'Nwosu', 'Oakley',
  'Ogunleye', 'Olsen', 'Ortega', 'Pemberton', 'Pereira', 'Pickering', 'Prendergast', 'Qureshi', 'Radcliffe', 'Rasmussen', 'Rautio', 'Redmond',
  'Ruiz', 'Saetang', 'Salazar', 'Schofield', 'Sekyere', 'Sheridan', 'Sinclair', 'Soto', 'Stavros', 'Strand', 'Sutcliffe', 'Takahashi',
  'Thackeray', 'Toivonen', 'Truong', 'Uddin', 'Varga', 'Vasquez', 'Wainwright', 'Whitlock', 'Wojcik', 'Yamamoto', 'Yeboah', 'Zielinski',
  'Ashby', 'Bellamy', 'Crowther', 'Dunmore', 'Fenwick', 'Gresham', 'Hollis', 'Lockwood', 'Marsden', 'Penrose', 'Rowntree', 'Tolley',
];

function seeded(s: string): () => number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

/** `n` full names for one project, no first or last name twice. */
export function castFor(seed: string, n = 16): string[] {
  const r = seeded(`cast:${seed}`);
  const firsts = new Set<string>();
  const lasts = new Set<string>();
  const out: string[] = [];
  while (out.length < n && firsts.size < FIRST.length) {
    const f = FIRST[Math.floor(r() * FIRST.length)];
    const l = LAST[Math.floor(r() * LAST.length)];
    if (firsts.has(f) || lasts.has(l)) continue;
    firsts.add(f);
    lasts.add(l);
    out.push(`${f} ${l}`);
  }
  return out;
}

/** The cast as the interviewer reads it, or '' when off. */
export function castBlock(seed: string): string {
  if (process.env.STUDIO_VARIETY2 === 'off' || !seed.trim()) return '';
  return `<cast>\nThe invented people of this app's demo (the personas, and any customer, client, patient, member, guest or staff member named in demo.names) take their names from this list, in any order, as whole names or first names only; no other invented names: ${castFor(seed).join(', ')}.\n</cast>`;
}
