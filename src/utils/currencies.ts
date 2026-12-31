export interface CountryCurrencyOption {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  symbol: string;
  locale: string;
  decimals: number;
  excelNumFmt: string;
}

export const COUNTRY_CURRENCY_OPTIONS: CountryCurrencyOption[] = [
  { countryCode: 'US', countryName: 'United States', currencyCode: 'USD', symbol: '$', locale: 'en-US', decimals: 2, excelNumFmt: '$#,##0.00' },
  { countryCode: 'GB', countryName: 'United Kingdom', currencyCode: 'GBP', symbol: '£', locale: 'en-GB', decimals: 2, excelNumFmt: '£#,##0.00' },
  { countryCode: 'EU', countryName: 'Eurozone (France / Germany / EU)', currencyCode: 'EUR', symbol: '€', locale: 'de-DE', decimals: 2, excelNumFmt: '€#,##0.00' },
  { countryCode: 'CM', countryName: 'Cameroon', currencyCode: 'XAF', symbol: 'FCFA', locale: 'fr-CM', decimals: 0, excelNumFmt: '#,##0" FCFA"' },
  { countryCode: 'NG', countryName: 'Nigeria', currencyCode: 'NGN', symbol: '₦', locale: 'en-NG', decimals: 2, excelNumFmt: '₦#,##0.00' },
  { countryCode: 'CA', countryName: 'Canada', currencyCode: 'CAD', symbol: 'CA$', locale: 'en-CA', decimals: 2, excelNumFmt: '"CA$"#,##0.00' },
  { countryCode: 'GH', countryName: 'Ghana', currencyCode: 'GHS', symbol: 'GH₵', locale: 'en-GH', decimals: 2, excelNumFmt: '"GH₵"#,##0.00' },
  { countryCode: 'KE', countryName: 'Kenya', currencyCode: 'KES', symbol: 'KSh', locale: 'en-KE', decimals: 2, excelNumFmt: '"KSh "#,##0.00' },
  { countryCode: 'ZA', countryName: 'South Africa', currencyCode: 'ZAR', symbol: 'R', locale: 'en-ZA', decimals: 2, excelNumFmt: '"R"#,##0.00' },
  { countryCode: 'SN', countryName: 'Senegal / Côte d’Ivoire (UEMOA)', currencyCode: 'XOF', symbol: 'CFA', locale: 'fr-SN', decimals: 0, excelNumFmt: '#,##0" CFA"' },
  { countryCode: 'AU', countryName: 'Australia', currencyCode: 'AUD', symbol: 'A$', locale: 'en-AU', decimals: 2, excelNumFmt: '"A$"#,##0.00' },
  { countryCode: 'CH', countryName: 'Switzerland', currencyCode: 'CHF', symbol: 'CHF', locale: 'de-CH', decimals: 2, excelNumFmt: '"CHF "#,##0.00' },
  { countryCode: 'IN', countryName: 'India', currencyCode: 'INR', symbol: '₹', locale: 'en-IN', decimals: 2, excelNumFmt: '₹#,##0.00' },
  { countryCode: 'CN', countryName: 'China', currencyCode: 'CNY', symbol: '¥', locale: 'zh-CN', decimals: 2, excelNumFmt: '¥#,##0.00' },
  { countryCode: 'JP', countryName: 'Japan', currencyCode: 'JPY', symbol: '¥', locale: 'ja-JP', decimals: 0, excelNumFmt: '¥#,##0' },
  { countryCode: 'AE', countryName: 'United Arab Emirates', currencyCode: 'AED', symbol: 'AED', locale: 'en-AE', decimals: 2, excelNumFmt: '"AED "#,##0.00' },
  { countryCode: 'BR', countryName: 'Brazil', currencyCode: 'BRL', symbol: 'R$', locale: 'pt-BR', decimals: 2, excelNumFmt: '"R$"#,##0.00' },
  { countryCode: 'MX', countryName: 'Mexico', currencyCode: 'MXN', symbol: 'MX$', locale: 'es-MX', decimals: 2, excelNumFmt: '"MX$"#,##0.00' },
  { countryCode: 'SG', countryName: 'Singapore', currencyCode: 'SGD', symbol: 'S$', locale: 'en-SG', decimals: 2, excelNumFmt: '"S$"#,##0.00' },
  { countryCode: 'KR', countryName: 'South Korea', currencyCode: 'KRW', symbol: '₩', locale: 'ko-KR', decimals: 0, excelNumFmt: '₩#,##0' },
  { countryCode: 'NONE', countryName: 'No currency (plain numbers)', currencyCode: '', symbol: '', locale: 'en-US', decimals: 2, excelNumFmt: '#,##0.00' },
];

