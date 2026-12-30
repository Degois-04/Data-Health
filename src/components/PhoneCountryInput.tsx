import { useEffect, useMemo, useRef, useState } from 'react';
import * as FlagIcons from 'country-flag-icons/react/3x2';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  CountryDialCodeOption,
  filterCountries,
  formatE164Phone,
  parsePhoneInput,
} from '../utils/countryDialCodes';

function CountryFlag({ iso, title }: { iso: string; title: string }) {
  const FlagComponent = (FlagIcons as Record<string, React.ComponentType<{ title?: string; className?: string }>>)[iso];
  if (!FlagComponent) {
    return (
      <span className="inline-flex items-center justify-center w-5 h-3.5 rounded-[2px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[9px] font-bold text-[var(--muted)] shrink-0">
        {iso}
      </span>
    );
  }
  return (
    <FlagComponent
      title={title}
      className="w-5 h-3.5 rounded-[2px] shadow-[0_0_0_1px_rgba(0,0,0,0.12)] object-cover shrink-0"
    />
  );
}

interface PhoneCountryInputProps {
  value: string;
  onChange: (fullE164: string) => void;
  defaultIso?: string;
  countryIso?: string;
  onCountryChange?: (iso: string) => void;
  dropdownDirection?: 'up' | 'down';
  required?: boolean;
  disabled?: boolean;
  id?: string;
  name?: string;
  placeholder?: string;
  inputClassName?: string;
}

export function PhoneCountryInput({
  value,
  onChange,
  defaultIso = 'CM',
  countryIso,
  onCountryChange,
  dropdownDirection = 'down',
  required = false,
  disabled = false,
  id,
  name,
  placeholder,
  inputClassName,
}: PhoneCountryInputProps) {
  const initial = useMemo(() => parsePhoneInput(value, countryIso || defaultIso), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [selectedCountry, setSelectedCountry] = useState<CountryDialCodeOption>(initial.country);
  const [nationalNumber, setNationalNumber] = useState<string>(initial.nationalNumber);
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync external value changes (e.g., reset or loaded profile)
  useEffect(() => {
    const parsed = parsePhoneInput(value, selectedCountry.iso);
    const currentCombined = formatE164Phone(selectedCountry.dialCode, nationalNumber);
    const nextCombined = formatE164Phone(parsed.country.dialCode, parsed.nationalNumber);
    if (value !== currentCombined && (nextCombined !== currentCombined || !value)) {
      setSelectedCountry(parsed.country);
      setNationalNumber(parsed.nationalNumber);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearchQuery('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open]);

  const filteredCountries = useMemo(() => filterCountries(searchQuery), [searchQuery]);

  const handleSelectCountry = (country: CountryDialCodeOption) => {
    setSelectedCountry(country);
    onCountryChange?.(country.iso);
    setOpen(false);
    setSearchQuery('');
    onChange(formatE164Phone(country.dialCode, nationalNumber));
  };

  const handleNumberChange = (raw: string) => {
    // Auto-detect country if user pastes a full "+..." international phone number
    if (raw.trim().startsWith('+')) {
      const parsed = parsePhoneInput(raw, selectedCountry.iso);
      setSelectedCountry(parsed.country);
      onCountryChange?.(parsed.country.iso);
      const cleaned = parsed.nationalNumber.replace(/[^\d\s()-]/g, '');
      setNationalNumber(cleaned);
      onChange(formatE164Phone(parsed.country.dialCode, cleaned));
      return;
    }
    const cleaned = raw.replace(/[^\d\s()-]/g, '');
    setNationalNumber(cleaned);
    onChange(formatE164Phone(selectedCountry.dialCode, cleaned));
  };

  return (
    <div ref={containerRef} className="relative flex items-stretch gap-2.5 flex-1 min-w-0">
      {/* Separate Country Flag & Dial Code Selector Bar */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Select country code (${selectedCountry.name} ${selectedCountry.dialCode})`}
        title={`${selectedCountry.name} (${selectedCountry.dialCode})`}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--primary)]/70 hover:bg-[var(--surface)] text-[var(--text)] text-xs font-semibold transition-colors shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
      >
        <CountryFlag iso={selectedCountry.iso} title={selectedCountry.name} />
        <span className="font-mono tabular-nums text-xs">{selectedCountry.dialCode}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--muted)] transition-transform duration-150 shrink-0 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Separate Phone Number Input Box */}
      <input
        id={id}
        name={name}
        type="tel"
        inputMode="tel"
        required={required}
        disabled={disabled}
        value={nationalNumber}
        onChange={(e) => handleNumberChange(e.target.value)}
        placeholder={placeholder || selectedCountry.placeholder}
        className={
          inputClassName ||
          'flex-1 min-w-0 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm font-mono tabular-nums'
        }
      />

      {/* Searchable Country Dropdown */}
      {open && (
        <div
          role="listbox"
          aria-label="Select country"
          className={`absolute left-0 w-72 max-w-[90vw] z-50 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] shadow-lg overflow-hidden ${
            dropdownDirection === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          <div className="p-2 border-b border-[var(--border)] bg-[var(--surface-subtle)]">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 pointer-events-none" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search country or code..."
                className="w-full pl-8 pr-3 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--text)] outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto py-1">
            {filteredCountries.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--muted)]">
                No matching countries found.
              </div>
            ) : (
              filteredCountries.map((country) => {
                const isSelected = country.iso === selectedCountry.iso;
                return (
                  <button
                    key={country.iso}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectCountry(country)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[var(--primary)]/10 text-[var(--text)] font-semibold'
                        : 'text-[var(--text)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <CountryFlag iso={country.iso} title={country.name} />
                    <span className="flex-1 truncate">{country.name}</span>
                    <span className="font-mono tabular-nums text-[var(--muted)] shrink-0">
                      {country.dialCode}
                    </span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
