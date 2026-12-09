import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../core/network/dio_client.dart';
import '../data/bookings_engine_data.dart';

// --- Merged from booking_cubit.dart ---
// --- Merged from booking_state.dart ---
// حالات الواجهة (Sealed States) لميزة الحجوزات والضمان والتسليم (BookingState, BookingInitial, BookingLoading, BookingSuccess): Initial و Loading و Success و Empty و Error.

/// حالات الحجز الخماسية الإلزامية في BookingCubit:
/// 1) Initial  2) Loading  3) Success  4) Empty  5) Error
/// Explicit 5-state Finite State Machine for student bookings.
sealed class BookingState {
  const BookingState();
}

/// الحالة 1: الحالة المبدئية قبل جلب قائمة الحجوزات.
class BookingInitial extends BookingState {
  const BookingInitial();
}

/// الحالة 2: حالة التحميل أثناء الاتصال بالخادم (تعرض LoadingWidget).
class BookingLoading extends BookingState {
  const BookingLoading();
}

/// الحالة 3: حالة النجاح مع قائمة حجوزات الطالب ورسالة اختيارية بعد الإجراءات.
class BookingSuccess extends BookingState {
  final List<BookingModel> bookings;
  final String? actionMessage;

  const BookingSuccess({
    required this.bookings,
    this.actionMessage,
  });
}

/// الحالة 4: حالة الفراغ عندما لا يملك الطالب أي حجوزات [] (تعرض EmptyStateWidget).
class BookingEmpty extends BookingState {
  const BookingEmpty();
}

/// الحالة 5: حالة الخطأ عند فشل الشبكة أو الخادم (تعرض ErrorStateWidget + زر إعادة المحاولة).
class BookingError extends BookingState {
  final String message;

  const BookingError(this.message);
}

// --- Merged from booking_cubit.dart ---
// إدارة الحالة (Cubit) لميزة الحجوزات والضمان والتسليم (BookingCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// وحدة إدارة حالة حجوزات الطالب والمصافحات الرقمية (BookingCubit).
/// Manages student bookings, QR/OTP handshakes, extensions, and dispute freezes.
class BookingCubit extends Cubit<BookingState> {
  final BookingRepository _bookingRepository;

  BookingCubit(this._bookingRepository) : super(const BookingInitial());

  @override
  void emit(BookingState state) {
    if (!isClosed) super.emit(state);
  }

  BookingRepository get repository => _bookingRepository;

  /// جلب قائمة حجوزات الطالب وإصدار إحدى الحالات الخماس (Loading -> Success | Empty | Error).
  /// Loads student bookings from GET /bookings/guest/my and emits explicit 5-state transitions.
  Future<void> loadMyBookings({String? actionMessage}) async {
    emit(const BookingLoading());
    try {
      final list = await _bookingRepository.getMyBookings();
      if (list.isEmpty) {
        emit(const BookingEmpty());
      } else {
        emit(BookingSuccess(bookings: list, actionMessage: actionMessage));
      }
    } catch (e) {
      emit(BookingError(DioClient.extractErrorMessage(e)));
    }
  }

  bool _isSubmitting = false;

  /// إرسال طلب حجز جديد مع دعم كوبون الخصم وCSR وطريقة الدفع وتحديث القائمة عند النجاح.
  /// Submits a new booking request; returns null on success or Arabic error text on failure.
  Future<String?> requestBooking({
    required String propertyId,
    required String checkInDate,
    required String checkOutDate,
    required int companionsCount,
    required String guestPurpose,
    String paymentMethod = 'WALLET',
    bool applyCsrSubsidy = false,
    String? promoCouponCode,
    int roomsBooked = 1,
    String occupantRelation = 'لنفسي',
    bool acceptedLegalLiability = false,
  }) async {
    if (_isSubmitting) return 'جاري إرسال طلب الحجز بالفعل، يرجى الانتظار...';
    _isSubmitting = true;
    try {
      await _bookingRepository.createBooking(
        propertyId: propertyId,
        checkInDate: checkInDate,
        checkOutDate: checkOutDate,
        companionsCount: companionsCount,
        guestPurpose: guestPurpose,
        paymentMethod: paymentMethod,
        applyCsrSubsidy: applyCsrSubsidy,
        promoCouponCode: promoCouponCode,
        roomsBooked: roomsBooked,
        occupantRelation: occupantRelation,
        acceptedLegalLiability: acceptedLegalLiability,
      );
      if (isClosed) return null;
      await loadMyBookings(
        actionMessage: 'تم إرسال طلب الحجز وتفويض الضمان المالي بنجاح!',
      );
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    } finally {
      _isSubmitting = false;
    }
  }

