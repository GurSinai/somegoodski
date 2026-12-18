/** IATA codes of airlines flying to the Alps, by the names people type. */
const CODES: Record<string, string> = {
  'wizz air': 'W6', wizz: 'W6', wizzair: 'W6', easyjet: 'U2', 'easy jet': 'U2', ryanair: 'FR',
  'el al': 'LY', elal: 'LY', israir: '6H', arkia: 'IZ', 'blue bird': 'BZ', bluebird: 'BZ',
  lufthansa: 'LH', swiss: 'LX', austrian: 'OS', 'air france': 'AF', klm: 'KL', 'british airways': 'BA',
  ita: 'AZ', alitalia: 'AZ', aegean: 'A3', turkish: 'TK', pegasus: 'PC', vueling: 'VY', transavia: 'HV',
  eurowings: 'EW', sas: 'SK', tap: 'TP', iberia: 'IB', lot: 'LO', 'brussels airlines': 'SN', 'air europa': 'UX',
  jet2: 'LS', volotea: 'V7', airbaltic: 'BT', 'air baltic': 'BT', finnair: 'AY', norwegian: 'DY', condor: 'DE',
  edelweiss: 'WK', smartwings: 'QS', 'croatia airlines': 'OU', 'air serbia': 'JU', 'air dolomiti': 'EN',
  'tus airways': 'U8', 'sky up': 'PQ', skyup: 'PQ', 'air malta': 'KM', 'air cairo': 'SM', 'sun d\'or': '7L', sundor: '7L',
};

/** "Wizz Air" → "W6"; a typed two-letter code is used as is. */
export function airlineCode(name: string): string | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  if (/^[a-z0-9]{2}$/.test(n)) return n.toUpperCase();
  return CODES[n] ?? Object.entries(CODES).find(([k]) => n.startsWith(`${k} `) || n.startsWith(k))?.[1];
}

/** The airline's logo: the one the planner set, else one from a public logo service by its code. */
export function airlineLogo(name: string, overrides?: Record<string, string>): string | undefined {
  if (overrides?.[name]) return overrides[name];
  const code = airlineCode(name);
  return code ? `https://pics.avs.io/240/80/${code}.png` : undefined;
}
