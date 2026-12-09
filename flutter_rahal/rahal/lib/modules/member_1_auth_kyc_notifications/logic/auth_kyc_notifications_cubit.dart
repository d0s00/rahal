import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/storage/cache_helper.dart';
import '../data/auth_kyc_notifications_data.dart';

// --- Merged from auth_cubit.dart ---

// --- Merged from auth_state.dart ---
// حالات الواجهة (Sealed States) لميزة المصادقة وحسابات المستخدمين (AuthState, AuthInitial, AuthLoading, AuthAuthenticated): Initial و Loading و Success و Empty و Error.

/// حالات المصادقة لإدارة جلسة المستخدم عبر AuthCubit.
/// Authentication states representing session lifecycle transitions.
sealed class AuthState {
  const AuthState();
}

/// الحالة المبدئية قبل فحص الجلسة المحفوظة محلياً.
class AuthInitial extends AuthState {
  const AuthInitial();
}

/// حالة التحميل أثناء إرسال طلب تسجيل الدخول أو استعادة الجلسة.
class AuthLoading extends AuthState {
  const AuthLoading();
}

/// حالة النجاح ووجود مستخدم موثق بتوكن JWT صالح.
class AuthAuthenticated extends AuthState {
  final UserModel user;
  final bool requiresKyc;

  const AuthAuthenticated(this.user, {this.requiresKyc = false});
}

/// حالة مستخدم Google جديد لم يكمل بياناته الأساسية (رقم الهاتف، الاسم، الدور، النوع) بعد.
class AuthNeedsRegistration extends AuthState {
  final String onboardingToken;
  final String email;
  final String fullName;
  final String? avatarUrl;
  final String initialRole;

  const AuthNeedsRegistration({
    required this.onboardingToken,
    required this.email,
    required this.fullName,
    this.avatarUrl,
    this.initialRole = 'GUEST',
  });
}

/// حالة عدم تسجيل الدخول أو انتهاء الجلسة.
class AuthUnauthenticated extends AuthState {
  const AuthUnauthenticated();
}

/// حالة الخطأ عند فشل المصادقة مع رسالة عربية واضحة.
class AuthError extends AuthState {
  final String message;

  const AuthError(this.message);
}

// --- Merged from demo_accounts_state.dart ---
// ============================================================================
// الملف: demo_accounts_state.dart
// الوظيفة (Purpose): وحدة إدارة الحالة (Cubit / State) (DemoAccountsState, DemoAccountsInitial, DemoAccountsLoading, DemoAccountsSuccess, DemoAccountsEmpty): تدير دورة حياة البيانات (Loading / Success / Empty / Error) وتمنع تسرب الحالة بعد الإغلاق.
// الطبقة المعمارية (Layer): Flutter Mobile — State Management Layer (BLoC / Cubit)
// مسار الربط (Flow): يُستدعى داخل شجرة التطبيق (RahalApp / AppRouter) ويتكامل مع DioClient وـ Cubits لتحديث الواجهة.
// ملاحظات الأداء والأمان (Perf/Security): يلتزم بـ Null-Safety والاتجاه العربي RTL وتفادي إعادة البناء غير الضرورية.
// ============================================================================

/// حالات جلب الحسابات التجريبية وفق آلة الحالات الخماسية:
/// 1) Initial  2) Loading  3) Success  4) Empty  5) Error
/// Explicit 5-state Finite State Machine for DemoAccountsCubit.
sealed class DemoAccountsState {
  const DemoAccountsState();
}

class DemoAccountsInitial extends DemoAccountsState {
  const DemoAccountsInitial();
}

class DemoAccountsLoading extends DemoAccountsState {
  const DemoAccountsLoading();
}

class DemoAccountsSuccess extends DemoAccountsState {
  final List<UserModel> accounts;

  const DemoAccountsSuccess(this.accounts);
}

class DemoAccountsEmpty extends DemoAccountsState {
  const DemoAccountsEmpty();
}

class DemoAccountsError extends DemoAccountsState {
  final String message;

  const DemoAccountsError(this.message);
}

