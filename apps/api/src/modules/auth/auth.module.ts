import { BadRequestException, Body, Controller, Delete, Get, Injectable, Logger, Module, NotFoundException, Param, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { ACCESS_COOKIE, AuditService, AuthUser, CurrentUser, GUEST_COOKIE, OptionalAuth, PrismaService, Public, REFRESH_COOKIE, authLimit, clientIp } from '../../common/core';
import { CartModule, CartService } from '../cart/cart.module';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), 12);

class RegisterDto {
  @IsString() @Length(2, 60) name: string;
  @IsEmail() @MaxLength(120) email: string;
  @IsOptional() @Matches(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit Indian mobile number' }) phone?: string;
  @Matches(PASSWORD_RULE, { message: 'Password must be 8+ characters with a letter and a number' }) password: string;
}
class LoginDto {
  @IsString() @MaxLength(120) identifier: string;
  @IsString() @MinLength(1) @MaxLength(72) password: string;
}
class OtpRequestDto { @IsString() @MaxLength(120) identifier: string }
class OtpVerifyDto {
  @IsString() @MaxLength(120) identifier: string;
  @Matches(/^\d{6}$/) code: string;
  @IsOptional() @IsString() @Length(2, 60) name?: string;
}
class ForgotDto { @IsEmail() email: string }
class ResetDto { @IsString() @Length(20, 200) token: string; @Matches(PASSWORD_RULE, { message: 'Password must be 8+ characters with a letter and a number' }) password: string }
class TokenDto { @IsString() @Length(20, 200) token: string }

function normaliseIdentifier(raw: string): { email?: string; phone?: string } {
  const v = raw.trim().toLowerCase();
  if (v.includes('@')) return { email: v };
  const digits = v.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(digits)) return { phone: digits };
  throw new BadRequestException('Enter a valid email ID or 10-digit mobile number');
}

@Injectable()
export class AuthService {
  private log = new Logger('Auth');
  constructor(private prisma: PrismaService, private jwt: JwtService, private cart: CartService, private audit: AuditService) {}

  private cookieBase() {
    return { httpOnly: true, sameSite: 'lax' as const, secure: process.env.COOKIE_SECURE === 'true', path: '/' };
  }