  /// تنفيذ تأكيد استلام السكن مباشرةً (Check-In) وتحديث حالة الحجوزات فوراً.
  /// Confirms stay check-in directly and refreshes the bookings list.
  Future<void> confirmCheckIn(BookingModel booking) async {
    emit(const BookingLoading());
    try {
      await _bookingRepository.confirmCheckIn(
        bookingId: booking.id,
        checkInOtp: booking.checkInOtp,
      );
      await loadMyBookings(
        actionMessage: 'تم تأكيد استلام السكن بنجاح! نتمنى لك إقامة طيبة.',
      );
    } catch (e) {
      emit(BookingError(DioClient.extractErrorMessage(e)));
    }
  }

  Future<String?> confirmCheckInWithCode(
    String bookingId,
    String codeOrToken,
  ) async {
    try {
      await _bookingRepository.confirmCheckIn(
        bookingId: bookingId,
        checkInOtp: codeOrToken,
      );
      await loadMyBookings(
        actionMessage: 'تم إتمام مصافحة استلام المفتاح بنجاح!',
      );
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  Future<String?> confirmCheckOutWithCode(
    String bookingId,
    String codeOrToken,
  ) async {
    try {
      await _bookingRepository.confirmCheckOut(
        bookingId: bookingId,
        codeOrToken: codeOrToken,
      );
      await loadMyBookings(
        actionMessage: 'تم تسجيل المغادرة ورد مبلغ التأمين بنجاح!',
      );
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  Future<String?> unilateralCheckout(String bookingId) async {
    try {
      await _bookingRepository.unilateralCheckout(bookingId);
      await loadMyBookings(actionMessage: 'تم تسجيل المغادرة الأحادي.');
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  Future<String?> extendStay(String bookingId, int additionalNights) async {
    try {
      await _bookingRepository.extendBookingStay(
        bookingId: bookingId,
        additionalNights: additionalNights,
      );
      await loadMyBookings(actionMessage: 'تم تمديد الإقامة بنجاح!');
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  Future<String?> reportDispute({
    required String bookingId,
    required String description,
    required double claimedAmount,
  }) async {
    try {
      await _bookingRepository.reportDispute(
        bookingId: bookingId,
        description: description,
        claimedAmount: claimedAmount,
      );
      await loadMyBookings(actionMessage: 'تم فتح النزاع وتجميد الضمان.');
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  Future<String?> fileDamageClaim({
    required String bookingId,
    required String description,
    required double claimedAmount,
    List<String> evidenceImages = const [],
  }) async {
    try {
      await _bookingRepository.fileDamageClaim(
        bookingId: bookingId,
        description: description,
        claimedAmount: claimedAmount,
        evidenceImages: evidenceImages,
      );
      await loadMyBookings(actionMessage: 'تم تقديم مطالبة التلفيات بنجاح.');
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  /// إلغاء الحجز الحالي وإعادة تحميل قائمة حجوزات الطالب.
  /// Cancels an active/pending booking and refreshes bookings state.
  Future<void> cancelBooking(BookingModel booking) async {
    emit(const BookingLoading());
    try {
      await _bookingRepository.cancelBooking(
        bookingId: booking.id,
        currentStatus: booking.status,
        checkInDateIso: booking.checkInDate,
      );
      await loadMyBookings(
        actionMessage: 'تم إلغاء الحجز بنجاح.',
      );
    } catch (e) {
      emit(BookingError(DioClient.extractErrorMessage(e)));
    }
  }

  /// إعادة ضبط حالة الحجوزات عند تسجيل الخروج لتفادي عرض بيانات مستخدم سابق.
  /// Resets bookings state to Initial on logout or account switch.
  void reset() {
    emit(const BookingInitial());
  }
}
