import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

// --- Merged from prisma.service.ts ---
/**
 * Standard NestJS Prisma ORM client managing the PostgreSQL connection pool.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private isConnected = false;

  get isHealthy(): boolean {
    return this.isConnected;
  }

  constructor() {
    const isProduction = process.env.NODE_ENV === 'production';
    super({
      log: [
        { emit: 'stdout', level: 'warn' },
        { emit: 'stdout', level: 'error' },
      ],
      errorFormat: isProduction ? 'minimal' : 'colorless',
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.isConnected = true;
      await this.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`).catch(() => {});
      this.logger.log('Connected to PostgreSQL via Prisma ORM.');
    } catch (error) {
      this.isConnected = false;
      this.logger.error(
        `PostgreSQL connection failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.isConnected) {
      await this.$disconnect();
      this.isConnected = false;
    }
  }
}

// --- Merged from prisma.module.ts ---
/**
 * الوحدة العالمية لخدمات قاعدة بيانات Prisma (Global Prisma Module).
 *
 * تصدر `PrismaService` وتتيح الوصول إليها في كافة أرجاء التطبيق دون الحاجة لإعادة استيرادها محلياً.
 *
 * Global infrastructure module providing singleton PrismaClient,
 * PostgreSQL connection pooling, and lifecycle management across all domain repositories.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
