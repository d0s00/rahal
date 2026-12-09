import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../../../core/config/firebase_bootstrap.dart';
import '../../../core/network/dio_client.dart';

// --- Merged from user_model.dart ---
// نماذج البيانات (Models) لميزة المصادقة وحسابات المستخدمين (UserModel, AuthResponseModel, PublicUserReviewModel, PublicUserProfileModel): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
/// نموذج بيانات المستخدم المطابق لعقد الـ Backend DTO (`SerializedAuthProfileDto`).
/// User data model parsed manually from server responses without fake defaults.
class UserModel {
  final String id;
  final String fullName;
  final String email;
  final String phoneNumber;
  final String role;
  final String gender;
  final String governorate;
  final bool isKycVerified;
  final double trustScore;
  final String avatarInitials;
  final String avatarUrl;
  final double availableWalletBalance;
  final double escrowHeldBalance;
  final String bioAr;
  final String emergencyContactPhone;
  final String preferredPayoutMethod;
  final String preferredPayoutHandle;
  final String bankBeneficiaryName;
  final String specialCaseType;
  final String specialCaseInstitution;
  final bool hasSupplementaryDocument;
  final String authProvider;
  final bool hasPassword;
  final String nationalIdMasked;
  final String kycStatus;
  final String accountStatus;
  final String adminRoleTier;
  final List<String> adminPermissions;

  const UserModel({
    required this.id,
    required this.fullName,
    required this.email,
    required this.phoneNumber,
    required this.role,
    required this.gender,
    required this.governorate,
    required this.isKycVerified,
    required this.trustScore,
    required this.avatarInitials,
    this.avatarUrl = '',
    this.availableWalletBalance = 0.0,
    this.escrowHeldBalance = 0.0,
    this.bioAr = '',
    this.emergencyContactPhone = '',
    this.preferredPayoutMethod = 'INSTAPAY',
    this.preferredPayoutHandle = '',
    this.bankBeneficiaryName = '',
    this.specialCaseType = '',
    this.specialCaseInstitution = '',
    this.hasSupplementaryDocument = false,
    this.authProvider = 'phone',
    this.hasPassword = true,
    this.nationalIdMasked = '',
    this.kycStatus = 'pending',
    this.accountStatus = 'active',
    this.adminRoleTier = '',
    this.adminPermissions = const [],
  });

  static const Map<String, List<String>> defaultTierPermissions = {
    'super_admin': [
      'manage_users',
      'manage_properties',
      'manage_disputes',
      'manage_finances',
      'manage_financial_config',
      'manage_notifications',
      'view_audit_logs',
      'manage_staff',
    ],
    'finance_admin': [
      'manage_finances',
      'manage_financial_config',
      'view_audit_logs',
    ],
    'trust_safety_admin': [
      'manage_users',
      'manage_properties',
      'manage_disputes',
      'view_audit_logs',
    ],
    'ops_moderator': ['manage_properties', 'manage_notifications'],
  };

  static List<String> defaultPermissionsForTier(String tier) {
    final normalized = tier.trim().toLowerCase();
    return defaultTierPermissions[normalized] ??
        defaultTierPermissions['ops_moderator']!;
  }

  bool get isRootSuperAdmin {
    if (role.toUpperCase() != 'SUPER_ADMIN') return false;
    final tier = adminRoleTier.trim().toLowerCase();
    if (tier.isNotEmpty && tier != 'super_admin') return false;
    if (adminPermissions.isNotEmpty) {
      return adminPermissions.contains('manage_staff');
    }
    return true;
  }

  List<String> get effectiveAdminPermissions {
    if (role.toUpperCase() != 'SUPER_ADMIN') return const [];
    if (adminPermissions.isNotEmpty) return adminPermissions;
    final tier = adminRoleTier.trim().toLowerCase();
    return defaultPermissionsForTier(tier.isEmpty ? 'super_admin' : tier);
  }

  bool hasAdminPermission(String permission) {
    if (role.toUpperCase() != 'SUPER_ADMIN') return false;
    return effectiveAdminPermissions.contains(permission);
  }

  bool hasAnyAdminPermission(List<String> permissions) {
    if (permissions.isEmpty) return isAdmin;
    return permissions.any(hasAdminPermission);
  }

  /// توحيد صيغة الدور القادمة من الخادم (`userRole` أو `role`) إلى صيغة موحدة كبيرة الأحرف.
  static String normalizeRole(dynamic rawUserRole, dynamic rawRole) {
    final candidate =
        (rawUserRole ?? rawRole ?? '').toString().trim().toUpperCase();
    if (candidate == 'ADMIN' || candidate == 'SUPER_ADMIN') {
      return 'SUPER_ADMIN';
    }
    if (candidate == 'HOST') {
      return 'HOST';
    }
    return 'GUEST';
  }

