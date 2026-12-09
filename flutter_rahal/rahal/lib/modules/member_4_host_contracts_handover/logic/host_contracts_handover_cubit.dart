import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../core/network/dio_client.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';
import '../data/host_contracts_handover_data.dart';

// --- Merged from host_cubit.dart ---

// --- Merged from host_state.dart ---
// حالات الواجهة (Sealed States) لميزة لوحة المالك وإدارة عقاراته (HostState, HostInitial, HostLoading, HostSuccess): Initial و Loading و Success و Empty و Error.

/// حالات وحدة المضيف وفق آلة الحالات الخماسية الإلزامية:
/// 1) Initial  2) Loading  3) Success  4) Empty  5) Error
/// Explicit 5-state Finite State Machine for HostCubit.
sealed class HostState {
  const HostState();
}

/// الحالة 1: الحالة المبدئية قبل تحميل لوحة المضيف.
class HostInitial extends HostState {
  const HostInitial();
}

/// الحالة 2: حالة التحميل أثناء جلب الوحدات والطلبات الواردة (تعرض LoadingWidget).
class HostLoading extends HostState {
  const HostLoading();
}

/// الحالة 3: حالة النجاح مع بيانات وحدات المضيف وطلبات الحجز الواردة.
class HostSuccess extends HostState {
  final List<PropertyModel> properties;
  final List<BookingModel> bookings;
  final String? actionMessage;
  final bool isActionError;

  const HostSuccess({
    required this.properties,
    required this.bookings,
    this.actionMessage,
    this.isActionError = false,
  });
}

/// الحالة 4: حالة الفراغ عندما لا يملك المضيف أي وحدات أو طلبات واردة [] (تعرض EmptyStateWidget).
class HostEmpty extends HostState {
  const HostEmpty();
}

/// الحالة 5: حالة الخطأ عند تعطل الشبكة أو فشل الطلب (تعرض ErrorStateWidget + إعادة المحاولة).
class HostError extends HostState {
  final String message;

  const HostError(this.message);
}

// --- Merged from host_cubit.dart ---
// إدارة الحالة (Cubit) لميزة لوحة المالك وإدارة عقاراته (HostCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// وحدة إدارة حالة المضيف (HostCubit): تدير الوحدات السكنية وطلبات الحجز الواردة.
/// Manages host units CRUD and incoming booking approvals/rejections with 5 states.
class HostCubit extends Cubit<HostState> {
  final HostRepository _hostRepository;

  HostCubit(this._hostRepository) : super(const HostInitial());

  @override
  void emit(HostState state) {
    if (!isClosed) super.emit(state);
  }

  /// تحميل وحدات المضيف وطلبات الحجز الواردة بالتوازي وإصدار إحدى الحالات الخمس.
  /// Loads host properties and incoming bookings concurrently and emits Loading -> Success | Empty | Error.
  Future<void> loadDashboard({String? actionMessage}) async {
    emit(const HostLoading());
    try {
      final results = await Future.wait([
        _hostRepository.getMyProperties(),
        _hostRepository.getIncomingBookings(),
      ]);

      final properties = results[0] as List<PropertyModel>;
      final bookings = results[1] as List<BookingModel>;

      if (properties.isEmpty && bookings.isEmpty) {
        emit(const HostEmpty());
      } else {
        emit(
          HostSuccess(
            properties: properties,
            bookings: bookings,
            actionMessage: actionMessage,
          ),
        );
      }
    } catch (e) {
      emit(HostError(DioClient.extractErrorMessage(e)));
    }
  }

  bool _isMutating = false;

  /// إضافة وحدة سكنية جديدة ثم تحديث بيانات لوحة المضيف، أو إرجاع رسالة خطأ عربية عند الفشل.
  /// Creates a new property unit and refreshes dashboard; returns null on success or Arabic error text.
  Future<String?> createProperty(Map<String, dynamic> payload) async {
    if (_isMutating) return null;
    _isMutating = true;
    try {
      await _hostRepository.createProperty(payload);
      if (isClosed) return null;
      await loadDashboard(actionMessage: 'تمت إضافة الوحدة السكنية بنجاح.');
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    } finally {
      _isMutating = false;
    }
  }

  /// تعديل بيانات وحدة سكنية ثم إعادة تحميل لوحة المضيف، أو إرجاع رسالة خطأ عربية عند الفشل.
  /// Updates an existing property unit and reloads dashboard.
  Future<String?> updateProperty(
    String propertyId,
    Map<String, dynamic> payload,
  ) async {
    if (_isMutating) return null;
    _isMutating = true;
    try {
      await _hostRepository.updateProperty(propertyId, payload);
      if (isClosed) return null;
      await loadDashboard(actionMessage: 'تم تحديث بيانات الوحدة السكنية بنجاح.');
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    } finally {
      _isMutating = false;
    }
  }

  Future<void> _runMutation(
    Future<void> Function() action, {
    required String successMessage,
  }) async {
    if (_isMutating) return;
    _isMutating = true;
    final prev = state;
    emit(const HostLoading());
    try {
      await action();
      if (isClosed) return;
      await loadDashboard(actionMessage: successMessage);
    } catch (e) {
      if (prev is HostSuccess) {
        emit(
          HostSuccess(
            properties: prev.properties,
            bookings: prev.bookings,
            actionMessage: DioClient.extractErrorMessage(e),
            isActionError: true,
          ),
        );
      } else {
        emit(HostError(DioClient.extractErrorMessage(e)));
      }
    } finally {
      _isMutating = false;
    }
  }

