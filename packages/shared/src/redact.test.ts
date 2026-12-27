import { describe, expect, it } from 'vitest';
import { redactDeep, redactSecrets } from './redact';

describe('redactSecrets', () => {
  it.each([
    ['key sk-ant-api03-abcdefghijklmnopqrstuvwx', 'sk-ant'],
    ['token ghp_abcdefghijklmnopqrstuvwxyz0123456789', 'ghp_'],
    ['AKIAIOSFODNN7EXAMPLE in env', 'AKIA'],
    ['Authorization: Bearer abc.def.ghijklmnop', 'abc.def'],
    ['API_KEY=supersecretvalue123', 'supersecretvalue123'],
    ['password: "hunter2hunter2"', 'hunter2'],
    ['-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\n-----END RSA PRIVATE KEY-----', 'MIIEabc'],
  ])('hides %s', (text, secret) => {
    const out = redactSecrets(text);
    expect(out).not.toContain(secret);
    expect(out).toContain('[redacted]');
  });
  it('leaves ordinary text alone', () => {
    const text = 'Build the login page with a password field';
    expect(redactSecrets(text)).toBe(text);
  });
});

describe('redactDeep', () => {
  it('redacts strings anywhere in nested data without changing the input', () => {
    const input = { a: ['x', { b: 'API_KEY=supersecretvalue123' }], n: 3 };
    const out = redactDeep(input);
    expect(JSON.stringify(out)).not.toContain('supersecretvalue123');
    expect(out.n).toBe(3);
    expect(input.a[1]).toEqual({ b: 'API_KEY=supersecretvalue123' });
  });
});