// --- Merged from auth_cubit.dart ---
// إدارة الحالة (Cubit) لميزة المصادقة وحسابات المستخدمين (AuthCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// وحدة إدارة حالة المصادقة والجلسات (AuthCubit) — تعتمد 100% على الخادم دون بيانات وهمية.
/// Manages login, registration, and strict server-verified JWT sessions.
class AuthCubit extends Cubit<AuthState> {
  final AuthRepository _authRepository;

  AuthCubit(this._authRepository) : super(const AuthInitial());

  @override
  void emit(AuthState state) {
    if (!isClosed) super.emit(state);
  }

  /// فحص وجود رمز JWT محفوظ محلياً والتحقق الحقيقي منه عبر GET /auth/me (دون بناء مستخدم وهمي).
  /// Validates cached JWT strictly via GET /auth/me; emits AuthError on network failure.
  Future<void> checkSession() async {
    final storedToken = (await CacheHelper.getToken())?.trim() ?? '';
    if (storedToken.isEmpty) {
      emit(const AuthUnauthenticated());
      return;
    }

    emit(const AuthLoading());
    try {
      final user = await _authRepository.getCurrentUser();
      final currentToken = (await CacheHelper.getToken()) ?? storedToken;
      await CacheHelper.saveSession(
        token: currentToken,
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phoneNumber,
        role: user.role,
        gender: user.gender,
        adminRoleTier: user.adminRoleTier,
        adminPermissions: user.adminPermissions,
      );
      emit(AuthAuthenticated(user));
    } on DioException catch (e) {
      final code = e.response?.statusCode;
      final hasToken = ((await CacheHelper.getToken()) ?? '').trim().isNotEmpty;
      if (code == 401 || code == 404 || !hasToken) {
        await CacheHelper.clearSession();
        emit(const AuthUnauthenticated());
      } else {
        emit(AuthError(DioClient.extractErrorMessage(e)));
      }
    } catch (e) {
      emit(AuthError(DioClient.extractErrorMessage(e)));
    }
  }

  /// تنفيذ تسجيل الدخول بالبريد الإلكتروني أو رقم الهاتف وحفظ التوكن في CacheHelper.
  /// Authenticates user by email/phone, stores JWT locally, and emits AuthAuthenticated.
  Future<void> login({required String identifier, String? password}) async {
    if (state is AuthLoading) return;
    emit(const AuthLoading());
    try {
      final auth = await _authRepository.login(
        identifier: identifier,
        password: password,
      );
      await _persistAuth(auth);
      emit(AuthAuthenticated(auth.user));
    } catch (e) {
      emit(AuthError(DioClient.extractErrorMessage(e)));
    }
  }

  /// تسجيل الدخول بحساب Google الحقيقي عبر Firebase (Token Exchange Pattern -> POST /auth/firebase).
  Future<void> signInWithGoogle({String? role}) async {
    if (state is AuthLoading) return;
    final previousState = state;
    emit(const AuthLoading());
    try {
      final idToken = await _authRepository.obtainFirebaseGoogleIdToken();
      if (idToken == null) {
        emit(
          previousState is AuthAuthenticated
              ? previousState
              : const AuthUnauthenticated(),
        );
        return;
      }
      final result = await _authRepository.signInWithFirebaseToken(
        idToken: idToken,
        role: role,
      );
      if (result.needsRegistration) {
        emit(
          AuthNeedsRegistration(
            onboardingToken: result.onboardingToken ?? '',
            email: result.prefillEmail ?? '',
            fullName: result.prefillFullName ?? '',
            avatarUrl: result.prefillAvatarUrl,
            initialRole: (role != null && role.trim().isNotEmpty)
                ? role.trim().toUpperCase()
                : 'GUEST',
          ),
        );
        return;
      }
      final auth = result.authResponse!;
      await _persistAuth(auth);
      emit(AuthAuthenticated(auth.user, requiresKyc: result.requiresKyc));
    } catch (e) {
      final raw = e is DioException
          ? DioClient.extractErrorMessage(e)
          : e.toString().replaceFirst('Exception: ', '');
      emit(AuthError(raw));
    }
  }

