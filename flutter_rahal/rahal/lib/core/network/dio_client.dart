import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../storage/cache_helper.dart';

// --- Merged from api_constants.dart ---
// إعداد أساسي في نواة تطبيق Flutter (ApiConstants).

/// ثوابت الاتصال بالخادم الخلفي ومسارات REST API فقط (بدون أي بيانات نطاق ثابتة).
/// API base URL and endpoint path strings only — zero hardcoded domain lists or mock data.
class ApiConstants {
  ApiConstants._();

  static const String _envBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static const String _envServerOrigin = String.fromEnvironment(
    'SERVER_ORIGIN',
    defaultValue: '',
  );

  static String? _androidRuntimeOrigin;

  /// Switches the Android runtime origin (e.g. to `http://127.0.0.1:3000` when
  /// running on a USB-connected phone using `adb reverse tcp:3000 tcp:3000`).
  static void setAndroidRuntimeOrigin(String origin) {
    _androidRuntimeOrigin = origin;
  }

  /// Resolves the backend server origin for media URLs (`/uploads/...`).
  /// Uses `SERVER_ORIGIN` if provided, or extracts the origin from `API_BASE_URL`
  /// when `--dart-define=API_BASE_URL=...` is set. Otherwise uses `10.0.2.2:3000`
  /// on Android emulator (falling back to `127.0.0.1:3000` on USB physical devices)
  /// and `localhost:3000` on Web/Desktop.
  static String get serverOrigin {
    if (_envServerOrigin.isNotEmpty) {
      return _envServerOrigin.replaceFirst(RegExp(r'/+$'), '');
    }
    if (_envBaseUrl.isNotEmpty) {
      final parsed = Uri.tryParse(_envBaseUrl.trim());
      if (parsed != null && parsed.hasScheme && parsed.host.isNotEmpty) {
        return parsed.origin.replaceFirst(RegExp(r'/+$'), '');
      }
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return _androidRuntimeOrigin ?? 'http://10.0.2.2:3000';
    }
    return 'http://localhost:3000';
  }

  /// عنوان خادم NestJS مع دعم `--dart-define=API_BASE_URL=...` والبيئات المحلية (الويب والمحاكي والهاتف الحقيقي).
  static String get baseUrl {
    if (_envBaseUrl.isNotEmpty) {
      return _envBaseUrl.trim().replaceFirst(RegExp(r'/+$'), '');
    }
    return '$serverOrigin/api/v1';
  }

  // -------------------- Auth & Profiles Endpoints --------------------
  static const String switchProfile = '/auth/switch-profile';
  static const String demoAccounts = '/auth/demo-accounts';
  static const String login = '/auth/login';
  static const String logout = '/auth/logout';
  static const String register = '/auth/register';
  static const String firebaseAuth = '/auth/firebase';
  static const String firebaseCompleteRegistration =
      '/auth/firebase/complete-registration';
  static const String linkFirebase = '/auth/link-firebase';
  static const String me = '/auth/me';
  static const String profile = '/auth/profile';
  static const String changePassword = '/auth/change-password';
  static const String closeAccount = '/auth/close-account';
  static String publicUserProfile(String id) => '/auth/users/$id/public-profile';

  // -------------------- KYC Verification Endpoints --------------------
  static const String kycStages = '/kyc/stages';
  static const String kycStatus = '/kyc/status';
  static const String kycLiveVerify = '/kyc/live-verify';
  static const String kycSupplementaryDocument = '/kyc/supplementary-document';

  // -------------------- Metadata Endpoints --------------------
  static const String metaOptions = '/meta/options';
  static const String metaLandingContent = '/meta/landing-content';
  static const String metaCsrPrograms = '/meta/csr-programs';

  // -------------------- Properties & Reviews Endpoints --------------------
  static const String properties = '/properties';
  static const String uploadPropertyImages = '/properties/upload-images';
  static const String uploadSingleImage = '/properties/upload-image';
  static const String uploadPropertyVideo = '/properties/upload-video';
  static String propertyDetails(String id) => '/properties/$id';
  static const String hostProperties = '/properties/host/my';
  static String propertyComments(String id) => '/properties/$id/comments';
  static String propertyAvailability(String id) => '/properties/$id/availability';
  static String propertyAvailabilityBlock(String id) =>
      '/properties/$id/availability/block';

  // -------------------- Sanitized Inquiries Endpoints --------------------
  static const String hostInquiries = '/inquiries/host/my';
  static String propertyInquiries(String propertyId) => '/inquiries/$propertyId';