  /// حذف وحدة سكنية مملوكة للمضيف وإعادة تحميل القائمة.
  /// Deletes a host property and reloads dashboard state.
  Future<void> deleteProperty(String propertyId) async {
    await _runMutation(
      () => _hostRepository.deleteProperty(propertyId),
      successMessage: 'تم حذف الوحدة السكنية بنجاح.',
    );
  }

  /// الموافقة على طلب حجز وارد وتحديث القائمة.
  /// Approves an incoming student booking request and refreshes dashboard.
  Future<void> approveBooking(String bookingId) async {
    await _runMutation(
      () => _hostRepository.approveBooking(bookingId),
      successMessage: 'تمت الموافقة على الحجز بنجاح.',
    );
  }

  /// رفض طلب حجز وارد وتحديث القائمة.
  /// Rejects an incoming student booking request and refreshes dashboard.
  Future<void> rejectBooking(String bookingId, {String? reason}) async {
    await _runMutation(
      () => _hostRepository.rejectBooking(bookingId, reason: reason),
      successMessage: 'تم رفض طلب الحجز.',
    );
  }

  /// إعادة ضبط حالة لوحة المضيف عند تسجيل الخروج أو تبديل الحساب.
  /// Resets host dashboard state to Initial on logout or account switch.
  void reset() {
    emit(const HostInitial());
  }
}

// --- Merged from inquiry_cubit.dart ---

// --- Merged from inquiry_state.dart ---
// حالات الواجهة (Sealed States) لميزة الاستفسارات والشات المحمي قبل الحجز (InquiryState, InquiryInitial, InquiryLoading, InquirySuccess): Initial و Loading و Success و Empty و Error.

/// آلة الحالات الخماسية لمحادثات الاستفسار:
/// Initial | Loading | Success | Empty | Error
sealed class InquiryState {
  const InquiryState();
}

class InquiryInitial extends InquiryState {
  const InquiryInitial();
}

class InquiryLoading extends InquiryState {
  const InquiryLoading();
}

class InquirySuccess extends InquiryState {
  final List<InquiryMessageModel> messages;
  final String? actionMessage;

  const InquirySuccess({
    required this.messages,
    this.actionMessage,
  });
}

class InquiryEmpty extends InquiryState {
  const InquiryEmpty();
}

class InquiryError extends InquiryState {
  final String message;

  const InquiryError(this.message);
}

// --- Merged from inquiry_cubit.dart ---
// إدارة الحالة (Cubit) لميزة الاستفسارات والشات المحمي قبل الحجز (InquiryCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// وحدة إدارة حالة المحادثات الآمنة قبل الحجز (InquiryCubit).
class InquiryCubit extends Cubit<InquiryState> {
  final InquiryRepository _repository;

  InquiryCubit(this._repository) : super(const InquiryInitial());

  InquiryRepository get repository => _repository;

  @override
  void emit(InquiryState state) {
    if (!isClosed) super.emit(state);
  }

  void clear() => emit(const InquiryInitial());

  Future<void> loadPropertyInquiries(
    String propertyId, {
    String? guestId,
    String? actionMessage,
    bool silent = false,
  }) async {
    final prev = state;
    if (!silent) {
      emit(const InquiryLoading());
    }
    try {
      final items = await _repository.getPropertyInquiries(
        propertyId,
        guestId: guestId,
      );
      if (isClosed) return;
      if (items.isEmpty) {
        emit(const InquiryEmpty());
      } else {
        emit(InquirySuccess(messages: items, actionMessage: actionMessage));
      }
    } catch (e) {
      if (silent && (prev is InquirySuccess || prev is InquiryEmpty)) {
        return;
      }
      emit(InquiryError(DioClient.extractErrorMessage(e)));
    }
  }

  Future<void> loadHostInquiries({
    String? actionMessage,
    bool silent = false,
  }) async {
    final prev = state;
    if (!silent) {
      emit(const InquiryLoading());
    }
    try {
      final items = await _repository.getHostInquiries();
      if (isClosed) return;
      if (items.isEmpty) {
        emit(const InquiryEmpty());
      } else {
        emit(InquirySuccess(messages: items, actionMessage: actionMessage));
      }
    } catch (e) {
      if (silent && (prev is InquirySuccess || prev is InquiryEmpty)) {
        return;
      }
      emit(InquiryError(DioClient.extractErrorMessage(e)));
    }
  }

  bool _isSending = false;

  Future<String?> sendInquiry({
    required String propertyId,
    required String messageText,
    String? receiverId,
    String? guestId,
  }) async {
    final trimmed = messageText.trim();
    if (trimmed.isEmpty || _isSending) return null;
    _isSending = true;
    final prev = state;
    if (prev is InquiryInitial) {
      emit(const InquiryLoading());
    }
    try {
      await _repository.sendInquiry(
        propertyId: propertyId,
        messageText: trimmed,
        receiverId: receiverId,
      );
      if (isClosed) return null;
      await loadPropertyInquiries(
        propertyId,
        guestId: guestId,
        actionMessage: 'تم إرسال استفسارك بنجاح داخل المحادثة المحمية',
        silent: prev is InquirySuccess || prev is InquiryEmpty,
      );
      return null;
    } catch (e) {
      final msg = DioClient.extractErrorMessage(e);
      if (prev is InquirySuccess || prev is InquiryEmpty) {
        emit(prev);
      } else {
        emit(InquiryError(msg));
      }
      return msg;
    } finally {
      _isSending = false;
    }
  }
}