  /// تحويل كائن JSON القادم من الخادم يدوياً إلى UserModel دون افتراض قيم وهمية.
  /// Manual null-safe JSON deserialization matching NestJS SerializedAuthProfileDto.
  factory UserModel.fromJson(Map<String, dynamic> json) {
    final kycVerified =
        json['isKycVerified'] == true || json['isVerified'] == true;
    return UserModel(
      id: (json['id'] ?? json['userId'] ?? '').toString(),
      fullName: (json['fullNameAr'] ?? json['fullName'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      phoneNumber: (json['phoneNumber'] ?? json['phone'] ?? '').toString(),
      role: normalizeRole(json['userRole'], json['role']),
      gender: (json['gender'] ?? '').toString().toLowerCase(),
      governorate:
          (json['governorateAr'] ?? json['governorate'] ?? '').toString(),
      isKycVerified: kycVerified,
      trustScore: _toDouble(json['trustScore']),
      avatarInitials: (json['avatarInitials'] ?? '').toString(),
      avatarUrl: (json['avatarUrl'] ?? '').toString(),
      availableWalletBalance: _toDouble(
        json['availableWalletBalance'] ?? json['availableBalanceEgp'],
      ),
      escrowHeldBalance: _toDouble(json['escrowHeldBalance']),
      bioAr: (json['bioAr'] ?? '').toString(),
      emergencyContactPhone: (json['emergencyContactPhone'] ?? '').toString(),
      preferredPayoutMethod:
          (json['preferredPayoutMethod'] ?? 'INSTAPAY').toString(),
      preferredPayoutHandle: (json['preferredPayoutHandle'] ?? '').toString(),
      bankBeneficiaryName: (json['bankBeneficiaryName'] ?? '').toString(),
      specialCaseType: (json['specialCaseType'] ?? '').toString(),
      specialCaseInstitution:
          (json['specialCaseInstitution'] ?? '').toString(),
      hasSupplementaryDocument: json['hasSupplementaryDocument'] == true ||
          (json['specialCaseDocUrl'] ?? '').toString().isNotEmpty,
      authProvider: (json['authProvider'] ?? 'phone').toString().toLowerCase(),
      hasPassword: json['hasPassword'] != false,
      nationalIdMasked: (json['nationalIdMasked'] ?? '').toString(),
      kycStatus: (json['kycStatus'] ?? (kycVerified ? 'verified' : 'pending'))
          .toString()
          .toLowerCase(),
      accountStatus: (json['accountStatus'] ?? 'active').toString(),
      adminRoleTier: (json['adminRoleTier'] ?? json['adminTier'] ?? '')
          .toString()
          .toLowerCase(),
      adminPermissions: json['adminPermissions'] is List
          ? (json['adminPermissions'] as List)
              .map((e) => e.toString())
              .toList()
          : const [],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'fullName': fullName,
      'email': email,
      'phoneNumber': phoneNumber,
      'userRole': role,
      'gender': gender,
      'governorate': governorate,
      'isKycVerified': isKycVerified,
      'trustScore': trustScore,
      'avatarInitials': avatarInitials,
      'avatarUrl': avatarUrl,
      'adminRoleTier': adminRoleTier,
      'adminPermissions': adminPermissions,
    };
  }

  String get roleLabelAr {
    switch (role) {
      case 'SUPER_ADMIN':
        return 'مدير النظام (رقابة)';
      case 'HOST':
        return 'مُضيف (مالك سكن)';
      default:
        return 'طالب / مستأجر';
    }
  }

  bool get isGuest => role == 'GUEST';
  bool get isHost => role == 'HOST';
  bool get isAdmin => role == 'SUPER_ADMIN';

  static double _toDouble(dynamic value) {
    if (value is num) return value.toDouble();
    return double.tryParse(value?.toString() ?? '') ?? 0.0;
  }
}

/// نموذج استجابة المصادقة المحتوي على بيانات المستخدم ورمز الوصول JWT.
/// Auth response wrapper pairing UserModel with its signed JWT accessToken.
class AuthResponseModel {
  final UserModel user;
  final String accessToken;

  const AuthResponseModel({
    required this.user,
    required this.accessToken,
  });

  factory AuthResponseModel.fromJson(Map<String, dynamic> json) {
    final userJson = (json['user'] as Map<String, dynamic>?) ?? {};
    final token = (json['accessToken'] ?? '').toString();
    return AuthResponseModel(
      user: UserModel.fromJson(userJson),
      accessToken: token,
    );
  }
}

class PublicUserReviewModel {
  final String id;
  final String propertyId;
  final String propertyTitleAr;
  final String authorName;
  final int? rating;
  final String content;
  final String createdAt;

  const PublicUserReviewModel({
    required this.id,
    required this.propertyId,
    required this.propertyTitleAr,
    required this.authorName,
    this.rating,
    required this.content,
    required this.createdAt,
  });

  factory PublicUserReviewModel.fromJson(Map<String, dynamic> json) {
    final rawDate = (json['createdAtIso'] ?? json['createdAt'] ?? '').toString();
    final ratingRaw = json['rating'];
    return PublicUserReviewModel(
      id: (json['id'] ?? '').toString(),
      propertyId: (json['propertyId'] ?? '').toString(),
      propertyTitleAr: (json['propertyTitleAr'] ?? '').toString(),
      authorName: (json['authorName'] ?? '').toString(),
      rating: ratingRaw is num ? ratingRaw.toInt() : null,
      content: (json['content'] ?? '').toString(),
      createdAt: rawDate.length >= 10 ? rawDate.substring(0, 10) : rawDate,
    );
  }
}

class PublicUserProfileModel {
  final String userId;
  final String fullNameAr;
  final String role;
  final bool isVerified;
  final String kycStatus;
  final double trustScore;
  final double averageRating;
  final int reviewsCount;
  final int propertiesCount;
  final int completedStaysCount;
  final String governorateAr;
  final String avatarInitials;
  final List<Map<String, dynamic>> rawProperties;
  final List<PublicUserReviewModel> reviews;

  const PublicUserProfileModel({
    required this.userId,
    required this.fullNameAr,
    required this.role,
    required this.isVerified,
    required this.kycStatus,
    required this.trustScore,
    required this.averageRating,
    required this.reviewsCount,
    required this.propertiesCount,
    required this.completedStaysCount,
    required this.governorateAr,
    required this.avatarInitials,
    required this.rawProperties,
    required this.reviews,
  });

  factory PublicUserProfileModel.fromJson(Map<String, dynamic> json) {
    final rawProps = (json['properties'] as List?) ?? const [];
    final rawReviews = (json['reviews'] as List?) ?? const [];
    return PublicUserProfileModel(
      userId: (json['userId'] ?? '').toString(),
      fullNameAr: (json['fullNameAr'] ?? '').toString(),
      role: UserModel.normalizeRole(json['role'], json['role']),
      isVerified: json['isVerified'] == true,
      kycStatus: (json['kycStatus'] ?? 'pending').toString(),
      trustScore: UserModel._toDouble(json['trustScore']),
      averageRating: UserModel._toDouble(json['averageRating']),
      reviewsCount: (json['reviewsCount'] as num?)?.toInt() ?? 0,
      propertiesCount: (json['propertiesCount'] as num?)?.toInt() ?? 0,
      completedStaysCount: (json['completedStaysCount'] as num?)?.toInt() ?? 0,
      governorateAr: (json['governorateAr'] ?? '').toString(),
      avatarInitials: (json['avatarInitials'] ?? '').toString(),
      rawProperties: rawProps.whereType<Map<String, dynamic>>().toList(),
      reviews: rawReviews
          .whereType<Map<String, dynamic>>()
          .map(PublicUserReviewModel.fromJson)
          .toList(),
    );
  }
}

// --- Merged from auth_repository.dart ---
// مستودع الاتصال بالـ API لميزة المصادقة وحسابات المستخدمين (FirebaseAuthExchangeResponse, AuthRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.


/// نتيجة تبادل رمز Firebase ID Token: إما دخول مباشر أو استكمال بيانات لمستخدم جديد.
class FirebaseAuthExchangeResponse {
  final bool needsRegistration;
  final String? onboardingToken;
  final String? prefillEmail;
  final String? prefillFullName;
  final String? prefillAvatarUrl;
  final AuthResponseModel? authResponse;
  final bool requiresKyc;

  const FirebaseAuthExchangeResponse({
    required this.needsRegistration,
    this.onboardingToken,
    this.prefillEmail,
    this.prefillFullName,
    this.prefillAvatarUrl,
    this.authResponse,
    this.requiresKyc = false,
  });
}

/// مستودع المصادقة: الوسيط بين طبقة الشبكة (Dio) وطبقة المنطق (AuthCubit).
/// AuthRepository: abstracts authentication REST endpoints.
class AuthRepository {
  final DioClient _dioClient;

  AuthRepository(this._dioClient);

  /// تسجيل الدخول عبر البريد الإلكتروني أو رقم الهاتف المصري وإرجاع التوكن وملف المستخدم.
  /// Sends email or Egyptian phone payload to POST /auth/login and parses JWT + UserModel.
  Future<AuthResponseModel> login({
    required String identifier,
    String? password,
  }) async {
    final clean = identifier.trim();
    final isEmail = clean.contains('@');

    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.login,
      data: {
        if (isEmail) 'email': clean else 'phoneNumber': clean,
        if (password != null && password.trim().isNotEmpty)
          'password': password.trim(),
      },
    );

    return AuthResponseModel.fromJson(response.data ?? const {});
  }

  static bool _googleSignInInitialized = false;

  /// Optional Web OAuth Client ID (`client_type: 3` from `google-services.json`) for Android
  /// so GoogleSignIn returns a valid `idToken` for FirebaseAuth credential exchange.
  /// Provide at build/run time via `--dart-define=GOOGLE_SERVER_CLIENT_ID=...`.
  static const String _googleServerClientId = String.fromEnvironment(
    'GOOGLE_SERVER_CLIENT_ID',
    defaultValue: '',
  );

  /// تبادل رمز Firebase ID Token مع خادم NestJS عبر `POST /auth/firebase`.
  /// يُرجع إما جلسة دخول كاملة (للمستخدم المسجل) أو بيانات `onboardingToken` لاستكمال تسجيل المستخدم الجديد.
  Future<FirebaseAuthExchangeResponse> signInWithFirebaseToken({
    required String idToken,
    String? role,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.firebaseAuth,
      data: {
        'idToken': idToken,
        if (role != null && role.trim().isNotEmpty) 'role': role.trim(),
      },
    );
    final data = response.data ?? const <String, dynamic>{};
    final needsRegistration = data['needsRegistration'] == true;
    if (needsRegistration) {
      final prefill =
          (data['prefill'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
      return FirebaseAuthExchangeResponse(
        needsRegistration: true,
        onboardingToken: (data['onboardingToken'] ?? '').toString(),
        prefillEmail: (prefill['email'] ?? '').toString(),
        prefillFullName: (prefill['fullName'] ?? '').toString(),
        prefillAvatarUrl: prefill['avatarUrl']?.toString(),
      );
    }
    return FirebaseAuthExchangeResponse(
      needsRegistration: false,
      authResponse: AuthResponseModel.fromJson(data),
      requiresKyc: data['requiresKyc'] == true,
    );
  }

  /// استكمال بيانات مستخدم Google الجديد عبر `POST /auth/firebase/complete-registration`.
  Future<AuthResponseModel> completeFirebaseRegistration({
    required String onboardingToken,
    required String fullName,
    required String phoneNumber,
    required String role,
    required String gender,
    String? password,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.firebaseCompleteRegistration,
      data: {
        'onboardingToken': onboardingToken,
        'fullName': fullName.trim(),
        'phoneNumber': phoneNumber.trim(),
        'role': role,
        'gender': gender,
        if (password != null && password.trim().isNotEmpty)
          'password': password.trim(),
      },
    );
    return AuthResponseModel.fromJson(response.data ?? const {});
  }

  /// ربط وتوثيق حساب Google للمستخدم الحالي المسجل دخول عبر `POST /auth/link-firebase`.
  Future<UserModel> linkFirebaseAccount({required String idToken}) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.linkFirebase,
      data: {'idToken': idToken},
    );
    final data = response.data ?? const <String, dynamic>{};
    final userJson =
        (data['user'] as Map<String, dynamic>?) ?? data;
    return UserModel.fromJson(userJson);
  }

  /// مصادقة المستخدم بحساب Google الحقيقي عبر Firebase وإرجاع الـ Firebase ID Token.
  /// يُرجع `null` في حال قام المستخدم بإلغاء نافذة تسجيل الدخول.
  Future<String?> obtainFirebaseGoogleIdToken() async {
    if (!FirebaseBootstrap.isReady) {
      await FirebaseBootstrap.initSafely();
    }
    if (!FirebaseBootstrap.isReady) {
      throw Exception(
        'لم يتم ربط إعدادات Firebase بعد. يرجى إضافة google-services.json أو تشغيل flutterfire configure.',
      );
    }

    try {
      UserCredential userCredential;

      if (kIsWeb) {
        final provider = GoogleAuthProvider()
          ..addScope('email')
          ..addScope('profile')
          ..setCustomParameters({'prompt': 'select_account'});
        userCredential = await FirebaseAuth.instance.signInWithPopup(provider);
      } else if (defaultTargetPlatform == TargetPlatform.android ||
          defaultTargetPlatform == TargetPlatform.iOS) {
        if (!_googleSignInInitialized) {
          await GoogleSignIn.instance.initialize(
            serverClientId: _googleServerClientId.isNotEmpty
                ? _googleServerClientId
                : null,
          );
          _googleSignInInitialized = true;
        }
        final GoogleSignInAccount account =
            await GoogleSignIn.instance.authenticate();
        final String? googleIdToken = account.authentication.idToken;
        if (googleIdToken == null || googleIdToken.isEmpty) {
          throw Exception(
            'تعذر الحصول على رمز التحقق من Google. تأكد من إضافة بصمة SHA-1 في Firebase Console.',
          );
        }
        final credential = GoogleAuthProvider.credential(
          idToken: googleIdToken,
        );
        userCredential = await FirebaseAuth.instance.signInWithCredential(
          credential,
        );
      } else {
        throw Exception(
          'تسجيل الدخول عبر Google متاح حالياً على تطبيق Android ونسخة الويب.',
        );
      }

      final firebaseIdToken = await userCredential.user?.getIdToken(true);
      if (firebaseIdToken == null || firebaseIdToken.isEmpty) {
        throw Exception('تعذر استخراج رمز التحقق من Firebase، يرجى المحاولة مجدداً.');
      }
      return firebaseIdToken;
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled ||
          e.code == GoogleSignInExceptionCode.interrupted) {
        return null;
      }
      throw Exception(
        'تعذر تسجيل الدخول بحساب Google (${e.description ?? e.code.name}).',
      );
    } on FirebaseAuthException catch (e) {
      if (e.code == 'popup-closed-by-user' ||
          e.code == 'cancelled-popup-request' ||
          e.code == 'user-cancelled') {
        return null;
      }
      if (e.code == 'network-request-failed') {
        throw Exception('تعذر الاتصال بالإنترنت، يرجى التحقق من الشبكة والمحاولة مجدداً.');
      }
      throw Exception(
        'فشل التحقق عبر Google (${e.message ?? e.code}).',
      );
    }
  }

