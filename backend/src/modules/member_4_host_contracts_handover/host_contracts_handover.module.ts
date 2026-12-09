import { Module } from '@nestjs/common';
import { AuthModule } from '../member_1_auth_kyc_notifications/auth_kyc_notifications.module';
import { BookingsModule } from '../member_3_bookings_engine/bookings_engine.module';
import { AdminModule } from '../member_6_admin_governance/admin_governance.module';
import { StorageModule } from '../../common/storage/storage.module';
import { AdminRoleGuard, RolesGuard } from '../../common/guards/auth.guards';
import {
  CONTRACT_REPOSITORY_PORT,
  FileCheckoutDamageClaimUseCase,
  GetDigitalContractUseCase,
  INQUIRY_REPOSITORY_PORT,
  InitiateUnilateralCheckoutUseCase,
  ListHostInquiriesUseCase,
  ListPropertyInquiriesUseCase,
  ManageContractVersionsUseCase,
  ModeratePropertyUseCase,
  SendInquiryUseCase,
  VerifyCheckInUseCase,
  VerifyCheckoutClearanceUseCase,
} from './host_contracts_handover.service';
import {
  PrismaContractRepository,
  PrismaInquiryRepository,
} from './host_contracts_handover.repository';
import {
  AdminContractsModerationController,
  ContractsController,
  HandoverController,
  InquiriesController,
} from './host_contracts_handover.controller';

@Module({
  imports: [AuthModule],
  controllers: [InquiriesController],
  providers: [
    {
      provide: INQUIRY_REPOSITORY_PORT,
      useClass: PrismaInquiryRepository,
    },
    SendInquiryUseCase,
    ListPropertyInquiriesUseCase,
    ListHostInquiriesUseCase,
  ],
  exports: [
    INQUIRY_REPOSITORY_PORT,
    SendInquiryUseCase,
    ListPropertyInquiriesUseCase,
    ListHostInquiriesUseCase,
  ],
})
export class InquiriesModule {}

@Module({
  imports: [AuthModule],
  controllers: [ContractsController],
  providers: [
    {
      provide: CONTRACT_REPOSITORY_PORT,
      useClass: PrismaContractRepository,
    },
    GetDigitalContractUseCase,
    ManageContractVersionsUseCase,
  ],
  exports: [
    CONTRACT_REPOSITORY_PORT,
    GetDigitalContractUseCase,
    ManageContractVersionsUseCase,
  ],
})
export class ContractsModule {}

@Module({
  imports: [AuthModule, BookingsModule, StorageModule],
  controllers: [HandoverController],
  providers: [
    VerifyCheckInUseCase,
    VerifyCheckoutClearanceUseCase,
    InitiateUnilateralCheckoutUseCase,
    FileCheckoutDamageClaimUseCase,
  ],
  exports: [
    VerifyCheckInUseCase,
    VerifyCheckoutClearanceUseCase,
    InitiateUnilateralCheckoutUseCase,
    FileCheckoutDamageClaimUseCase,
  ],
})
export class HandoverModule {}

@Module({
  imports: [AuthModule, AdminModule, ContractsModule],
  controllers: [AdminContractsModerationController],
  providers: [AdminRoleGuard, RolesGuard, ModeratePropertyUseCase],
  exports: [ModeratePropertyUseCase],
})
export class AdminContractsModerationModule {}
