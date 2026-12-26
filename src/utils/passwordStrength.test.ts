import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePasswordStrength } from './passwordStrength';

test('returns none for empty password', () => {
  const res = evaluatePasswordStrength('');
  assert.equal(res.level, 'none');
  assert.equal(res.score, 0);
  assert.equal(res.percent, 0);
  assert.equal(res.label, '');
});

test('returns Very Weak for short or single-repeated-character passwords', () => {
  assert.equal(evaluatePasswordStrength('abc').level, 'very_weak');
  assert.equal(evaluatePasswordStrength('abc').label, 'Very Weak');
  assert.equal(evaluatePasswordStrength('abc').percent, 20);

  assert.equal(evaluatePasswordStrength('aaaaaaaa').level, 'very_weak');
  assert.equal(evaluatePasswordStrength('11111111').score, 1);
});

test('returns Weak for 6-7 char passwords or 8+ chars with single character class', () => {
  const shortMixed = evaluatePasswordStrength('Abc12!');
  assert.equal(shortMixed.level, 'weak');
  assert.equal(shortMixed.label, 'Weak');
  assert.equal(shortMixed.percent, 40);

  const longSingle = evaluatePasswordStrength('abcdefgh');
  assert.equal(longSingle.level, 'weak');
  assert.equal(longSingle.score, 2);
});

test('returns Medium for 8+ char passwords with 2 character classes', () => {
  const twoClasses = evaluatePasswordStrength('Abcdefgh');
  assert.equal(twoClasses.level, 'medium');
  assert.equal(twoClasses.label, 'Medium');
  assert.equal(twoClasses.percent, 60);

  const lettersAndNums = evaluatePasswordStrength('abcdef12');
  assert.equal(lettersAndNums.level, 'medium');
});

test('returns Good for 8-11 char passwords with 3 character classes', () => {
  const threeClasses = evaluatePasswordStrength('Abcdef12');
  assert.equal(threeClasses.level, 'good');
  assert.equal(threeClasses.label, 'Good');
  assert.equal(threeClasses.percent, 80);
  assert.equal(threeClasses.checks.minLength, true);
  assert.equal(threeClasses.checks.hasLowerAndUpper, true);
  assert.equal(threeClasses.checks.hasNumber, true);
  assert.equal(threeClasses.checks.hasSymbol, false);
});

test('returns Excellent for 8+ chars with all 4 character classes or 12+ chars with 3+ classes', () => {
  const allFour = evaluatePasswordStrength('Abcdef12!');
  assert.equal(allFour.level, 'excellent');
  assert.equal(allFour.label, 'Excellent');
  assert.equal(allFour.percent, 100);
  assert.equal(allFour.checks.hasSymbol, true);

  const longThree = evaluatePasswordStrength('MySecurePass99');
  assert.equal(longThree.level, 'excellent');
  assert.equal(longThree.score, 5);
});