  /// تسجيل الخروج من جلسة Firebase/Google إن وجدت (Best-effort).
  Future<void> signOutFirebaseAndGoogle() async {
    try {
      if (FirebaseBootstrap.isReady) {
        await FirebaseAuth.instance.signOut();
      }
    } catch (_) {}
    try {
      if (!kIsWeb && _googleSignInInitialized) {
        await GoogleSignIn.instance.signOut();
      }
    } catch (_) {}
  }

  /// إبطال رمز الجلسة (JWT) على الخادم قبل مسحه محلياً (Best-effort server-side revocation).
  Future<void> revokeServerSession() async {
    try {
      await _dioClient.dio.post<dynamic>(ApiConstants.logout);
    } catch (_) {
      // Never block user logout if offline or token already expired
    }
  }

  /// تسجيل حساب جديد (طالب أو مُضيف) عبر نقطة نهاية المصادقة وإصدار JWT فوري.
  /// Registers a new GUEST or HOST account via POST /auth/login and returns JWT + profile.
  Future<AuthResponseModel> register({
    required String fullName,
    String? email,
    required String phoneNumber,
    required String role,
    required String gender,
    String? governorate,
    String? password,
  }) async {
    final cleanEmail = (email ?? '').trim();
    final cleanGov = (governorate ?? '').trim();
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.register,
      data: {
        'fullName': fullName.trim(),
        if (cleanEmail.isNotEmpty) 'email': cleanEmail,
        'phoneNumber': phoneNumber.trim(),
        'role': role,
        'gender': gender,
        if (cleanGov.isNotEmpty) 'governorate': cleanGov,
        if (password != null && password.trim().isNotEmpty)
          'password': password.trim(),
      },
    );