  /// استكمال تسجيل مستخدم Google الجديد (إدخال رقم الهاتف والبيانات) ثم التوجيه الفوري لتوثيق البطاقة (KYC).
  Future<String?> completeGoogleRegistration({
    required String onboardingToken,
    required String fullName,
    required String phoneNumber,
    required String role,
    required String gender,
    String? password,
  }) async {
    final prev = state;
    emit(const AuthLoading());
    try {
      final auth = await _authRepository.completeFirebaseRegistration(
        onboardingToken: onboardingToken,
        fullName: fullName,
        phoneNumber: phoneNumber,
        role: role,
        gender: gender,
        password: password,
      );
      await _persistAuth(auth);
      emit(AuthAuthenticated(auth.user, requiresKyc: true));
      return null;
    } catch (e) {
      final msg = e is DioException
          ? DioClient.extractErrorMessage(e)
          : e.toString().replaceFirst('Exception: ', '');
      if (prev is AuthNeedsRegistration) {
        emit(prev);
      } else {
        emit(AuthError(msg));
      }
      return msg;
    }
  }

  /// إلغاء استكمال التسجيل والعودة لشاشة الدخول.
  Future<void> cancelGoogleRegistration() async {
    await _authRepository.signOutFirebaseAndGoogle();
    emit(const AuthUnauthenticated());
  }

  /// تسجيل الدخول السريع بحساب تجريبي من قائمة وضع العرض الأكاديمي (`POST /auth/switch-profile`).
  Future<void> quickDemoLogin({String? accountId, String? role}) async {
    if (state is AuthLoading) return;
    emit(const AuthLoading());
    try {
      final auth = await _authRepository.quickDemoLogin(
        accountId: accountId,
        role: role,
      );
      await _persistAuth(auth);
      emit(AuthAuthenticated(auth.user));
    } catch (e) {
      emit(AuthError(DioClient.extractErrorMessage(e)));
    }
  }

  /// إنشاء حساب جديد وحفظ التوكن مباشرة للدخول إلى التطبيق.
  /// Registers a new student or host user, persists JWT, and emits AuthAuthenticated.
  Future<void> register({
    required String fullName,
    String? email,
    required String phoneNumber,
    required String role,
    required String gender,
    String? governorate,
    String? password,
  }) async {
    if (state is AuthLoading) return;
    emit(const AuthLoading());
    try {
      final auth = await _authRepository.register(
        fullName: fullName,
        email: email,
        phoneNumber: phoneNumber,
        role: role,
        gender: gender,
        governorate: governorate,
        password: password,
      );
      await _persistAuth(auth);
      emit(AuthAuthenticated(auth.user));
    } catch (e) {
      emit(AuthError(DioClient.extractErrorMessage(e)));
    }
  }

  /// تحديث بيانات الملف الشخصي للمستخدم الحالي من الخادم وإصدار AuthError صراحة عند الفشل.
  /// Refreshes authenticated profile from GET /auth/me; propagates errors to ErrorState.
  Future<void> refreshProfile() async {
    emit(const AuthLoading());
    try {
      final user = await _authRepository.getCurrentUser();
      final currentToken = (await CacheHelper.getToken()) ?? '';
      await CacheHelper.saveSession(
        token: currentToken,
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phoneNumber,
        role: user.role,
        gender: user.gender,
        adminRoleTier: user.adminRoleTier,
        adminPermissions: user.adminPermissions,
      );
      emit(AuthAuthenticated(user));
    } catch (e) {
      emit(AuthError(DioClient.extractErrorMessage(e)));
    }
  }

  /// مزامنة بيانات الجلسة والرصيد في الخلفية دون إظهار مؤشر تحميل أو تعطيل الواجهة الحالية.
  Future<void> refreshProfileSilently() async {
    final currentToken = (await CacheHelper.getToken())?.trim() ?? '';
    if (state is! AuthAuthenticated || currentToken.isEmpty) return;
    try {
      final user = await _authRepository.getCurrentUser();
      await CacheHelper.saveSession(
        token: currentToken,
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phoneNumber,
        role: user.role,
        gender: user.gender,
        adminRoleTier: user.adminRoleTier,
        adminPermissions: user.adminPermissions,
      );
      emit(AuthAuthenticated(user));
    } catch (e) {
      debugPrint('AuthCubit.refreshProfileSilently skipped: $e');
    }
  }

