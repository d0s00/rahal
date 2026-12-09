import { Module } from '@nestjs/common';
import { AuthModule } from '../member_1_auth_kyc_notifications/auth_kyc_notifications.module';
import { PaymentsModule } from '../member_5_wallet_disputes_verify/wallet_disputes_verify.module';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { StorageModule } from '../../common/storage/storage.module';
import {
  AbortBookingTransactionUseCase,
  ApproveBookingUseCase,
  BOOKING_REPOSITORY_PORT,
  BookingLifecycleSchedulerService,
  GetBookingDetailsUseCase,
  RejectBookingUseCase,
  ReleaseExpiredSoftLocksUseCase,
  RequestBookingUseCase,
  ValidatePromoCouponUseCase,
} from './bookings_engine.service';
import { PrismaBookingRepository } from './bookings_engine.repository';
import { BookingsController } from './bookings_engine.controller';

@Module({
  imports: [AuthModule, PaymentsModule, CryptoModule, StorageModule],
  controllers: [BookingsController],
  providers: [
    {
      provide: BOOKING_REPOSITORY_PORT,
      useClass: PrismaBookingRepository,
    },
    RequestBookingUseCase,
    ApproveBookingUseCase,
    RejectBookingUseCase,
    ReleaseExpiredSoftLocksUseCase,
    AbortBookingTransactionUseCase,
    GetBookingDetailsUseCase,
    ValidatePromoCouponUseCase,
    BookingLifecycleSchedulerService,
  ],
  exports: [
    BOOKING_REPOSITORY_PORT,
    GetBookingDetailsUseCase,
    AbortBookingTransactionUseCase,
  ],
})
export class BookingsModule {}
