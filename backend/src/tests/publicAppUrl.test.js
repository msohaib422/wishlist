const { resolvePublicAppUrl } = require('../utils/publicAppUrl');

const requestWith = (host, proto = 'https') => ({
  protocol: proto,
  get: (name) => (name === 'host' ? host : name === 'x-forwarded-proto' ? proto : undefined),
});

describe('Agreement QR public origin resolution', () => {
  it('prefers an explicitly configured public origin', () => {
    expect(
      resolvePublicAppUrl({
        config: { isProd: true, publicAppUrl: 'https://wishlist.example.com' },
        req: requestWith('internal-host'),
      })
    ).toBe('https://wishlist.example.com');
  });

  it('falls back to the real request origin when no origin is configured', () => {
    expect(
      resolvePublicAppUrl({
        config: { isProd: true, publicAppUrl: '' },
        req: requestWith('wishlist.vercel.app'),
      })
    ).toBe('https://wishlist.vercel.app');
  });

  it('never emits a localhost QR origin in production', () => {
    expect(() =>
      resolvePublicAppUrl({ config: { isProd: true, publicAppUrl: '' }, req: requestWith('localhost:5000', 'http') })
    ).toThrow(/localhost/);
  });

  it('uses the local app URL in development', () => {
    expect(
      resolvePublicAppUrl({
        config: { isProd: false, publicAppUrl: 'http://localhost:5173' },
        req: requestWith('localhost:5000'),
      })
    ).toBe('http://localhost:5173');
  });
});
