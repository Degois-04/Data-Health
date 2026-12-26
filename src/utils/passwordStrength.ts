export type PasswordStrengthLevel =
  | 'none'
  | 'very_weak'
  | 'weak'
  | 'medium'
  | 'good'
  | 'excellent';

export interface PasswordChecks {
  minLength: boolean;
  hasLowerAndUpper: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
}

export interface PasswordStrengthResult {
  level: PasswordStrengthLevel;
  score: 0 | 1 | 2 | 3 | 4 | 5;
  label: '' | 'Very Weak' | 'Weak' | 'Medium' | 'Good' | 'Excellent';
  percent: number;
  checks: PasswordChecks;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  const checks: PasswordChecks = {
    minLength: password.length >= 8,
    hasLowerAndUpper: hasLower && hasUpper,
    hasNumber,
    hasSymbol,
  };

  if (password.length === 0) {
    return {
      level: 'none',
      score: 0,
      label: '',
      percent: 0,
      checks,
    };
  }

  const allSameChar = /^(.)\1+$/.test(password);
  const varietyCount = [hasLower, hasUpper, hasNumber, hasSymbol].filter(Boolean).length;

  if (password.length < 6 || allSameChar) {
    return {
      level: 'very_weak',
      score: 1,
      label: 'Very Weak',
      percent: 20,
      checks,
    };
  }

  if (password.length < 8 || varietyCount <= 1) {
    return {
      level: 'weak',
      score: 2,
      label: 'Weak',
      percent: 40,
      checks,
    };
  }

  if (varietyCount === 2) {
    return {
      level: 'medium',
      score: 3,
      label: 'Medium',
      percent: 60,
      checks,
    };
  }

  if (varietyCount === 3 && password.length < 12) {
    return {
      level: 'good',
      score: 4,
      label: 'Good',
      percent: 80,
      checks,
    };
  }

  return {
    level: 'excellent',
    score: 5,
    label: 'Excellent',
    percent: 100,
    checks,
  };
}
