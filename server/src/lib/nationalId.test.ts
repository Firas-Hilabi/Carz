import { describe, expect, it } from 'vitest';
import {
  computeCheckDigit,
  isValidNationalId,
  nationalIdKind,
  scenarioCodeFromNationalId,
  withCheckDigit,
} from '@carz/shared';

describe('Saudi National ID validation', () => {
  it('accepts an ID whose checksum it generated', () => {
    const id = withCheckDigit('102340001');
    expect(id).toHaveLength(10);
    expect(isValidNationalId(id)).toBe(true);
  });

  it('rejects an ID with a single wrong check digit', () => {
    const valid = withCheckDigit('102340001');
    const wrongCheckDigit = (Number(valid[9]) + 1) % 10;
    const invalid = valid.slice(0, 9) + wrongCheckDigit;

    expect(isValidNationalId(invalid)).toBe(false);
  });

  it('catches a transposition typo, which is the point of a checksum', () => {
    const valid = withCheckDigit('102340015');
    const transposed = valid.slice(0, 3) + valid[4] + valid[3] + valid.slice(5);

    expect(transposed).not.toBe(valid);
    expect(isValidNationalId(transposed)).toBe(false);
  });

  it.each([
    ['', 'empty'],
    ['123456789', 'too short'],
    ['12345678901', 'too long'],
    ['30234000123', 'invalid leading digit'],
    ['abcdefghij', 'not numeric'],
    ['3023400015', 'leading digit is neither 1 nor 2'],
  ])('rejects %s (%s)', (value) => {
    expect(isValidNationalId(value)).toBe(false);
  });

  it('distinguishes a citizen ID from an Iqama by its leading digit', () => {
    expect(nationalIdKind(withCheckDigit('102340001'))).toBe('citizen');
    expect(nationalIdKind(withCheckDigit('202340001'))).toBe('resident');
  });

  it('returns null for the kind of an invalid ID rather than guessing', () => {
    expect(nationalIdKind('1111111111')).toBeNull();
  });

  it('computes check digits deterministically', () => {
    expect(computeCheckDigit('102340001')).toBe(computeCheckDigit('102340001'));
    expect(() => computeCheckDigit('123')).toThrow();
  });

  it('reads the scenario code from digits 6-9, not the checksum', () => {
    const id = withCheckDigit('102340007');
    expect(scenarioCodeFromNationalId(id)).toBe('0007');
  });
});
