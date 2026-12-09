/**
 * Root NestJS Application Module and Health Check Controller for Rahal Academic Edition.
 * Connects ConfigModule (with fail-fast env validation), PrismaService (PostgreSQL),
 * shared utilities (Crypto, Storage), and all 6 balanced team member modules.
 */
import 'dotenv/config';
import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { validateEnvironment } from './common/config/env.validation';
import { CryptoModule } from './common/crypto/crypto.module';
import { StorageModule } from './common/storage/storage.module';
import { PrismaModule, PrismaService } from './infrastructure/prisma/prisma.module';
import {
  AuthModule,
  KycModule,
  NotificationsModule,
} from './modules/member_1_auth_kyc_notifications/auth_kyc_notifications.module';
import {
  MetaModule,
  PropertiesModule,
} from './modules/member_2_properties_discovery/properties_discovery.module';
import { BookingsModule } from './modules/member_3_bookings_engine/bookings_engine.module';
import {
  AdminContractsModerationModule,
  ContractsModule,
  HandoverModule,
  InquiriesModule,
} from './modules/member_4_host_contracts_handover/host_contracts_handover.module';
import {
  AdminTreasuryModule,
  DisputesModule,
  PaymentsModule,
  VerificationModule,
} from './modules/member_5_wallet_disputes_verify/wallet_disputes_verify.module';
import { AdminModule } from './modules/member_6_admin_governance/admin_governance.module';

/**
 * Simple health-check endpoint verifying API and PostgreSQL connectivity.
 */
@ApiTags('System Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prismaService: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Health check for Rahal API and PostgreSQL database' })
  @ApiResponse({ status: 200, description: 'Service and database health status' })
  async checkHealth(): Promise<{
    status: string;
    service: string;
    database: string;
    timestamp: string;
  }> {
    let dbStatus = 'up';
    try {
      await this.prismaService.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'down';
    }

    return {
      status: dbStatus === 'up' ? 'ok' : 'degraded',
      service: 'Rahal (رحال) Academic API',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      validate: validateEnvironment,
    }),
    PrismaModule,
    CryptoModule,
    StorageModule,
    // Member 1: Auth, KYC & Notifications
    AuthModule,
    KycModule,
    NotificationsModule,
    // Member 2: Properties Discovery, Search, Map & Platform Meta
    PropertiesModule,
    MetaModule,
    // Member 3: Bookings Engine & Guest Reservations
    BookingsModule,
    // Member 4: Host Inquiries, Digital Contracts, QR Handover & Listing Moderation
    InquiriesModule,
    ContractsModule,
    HandoverModule,
    AdminContractsModerationModule,
    // Member 5: Wallet, Disputes, Treasury & SHA-256 Verification
    PaymentsModule,
    DisputesModule,
    VerificationModule,
    AdminTreasuryModule,
    // Member 6: Admin Governance, Users/Staff RBAC & Platform Settings
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
