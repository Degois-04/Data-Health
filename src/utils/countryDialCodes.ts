export interface CountryDialCodeOption {
  iso: string;
  name: string;
  dialCode: string;
  placeholder: string;
}

export const COUNTRY_DIAL_CODES: CountryDialCodeOption[] = [
  { iso: 'CM', name: 'Cameroon', dialCode: '+237', placeholder: '6 90 12 34 56' },
  { iso: 'US', name: 'United States', dialCode: '+1', placeholder: '555 019 2834' },
  { iso: 'CA', name: 'Canada', dialCode: '+1', placeholder: '416 555 0198' },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44', placeholder: '7700 900077' },
  { iso: 'FR', name: 'France', dialCode: '+33', placeholder: '6 12 34 56 78' },
  { iso: 'DE', name: 'Germany', dialCode: '+49', placeholder: '151 23456789' },
  { iso: 'NG', name: 'Nigeria', dialCode: '+234', placeholder: '803 123 4567' },
  { iso: 'GH', name: 'Ghana', dialCode: '+233', placeholder: '24 123 4567' },
  { iso: 'CI', name: 'Côte d’Ivoire', dialCode: '+225', placeholder: '07 12 34 56 78' },
  { iso: 'SN', name: 'Senegal', dialCode: '+221', placeholder: '77 123 45 67' },
  { iso: 'GA', name: 'Gabon', dialCode: '+241', placeholder: '06 12 34 56' },
  { iso: 'CG', name: 'Republic of the Congo', dialCode: '+242', placeholder: '06 123 4567' },
  { iso: 'CD', name: 'DR Congo', dialCode: '+243', placeholder: '81 234 5678' },
  { iso: 'TD', name: 'Chad', dialCode: '+235', placeholder: '66 12 34 56' },
  { iso: 'CF', name: 'Central African Republic', dialCode: '+236', placeholder: '70 12 34 56' },
  { iso: 'GQ', name: 'Equatorial Guinea', dialCode: '+240', placeholder: '222 123 456' },
  { iso: 'BJ', name: 'Benin', dialCode: '+229', placeholder: '97 12 34 56' },
  { iso: 'TG', name: 'Togo', dialCode: '+228', placeholder: '90 12 34 56' },
  { iso: 'ML', name: 'Mali', dialCode: '+223', placeholder: '70 12 34 56' },
  { iso: 'BF', name: 'Burkina Faso', dialCode: '+226', placeholder: '70 12 34 56' },
  { iso: 'GN', name: 'Guinea', dialCode: '+224', placeholder: '620 12 34 56' },
  { iso: 'KE', name: 'Kenya', dialCode: '+254', placeholder: '712 345678' },
  { iso: 'UG', name: 'Uganda', dialCode: '+256', placeholder: '712 345678' },
  { iso: 'TZ', name: 'Tanzania', dialCode: '+255', placeholder: '712 345 678' },
  { iso: 'RW', name: 'Rwanda', dialCode: '+250', placeholder: '788 123 456' },
  { iso: 'ET', name: 'Ethiopia', dialCode: '+251', placeholder: '91 123 4567' },
  { iso: 'ZA', name: 'South Africa', dialCode: '+27', placeholder: '71 234 5678' },
  { iso: 'EG', name: 'Egypt', dialCode: '+20', placeholder: '10 1234 5678' },
  { iso: 'MA', name: 'Morocco', dialCode: '+212', placeholder: '612 345678' },
  { iso: 'DZ', name: 'Algeria', dialCode: '+213', placeholder: '551 23 45 67' },
  { iso: 'TN', name: 'Tunisia', dialCode: '+216', placeholder: '20 123 456' },
  { iso: 'BE', name: 'Belgium', dialCode: '+32', placeholder: '470 12 34 56' },
  { iso: 'CH', name: 'Switzerland', dialCode: '+41', placeholder: '78 123 45 67' },
  { iso: 'NL', name: 'Netherlands', dialCode: '+31', placeholder: '6 12345678' },
  { iso: 'ES', name: 'Spain', dialCode: '+34', placeholder: '612 34 56 78' },
  { iso: 'IT', name: 'Italy', dialCode: '+39', placeholder: '312 345 6789' },
  { iso: 'PT', name: 'Portugal', dialCode: '+351', placeholder: '912 345 678' },
  { iso: 'IE', name: 'Ireland', dialCode: '+353', placeholder: '85 123 4567' },
  { iso: 'SE', name: 'Sweden', dialCode: '+46', placeholder: '70 123 45 67' },
  { iso: 'NO', name: 'Norway', dialCode: '+47', placeholder: '412 34 567' },
  { iso: 'DK', name: 'Denmark', dialCode: '+45', placeholder: '20 12 34 56' },
  { iso: 'FI', name: 'Finland', dialCode: '+358', placeholder: '40 1234567' },
  { iso: 'PL', name: 'Poland', dialCode: '+48', placeholder: '512 345 678' },
  { iso: 'RO', name: 'Romania', dialCode: '+40', placeholder: '712 345 678' },
  { iso: 'GR', name: 'Greece', dialCode: '+30', placeholder: '691 234 5678' },
  { iso: 'TR', name: 'Turkey', dialCode: '+90', placeholder: '501 234 5678' },
  { iso: 'AE', name: 'United Arab Emirates', dialCode: '+971', placeholder: '50 123 4567' },
  { iso: 'SA', name: 'Saudi Arabia', dialCode: '+966', placeholder: '50 123 4567' },
  { iso: 'QA', name: 'Qatar', dialCode: '+974', placeholder: '5512 3456' },
  { iso: 'IN', name: 'India', dialCode: '+91', placeholder: '98765 43210' },
  { iso: 'PK', name: 'Pakistan', dialCode: '+92', placeholder: '301 2345678' },
  { iso: 'BD', name: 'Bangladesh', dialCode: '+880', placeholder: '1712 345678' },
  { iso: 'CN', name: 'China', dialCode: '+86', placeholder: '138 0013 8000' },
  { iso: 'JP', name: 'Japan', dialCode: '+81', placeholder: '90 1234 5678' },
  { iso: 'KR', name: 'South Korea', dialCode: '+82', placeholder: '10 1234 5678' },
  { iso: 'SG', name: 'Singapore', dialCode: '+65', placeholder: '8123 4567' },
  { iso: 'MY', name: 'Malaysia', dialCode: '+60', placeholder: '12 345 6789' },
  { iso: 'ID', name: 'Indonesia', dialCode: '+62', placeholder: '812 345 6789' },
  { iso: 'PH', name: 'Philippines', dialCode: '+63', placeholder: '917 123 4567' },
  { iso: 'VN', name: 'Vietnam', dialCode: '+84', placeholder: '91 234 56 78' },
  { iso: 'TH', name: 'Thailand', dialCode: '+66', placeholder: '81 234 5678' },
  { iso: 'AU', name: 'Australia', dialCode: '+61', placeholder: '412 345 678' },
  { iso: 'NZ', name: 'New Zealand', dialCode: '+64', placeholder: '21 123 4567' },
  { iso: 'BR', name: 'Brazil', dialCode: '+55', placeholder: '11 91234 5678' },
  { iso: 'MX', name: 'Mexico', dialCode: '+52', placeholder: '55 1234 5678' },
  { iso: 'AR', name: 'Argentina', dialCode: '+54', placeholder: '9 11 2345 6789' },
  { iso: 'CO', name: 'Colombia', dialCode: '+57', placeholder: '321 1234567' },
  { iso: 'CL', name: 'Chile', dialCode: '+56', placeholder: '9 1234 5678' },
  { iso: 'RU', name: 'Russia', dialCode: '+7', placeholder: '912 345 67 89' },
  { iso: 'UA', name: 'Ukraine', dialCode: '+380', placeholder: '50 123 4567' },
  { iso: 'IL', name: 'Israel', dialCode: '+972', placeholder: '50 123 4567' },
];

