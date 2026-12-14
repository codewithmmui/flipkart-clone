import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CacheService, PrismaService, Public } from '../../common/core';

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService, private cache: CacheService) {}
  @Public() @Get()
  async health() {
    const started = Date.now();
    let db = false;
    try { await this.prisma.$queryRaw`SELECT 1`; db = true; } catch { db = false; }
    const body = { status: db ? 'ok' : 'degraded', db, redis: this.cache.healthy, uptime: Math.round(process.uptime()), latencyMs: Date.now() - started, version: process.env.npm_package_version ?? '1.0.0' };
    if (!db) throw new ServiceUnavailableException(body);
    return body;
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
