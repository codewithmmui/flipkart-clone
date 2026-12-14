import { existsSync } from 'fs';
import { resolve } from 'path';
// Local development: load the repo-root .env (containers receive env vars directly).
for (const p of [resolve(__dirname, '../../../.env'), resolve(process.cwd(), '../../.env'), resolve(process.cwd(), '.env')]) {
  if (existsSync(p)) { try { process.loadEnvFile(p); } catch { /* ignore */ } break; }
}
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

function assertSecrets() {
  const weak = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'].filter((k) => !process.env[k] || process.env[k]!.length < 32 || process.env[k]!.startsWith('change-me'));
  if (weak.length) throw new Error(`Set strong values for ${weak.join(', ')} (openssl rand -hex 32)`);
}

async function bootstrap() {
  assertSecrets();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, bufferLogs: false });
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '1mb' });
  app.enableCors({
    origin: (process.env.WEB_ORIGIN || 'http://localhost:3000').split(','),
    credentials: true,
    allowedHeaders: ['content-type', 'x-requested-with', 'idempotency-key', 'authorization'],
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useStaticAssets(resolve(process.env.UPLOAD_DIR || './uploads'), { prefix: '/uploads/', index: false, dotfiles: 'deny', setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') });

  const doc = new DocumentBuilder()
    .setTitle('Kartzy Demo Marketplace API')
    .setDescription('REST API for the Kartzy independent demonstration marketplace. Auth uses HTTP-only cookies (kz_at / kz_rt); state-changing requests need the header `X-Requested-With: kartzy`.')
    .setVersion('1.0.0')
    .addCookieAuth('kz_at')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));

  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  new Logger('Bootstrap').log(`API on http://localhost:${port}/api · docs at /api/docs`);
}
bootstrap();