  // -------------------- Bookings, Handshakes & Contracts Endpoints --------------------
  static const String validateCoupon = '/bookings/validate-coupon';
  static const String bookingRequest = '/bookings/request';
  static const String guestBookings = '/bookings/guest/my';
  static const String hostBookings = '/bookings/host/my';
  static String bookingById(String id) => '/bookings/$id';
  static String confirmedBookingDetails(String id) =>
      '/bookings/$id/confirmed-details';
  static String approveBooking(String id) => '/bookings/$id/approve';
  static String rejectBooking(String id) => '/bookings/$id/reject';
  static String checkInBooking(String id) => '/bookings/$id/check-in-handshake';
  static String checkOutBooking(String id) =>
      '/bookings/$id/check-out-handshake';
  static String unilateralCheckout(String id) =>
      '/bookings/$id/unilateral-checkout';
  static String extendBooking(String id) => '/bookings/$id/extend';
  static const String releaseExpiredLocks =
      '/bookings/maintenance/release-expired-locks';
  static String damageClaimBooking(String id) => '/bookings/$id/damage-claim';
  static String abortBooking(String id) => '/bookings/$id/abort';

  static const String contractTemplate = '/contracts/template';
  static String bookingContract(String bookingId) => '/contracts/$bookingId';
  static String contractDownload(String bookingId) =>
      '/contracts/$bookingId/download';
  static String issueCsrVoucher(String bookingId) =>
      '/contracts/$bookingId/csr-voucher';

  // -------------------- Disputes & Forensic Police Report Endpoints --------------------
  static const String reportDispute = '/disputes/report';
  static const String uploadDisputeEvidence = '/disputes/evidence/upload';
  static String disputeEvidence(String filename) =>
      '/disputes/evidence/${Uri.encodeComponent(filename)}';
  static String disputePoliceReport(String disputeOrBookingId) =>
      '/disputes/$disputeOrBookingId/police-report';
  static String policeReportKit(String bookingId) =>
      '/disputes/booking/$bookingId/police-report-kit';
  static String policeReportPdf(String bookingId) =>
      '/disputes/booking/$bookingId/police-report.pdf';
  static String disputeByReference(String refNumber) =>
      '/disputes/reference/${Uri.encodeComponent(refNumber)}';
  static String verifyHash(String hash) =>
      '/disputes/verify-hash/${Uri.encodeComponent(hash)}';

  // -------------------- Cryptographic Verification Endpoints --------------------
  static const String verificationLookup = '/verification/lookup';
  static const String verificationVerifyFile = '/verification/verify-file';

  // -------------------- Wallet & Payments Endpoints --------------------
  static const String walletMy = '/payments/wallet/my';
  static const String walletDeposit = '/payments/wallet/deposit';
  static const String payoutsRequest = '/payments/payouts/request';
  static const String paymentsFinancialConfig = '/payments/financial-config';
  static String bookingLedger(String bookingId) => '/payments/booking/$bookingId';
  static String escrowReleaseBooking(String bookingId) =>
      '/payments/escrow/release/$bookingId';

  // -------------------- Notifications Endpoints --------------------
  static const String notifications = '/notifications';
  static const String notificationsReadAll = '/notifications/read-all';
  static String notificationRead(String id) => '/notifications/$id/read';

  // -------------------- Admin Governance Endpoints --------------------
  static const String adminKpis = '/admin/kpis';
  static const String adminLookup = '/admin/lookup';
  static const String adminUsers = '/admin/users';
  static String adminUserDossier(String id) => '/admin/users/$id/dossier';
  static String adminUserStatus(String id) => '/admin/users/$id/status';
  static String adminDeleteUser(String id) => '/admin/users/$id';
  static const String adminProperties = '/admin/properties';
  static String moderateProperty(String id) => '/admin/properties/$id/moderate';
  static const String adminDisputes = '/admin/disputes';
  static const String adminContracts = '/admin/contracts';
  static const String adminContractVersions = '/admin/contracts/versions';
  static String adminContractVersionById(String id) =>
      '/admin/contracts/versions/$id';
  static String adminContractVersionPublish(String id) =>
      '/admin/contracts/versions/$id/publish';
  static String adminContractVersionArchive(String id) =>
      '/admin/contracts/versions/$id/archive';
  static String adminDisputeById(String id) => '/admin/disputes/$id';
  static String adminResolveDispute(String id) => '/admin/disputes/$id/resolve';
  static const String adminDepositClaims = '/admin/deposits/claims';
  static String adminResolveDepositClaim(String id) =>
      '/admin/deposits/claims/$id/resolve';
  static const String adminDeposits = '/admin/deposits';
  static String adminApproveDeposit(String id) => '/admin/deposits/$id/approve';
  static String adminRejectDeposit(String id) => '/admin/deposits/$id/reject';
  static const String adminPayouts = '/admin/payouts';
  static String adminApprovePayout(String id) => '/admin/payouts/$id/approve';
  static String adminRejectPayout(String id) => '/admin/payouts/$id/reject';
  static const String adminCoupons = '/admin/coupons';
  static String adminCouponById(String id) => '/admin/coupons/$id';
  static const String adminFlaggedInquiries = '/admin/inquiries/flagged';
  static String adminFlaggedInquiryAction(String id) =>
      '/admin/inquiries/flagged/$id/action';
  static const String adminInquiryThread = '/admin/inquiries/thread';
  static const String adminAuditLogs = '/admin/audit-logs';
  static const String adminFinancialConfig = '/admin/financial-config';
  static const String adminFinancesLedger = '/admin/finances/ledger';
  static const String escrowReleaseEligible = '/payments/escrow/release-eligible';
  static const String adminStaff = '/admin/staff';
  static String adminStaffRole(String id) => '/admin/staff/$id/role';
  static const String adminBroadcastNotification =
      '/admin/notifications/broadcast';
  static const String adminDirectNotification = '/admin/notifications/direct';
}

