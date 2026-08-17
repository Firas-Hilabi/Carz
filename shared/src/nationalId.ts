export type NationalIdKind = 'citizen' | 'resident';

const ID_PATTERN = /^[12]\d{9}$/;

export function computeCheckDigit(firstNineDigits: string): number {
  if (!/^\d{9}$/.test(firstNineDigits)) {
    throw new Error('computeCheckDigit expects exactly 9 digits');
  }

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const digit = Number(firstNineDigits[i]);
    if (i % 2 === 0) {
      const doubled = digit * 2;
      sum += doubled > 9 ? doubled - 9 : doubled;
    } else {
      sum += digit;
    }
  }

  return (10 - (sum % 10)) % 10;
}

export function withCheckDigit(firstNineDigits: string): string {
  return firstNineDigits + String(computeCheckDigit(firstNineDigits));
}

export function isValidNationalId(value: string): boolean {
  const trimmed = value.trim();
  if (!ID_PATTERN.test(trimmed)) return false;
  return computeCheckDigit(trimmed.slice(0, 9)) === Number(trimmed[9]);
}

export function nationalIdKind(value: string): NationalIdKind | null {
  if (!isValidNationalId(value)) return null;
  return value[0] === '1' ? 'citizen' : 'resident';
}

export function nationalIdLast4(value: string): string {
  return value.trim().slice(-4);
}

export function scenarioCodeFromNationalId(value: string): string {
  return value.trim().slice(5, 9);
}
