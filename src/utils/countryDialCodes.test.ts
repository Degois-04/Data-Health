import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCountries,
  formatE164Phone,
  getCountryByIso,
  parsePhoneInput,
} from './countryDialCodes';

test('parsePhoneInput splits international numbers using longest dial code match', () => {
  const cm = parsePhoneInput('+237 690 12 34 56', 'US');
  assert.equal(cm.country.iso, 'CM');
  assert.equal(cm.nationalNumber, '690 12 34 56');

  const fr = parsePhoneInput('+33 6 12 34 56 78', 'CM');
  assert.equal(fr.country.iso, 'FR');
  assert.equal(fr.nationalNumber, '6 12 34 56 78');

  const ca = parsePhoneInput('+1 416 555 0198', 'CA');
  assert.equal(ca.country.iso, 'CA');
  assert.equal(ca.nationalNumber, '416 555 0198');
});

test('parsePhoneInput keeps fallback country for local numbers or empty strings', () => {
  const empty = parsePhoneInput('', 'GB');
  assert.equal(empty.country.iso, 'GB');
  assert.equal(empty.nationalNumber, '');

  const local = parsePhoneInput('690123456', 'CM');
  assert.equal(local.country.iso, 'CM');
  assert.equal(local.nationalNumber, '690123456');
});

test('formatE164Phone builds normalized E.164 phone numbers', () => {
  assert.equal(formatE164Phone('+237', '6 90 12 34 56'), '+237690123456');
  assert.equal(formatE164Phone('+1', '(555) 019-2834'), '+15550192834');
  assert.equal(formatE164Phone('+33', ''), '');
});

test('filterCountries searches by name, ISO code, or dial code', () => {
  assert.ok(filterCountries('cameroon').some((c) => c.iso === 'CM'));
  assert.ok(filterCountries('237').some((c) => c.iso === 'CM'));
  assert.ok(filterCountries('+44').some((c) => c.iso === 'GB'));
  assert.ok(filterCountries('ng').some((c) => c.iso === 'NG'));
  assert.equal(filterCountries('zzzz-no-country').length, 0);
  assert.equal(getCountryByIso('FR').dialCode, '+33');
});
