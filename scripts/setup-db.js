import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  try {
    console.log('[v0] Starting database setup...');

    // Push schema to database
    console.log('[v0] Pushing Prisma schema to database...');
    const { execSync } = await import('child_process');
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });

    console.log('[v0] Database setup completed successfully!');
    console.log('[v0] Tables created:');
    console.log('  - Post');
    console.log('  - Comment');
    console.log('  - RateLimit');
    console.log('  - RateLimitViolation');
  } catch (error) {
    console.error('[v0] Database setup failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