    return AuthResponseModel.fromJson(response.data ?? const {});
  }

  /// جلب بيانات المستخدم الحالي الموثق باستخدام رمز JWT المخزن.
  /// Fetches authenticated user profile from GET /auth/me using Bearer JWT.
  Future<UserModel> getCurrentUser() async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.me,
    );
    return UserModel.fromJson(response.data ?? const {});
  }

  /// تحديث بيانات الملف الشخصي للمستخدم الحالي (`PATCH /auth/profile`).
  Future<UserModel> updateProfile({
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
    final response = await _dioClient.dio.patch<Map<String, dynamic>>(
      ApiConstants.profile,
      data: {
        if (fullName != null && fullName.trim().isNotEmpty)
          'fullName': fullName.trim(),
        if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
        if (phoneNumber != null && phoneNumber.trim().isNotEmpty)
          'phoneNumber': phoneNumber.trim(),
        if (role != null && role.trim().isNotEmpty) 'role': role.trim(),
        if (gender != null && gender.trim().isNotEmpty) 'gender': gender.trim(),
        if (governorate != null && governorate.trim().isNotEmpty)
          'governorate': governorate.trim(),
        if (bioAr != null) 'bioAr': bioAr.trim(),
        if (emergencyContactPhone != null &&
            emergencyContactPhone.trim().isNotEmpty)
          'emergencyContactPhone': emergencyContactPhone.trim(),
        if (preferredPayoutMethod != null &&
            preferredPayoutMethod.trim().isNotEmpty)
          'preferredPayoutMethod': preferredPayoutMethod.trim(),
        if (preferredPayoutHandle != null &&
            preferredPayoutHandle.trim().isNotEmpty)
          'preferredPayoutHandle': preferredPayoutHandle.trim(),
        if (bankBeneficiaryName != null &&
            bankBeneficiaryName.trim().isNotEmpty)
          'bankBeneficiaryName': bankBeneficiaryName.trim(),
        if (specialCaseType != null && specialCaseType.trim().isNotEmpty)
          'specialCaseType': specialCaseType.trim(),
        if (specialCaseInstitution != null)
          'specialCaseInstitution': specialCaseInstitution.trim(),
        if (avatarUrl != null && avatarUrl.trim().isNotEmpty)
          'avatarUrl': avatarUrl.trim(),
      },
    );
    return UserModel.fromJson(response.data ?? const {});
  }

  /// رفع الصورة الشخصية للمستخدم عبر المستودع بدلاً من استدعاء Dio في شاشة العرض.
  Future<String> uploadAvatar({
    required List<int> bytes,
    required String filename,
  }) async {
    const maxBytes = 10 * 1024 * 1024;
    if (bytes.isEmpty || bytes.length > maxBytes) {
      throw const ApiException(
        statusCode: 400,
        message: 'حجم الصورة غير صالح أو يتجاوز الحد المسموح (10 ميجابايت).',
      );
    }
    final safeName = filename.trim().isEmpty ? 'avatar.jpg' : filename.trim();
    final lower = safeName.toLowerCase();
    final subtype = lower.endsWith('.png')
        ? 'png'
        : lower.endsWith('.webp')
            ? 'webp'
            : 'jpeg';
    final formData = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: safeName,
        contentType: DioMediaType('image', subtype),
      ),
    });
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.uploadSingleImage,
      queryParameters: const {'prefix': 'avatar'},
      data: formData,
      options: Options(
        contentType: 'multipart/form-data',
        sendTimeout: const Duration(seconds: 60),
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    final url =
        (response.data?['url'] ?? response.data?['relativeUrl'] ?? '')
            .toString()
            .trim();
    if (url.isEmpty) {
      throw const ApiException(
        message: 'لم يُرجع الخادم رابط الصورة المرفوعة.',
      );
    }
    return url;
  }

  /// تعيين أو تغيير كلمة المرور للمستخدم الحالي (`POST /auth/change-password`).
  Future<UserModel> changePassword({
    String? currentPassword,
    required String newPassword,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.changePassword,
      data: {
        if (currentPassword != null && currentPassword.trim().isNotEmpty)
          'currentPassword': currentPassword.trim(),
        'newPassword': newPassword.trim(),
      },
    );
    return UserModel.fromJson(response.data ?? const {});
  }

  /// إغلاق الحساب نهائياً ورد الأرصدة المتاحة (`POST /auth/close-account`).
  Future<Map<String, dynamic>> closeAccount({String? reason}) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.closeAccount,
      data: {
        'confirmationPhrase': 'CLOSE_MY_ACCOUNT',
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
    return response.data ?? const {};
  }

  /// جلب الحسابات التجريبية المتاحة من الخادم (`GET /auth/demo-accounts`).
  Future<List<UserModel>> getDemoAccounts() async {
    final response = await _dioClient.dio.get<List<dynamic>>(
      ApiConstants.demoAccounts,
    );
    final raw = response.data ?? const <dynamic>[];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(UserModel.fromJson)
        .toList();
  }

  /// تسجيل الدخول السريع بحساب تجريبي وإصدار JWT موقّع (`POST /auth/switch-profile`).
  Future<AuthResponseModel> quickDemoLogin({
    String? accountId,
    String? role,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.switchProfile,
      data: {
        if (accountId != null && accountId.trim().isNotEmpty)
          'accountId': accountId.trim(),
        if (role != null && role.trim().isNotEmpty) 'role': role.trim(),
      },
    );
    return AuthResponseModel.fromJson(response.data ?? const {});
  }

  /// جلب الملف العام لمستخدم محدد (`GET /auth/users/:id/public-profile`).
  Future<PublicUserProfileModel> getPublicUserProfile(String userId) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.publicUserProfile(userId),
    );
    return PublicUserProfileModel.fromJson(response.data ?? const {});
  }
}

