/**
 * Dial-code catalogue for auth phone country picker.
 * Keep BG first in popular; rest sorted by English name at module load.
 */

function flagEmoji(iso2) {
  const iso = String(iso2 || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso)) return '';
  return String.fromCodePoint(...[...iso].map((c) => 127397 + c.charCodeAt(0)));
}

/** @type {{ iso: string, dial: string, nameEn: string, nameBg: string }[]} */
const RAW = [
  { iso: 'BG', dial: '+359', nameEn: 'Bulgaria', nameBg: 'България' },
  { iso: 'RO', dial: '+40', nameEn: 'Romania', nameBg: 'Румъния' },
  { iso: 'GR', dial: '+30', nameEn: 'Greece', nameBg: 'Гърция' },
  { iso: 'TR', dial: '+90', nameEn: 'Turkey', nameBg: 'Турция' },
  { iso: 'DE', dial: '+49', nameEn: 'Germany', nameBg: 'Германия' },
  { iso: 'AT', dial: '+43', nameEn: 'Austria', nameBg: 'Австрия' },
  { iso: 'GB', dial: '+44', nameEn: 'United Kingdom', nameBg: 'Великобритания' },
  { iso: 'FR', dial: '+33', nameEn: 'France', nameBg: 'Франция' },
  { iso: 'IT', dial: '+39', nameEn: 'Italy', nameBg: 'Италия' },
  { iso: 'ES', dial: '+34', nameEn: 'Spain', nameBg: 'Испания' },
  { iso: 'NL', dial: '+31', nameEn: 'Netherlands', nameBg: 'Нидерландия' },
  { iso: 'BE', dial: '+32', nameEn: 'Belgium', nameBg: 'Белгия' },
  { iso: 'PL', dial: '+48', nameEn: 'Poland', nameBg: 'Полша' },
  { iso: 'CZ', dial: '+420', nameEn: 'Czechia', nameBg: 'Чехия' },
  { iso: 'SK', dial: '+421', nameEn: 'Slovakia', nameBg: 'Словакия' },
  { iso: 'HU', dial: '+36', nameEn: 'Hungary', nameBg: 'Унгария' },
  { iso: 'HR', dial: '+385', nameEn: 'Croatia', nameBg: 'Хърватия' },
  { iso: 'SI', dial: '+386', nameEn: 'Slovenia', nameBg: 'Словения' },
  { iso: 'RS', dial: '+381', nameEn: 'Serbia', nameBg: 'Сърбия' },
  { iso: 'MK', dial: '+389', nameEn: 'North Macedonia', nameBg: 'Северна Македония' },
  { iso: 'AL', dial: '+355', nameEn: 'Albania', nameBg: 'Албания' },
  { iso: 'XK', dial: '+383', nameEn: 'Kosovo', nameBg: 'Косово' },
  { iso: 'BA', dial: '+387', nameEn: 'Bosnia and Herzegovina', nameBg: 'Босна и Херцеговина' },
  { iso: 'ME', dial: '+382', nameEn: 'Montenegro', nameBg: 'Черна гора' },
  { iso: 'UA', dial: '+380', nameEn: 'Ukraine', nameBg: 'Украйна' },
  { iso: 'MD', dial: '+373', nameEn: 'Moldova', nameBg: 'Молдова' },
  { iso: 'CY', dial: '+357', nameEn: 'Cyprus', nameBg: 'Кипър' },
  { iso: 'MT', dial: '+356', nameEn: 'Malta', nameBg: 'Малта' },
  { iso: 'PT', dial: '+351', nameEn: 'Portugal', nameBg: 'Португалия' },
  { iso: 'IE', dial: '+353', nameEn: 'Ireland', nameBg: 'Ирландия' },
  { iso: 'SE', dial: '+46', nameEn: 'Sweden', nameBg: 'Швеция' },
  { iso: 'NO', dial: '+47', nameEn: 'Norway', nameBg: 'Норвегия' },
  { iso: 'DK', dial: '+45', nameEn: 'Denmark', nameBg: 'Дания' },
  { iso: 'FI', dial: '+358', nameEn: 'Finland', nameBg: 'Финландия' },
  { iso: 'CH', dial: '+41', nameEn: 'Switzerland', nameBg: 'Швейцария' },
  { iso: 'LU', dial: '+352', nameEn: 'Luxembourg', nameBg: 'Люксембург' },
  { iso: 'EE', dial: '+372', nameEn: 'Estonia', nameBg: 'Естония' },
  { iso: 'LV', dial: '+371', nameEn: 'Latvia', nameBg: 'Латвия' },
  { iso: 'LT', dial: '+370', nameEn: 'Lithuania', nameBg: 'Литва' },
  { iso: 'US', dial: '+1', nameEn: 'United States', nameBg: 'Съединени щати' },
  { iso: 'CA', dial: '+1', nameEn: 'Canada', nameBg: 'Канада' },
  { iso: 'AU', dial: '+61', nameEn: 'Australia', nameBg: 'Австралия' },
  { iso: 'AE', dial: '+971', nameEn: 'United Arab Emirates', nameBg: 'ОАЕ' },
  { iso: 'IL', dial: '+972', nameEn: 'Israel', nameBg: 'Израел' },
  { iso: 'IN', dial: '+91', nameEn: 'India', nameBg: 'Индия' },
];

