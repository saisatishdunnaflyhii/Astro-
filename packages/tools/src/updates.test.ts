import { describe, expect, it } from 'vitest';
import { checkForUpdate, isNewer } from './updates';

const manifest = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe('isNewer', () => {
  it.each([
    ['1.0.1', '1.0.0', true],
    ['1.10.0', '1.9.9', true],
    ['2.0.0', '1.99.99', true],
    ['1.0.0', '1.0.0', false],
    ['0.9.0', '1.0.0', false],
    ['1.0.0', '1.0.0-beta.1', true],
    ['1.0.0-beta.2', '1.0.0', false],
  ])('%s vs %s', (a, b, expected) => expect(isNewer(a, b)).toBe(expected));
});

describe('checkForUpdate', () => {
  const url = 'https://updates.example.com/latest.json';
  it('reports a newer version', async () => {
    const r = await checkForUpdate(
      '1.0.0',
      url,
      manifest({ version: '1.1.0', url: 'https://x/y', notes: 'n' }),
    );
    expect(r).toEqual({ available: true, version: '1.1.0', url: 'https://x/y', notes: 'n' });
  });
  it('reports up to date', async () => {
    expect(await checkForUpdate('1.1.0', url, manifest({ version: '1.1.0' }))).toEqual({
      available: false,
    });
  });
  it('refuses a non-https feed', async () => {
    await expect(checkForUpdate('1.0.0', 'http://x/latest.json', manifest({}))).rejects.toThrow(
      /https/i,
    );
  });
  it('refuses a download link that is not https', async () => {
    await expect(
      checkForUpdate('1.0.0', url, manifest({ version: '2.0.0', url: 'http://evil/x.exe' })),
    ).rejects.toThrow(/https/i);
  });
  it('rejects a malformed manifest and server errors', async () => {
    await expect(checkForUpdate('1.0.0', url, manifest({ nope: 1 }))).rejects.toThrow(/manifest/i);
    await expect(checkForUpdate('1.0.0', url, manifest({}, 500))).rejects.toThrow(/500/);
  });
});