// --- Merged from dio_client.dart ---
/// Global navigator key used to reset navigation safely when a session expires (HTTP 401).
final GlobalKey<NavigatorState> appNavigatorKey = GlobalKey<NavigatorState>();

/// Normalized API exception carrying a user-friendly Arabic error message.
class ApiException implements Exception {
  final int? statusCode;
  final String message;
  final String? errorCode;

  const ApiException({
    this.statusCode,
    required this.message,
    this.errorCode,
  });

  @override
  String toString() => message;
}

/// Attaches the stored JWT (`Authorization: Bearer <token>`) to outgoing requests
/// and clears the local session when a protected endpoint returns HTTP 401.
class AuthInterceptor extends Interceptor {
  final VoidCallback? onUnauthorized;
  bool _isHandlingUnauthorized = false;

  AuthInterceptor({this.onUnauthorized});

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await CacheHelper.getToken();
    if (token != null && token.trim().isNotEmpty) {
      final cleanToken =
          token.startsWith('Bearer ') ? token.substring(7).trim() : token;
      options.headers['Authorization'] = 'Bearer $cleanToken';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final statusCode = err.response?.statusCode;
    final path = err.requestOptions.path;
    final responseErrorCode = err.response?.data is Map
        ? (err.response!.data['errorCode'] ?? '').toString()
        : '';

    final isAuthEndpoint = path.contains('/auth/login') ||
        path.contains('/auth/firebase') ||
        path.contains('/auth/link-firebase') ||
        path.contains('/auth/change-password') ||
        responseErrorCode == 'INVALID_CURRENT_PASSWORD';

    // Only log out if the 401 came from the currently active token
    final sentAuth =
        (err.requestOptions.headers['Authorization'] ?? '').toString().trim();
    final currentToken = ((await CacheHelper.getToken()) ?? '').trim();
    final expectedAuth = currentToken.isNotEmpty
        ? (currentToken.startsWith('Bearer ')
            ? currentToken
            : 'Bearer $currentToken')
        : '';
    final matchesCurrentSession =
        currentToken.isNotEmpty && sentAuth == expectedAuth;

    if (statusCode == 401 &&
        !isAuthEndpoint &&
        matchesCurrentSession &&
        !_isHandlingUnauthorized) {
      _isHandlingUnauthorized = true;
      try {
        await CacheHelper.clearSession();
        onUnauthorized?.call();
      } finally {
        Future<void>.delayed(const Duration(milliseconds: 500), () {
          _isHandlingUnauthorized = false;
        });
      }
    }
    handler.next(err);
  }
}

/// Converts NestJS error payloads (`messageAr` / `message`) and Dio network errors
/// into a consistent [ApiException] with an Arabic message for the UI layer.
class ErrorInterceptor extends Interceptor {
  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final statusCode = err.response?.statusCode;
    final data = err.response?.data;

    String? serverMessage;
    String? errorCode;

    if (data is Map<String, dynamic>) {
      errorCode = data['errorCode']?.toString();
      final msgAr = data['messageAr']?.toString().trim();
      final rawMsg = data['message'];

      if (msgAr != null && msgAr.isNotEmpty) {
        serverMessage = msgAr;
      } else if (rawMsg is String && rawMsg.trim().isNotEmpty) {
        serverMessage = rawMsg.trim();
      } else if (rawMsg is List && rawMsg.isNotEmpty) {
        serverMessage = rawMsg.first.toString();
      }
    }

    final resolvedMessage =
        serverMessage ?? _mapDioErrorToArabic(err, statusCode);

    final apiException = ApiException(
      statusCode: statusCode,
      message: resolvedMessage,
      errorCode: errorCode,
    );

