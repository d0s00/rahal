import { Module } from '@nestjs/common';
import { AuthModule } from '../member_1_auth_kyc_notifications/auth_kyc_notifications.module';
import { AdminModule } from '../member_6_admin_governance/admin_governance.module';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { StorageModule } from '../../common/storage/storage.module';
import { AdminRoleGuard, RolesGuard } from '../../common/guards/auth.guards';
import {
  ApprovePayoutRequestUseCase,
  DISPUTE_REPOSITORY_PORT,
  DepositWalletUseCase,
  FileDisputeUseCase,
  GetBookingLedgerUseCase,
  GetDisputeByBookingUseCase,
  GetHostWalletUseCase,
  LookupCryptographicHashUseCase,
  PAYMENT_REPOSITORY_PORT,
  ReleaseEscrowUseCase,
  RequestPayoutUseCase,
  ResolveDisputeUseCase,
  UpdateDisputePoliceReportUseCase,
  VERIFICATION_REPOSITORY_PORT,
  VerifyUploadedFileIntegrityUseCase,
} from './wallet_disputes_verify.service';
import {
  PrismaDisputeRepository,
  PrismaPaymentRepository,
  PrismaVerificationRepository,
} from './wallet_disputes_verify.repository';
import {
  AdminTreasuryController,
  DisputesController,
  PaymentsController,
  VerificationController,
} from './wallet_disputes_verify.controller';

@Module({
  imports: [AuthModule],
  controllers: [PaymentsController],
  providers: [
    {
      provide: PAYMENT_REPOSITORY_PORT,
      useClass: PrismaPaymentRepository,
    },
    DepositWalletUseCase,
    GetHostWalletUseCase,
    RequestPayoutUseCase,
    GetBookingLedgerUseCase,
    ReleaseEscrowUseCase,
  ],
  exports: [
    PAYMENT_REPOSITORY_PORT,
    DepositWalletUseCase,
    GetHostWalletUseCase,
    RequestPayoutUseCase,
    GetBookingLedgerUseCase,
    ReleaseEscrowUseCase,
  ],
})
export class PaymentsModule {}

@Module({
  imports: [AuthModule, CryptoModule, StorageModule],
  controllers: [DisputesController],
  providers: [
    {
      provide: DISPUTE_REPOSITORY_PORT,
      useClass: PrismaDisputeRepository,
    },
    FileDisputeUseCase,
    GetDisputeByBookingUseCase,
    UpdateDisputePoliceReportUseCase,
  ],
  exports: [
    DISPUTE_REPOSITORY_PORT,
    FileDisputeUseCase,
    GetDisputeByBookingUseCase,
    UpdateDisputePoliceReportUseCase,
  ],
})
export class DisputesModule {}

@Module({
  imports: [AuthModule],
  controllers: [VerificationController],
  providers: [
    LookupCryptographicHashUseCase,
    VerifyUploadedFileIntegrityUseCase,
    {
      provide: VERIFICATION_REPOSITORY_PORT,
      useClass: PrismaVerificationRepository,
    },
  ],
  exports: [
    LookupCryptographicHashUseCase,
    VerifyUploadedFileIntegrityUseCase,
    VERIFICATION_REPOSITORY_PORT,
  ],
})
export class VerificationModule {}

@Module({
  imports: [AuthModule, AdminModule],
  controllers: [AdminTreasuryController],
  providers: [
    AdminRoleGuard,
    RolesGuard,
    ResolveDisputeUseCase,
    ApprovePayoutRequestUseCase,
  ],
  exports: [ResolveDisputeUseCase, ApprovePayoutRequestUseCase],
})
export class AdminTreasuryModule {}