const POPULAR_ISO = ['BG', 'RO', 'GR', 'TR', 'DE', 'GB', 'AT', 'IT', 'ES', 'FR', 'NL', 'PL', 'US'];

export const DIAL_COUNTRIES = RAW.map((row) => ({
  ...row,
  flag: flagEmoji(row.iso),
})).sort((a, b) => {
  if (a.iso === 'BG') return -1;
  if (b.iso === 'BG') return 1;
  return a.nameEn.localeCompare(b.nameEn);
});

export const POPULAR_DIAL_COUNTRIES = POPULAR_ISO.map((iso) =>
  DIAL_COUNTRIES.find((c) => c.iso === iso)
).filter(Boolean);

export function findDialCountryByPrefix(prefix) {
  const normalized = String(prefix || '')
    .trim()
    .replace(/\s/g, '');
  if (!normalized) return null;
  const withPlus = normalized.startsWith('+') ? normalized : `+${normalized.replace(/\D/g, '')}`;
  const exact = DIAL_COUNTRIES.find((c) => c.dial === withPlus);
  if (exact) return exact;
  // Prefer longest dial match when several share a root (e.g. +1).
  const digits = withPlus.slice(1);
  let best = null;
  for (const c of DIAL_COUNTRIES) {
    const d = c.dial.slice(1);
    if (digits === d || digits.startsWith(d)) {
      if (!best || c.dial.length > best.dial.length) best = c;
    }
  }
  return best;
}

/** Split stored E.164 into dial prefix + national using longest catalogue match. */
export function splitE164AgainstDialCatalogue(e164) {
  const raw = String(e164 || '').trim();
  if (!raw.startsWith('+')) {
    return { prefix: '+359', national: raw.replace(/\D/g, ''), country: findDialCountryByPrefix('+359') };
  }
  const digits = raw.slice(1).replace(/\D/g, '');
  let best = null;
  for (const c of DIAL_COUNTRIES) {
    const d = c.dial.slice(1);
    if (digits.startsWith(d) && digits.length > d.length) {
      if (!best || c.dial.length > best.dial.length) best = c;
    }
  }
  if (!best) {
    return { prefix: '+', national: digits, country: null };
  }
  const dialDigits = best.dial.slice(1);
  return {
    prefix: best.dial,
    national: digits.slice(dialDigits.length),
    country: best,
  };
}

export function countryDisplayName(country, locale) {
  if (!country) return '';
  return String(locale || '').toLowerCase().startsWith('bg') ? country.nameBg : country.nameEn;
}

export function filterDialCountries(query, locale) {
  const q = String(query || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const pool = DIAL_COUNTRIES;
  if (!q) return pool;
  const qDigits = q.replace(/\D/g, '');
  return pool.filter((c) => {
    const name = countryDisplayName(c, locale).toLowerCase();
    const en = c.nameEn.toLowerCase();
    const bg = c.nameBg.toLowerCase();
    if (name.includes(q) || en.includes(q) || bg.includes(q)) return true;
    if (c.iso.toLowerCase() === q) return true;
    if (qDigits && c.dial.replace(/\D/g, '').includes(qDigits)) return true;
    if (c.dial.includes(q)) return true;
    return false;
  });
}
