import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  getThemeColor,
  resolveThemeMode,
} from './theme';

test('resolveThemeMode defaults to light when unset or unknown', () => {
  assert.equal(resolveThemeMode(null), 'light');
  assert.equal(resolveThemeMode(undefined), 'light');
  assert.equal(resolveThemeMode(''), 'light');
  assert.equal(resolveThemeMode('system'), 'light');
  assert.equal(resolveThemeMode('light'), 'light');
});

test('resolveThemeMode returns dark only when explicitly dark', () => {
  assert.equal(resolveThemeMode('dark'), 'dark');
});

test('getThemeColor maps light and dark modes to matching surface backgrounds', () => {
  assert.equal(getThemeColor('light'), LIGHT_THEME_COLOR);
  assert.equal(getThemeColor('dark'), DARK_THEME_COLOR);
});