// --- Merged from kyc_repository.dart ---

// --- Merged from kyc_model.dart ---
// نماذج البيانات (Models) لميزة توثيق الهوية بالبطاقة القومية (KYC) (KycStageModel, KycStatusModel): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
/// نماذج بيانات التحقق الحي من الهوية الرقمية (`kyc/page.tsx`).
class KycStageModel {
  final String key;
  final String titleAr;
  final String instructionAr;

  const KycStageModel({
    required this.key,
    required this.titleAr,
    required this.instructionAr,
  });

  factory KycStageModel.fromJson(Map<String, dynamic> json) {
    return KycStageModel(
      key: (json['key'] ?? json['stageKey'] ?? '').toString(),
      titleAr: (json['titleAr'] ?? json['title'] ?? '').toString(),
      instructionAr:
          (json['instructionAr'] ?? json['descriptionAr'] ?? '').toString(),
    );
  }
}

class KycStatusModel {
  final bool isKycVerified;
  final String status;
  final String nationalIdMasked;
  final String fullNameOnId;
  final String governorate;
  final String birthDate;
  final String? rejectionReason;

  const KycStatusModel({
    this.isKycVerified = false,
    required this.status,
    required this.nationalIdMasked,
    required this.fullNameOnId,
    required this.governorate,
    required this.birthDate,
    this.rejectionReason,
  });