  /// تحديث بيانات الملف الشخصي للمستخدم الحالي وإعادة مزامنتها مع الجلسة.
  Future<String?> updateProfile({
    String? fullName,
    String? email,
    String? phoneNumber,
    String? role,
    String? gender,
    String? governorate,
    String? bioAr,
    String? emergencyContactPhone,
    String? preferredPayoutMethod,
    String? preferredPayoutHandle,
    String? bankBeneficiaryName,
    String? specialCaseType,
    String? specialCaseInstitution,
    String? avatarUrl,
  }) async {
    final prev = state;
    if (prev is AuthLoading) return null;
    emit(const AuthLoading());
    try {
      final user = await _authRepository.updateProfile(
        fullName: fullName,
        email: email,
        phoneNumber: phoneNumber,
        role: role,
        gender: gender,
        governorate: governorate,
        bioAr: bioAr,
        emergencyContactPhone: emergencyContactPhone,
        preferredPayoutMethod: preferredPayoutMethod,
        preferredPayoutHandle: preferredPayoutHandle,
        bankBeneficiaryName: bankBeneficiaryName,
        specialCaseType: specialCaseType,
        specialCaseInstitution: specialCaseInstitution,
        avatarUrl: avatarUrl,
      );
      if (isClosed) return null;
      final currentToken = (await CacheHelper.getToken()) ?? '';
      await CacheHelper.saveSession(
        token: currentToken,
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phoneNumber,
        role: user.role,
        gender: user.gender,
        adminRoleTier: user.adminRoleTier,
        adminPermissions: user.adminPermissions,
      );
      if (isClosed) return null;
      emit(AuthAuthenticated(user));
      return null;
    } catch (e) {
      final msg = DioClient.extractErrorMessage(e);
      if (prev is AuthAuthenticated) {
        emit(prev);
      } else {
        emit(AuthError(msg));
      }
      return msg;
    }
  }

