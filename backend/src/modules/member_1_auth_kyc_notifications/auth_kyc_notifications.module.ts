import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { resolveJwtSigningSecret } from '../../common/config/env.validation';
import { TokenRevocationService } from '../../common/security/token-revocation.service';
import { DeleteUserAccountUseCase, FirebaseAuthExchangeUseCase, FirebaseAuthVerifierService, GetCurrentUserUseCase, GetKycStatusUseCase, GetPublicUserProfileUseCase, KYC_REPOSITORY_PORT, ListDemoAccountsUseCase, SwitchProfileUseCase, USER_REPOSITORY_PORT, UpdateUserProfileUseCase, UploadSupplementaryDocumentUseCase, VerifyLiveKycUseCase, ManageNotificationsUseCase, NOTIFICATION_REPOSITORY_PORT } from './auth_kyc_notifications.service';
import { PrismaKycRepository, PrismaUserRepository, PrismaNotificationRepository } from './auth_kyc_notifications.repository';
import { AuthController, KycController, NotificationsController } from './auth_kyc_notifications.controller';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { StorageModule } from '../../common/storage/storage.module';

// --- Merged from auth.module.ts ---
/**
 * فئة وحدة المصادقة في NestJS.
 */
@Global()
@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: resolveJwtSigningSecret(config),
        signOptions: { expiresIn: '7d' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    {
      provide: USER_REPOSITORY_PORT,
      useClass: PrismaUserRepository,
    },
    SwitchProfileUseCase,
    FirebaseAuthVerifierService,
    FirebaseAuthExchangeUseCase,
    ListDemoAccountsUseCase,
    GetCurrentUserUseCase,
    GetPublicUserProfileUseCase,
    UpdateUserProfileUseCase,
    DeleteUserAccountUseCase,
    ListDemoAccountsUseCase,
    TokenRevocationService,
  ],
  exports: [
    JwtModule,
    USER_REPOSITORY_PORT,
    SwitchProfileUseCase,
    FirebaseAuthVerifierService,
    FirebaseAuthExchangeUseCase,
    ListDemoAccountsUseCase,
    GetCurrentUserUseCase,
    GetPublicUserProfileUseCase,
    UpdateUserProfileUseCase,
    DeleteUserAccountUseCase,
    ListDemoAccountsUseCase,
    TokenRevocationService,
  ],
})
export class AuthModule {}

// --- Merged from kyc.module.ts ---
/**
 * فئة وحدة التحقق من الهوية (KYC) في NestJS.
 */
@Module({
  imports: [AuthModule, CryptoModule, StorageModule],
  controllers: [KycController],
  providers: [
    {
      provide: KYC_REPOSITORY_PORT,
      useClass: PrismaKycRepository,
    },
    VerifyLiveKycUseCase,
    GetKycStatusUseCase,
    UploadSupplementaryDocumentUseCase,
  ],
  exports: [
    KYC_REPOSITORY_PORT,
    VerifyLiveKycUseCase,
    GetKycStatusUseCase,
    UploadSupplementaryDocumentUseCase,
  ],
})
export class KycModule {}


// --- Merged from notifications.module.ts ---
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [
    {
      provide: NOTIFICATION_REPOSITORY_PORT,
      useClass: PrismaNotificationRepository,
    },
    ManageNotificationsUseCase,
  ],
  exports: [NOTIFICATION_REPOSITORY_PORT, ManageNotificationsUseCase],
})
export class NotificationsModule {}
