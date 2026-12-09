import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module';
import { CreatePropertyCommentUseCase, CreatePropertyUseCase, DeletePropertyUseCase, GetPlatformMetadataUseCase, GetPropertyByIdUseCase, ListHostPropertiesUseCase, ListPropertyCommentsUseCase, META_REPOSITORY_PORT, ManagePropertyAvailabilityUseCase, PROPERTY_REPOSITORY_PORT, SearchPropertiesUseCase, UpdatePropertyUseCase } from './properties_discovery.service';
import { PrismaMetaRepository, PrismaPropertyRepository } from './properties_discovery.repository';
import { MetaController, PropertiesController } from './properties_discovery.controller';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { StorageModule } from '../../common/storage/storage.module';
import { AuthModule } from '../member_1_auth_kyc_notifications/auth_kyc_notifications.module';

// --- Merged from meta.module.ts ---
/**
 * فئة وحدة البيانات الوصفية العامة في NestJS.
 */
@Module({
  imports: [PrismaModule],
  controllers: [MetaController],
  providers: [
    {
      provide: META_REPOSITORY_PORT,
      useClass: PrismaMetaRepository,
    },
    GetPlatformMetadataUseCase,
  ],
  exports: [META_REPOSITORY_PORT, GetPlatformMetadataUseCase],
})
export class MetaModule {}

// --- Merged from properties.module.ts ---
/**
 * وحدة NestJS الخاصة بالعقارات في نظام رحال.
 * تربط وحدات المصادقة والتشفير والتخزين، وتعرّف وحدة التحكم وحالات الاستخدام،
 * وتربط منفذ المستودع بتنفيذ Prisma.
 */
@Module({
  imports: [AuthModule, CryptoModule, StorageModule],
  controllers: [PropertiesController],
  providers: [
    {
      provide: PROPERTY_REPOSITORY_PORT,
      useClass: PrismaPropertyRepository,
    },
    CreatePropertyUseCase,
    SearchPropertiesUseCase,
    GetPropertyByIdUseCase,
    ListHostPropertiesUseCase,
    UpdatePropertyUseCase,
    DeletePropertyUseCase,
    ListPropertyCommentsUseCase,
    CreatePropertyCommentUseCase,
    ManagePropertyAvailabilityUseCase,
  ],
  exports: [
    PROPERTY_REPOSITORY_PORT,
    CreatePropertyUseCase,
    SearchPropertiesUseCase,
    GetPropertyByIdUseCase,
    ListHostPropertiesUseCase,
    UpdatePropertyUseCase,
    DeletePropertyUseCase,
    ListPropertyCommentsUseCase,
    CreatePropertyCommentUseCase,
    ManagePropertyAvailabilityUseCase,
  ],
})
export class PropertiesModule {}