  factory KycStatusModel.fromJson(Map<String, dynamic> json) {
    final normalizedStatus =
        (json['status'] ?? 'UNSUBMITTED').toString().toUpperCase();
    final verifiedFlag =
        json['isKycVerified'] == true || normalizedStatus == 'VERIFIED';

    return KycStatusModel(
      isKycVerified: verifiedFlag,
      status: normalizedStatus,
      nationalIdMasked: (json['nationalIdMasked'] ?? '').toString(),
      fullNameOnId: (json['fullNameOnId'] ?? json['fullName'] ?? '').toString(),
      governorate: (json['governorateOnId'] ?? json['governorate'] ?? '').toString(),
      birthDate: (json['birthDate'] ?? '').toString(),
      rejectionReason: json['rejectionReason']?.toString(),
    );
  }

  bool get isVerified => isKycVerified || status == 'VERIFIED';
  bool get isPending => status == 'PENDING';
  bool get isRejected => status == 'REJECTED';
  bool get isNotSubmitted =>
      status == 'NOT_SUBMITTED' || status == 'UNSUBMITTED' || status.isEmpty;
}

// --- Merged from kyc_repository.dart ---
// مستودع الاتصال بالـ API لميزة توثيق الهوية بالبطاقة القومية (KYC) (KycRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.


