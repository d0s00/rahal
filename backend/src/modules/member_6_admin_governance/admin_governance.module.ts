import { Module } from '@nestjs/common';
import { AuthModule } from '../member_1_auth_kyc_notifications/auth_kyc_notifications.module';
import { AdminRoleGuard, RolesGuard } from '../../common/guards/auth.guards';
import {
  ADMIN_REPOSITORY_PORT,
  GetPlatformKpisUseCase,
  ManagePlatformSettingsUseCase,
  ManageUserGovernanceUseCase,
} from './admin_governance.service';
import { PrismaAdminRepository } from './admin_governance.repository';
import { AdminController } from './admin_governance.controller';

@Module({
  imports: [AuthModule],
  controllers: [AdminController],
  providers: [
    AdminRoleGuard,
    RolesGuard,
    {
      provide: ADMIN_REPOSITORY_PORT,
      useClass: PrismaAdminRepository,
    },
    GetPlatformKpisUseCase,
    ManageUserGovernanceUseCase,
    ManagePlatformSettingsUseCase,
  ],
  exports: [
    AdminRoleGuard,
    RolesGuard,
    GetPlatformKpisUseCase,
    ADMIN_REPOSITORY_PORT,
  ],
})
export class AdminModule {}