// Pre-sorted longest dial code first so "+237" matches before "+2"
const DIAL_CODES_LONGEST_FIRST = [...COUNTRY_DIAL_CODES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

export function getCountryByIso(iso?: string): CountryDialCodeOption {
  if (!iso) return COUNTRY_DIAL_CODES[0];
  return (
    COUNTRY_DIAL_CODES.find((c) => c.iso.toUpperCase() === iso.toUpperCase()) ??
    COUNTRY_DIAL_CODES[0]
  );
}

/**
 * Splits a raw international phone string (e.g. "+237 690 12 34 56") into its
 * matching country option and remaining national number digits/formatting.
 */
export function parsePhoneInput(
  rawValue: string,
  fallbackIso = 'CM',
): { country: CountryDialCodeOption; nationalNumber: string } {
  const fallback = getCountryByIso(fallbackIso);
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { country: fallback, nationalNumber: '' };
  }

  if (trimmed.startsWith('+')) {
    const compact = `+${trimmed.slice(1).replace(/[^\d]/g, '')}`;
    // First prefer fallback country if its dial code matches (handles shared +1 US/CA cleanly)
    if (compact.startsWith(fallback.dialCode)) {
      const rest = trimmed.replace(new RegExp(`^\\${fallback.dialCode}[\\s-]*`), '');
      return { country: fallback, nationalNumber: rest };
    }
    const matched = DIAL_CODES_LONGEST_FIRST.find((c) => compact.startsWith(c.dialCode));
    if (matched) {
      const rest = trimmed.replace(new RegExp(`^\\${matched.dialCode}[\\s-]*`), '');
      return { country: matched, nationalNumber: rest };
    }
  }

  return { country: fallback, nationalNumber: trimmed };
}

/**
 * Combines a dial code and national number into a normalized E.164 string,
 * or returns '' when no local digits have been entered yet.
 */
export function formatE164Phone(dialCode: string, nationalNumber: string): string {
  const localDigits = nationalNumber.replace(/\D/g, '');
  if (!localDigits) return '';
  const codeDigits = dialCode.replace(/\D/g, '');
  return `+${codeDigits}${localDigits}`;
}

export function filterCountries(query: string): CountryDialCodeOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return COUNTRY_DIAL_CODES;
  const qDigits = q.replace(/\D/g, '');
  return COUNTRY_DIAL_CODES.filter((c) => {
    if (c.name.toLowerCase().includes(q)) return true;
    if (c.iso.toLowerCase().includes(q)) return true;
    if (c.dialCode.includes(q)) return true;
    if (qDigits && c.dialCode.replace(/\D/g, '').includes(qDigits)) return true;
    return false;
  });
}