  /// رفع الصورة الشخصية وتحديث الملف الشخصي عبر المستودع.
  Future<String?> uploadAndSetAvatar({
    required List<int> bytes,
    required String filename,
  }) async {
    try {
      final url = await _authRepository.uploadAvatar(
        bytes: bytes,
        filename: filename,
      );
      if (isClosed) return null;
      return await updateProfile(avatarUrl: url);
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  /// ربط وتوثيق حساب Google بالمستخدم الحالي عبر Firebase ID Token (إثبات ملكية حقيقي).
  Future<String?> linkGoogleAccount({String? googleIdToken}) async {
    final prev = state;
    if (prev is AuthLoading) return null;
    emit(const AuthLoading());
    try {
      final idToken =
          googleIdToken ?? await _authRepository.obtainFirebaseGoogleIdToken();
      if (idToken == null) {
        if (prev is AuthAuthenticated) {
          emit(prev);
        } else {
          emit(const AuthUnauthenticated());
        }
        return 'تم إلغاء عملية ربط حساب Google';
      }
      final user = await _authRepository.linkFirebaseAccount(idToken: idToken);
      if (isClosed) return null;
      final currentToken = (await CacheHelper.getToken()) ?? '';
      await CacheHelper.saveSession(
        token: currentToken,
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phoneNumber,
        role: user.role,
        gender: user.gender,
        adminRoleTier: user.adminRoleTier,
        adminPermissions: user.adminPermissions,
      );
      if (isClosed) return null;
      emit(AuthAuthenticated(user));
      return null;
    } catch (e) {
      final msg = e is DioException
          ? DioClient.extractErrorMessage(e)
          : e.toString().replaceFirst('Exception: ', '');
      if (prev is AuthAuthenticated) {
        emit(prev);
      } else {
        emit(AuthError(msg));
      }
      return msg;
    }
  }

  /// تعيين أو تغيير كلمة المرور للمستخدم الحالي وتحديث حالة hasPassword.
  Future<String?> changePassword({
    String? currentPassword,
    required String newPassword,
  }) async {
    final prev = state;
    if (prev is AuthLoading) return null;
    try {
      final updatedUser = await _authRepository.changePassword(
        currentPassword: currentPassword,
        newPassword: newPassword,
      );
      if (isClosed) return null;
      emit(AuthAuthenticated(updatedUser));
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  /// إغلاق الحساب نهائياً ومسح الجلسة المحلية مع الحفاظ على الجلسة عند رفض الخادم (مثل وجود ضمان نشط).
  Future<String?> closeAccount({String? reason}) async {
    final prev = state;
    if (prev is AuthLoading) return null;
    emit(const AuthLoading());
    try {
      await _authRepository.closeAccount(reason: reason);
      if (isClosed) return null;
      await CacheHelper.clearSession();
      if (isClosed) return null;
      emit(const AuthUnauthenticated());
      return null;
    } catch (e) {
      final msg = DioClient.extractErrorMessage(e);
      if (prev is AuthAuthenticated) {
        emit(prev);
      } else {
        emit(AuthError(msg));
      }
      return msg;
    }
  }

  /// تسجيل الخروج الاختياري ومسح التوكن المحلي بالكامل.
  /// Logs out the current user, clears SharedPreferences, and emits AuthUnauthenticated.
  Future<void> logout() async {
    await _authRepository.revokeServerSession();
    await _authRepository.signOutFirebaseAndGoogle();
    await CacheHelper.clearSession();
    emit(const AuthUnauthenticated());
  }

  /// إغلاق الجلسة قسرياً عند تلقي استجابة 401 من AuthInterceptor.
  /// Triggered automatically by Dio AuthInterceptor when a JWT expires or becomes invalid.
  void forceLogout() {
    emit(const AuthUnauthenticated());
  }

  Future<void> _persistAuth(AuthResponseModel auth) async {
    if (auth.accessToken.trim().isEmpty || auth.user.id.trim().isEmpty) {
      throw Exception(
        'استجابة تسجيل الدخول غير مكتملة من الخادم. يرجى إعادة تحميل الصفحة والمحاولة مرة أخرى.',
      );
    }
    await CacheHelper.saveSession(
      token: auth.accessToken,
      userId: auth.user.id,
      fullName: auth.user.fullName,
      email: auth.user.email,
      phone: auth.user.phoneNumber,
      role: auth.user.role,
      gender: auth.user.gender,
      adminRoleTier: auth.user.adminRoleTier,
      adminPermissions: auth.user.adminPermissions,
    );
  }
}

// --- Merged from demo_accounts_cubit.dart ---
// ============================================================================
// الملف: demo_accounts_cubit.dart
// الوظيفة (Purpose): وحدة إدارة الحالة (Cubit / State) (DemoAccountsCubit): تدير دورة حياة البيانات (Loading / Success / Empty / Error) وتمنع تسرب الحالة بعد الإغلاق.
// الطبقة المعمارية (Layer): Flutter Mobile — State Management Layer (BLoC / Cubit)
// مسار الربط (Flow): يُستدعى داخل شجرة التطبيق (RahalApp / AppRouter) ويتكامل مع DioClient وـ Cubits لتحديث الواجهة.
// ملاحظات الأداء والأمان (Perf/Security): يحرر الموارد (dispose) ويفحص isClosed/mounted لمنع تسرب الذاكرة (Memory Leaks).
// ============================================================================


/// وحدة جلب الحسابات التجريبية ديناميكياً من الخادم (DemoAccountsCubit).
/// Fetches demo login options from GET /auth/demo-accounts using the 5-state FSM.
class DemoAccountsCubit extends Cubit<DemoAccountsState> {
  final AuthRepository _authRepository;

  DemoAccountsCubit(this._authRepository) : super(const DemoAccountsInitial());

  @override
  void emit(DemoAccountsState state) {
    if (!isClosed) super.emit(state);
  }

  /// تحميل الحسابات التجريبية من الخادم دون أي بيانات ثابتة داخل التطبيق.
  /// Calls GET /auth/demo-accounts and emits Loading -> Success | Empty | Error.
  Future<void> loadDemoAccounts() async {
    emit(const DemoAccountsLoading());
    try {
      final accounts = await _authRepository.getDemoAccounts();
      if (accounts.isEmpty) {
        emit(const DemoAccountsEmpty());
      } else {
        emit(DemoAccountsSuccess(accounts));
      }
    } catch (e) {
      emit(DemoAccountsError(DioClient.extractErrorMessage(e)));
    }
  }
}

// --- Merged from kyc_cubit.dart ---

// --- Merged from kyc_state.dart ---
// حالات الواجهة (Sealed States) لميزة توثيق الهوية بالبطاقة القومية (KYC) (KycState, KycInitial, KycLoading, KycSuccess): Initial و Loading و Success و Empty و Error.

/// آلة الحالات الخماسية لوحدة التحقق من الهوية:
/// Initial | Loading | Success | Empty | Error
sealed class KycState {
  const KycState();
}

class KycInitial extends KycState {
  const KycInitial();
}

class KycLoading extends KycState {
  const KycLoading();
}

class KycSuccess extends KycState {
  final KycStatusModel status;
  final List<KycStageModel> stages;
  final String? actionMessage;

  const KycSuccess({
    required this.status,
    required this.stages,
    this.actionMessage,
  });
}

class KycEmpty extends KycState {
  const KycEmpty();
}

class KycError extends KycState {
  final String message;

  const KycError(this.message);
}

// --- Merged from kyc_cubit.dart ---
// إدارة الحالة (Cubit) لميزة توثيق الهوية بالبطاقة القومية (KYC) (KycCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// وحدة إدارة حالة التوثيق البيومتري للرقم القومي المصري (KycCubit).
class KycCubit extends Cubit<KycState> {
  final KycRepository _repository;

  KycCubit(this._repository) : super(const KycInitial());

  @override
  void emit(KycState state) {
    if (!isClosed) super.emit(state);
  }

  void reset() {
    emit(const KycInitial());
  }

  Future<void> loadKycData({String? actionMessage}) async {
    emit(const KycLoading());
    try {
      final results = await Future.wait<dynamic>([
        _repository.getStatus(),
        _repository.getStages(),
      ]);
      final status = results[0] as KycStatusModel;
      final stages = results[1] as List<KycStageModel>;

      if (stages.isEmpty && status.status.isEmpty) {
        emit(const KycEmpty());
      } else {
        emit(
          KycSuccess(
            status: status,
            stages: stages,
            actionMessage: actionMessage,
          ),
        );
      }
    } catch (e) {
      emit(KycError(DioClient.extractErrorMessage(e)));
    }
  }

  bool _isSubmitting = false;

  Future<String?> submitVerification({
    required String nationalId,
    required String fullNameOnId,
    required String idFrontMedia,
    required String idBackMedia,
    required String selfieLiveMedia,
    String? intentProofMedia,
    String? intentProofType,
  }) async {
    if (_isSubmitting || state is KycLoading) return null;
    _isSubmitting = true;
    final prev = state;
    emit(const KycLoading());
    try {
      await _repository.submitLiveVerification(
        nationalId: nationalId,
        fullNameOnId: fullNameOnId,
        idFrontMedia: idFrontMedia,
        idBackMedia: idBackMedia,
        selfieLiveMedia: selfieLiveMedia,
        intentProofMedia: intentProofMedia,
        intentProofType: intentProofType,
      );
      if (isClosed) return null;
      await loadKycData(
        actionMessage:
            'تم إرسال مستندات توثيق الهوية بنجاح وهي قيد المراجعة الآن ✓',
      );
      return null;
    } catch (e) {
      final msg = DioClient.extractErrorMessage(e);
      if (prev is KycSuccess) {
        emit(prev);
      } else {
        emit(KycError(msg));
      }
      return msg;
    } finally {
      _isSubmitting = false;
    }
  }
}

// --- Merged from notification_cubit.dart ---

// --- Merged from notification_state.dart ---
// حالات الواجهة (Sealed States) لميزة الإشعارات والتنبيهات اللحظية (NotificationState, NotificationInitial, NotificationLoading, NotificationSuccess): Initial و Loading و Success و Empty و Error.

/// آلة الحالات الخماسية لوحدة الإشعارات:
/// Initial | Loading | Success | Empty | Error
sealed class NotificationState {
  const NotificationState();
}

class NotificationInitial extends NotificationState {
  const NotificationInitial();
}

class NotificationLoading extends NotificationState {
  const NotificationLoading();
}

class NotificationSuccess extends NotificationState {
  final List<NotificationItemModel> items;
  final int unreadCount;
  final int pinnedPendingCount;

  const NotificationSuccess({
    required this.items,
    required this.unreadCount,
    this.pinnedPendingCount = 0,
  });
}

class NotificationEmpty extends NotificationState {
  final int pinnedPendingCount;

  const NotificationEmpty({this.pinnedPendingCount = 0});
}

class NotificationError extends NotificationState {
  final String message;

  const NotificationError(this.message);
}

// --- Merged from notification_cubit.dart ---
// إدارة الحالة (Cubit) لميزة الإشعارات والتنبيهات اللحظية (NotificationCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.



/// وحدة إدارة حالة الإشعارات التنبيهية المباشرة (NotificationCubit).
class NotificationCubit extends Cubit<NotificationState> {
  final NotificationRepository _repository;
  Timer? _pollTimer;

  NotificationCubit(this._repository) : super(const NotificationInitial());

  @override
  void emit(NotificationState state) {
    if (!isClosed) super.emit(state);
  }

  void startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(
      const Duration(seconds: 20),
      (_) => loadNotifications(silent: true),
    );
    unawaited(loadNotifications(silent: state is NotificationSuccess));
  }

  void stopPolling() {
    _pollTimer?.cancel();
    _pollTimer = null;
  }

  Future<void> loadNotifications({bool silent = false}) async {
    final prev = state;
    if (!silent) {
      emit(const NotificationLoading());
    }
    try {
      final bundle = await _repository.getNotifications();
      if (isClosed) return;
      if (bundle.items.isEmpty) {
        emit(
          NotificationEmpty(
            pinnedPendingCount: bundle.pinnedPendingBookingsCount,
          ),
        );
      } else {
        emit(
          NotificationSuccess(
            items: bundle.items,
            unreadCount: bundle.unreadCount,
            pinnedPendingCount: bundle.pinnedPendingBookingsCount,
          ),
        );
      }
    } catch (e) {
      if (silent && (prev is NotificationSuccess || prev is NotificationEmpty)) {
        return;
      }
      emit(NotificationError(DioClient.extractErrorMessage(e)));
    }
  }

  Future<String?> markAsRead(String id) async {
    final prev = state;
    if (prev is NotificationSuccess) {
      var decremented = false;
      final optimisticItems = prev.items.map((item) {
        if (item.id == id && !item.isRead) {
          decremented = true;
          return item.copyWith(isRead: true);
        }
        return item;
      }).toList();
      emit(
        NotificationSuccess(
          items: optimisticItems,
          unreadCount: decremented
              ? (prev.unreadCount - 1).clamp(0, optimisticItems.length)
              : prev.unreadCount,
          pinnedPendingCount: prev.pinnedPendingCount,
        ),
      );
    }
    try {
      await _repository.markAsRead(id);
      if (isClosed) return null;
      await loadNotifications(silent: true);
      return null;
    } catch (e) {
      final msg = DioClient.extractErrorMessage(e);
      if (prev is NotificationSuccess || prev is NotificationEmpty) {
        emit(prev);
      } else {
        emit(NotificationError(msg));
      }
      return msg;
    }
  }

  Future<String?> markAllAsRead() async {
    final prev = state;
    if (prev is NotificationSuccess) {
      emit(
        NotificationSuccess(
          items: prev.items.map((item) => item.copyWith(isRead: true)).toList(),
          unreadCount: 0,
          pinnedPendingCount: prev.pinnedPendingCount,
        ),
      );
    }
    try {
      await _repository.markAllAsRead();
      if (isClosed) return null;
      await loadNotifications(silent: true);
      return null;
    } catch (e) {
      final msg = DioClient.extractErrorMessage(e);
      if (prev is NotificationSuccess || prev is NotificationEmpty) {
        emit(prev);
      } else {
        emit(NotificationError(msg));
      }
      return msg;
    }
  }

  void clear() {
    stopPolling();
    emit(const NotificationInitial());
  }

  @override
  Future<void> close() {
    stopPolling();
    return super.close();
  }
}
