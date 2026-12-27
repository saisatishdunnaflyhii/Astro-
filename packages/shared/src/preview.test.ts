import { describe, expect, it } from 'vitest';
import { toPreviewUrl } from './preview';

describe('toPreviewUrl', () => {
  it.each([
    ['3000', 'http://localhost:3000/'],
    [':5173', 'http://localhost:5173/'],
    ['localhost:8080/app', 'http://localhost:8080/app'],
    ['http://127.0.0.1:4000', 'http://127.0.0.1:4000/'],
    ['  http://localhost:3000/x?y=1 ', 'http://localhost:3000/x?y=1'],
  ])('accepts %s', (input, expected) => expect(toPreviewUrl(input)).toBe(expected));

  it.each([
    'https://example.com',
    'http://192.168.1.5:3000',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'http://localhost.evil.com:3000',
    'http://user@evil.com@localhost:3000',
    '',
    '99999',
  ])('refuses %s', (input) => expect(toPreviewUrl(input)).toBeNull());
});