    handler.next(err.copyWith(error: apiException, message: resolvedMessage));
  }

  String _mapDioErrorToArabic(DioException err, int? statusCode) {
    switch (err.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return 'انتهت مهلة الاتصال بالخادم، يرجى التأكد من الاتصال بالإنترنت والمحاولة مرة أخرى.';
      case DioExceptionType.connectionError:
        return 'تعذر الاتصال بالخادم (${ApiConstants.baseUrl}). تأكد من الاتصال بالإنترنت وتشغيل الخادم.';
      case DioExceptionType.cancel:
        return 'تم إلغاء الطلب.';
      default:
        break;
    }

    switch (statusCode) {
      case 400:
        return 'البيانات المدخلة غير مكتملة أو غير صالحة، يرجى المراجعة.';
      case 401:
        return 'انتهت صلاحية الجلسة أو لم يتم تسجيل الدخول، يرجى تسجيل الدخول مجدداً.';
      case 402:
        return 'الرصيد المتاح غير كافٍ لإتمام هذا الطلب.';
      case 403:
        return 'غير مصرح لك بتنفيذ هذا الإجراء بهذه الصلاحية.';
      case 404:
        return 'العنصر المطلوب غير موجود أو تم حذفه.';
      case 409:
        return 'يوجد تعارض في التواريخ أو البيانات المطلوبة.';
      case 429:
        return 'تم إرسال طلبات كثيرة خلال فترة قصيرة، يرجى الانتظار قليلاً.';
      case 500:
      case 502:
      case 503:
        return 'حدث خطأ داخلي في الخادم، يرجى المحاولة بعد قليل.';
      default:
        return 'حدث خطأ غير متوقع في الاتصال بالخادم.';
    }
  }
}

/// Centralized Dio HTTP client shared by all feature repositories.
/// Uses a clean two-interceptor chain: [AuthInterceptor] -> [ErrorInterceptor].
class DioClient {
  late final Dio _dio;
  VoidCallback? onUnauthorized;

  DioClient({this.onUnauthorized}) {
    _dio = Dio(
      BaseOptions(
        baseUrl: ApiConstants.baseUrl,
        connectTimeout: const Duration(seconds: 60),
        receiveTimeout: const Duration(seconds: 60),
        sendTimeout: const Duration(seconds: 60),
        contentType: Headers.jsonContentType,
        headers: const {'Accept': 'application/json'},
      ),
    );

    _dio.interceptors.addAll([
      InterceptorsWrapper(
        onError: (err, handler) async {
          final isAndroidDefault = !kIsWeb &&
              defaultTargetPlatform == TargetPlatform.android &&
              ApiConstants.baseUrl.startsWith('http://10.0.2.2:3000');
          final isConnectFail =
              err.type == DioExceptionType.connectionError ||
              err.type == DioExceptionType.connectionTimeout;
          final alreadyRetried = err.requestOptions.extra['_usbRetried'] == true;
          if (isAndroidDefault && isConnectFail && !alreadyRetried) {
            const usbOrigin = 'http://127.0.0.1:3000';
            ApiConstants.setAndroidRuntimeOrigin(usbOrigin);
            _dio.options.baseUrl = '$usbOrigin/api/v1';
            final retryOpts = err.requestOptions
              ..baseUrl = '$usbOrigin/api/v1'
              ..extra['_usbRetried'] = true;
            try {
              final res = await _dio.fetch<dynamic>(retryOpts);
              return handler.resolve(res);
            } catch (_) {
              // Fall through to normal error handling
            }
          }
          handler.next(err);
        },
      ),
      AuthInterceptor(onUnauthorized: () => onUnauthorized?.call()),
      ErrorInterceptor(),
    ]);
  }

  Dio get dio => _dio;

  /// Extracts a list of JSON maps whether returned directly or wrapped in `data`/`items`.
  static List<Map<String, dynamic>> extractList(dynamic raw) {
    final List<dynamic> items;
    if (raw is List) {
      items = raw;
    } else if (raw is Map<String, dynamic>) {
      items = (raw['data'] as List?) ?? (raw['items'] as List?) ?? const [];
    } else {
      items = const [];
    }
    return items.whereType<Map<String, dynamic>>().toList();
  }

  /// Extracts a JSON object whether returned directly or wrapped in `data`.
  static Map<String, dynamic> extractMap(dynamic raw) {
    if (raw is Map<String, dynamic>) {
      final inner = raw['data'];
      if (inner is Map<String, dynamic>) {
        return inner;
      }
      return raw;
    }
    return const <String, dynamic>{};
  }

  /// Extracts a clean Arabic error message from any exception caught inside Cubits.
  static String extractErrorMessage(Object error) {
    if (error is ApiException) {
      return error.message;
    }
    if (error is DioException) {
      if (error.error is ApiException) {
        return (error.error as ApiException).message;
      }
      if (error.message != null && error.message!.trim().isNotEmpty) {
        return error.message!;
      }
    }
    return 'تعذر إتمام العملية، يرجى المحاولة مرة أخرى.';
  }
}
