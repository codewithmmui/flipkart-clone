import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthGuard, CsrfMiddleware, int, isInternalAddress, list } from './core';

const SECRET = 'a'.repeat(48);
process.env.JWT_ACCESS_SECRET = SECRET;
const jwt = new JwtService();

function ctx(req: Record<string, unknown>, meta: Record<string, unknown> = {}) {
  const handler = () => undefined;
  for (const [k, v] of Object.entries(meta)) Reflect.defineMetadata(k, v, handler);
  return { switchToHttp: () => ({ getRequest: () => req }), getHandler: () => handler, getClass: () => class {} } as unknown as ExecutionContext;
}
const token = (role: string, secret = SECRET) => jwt.signAsync({ sub: 'u1', role, name: 'T' }, { secret, expiresIn: '5m' });

describe('AuthGuard (RBAC)', () => {
  const guard = new AuthGuard(jwt, new Reflector());

  it('rejects anonymous access to protected routes', async () => {
    await expect(guard.canActivate(ctx({ headers: {}, cookies: {} }))).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('allows anonymous access to @Public routes', async () => {
    await expect(guard.canActivate(ctx({ headers: {}, cookies: {} }, { public: true }))).resolves.toBe(true);
  });
  it('attaches the user from the access cookie', async () => {
    const req: Record<string, unknown> = { headers: {}, cookies: { kz_at: await token('CUSTOMER') } };
    await expect(guard.canActivate(ctx(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({ id: 'u1', role: 'CUSTOMER' });
  });
  it('forbids a customer on an admin route', async () => {
    const req = { headers: {}, cookies: { kz_at: await token('CUSTOMER') } };
    await expect(guard.canActivate(ctx(req, { roles: ['ADMIN'] }))).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('allows an admin on an admin route', async () => {
    const req = { headers: {}, cookies: { kz_at: await token('ADMIN') } };
    await expect(guard.canActivate(ctx(req, { roles: ['ADMIN'] }))).resolves.toBe(true);
  });
  it('rejects tokens signed with another secret', async () => {
    const req = { headers: {}, cookies: { kz_at: await token('ADMIN', 'b'.repeat(48)) } };
    await expect(guard.canActivate(ctx(req, { roles: ['ADMIN'] }))).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('ignores a bad token on optional-auth routes', async () => {
    const req: Record<string, unknown> = { headers: {}, cookies: { kz_at: 'garbage' } };
    await expect(guard.canActivate(ctx(req, { optionalAuth: true }))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });
});

describe('CsrfMiddleware', () => {
  const mw = new CsrfMiddleware();
  const run = (method: string, url: string, headers: Record<string, string> = {}) => {
    const next = jest.fn();
    mw.use({ method, originalUrl: url, headers } as never, {} as never, next);
    return next;
  };
  it('lets safe methods through', () => expect(run('GET', '/api/products')).toHaveBeenCalled());
  it('blocks state-changing requests without the header', () => expect(() => run('POST', '/api/cart/items')).toThrow(ForbiddenException));
  it('accepts state-changing requests with the header', () => expect(run('POST', '/api/cart/items', { 'x-requested-with': 'kartzy' })).toHaveBeenCalled());
  it('exempts signed payment webhooks', () => expect(run('POST', '/api/payments/webhook/sandbox')).toHaveBeenCalled());
});

describe('query helpers', () => {
  it('int() clamps and defaults', () => {
    expect(int('5', 1)).toBe(5);
    expect(int('999', 1, 1, 48)).toBe(48);
    expect(int('-3', 1)).toBe(1);
    expect(int('abc', 7)).toBe(7);
    expect(int(undefined, 2)).toBe(2);
  });
  it('list() splits, trims and caps', () => {
    expect(list('a, b,,c')).toEqual(['a', 'b', 'c']);
    expect(list(['x', ' y '])).toEqual(['x', 'y']);
    expect(list('')).toEqual([]);
    expect(list(Array.from({ length: 50 }, (_, i) => `v${i}`)).length).toBe(30);
  });
});

describe('isInternalAddress', () => {
  it.each([['127.0.0.1', true], ['::1', true], ['::ffff:10.0.3.4', true], ['172.20.0.5', true], ['192.168.1.9', true], ['fd12:3456::1', true],
    ['8.8.8.8', false], ['172.32.0.1', false], ['::ffff:49.36.1.1', false], [undefined, false]])('%s → %s', (a, want) => {
    expect(isInternalAddress(a)).toBe(want);
  });
});