const EXCHANGE_RATES: Record<string, number> = {
  USD: 1,
  GBP: 0.79,
  EUR: 0.92,
  CAD: 1.35,
  NGN: 1450,
  GHS: 15.5,
  KES: 130,
  ZAR: 18.5,
  XAF: 605,
  XOF: 605,
  AUD: 1.52,
  CHF: 0.88,
  INR: 83.5,
  CNY: 7.25,
  JPY: 155,
  AED: 3.67,
  BRL: 5.4,
  MXN: 17.2,
  SGD: 1.35,
  KRW: 1380,
};

export function convertUsdAmount(usdAmount: number, currencyCode: string): number {
  if (!currencyCode) return usdAmount;
  const rate = EXCHANGE_RATES[currencyCode] ?? 1;
  return Math.round(usdAmount * rate * 100) / 100;
}

export function getCountryCurrency(countryCode?: string): CountryCurrencyOption {
  if (!countryCode) return COUNTRY_CURRENCY_OPTIONS.find((c) => c.countryCode === 'US')!;
  return (
    COUNTRY_CURRENCY_OPTIONS.find((c) => c.countryCode === countryCode) ??
    COUNTRY_CURRENCY_OPTIONS.find((c) => c.countryCode === 'US')!
  );
}

export function detectUserCurrency(): CountryCurrencyOption {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const lang = (navigator.language || '').toLowerCase();
    if (tz.includes('London') || lang.includes('en-gb')) return getCountryCurrency('GB');
    if (tz.includes('Paris') || tz.includes('Berlin') || tz.includes('Madrid') || tz.includes('Rome') || tz.includes('Europe/') || lang.includes('fr') || lang.includes('de') || lang.includes('es') || lang.includes('it')) return getCountryCurrency('EU');
    if (tz.includes('Douala') || tz.includes('Yaounde')) return getCountryCurrency('CM');
    if (tz.includes('Lagos') || lang.includes('en-ng')) return getCountryCurrency('NG');
    if (tz.includes('Toronto') || tz.includes('Vancouver') || lang.includes('en-ca')) return getCountryCurrency('CAD');
    if (tz.includes('Tokyo') || lang.includes('ja')) return getCountryCurrency('JP');
    if (tz.includes('Sydney') || tz.includes('Melbourne')) return getCountryCurrency('AU');
  } catch {
    // fallback
  }
  return getCountryCurrency('US');
}

/**
 * Inspects headers and sample cells to suggest the best country/currency
 * automatically when a file is uploaded.
 */
export function detectCountryCodeFromData(headers: string[], sampleCells: string[]): string {
  const joined = `${headers.join(' ')} ${sampleCells.slice(0, 120).join(' ')}`;
  if (/\b(FCFA|XAF)\b|cameroon|douala|yaound/i.test(joined)) return 'CM';
  if (/\b(XOF|CFA)\b|senegal|dakar|abidjan/i.test(joined)) return 'SN';
  if (/₦|\bNGN\b|nigeria|lagos/i.test(joined)) return 'NG';
  if (/GH₵|\bGHS\b|ghana|accra/i.test(joined)) return 'GH';
  if (/\bKSh\b|\bKES\b|kenya|nairobi/i.test(joined)) return 'KE';
  if (/€|\bEUR\b|france|germany|munich|münchen|paris|berlin|dublin|spain|italy|europe/i.test(joined)) return 'EU';
  if (/£|\bGBP\b|london|united kingdom|\bUK\b/i.test(joined)) return 'GB';
  if (/₹|\bINR\b|india|mumbai|delhi|bengaluru/i.test(joined)) return 'IN';
  if (/\bCA\$|\bCAD\b|canada|toronto/i.test(joined)) return 'CA';
  if (/\bA\$|\bAUD\b|australia|sydney/i.test(joined)) return 'AU';
  if (/\bCHF\b|switzerland|zurich/i.test(joined)) return 'CH';
  if (/\bAED\b|dubai|uae|emirates/i.test(joined)) return 'AE';
  if (/R\$|\bBRL\b|brazil|sao paulo/i.test(joined)) return 'BR';
  if (/\bZAR\b|south africa|johannesburg/i.test(joined)) return 'ZA';
  if (/₩|\bKRW\b|korea|seoul/i.test(joined)) return 'KR';
  if (/\bJPY\b|japan|tokyo/i.test(joined)) return 'JP';
  if (/\$|\bUSD\b|united states|\bUSA\b/i.test(joined)) return 'US';
  return 'US';
}

export function formatCurrencyValue(value: number | null, currency: CountryCurrencyOption): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const numStr = value.toLocaleString(currency.locale, {
    minimumFractionDigits: currency.decimals === 0 ? 0 : Math.abs(value) < 100 && !Number.isInteger(value) ? currency.decimals : 0,
    maximumFractionDigits: currency.decimals,
  });
  if (!currency.symbol) return numStr;
  if (currency.countryCode === 'CM' || currency.countryCode === 'SN') {
    return `${numStr} ${currency.symbol}`;
  }
  return `${currency.symbol}${numStr}`;
}
