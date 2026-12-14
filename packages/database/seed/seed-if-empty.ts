/* eslint-disable no-console */
/** Used by the Docker `migrate` service: seeds only a fresh database, never wipes existing data. */
import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'child_process';
import { join } from 'path';

const prisma = new PrismaClient();
(async () => {
  const products = await prisma.product.count().catch(() => 0);
  await prisma.$disconnect();
  if (products > 0) { console.log(`Database already has ${products} products; skipping seed.`); return; }
  console.log('Empty database: running demo seed…');
  const r = spawnSync(process.execPath, ['--import', 'tsx', join(__dirname, 'seed.ts')], { stdio: 'inherit', env: process.env });
  process.exit(r.status ?? 1);
})();