/// مستودع التحقق من الهوية الرقمية KYC: يتواصل مع `/kyc/*`.
class KycRepository {
  final DioClient _dioClient;

  KycRepository(this._dioClient);

  Future<List<KycStageModel>> getStages() async {
    final response = await _dioClient.dio.get<dynamic>(ApiConstants.kycStages);
    return DioClient.extractList(response.data)
        .map(KycStageModel.fromJson)
        .toList();
  }

  Future<KycStatusModel> getStatus() async {
    final response = await _dioClient.dio.get<dynamic>(ApiConstants.kycStatus);
    return KycStatusModel.fromJson(DioClient.extractMap(response.data));
  }

  Future<KycStatusModel> submitLiveVerification({
    required String nationalId,
    required String fullNameOnId,
    required String idFrontMedia,
    required String idBackMedia,
    required String selfieLiveMedia,
    String? intentProofMedia,
    String? intentProofType,
  }) async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.kycLiveVerify,
      data: {
        'nationalId': nationalId.trim(),
        'fullName': fullNameOnId.trim(),
        'fullNameOnId': fullNameOnId.trim(),
        'idFrontImage': idFrontMedia,
        'idBackImage': idBackMedia,
        'selfieLiveImage': selfieLiveMedia,
        if (intentProofMedia != null && intentProofMedia.trim().isNotEmpty)
          'intentProofImage': intentProofMedia,
        if (intentProofType != null && intentProofType.trim().isNotEmpty)
          'intentProofType': intentProofType,
      },
    );
    return KycStatusModel.fromJson(DioClient.extractMap(response.data));
  }

  /// رفع مستند تكميلي داخلي (كارنيه الجامعة / إثبات الحالة المرضية) بشكل خاص بالإدارة فقط.
  Future<Map<String, dynamic>> uploadSupplementaryDocument({
    required List<int> bytes,
    required String filename,
    required String specialCaseType,
    String? specialCaseInstitution,
  }) async {
    const maxBytes = 10 * 1024 * 1024;
    if (bytes.isEmpty || bytes.length > maxBytes) {
      throw const ApiException(
        statusCode: 400,
        message: 'حجم المستند غير صالح أو يتجاوز الحد المسموح (10 ميجابايت).',
      );
    }
    final safeName =
        filename.trim().isEmpty ? 'supplementary-doc.jpg' : filename.trim();
    final lower = safeName.toLowerCase();
    final subtype = lower.endsWith('.png')
        ? 'png'
        : lower.endsWith('.webp')
            ? 'webp'
            : 'jpeg';
    final formData = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: safeName,
        contentType: DioMediaType('image', subtype),
      ),
      'specialCaseType': specialCaseType.trim(),
      if (specialCaseInstitution != null &&
          specialCaseInstitution.trim().isNotEmpty)
        'specialCaseInstitution': specialCaseInstitution.trim(),
    });
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.kycSupplementaryDocument,
      data: formData,
      options: Options(
        contentType: 'multipart/form-data',
        sendTimeout: const Duration(seconds: 60),
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    return DioClient.extractMap(response.data);
  }
}

// --- Merged from notification_repository.dart ---

