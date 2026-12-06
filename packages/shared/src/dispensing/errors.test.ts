import { describe, expect, it } from 'vitest';
import { classifyError } from './errors.js';

describe('dispensing validation messages', () => {
  it.each([
    'Paid amount 40.00 is less than the amount due 150.00.',
    'Counselling status must be recorded before supply.',
  ])('shows the exact refusal text for %s', (message) => {
    const body = { error: `['${message}']` };
    const result = classifyError(400, body);

    expect(result.message).toBe(message);
    expect(result.code).toBe('VALIDATION_ERROR');
    expect(result.retryable).toBe(false);
    expect(result.detail).toBe(body);
  });

  it('preserves apostrophes, quotes and literal brackets inside multiple messages', () => {
    const error = `["Check the patient's name.", 'Enter \\'SELF\\' or an approved relationship [1].']`;

    expect(classifyError(400, { error }).message)
      .toBe("Check the patient's name. Enter 'SELF' or an approved relationship [1].");
  });

  it.each([
    '[Register DHA02] Signature required.',
    "[ 'Retain the original text' without a valid list delimiter ]",
    'The terminal reported "not ready".',
  ])('preserves ordinary or malformed text %s', (error) => {
    expect(classifyError(400, { error }).message).toBe(error);
  });

  it('preserves the outcome classification and message for uncertain failures', () => {
    const error = "['Service unavailable.']";
    const result = classifyError(503, { error });

    expect(result.message).toBe(error);
    expect(result.code).toBe('SERVICE_UNAVAILABLE');
    expect(result.retryable).toBe(true);
  });
});