  async issue(res: Response, req: Request, userId: string, familyId?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { role: true, seller: true } });
    if (!user.isActive || user.deletedAt) throw new UnauthorizedException('This account is disabled');
    const access = await this.jwt.signAsync(
      { sub: user.id, role: user.role.name, sid: user.seller?.id, name: user.name },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: (process.env.JWT_ACCESS_TTL || '15m') as never },
    );
    const refresh = randomBytes(48).toString('base64url');
    const days = Number(process.env.JWT_REFRESH_TTL_DAYS || 30);
    const session = await this.prisma.session.create({ data: {
      userId: user.id, refreshTokenHash: sha(refresh), familyId: familyId ?? randomUUID(), userAgent: req.headers['user-agent']?.slice(0, 200), ip: clientIp(req),
      expiresAt: new Date(Date.now() + days * 86_400_000),
    } });
    res.cookie(ACCESS_COOKIE, access, { ...this.cookieBase(), maxAge: 15 * 60_000 });
    res.cookie(REFRESH_COOKIE, refresh, { ...this.cookieBase(), path: '/api/auth', maxAge: days * 86_400_000 });
    // merge guest cart into the user's cart
    const guest = req.cookies?.[GUEST_COOKIE];
    if (guest) { await this.cart.mergeGuest(user.id, guest); res.clearCookie(GUEST_COOKIE, { path: '/' }); }
    return { session, user: this.publicUser(user) };
  }

  publicUser(u: { id: string; name: string; email: string | null; phone: string | null; emailVerifiedAt: Date | null; rewardPoints: number; role: { name: string }; seller?: { id: string; status: string; displayName: string } | null; gender?: string | null; preferences?: unknown }) {
    return { id: u.id, name: u.name, email: u.email, phone: u.phone, gender: u.gender ?? null, emailVerified: !!u.emailVerifiedAt, rewardPoints: u.rewardPoints, role: u.role.name,
      seller: u.seller ? { id: u.seller.id, status: u.seller.status, displayName: u.seller.displayName } : null, preferences: u.preferences ?? {} };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    const exists = await this.prisma.user.findFirst({ where: { OR: [{ email }, ...(dto.phone ? [{ phone: dto.phone }] : [])] } });
    if (exists) throw new BadRequestException('An account with this email or mobile number already exists');
    const role = await this.prisma.role.findUniqueOrThrow({ where: { name: 'CUSTOMER' } });
    const user = await this.prisma.user.create({ data: { name: dto.name.trim(), email, phone: dto.phone, passwordHash: await bcrypt.hash(dto.password, 12), roleId: role.id, wishlist: { create: {} },
      notifications: { create: { type: 'PROMO', title: 'Welcome to Kartzy (demo)!', body: 'Use code WELCOME100 for ₹100 off your first order above ₹499.', href: '/search' } } } });
    await this.createToken(user.id, email, 'EMAIL_VERIFY', 24 * 60);
    return user;
  }

  async verifyPassword(identifier: string, password: string) {
    const where = normaliseIdentifier(identifier);
    const user = await this.prisma.user.findFirst({ where: { ...where, deletedAt: null } });
    // constant-ish time: always run bcrypt
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !user.passwordHash || !ok) throw new UnauthorizedException('Invalid credentials');
    return user;
  }

  async createToken(userId: string | null, target: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET' | 'LOGIN_OTP', ttlMinutes: number, code?: string) {
    const token = code ?? randomBytes(32).toString('base64url');
    await this.prisma.verificationToken.updateMany({ where: { target, type, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.verificationToken.create({ data: { userId, target, type, tokenHash: sha(token), expiresAt: new Date(Date.now() + ttlMinutes * 60_000) } });
    // Demo delivery channel: email/SMS are not sent; the value is logged for local development only.
    if (process.env.NODE_ENV !== 'production') this.log.log(`[demo ${type}] for ${target}: ${type === 'LOGIN_OTP' ? token : '<link token issued>'}`);
    return token;
  }

  async consumeToken(target: string | null, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET' | 'LOGIN_OTP', token: string) {
    const rec = await this.prisma.verificationToken.findFirst({ where: { ...(target ? { target } : { tokenHash: sha(token) }), type, consumedAt: null }, orderBy: { createdAt: 'desc' } });
    if (!rec || rec.expiresAt < new Date()) throw new BadRequestException('This code has expired. Request a new one.');
    if (rec.attempts >= 5) throw new BadRequestException('Too many attempts. Request a new code.');
    if (rec.tokenHash !== sha(token)) {
      await this.prisma.verificationToken.update({ where: { id: rec.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException('Incorrect code');
    }
    await this.prisma.verificationToken.update({ where: { id: rec.id }, data: { consumedAt: new Date() } });
    return rec;
  }

  async rotate(req: Request, res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedException('No session');
    const s = await this.prisma.session.findUnique({ where: { refreshTokenHash: sha(token) } });
    if (!s) throw new UnauthorizedException('Invalid session');
    if (s.revokedAt) {
      // refresh-token reuse: someone replayed an old token, revoke the whole family
      await this.prisma.session.updateMany({ where: { familyId: s.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      this.clear(res);
      await this.audit.log(s.userId, 'REFRESH_TOKEN_REUSE', 'Session', s.id, undefined, clientIp(req));
      throw new UnauthorizedException('Session revoked');
    }
    if (s.expiresAt < new Date()) throw new UnauthorizedException('Session expired');
    const claimed = await this.prisma.session.updateMany({ where: { id: s.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count === 0) throw new UnauthorizedException('Session revoked');
    const out = await this.issue(res, req, s.userId, s.familyId);
    await this.prisma.session.update({ where: { id: s.id }, data: { replacedById: out.session.id } });
    return out.user;
  }

  clear(res: Response) {
    res.clearCookie(ACCESS_COOKIE, { path: '/' });
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  }
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private prisma: PrismaService, private audit: AuditService) {}

  @Public() @Throttle({ default: { limit: authLimit(10), ttl: 60_000 } }) @Post('register')
  async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.register(dto);
    const out = await this.auth.issue(res, req, user.id);
    return { user: out.user };
  }

  @Public() @Throttle({ default: { limit: authLimit(10), ttl: 60_000 } }) @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.verifyPassword(dto.identifier, dto.password);
    const out = await this.auth.issue(res, req, user.id);
    await this.audit.log(user.id, 'LOGIN', 'User', user.id, { method: 'password' }, clientIp(req));
    return { user: out.user };
  }

  @Public() @Throttle({ default: { limit: authLimit(5), ttl: 60_000 } }) @Post('otp/request')
  async otpRequest(@Body() dto: OtpRequestDto) {
    const target = normaliseIdentifier(dto.identifier);
    const key = target.email ?? target.phone!;
    const user = await this.prisma.user.findFirst({ where: { ...target, deletedAt: null } });
    const code = String(randomInt(100000, 1000000));
    await this.auth.createToken(user?.id ?? null, key, 'LOGIN_OTP', 5, code);
    return { sent: true, isNewUser: !user, channel: target.email ? 'email' : 'sms', ...(process.env.DEMO_EXPOSE_OTP === 'true' && process.env.NODE_ENV !== 'production' ? { demoOtp: code } : {}) };
  }

  @Public() @Throttle({ default: { limit: authLimit(10), ttl: 60_000 } }) @Post('otp/verify')
  async otpVerify(@Body() dto: OtpVerifyDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const target = normaliseIdentifier(dto.identifier);
    const key = target.email ?? target.phone!;
    await this.auth.consumeToken(key, 'LOGIN_OTP', dto.code);
    let user = await this.prisma.user.findFirst({ where: { ...target, deletedAt: null } });
    if (!user) {
      const role = await this.prisma.role.findUniqueOrThrow({ where: { name: 'CUSTOMER' } });
      user = await this.prisma.user.create({ data: { ...target, name: dto.name?.trim() || 'Kartzy Customer', roleId: role.id, wishlist: { create: {} },
        ...(target.phone ? { phoneVerifiedAt: new Date() } : { emailVerifiedAt: new Date() }) } });
    } else if (target.phone && !user.phoneVerifiedAt) {
      await this.prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: new Date() } });
    }
    const out = await this.auth.issue(res, req, user.id);
    await this.audit.log(user.id, 'LOGIN', 'User', user.id, { method: 'otp' }, clientIp(req));
    return { user: out.user };
  }

  @Public() @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return { user: await this.auth.rotate(req, res) };
  }

  @Public() @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (token) await this.prisma.session.updateMany({ where: { refreshTokenHash: sha(token), revokedAt: null }, data: { revokedAt: new Date() } });
    this.auth.clear(res);
    return { ok: true };
  }

  @OptionalAuth() @Get('me')
  async me(@CurrentUser() u?: AuthUser) {
    if (!u) return { user: null };
    const user = await this.prisma.user.findUnique({ where: { id: u.id }, include: { role: true, seller: true } });
    return { user: user && !user.deletedAt ? this.auth.publicUser(user) : null };
  }

  @Public() @Throttle({ default: { limit: authLimit(5), ttl: 60_000 } }) @Post('password/forgot')
  async forgot(@Body() dto: ForgotDto) {
    const email = dto.email.toLowerCase();
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null } });
    let demoLink: string | undefined;
    if (user) {
      const token = await this.auth.createToken(user.id, email, 'PASSWORD_RESET', 30);
      demoLink = `/reset-password?token=${token}`;
    }
    // Same response whether or not the account exists (no account enumeration).
    return { ok: true, message: 'If an account exists for this email, a reset link has been sent.', ...(process.env.DEMO_EXPOSE_OTP === 'true' && process.env.NODE_ENV !== 'production' && demoLink ? { demoLink } : {}) };
  }

  @Public() @Throttle({ default: { limit: authLimit(10), ttl: 60_000 } }) @Post('password/reset')
  async reset(@Body() dto: ResetDto, @Res({ passthrough: true }) res: Response) {
    const rec = await this.auth.consumeToken(null, 'PASSWORD_RESET', dto.token);
    if (!rec.userId) throw new BadRequestException('Invalid token');
    await this.prisma.user.update({ where: { id: rec.userId }, data: { passwordHash: await bcrypt.hash(dto.password, 12) } });
    await this.prisma.session.updateMany({ where: { userId: rec.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    this.auth.clear(res);
    await this.audit.log(rec.userId, 'PASSWORD_RESET', 'User', rec.userId);
    return { ok: true };
  }

  @Post('email/verify/request')
  async verifyRequest(@CurrentUser() u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!user.email) throw new BadRequestException('Add an email address first');
    if (user.emailVerifiedAt) return { ok: true, alreadyVerified: true };
    const token = await this.auth.createToken(user.id, user.email, 'EMAIL_VERIFY', 24 * 60);
    return { ok: true, ...(process.env.DEMO_EXPOSE_OTP === 'true' && process.env.NODE_ENV !== 'production' ? { demoLink: `/verify-email?token=${token}` } : {}) };
  }

  @Public() @Post('email/verify')
  async verify(@Body() dto: TokenDto) {
    const rec = await this.auth.consumeToken(null, 'EMAIL_VERIFY', dto.token);
    if (rec.userId) await this.prisma.user.update({ where: { id: rec.userId }, data: { emailVerifiedAt: new Date() } });
    return { ok: true };
  }

  @Get('sessions')
  async sessions(@CurrentUser() u: AuthUser) {
    return this.prisma.session.findMany({ where: { userId: u.id, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, userAgent: true, ip: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  }

  @Delete('sessions/:id')
  async revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.prisma.session.updateMany({ where: { id, userId: u.id }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  @Public() @Get('providers')
  providers() { return { google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) }; }

  /** Google OAuth (authorization code flow). Works when GOOGLE_CLIENT_ID/SECRET are configured. */
  @Public() @Get('google')
  google(@Res() res: Response) {
    if (!process.env.GOOGLE_CLIENT_ID) throw new NotFoundException('Google sign-in is not configured');
    const state = randomBytes(16).toString('hex');
    res.cookie('kz_oauth', state, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 600_000, path: '/api/auth' });
    const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: process.env.GOOGLE_CALLBACK_URL!, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
  }

  @Public() @Get('google/callback')
  async googleCallback(@Query('code') code: string, @Query('state') state: string, @Req() req: Request, @Res() res: Response) {
    if (!code || !state || state !== req.cookies?.kz_oauth) throw new BadRequestException('Invalid OAuth state');
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: process.env.GOOGLE_CALLBACK_URL!, grant_type: 'authorization_code' }) });
    if (!tokenRes.ok) throw new UnauthorizedException('Google sign-in failed');
    const { access_token } = (await tokenRes.json()) as { access_token: string };
    const info = (await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${access_token}` } })).json()) as { sub: string; email: string; name: string; email_verified: boolean };
    let user = await this.prisma.user.findFirst({ where: { OR: [{ googleId: info.sub }, { email: info.email.toLowerCase() }] } });
    if (!user) {
      const role = await this.prisma.role.findUniqueOrThrow({ where: { name: 'CUSTOMER' } });
      user = await this.prisma.user.create({ data: { googleId: info.sub, email: info.email.toLowerCase(), name: info.name, roleId: role.id, emailVerifiedAt: info.email_verified ? new Date() : null, wishlist: { create: {} } } });
    } else if (!user.googleId) user = await this.prisma.user.update({ where: { id: user.id }, data: { googleId: info.sub } });
    await this.auth.issue(res, req, user.id);
    res.redirect(process.env.WEB_ORIGIN || '/');
  }
}

@Module({ imports: [CartModule], controllers: [AuthController], providers: [AuthService], exports: [AuthService] })
export class AuthModule {}
