import {
  CanActivate, ExecutionContext, ForbiddenException, Global, Injectable, Logger, Module, NestMiddleware, OnModuleDestroy,
  OnModuleInit, SetMetadata, UnauthorizedException, createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import { PrismaClient } from '@kartzy/database';
import Redis from 'ioredis';
import type { NextFunction, Request, Response } from 'express';

// ───────────────────────── Prisma ─────────────────────────
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}

// ───────────────────────── Redis cache (degrades gracefully) ─────────────────────────
@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly log = new Logger('Cache');
  readonly client: Redis | null;
  private up = false;
  constructor() {
    const url = process.env.REDIS_URL;
    this.client = url ? new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 1, enableOfflineQueue: false }) : null;
    this.client?.on('ready', () => { this.up = true; this.log.log('Redis connected'); });
    this.client?.on('error', (e) => { if (this.up) this.log.warn(`Redis error: ${e.message}`); this.up = false; });
  }
  get healthy() { return this.up; }
  async get<T>(key: string): Promise<T | null> {
    if (!this.up || !this.client) return null;
    try { const v = await this.client.get(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
  }
  async set(key: string, value: unknown, ttlSeconds: number) {
    if (!this.up || !this.client) return;
    try { await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds); } catch { /* cache is best effort */ }
  }
  async del(...keys: string[]) {
    if (!this.up || !this.client || !keys.length) return;
    try { await this.client.del(...keys); } catch { /* ignore */ }
  }
  async delPattern(pattern: string) {
    if (!this.up || !this.client) return;
    try {
      const stream = this.client.scanStream({ match: pattern, count: 200 });
      for await (const keys of stream) if ((keys as string[]).length) await this.client.del(...(keys as string[]));
    } catch { /* ignore */ }
  }
  async wrap<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
    const hit = await this.get<T>(key);
    if (hit !== null) return hit;
    const v = await fn();
    await this.set(key, v, ttl);
    return v;
  }
  async onModuleDestroy() { this.client?.disconnect(); }
}

// ───────────────────────── Audit log ─────────────────────────
@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}
  log(actorId: string | undefined, action: string, entity: string, entityId?: string | number | null, meta?: object, ip?: string) {
    return this.prisma.auditLog.create({ data: { actorId, action, entity, entityId: entityId != null ? String(entityId) : null, meta: meta as object, ip } }).catch(() => undefined);
  }
}

// ───────────────────────── Auth primitives ─────────────────────────
export interface AuthUser { id: string; role: 'CUSTOMER' | 'SELLER' | 'ADMIN'; sellerId?: string | null; name: string }
export const ACCESS_COOKIE = 'kz_at';
export const REFRESH_COOKIE = 'kz_rt';
export const GUEST_COOKIE = 'kz_guest';

export const Public = () => SetMetadata('public', true);
export const OptionalAuth = () => SetMetadata('optionalAuth', true);
export const Roles = (...roles: AuthUser['role'][]) => SetMetadata('roles', roles);
export const CurrentUser = createParamDecorator((_d: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user as AuthUser | undefined);

/**
 * Global guard: every route needs a valid access token unless marked @Public()
 * (anonymous) or @OptionalAuth() (user attached when present). @Roles() restricts by role.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const flags = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>('public', flags);
    const optional = this.reflector.getAllAndOverride<boolean>('optionalAuth', flags);
    const roles = this.reflector.getAllAndOverride<AuthUser['role'][]>('roles', flags);
    const header = req.headers.authorization;
    const token = (req.cookies?.[ACCESS_COOKIE] as string | undefined) || (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (token) {
      try {
        const p = await this.jwt.verifyAsync<{ sub: string; role: AuthUser['role']; sid?: string; name: string }>(token, { secret: process.env.JWT_ACCESS_SECRET });
        req.user = { id: p.sub, role: p.role, sellerId: p.sid ?? null, name: p.name };
      } catch {
        if (!isPublic && !optional) throw new UnauthorizedException('Session expired');
      }
    }
    if (isPublic || optional) return true;
    if (!req.user) throw new UnauthorizedException('Login required');
    if (roles?.length && !roles.includes(req.user.role)) throw new ForbiddenException('You do not have access to this resource');
    return true;
  }
}

/**
 * CSRF defence for cookie-authenticated requests: state-changing requests must carry the
 * custom header X-Requested-With, which browsers only send cross-origin after a CORS
 * preflight that our CORS policy rejects for unknown origins. Webhooks are exempt (signed).
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const exempt = req.originalUrl.includes('/payments/webhook') || req.originalUrl.includes('/auth/google');
    if (!safe && !exempt && req.headers['x-requested-with'] !== 'kartzy') {
      throw new ForbiddenException('Missing X-Requested-With header');
    }
    next();
  }
}

@Global()
@Module({ providers: [PrismaService, CacheService, AuditService], exports: [PrismaService, CacheService, AuditService] })
export class CoreModule {}

// ───────────────────────── helpers ─────────────────────────
export function clientIp(req: Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || '';
}
export function int(v: unknown, def: number, min = 1, max = 100): number {
  const n = Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}
export function list(v: unknown): string[] {
  if (v == null || v === '') return [];
  return (Array.isArray(v) ? v : String(v).split(',')).map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
}

/** True for loopback / RFC 1918 / unique-local addresses (i.e. traffic from inside the deployment). */
export function isInternalAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const a = addr.replace(/^::ffff:/, '');
  return a === '::1' || a.startsWith('127.') || a.startsWith('10.') || a.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(a) || /^f[cd][0-9a-f]{2}:/i.test(a);
}

/** Per-minute limit for credential/OTP endpoints. Overridable for automated test environments only. */
export const authLimit = (def: number) => Number(process.env.AUTH_RATE_LIMIT_PER_MIN) || def;

/**
 * Rate limiting keyed on the client IP (from X-Forwarded-For via `trust proxy`). Read-only
 * requests that come straight from inside the deployment with no forwarding header — the
 * storefront's server-side rendering — are not counted, otherwise every visitor's page render
 * would share the web server's single bucket. Anything arriving through NGINX/ALB carries
 * X-Forwarded-For and is always limited.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async shouldSkip(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    if (req.headers['x-forwarded-for']) return false;
    return isInternalAddress(req.socket?.remoteAddress);
  }
}