// --- Merged from notification_model.dart ---
// نماذج البيانات (Models) لميزة الإشعارات والتنبيهات اللحظية (NotificationItemModel, NotificationsBundle): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
/// نموذج بيانات الإشعار الفوري في منصة رحال (`RahalNotificationItem`).
/// Manual null-safe notification model matching GET /api/v1/notifications.
class NotificationItemModel {
  final String id;
  final String userId;
  final String type;
  final String titleAr;
  final String bodyAr;
  final String actionUrl;
  final String? bookingId;
  final String? propertyId;
  final bool isRead;
  final bool isPinned;
  final String createdAt;

  const NotificationItemModel({
    required this.id,
    required this.userId,
    required this.type,
    required this.titleAr,
    required this.bodyAr,
    required this.actionUrl,
    this.bookingId,
    this.propertyId,
    required this.isRead,
    required this.isPinned,
    required this.createdAt,
  });

  factory NotificationItemModel.fromJson(Map<String, dynamic> json) {
    return NotificationItemModel(
      id: (json['id'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      type: (json['type'] ?? 'SYSTEM').toString(),
      titleAr: (json['titleAr'] ?? '').toString(),
      bodyAr: (json['bodyAr'] ?? '').toString(),
      actionUrl: (json['actionUrl'] ?? '/').toString(),
      bookingId: json['bookingId']?.toString(),
      propertyId: json['propertyId']?.toString(),
      isRead: json['isRead'] == true,
      isPinned: json['isPinned'] == true,
      createdAt: _formatDate((json['createdAt'] ?? '').toString()),
    );
  }

  NotificationItemModel copyWith({bool? isRead}) {
    return NotificationItemModel(
      id: id,
      userId: userId,
      type: type,
      titleAr: titleAr,
      bodyAr: bodyAr,
      actionUrl: actionUrl,
      bookingId: bookingId,
      propertyId: propertyId,
      isRead: isRead ?? this.isRead,
      isPinned: isPinned,
      createdAt: createdAt,
    );
  }

  static String _formatDate(String raw) {
    final trimmed = raw.trim();
    if (trimmed.contains('T')) {
      final parsed = DateTime.tryParse(trimmed)?.toLocal();
      if (parsed != null) {
        final y = parsed.year.toString().padLeft(4, '0');
        final m = parsed.month.toString().padLeft(2, '0');
        final d = parsed.day.toString().padLeft(2, '0');
        final h = parsed.hour.toString().padLeft(2, '0');
        final min = parsed.minute.toString().padLeft(2, '0');
        return '$y-$m-$d $h:$min';
      }
    }
    if (trimmed.length >= 16) return trimmed.substring(0, 16).replaceAll('T', ' ');
    if (trimmed.length >= 10) return trimmed.substring(0, 10);
    return trimmed;
  }
}

class NotificationsBundle {
  final List<NotificationItemModel> items;
  final int unreadCount;
  final int pinnedPendingBookingsCount;

  const NotificationsBundle({
    required this.items,
    required this.unreadCount,
    required this.pinnedPendingBookingsCount,
  });

  factory NotificationsBundle.fromJson(Map<String, dynamic> json) {
    final rawItems = (json['items'] as List?) ?? const [];
    final items = rawItems
        .whereType<Map<String, dynamic>>()
        .map(NotificationItemModel.fromJson)
        .toList();
    final unreadRaw = json['unreadCount'];
    final unread = unreadRaw is int
        ? unreadRaw
        : items.where((i) => !i.isRead).length;
    final pinnedRaw = json['pinnedPendingBookingsCount'];
    final pinned = pinnedRaw is int ? pinnedRaw : 0;

    return NotificationsBundle(
      items: items,
      unreadCount: unread,
      pinnedPendingBookingsCount: pinned,
    );
  }
}

// --- Merged from notification_repository.dart ---
// مستودع الاتصال بالـ API لميزة الإشعارات والتنبيهات اللحظية (NotificationRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.

/// مستودع الإشعارات: يتصل بنقاط النهاية الحقيقية `/notifications`.
class NotificationRepository {
  final DioClient _dioClient;

  NotificationRepository(this._dioClient);

  Future<NotificationsBundle> getNotifications() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.notifications,
    );
    final raw = response.data;
    if (raw is List) {
      final list = raw
          .whereType<Map<String, dynamic>>()
          .map(NotificationItemModel.fromJson)
          .toList();
      return NotificationsBundle(
        items: list,
        unreadCount: list.where((e) => !e.isRead).length,
        pinnedPendingBookingsCount: 0,
      );
    }
    return NotificationsBundle.fromJson(DioClient.extractMap(raw));
  }

  Future<void> markAsRead(String id) async {
    await _dioClient.dio.patch<dynamic>(ApiConstants.notificationRead(id));
  }

  Future<void> markAllAsRead() async {
    await _dioClient.dio.patch<dynamic>(ApiConstants.notificationsReadAll);
  }
}
