// مساعد التخزين المحلي الآمن: بيحفظ توكن JWT مشفر في FlutterSecureStorage على الموبايل
// وبيخزن بيانات الجلسة الأساسية في SharedPreferences للوصول السريع.
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// غلاف التخزين المحلي الآمن: يخزن رمز JWT في FlutterSecureStorage (مشفر)
/// ويخزن البيانات الوصفية غير الحساسة في SharedPreferences مع كاش متزامن بالذاكرة.
class CacheHelper {
  CacheHelper._();

  static SharedPreferences? _prefs;
  static String? _cachedToken;

  static const FlutterSecureStorage _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(),
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
  );

  static const String _keyToken = 'rahal_access_token';
  static const String _keyUserId = 'rahal_user_id';
  static const String _keyName = 'rahal_user_name';
  static const String _keyEmail = 'rahal_user_email';
  static const String _keyPhone = 'rahal_user_phone';
  static const String _keyRole = 'rahal_user_role';
  static const String _keyGender = 'rahal_user_gender';
  static const String _keyAdminTier = 'rahal_admin_role_tier';
  static const String _keyAdminPerms = 'rahal_admin_permissions';

  /// تهيئة SharedPreferences واسترجاع رمز JWT المشفر مرة واحدة قبل تشغيل التطبيق في main.dart.
  /// Must be awaited in main() before building the widget tree.
  static Future<void> init() async {
    _prefs ??= await SharedPreferences.getInstance();
    if (kIsWeb) {
      _cachedToken = _prefs?.getString(_keyToken);
      return;
    }
    try {
      String? secureToken = await _secureStorage.read(key: _keyToken);
      // One-time transparent migration from legacy plaintext SharedPreferences
      final legacyToken = _prefs?.getString(_keyToken);
      if ((secureToken == null || secureToken.trim().isEmpty) &&
          legacyToken != null &&
          legacyToken.trim().isNotEmpty) {
        await _secureStorage.write(key: _keyToken, value: legacyToken);
        secureToken = legacyToken;
      }
      if (legacyToken != null) {
        await _prefs?.remove(_keyToken);
      }
      _cachedToken = secureToken;
    } catch (_) {
      _cachedToken = null;
    }
  }

  /// حفظ بيانات جلسة المستخدم بعد تسجيل الدخول بنجاح (التوكن مشفر عبر Keystore/Keychain).
  static Future<void> saveSession({
    required String token,
    required String userId,
    required String fullName,
    required String email,
    required String phone,
    required String role,
    String gender = 'male',
    String adminRoleTier = '',
    List<String> adminPermissions = const [],
  }) async {
    await init();
    final prefs = _prefs!;
    _cachedToken = token;
    if (kIsWeb) {
      await prefs.setString(_keyToken, token);
    } else {
      await _secureStorage.write(key: _keyToken, value: token);
      await prefs.remove(_keyToken);
    }
    await prefs.setString(_keyUserId, userId);
    await prefs.setString(_keyName, fullName);
    await prefs.setString(_keyEmail, email);
    await prefs.setString(_keyPhone, phone);
    await prefs.setString(_keyRole, role.toUpperCase());
    await prefs.setString(_keyGender, gender);
    await prefs.setString(_keyAdminTier, adminRoleTier.trim().toLowerCase());
    await prefs.setStringList(_keyAdminPerms, adminPermissions);
  }

  static String? get token => _cachedToken;

  /// استرجاع رمز JWT المشفر بشكل غير متزامن من الذاكرة أو FlutterSecureStorage.
  static Future<String?> getToken() async {
    if (_cachedToken != null && _cachedToken!.trim().isNotEmpty) {
      return _cachedToken;
    }
    await init();
    return _cachedToken;
  }

  static String? get userId => _prefs?.getString(_keyUserId);
  static String? get fullName => _prefs?.getString(_keyName);
  static String? get email => _prefs?.getString(_keyEmail);
  static String? get phone => _prefs?.getString(_keyPhone);
  static String? get role => _prefs?.getString(_keyRole);
  static String get gender => _prefs?.getString(_keyGender) ?? 'male';
  static String get adminRoleTier => _prefs?.getString(_keyAdminTier) ?? '';
  static List<String> get adminPermissions =>
      _prefs?.getStringList(_keyAdminPerms) ?? const [];

  static bool get isLoggedIn => (_cachedToken ?? '').trim().isNotEmpty;

  /// مسح جميع بيانات الجلسة والتوكن المشفر عند تسجيل الخروج أو انتهاء صلاحية التوكن (401).
  static Future<void> clearSession() async {
    await init();
    final prefs = _prefs!;
    _cachedToken = null;
    if (!kIsWeb) {
      try {
        await _secureStorage.delete(key: _keyToken);
      } catch (_) {}
    }
    await prefs.remove(_keyToken);
    await prefs.remove(_keyUserId);
    await prefs.remove(_keyName);
    await prefs.remove(_keyEmail);
    await prefs.remove(_keyPhone);
    await prefs.remove(_keyRole);
    await prefs.remove(_keyGender);
    await prefs.remove(_keyAdminTier);
    await prefs.remove(_keyAdminPerms);
  }
}
