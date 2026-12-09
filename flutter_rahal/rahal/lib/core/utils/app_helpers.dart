import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../network/dio_client.dart';
import '../storage/cache_helper.dart';
import '../theme/app_theme.dart';

// --- Merged from arabic_search_helper.dart ---
// أداة مساعدة مشتركة في التطبيق (ArabicSearchHelper): دوال جاهزة بتستخدمها الشاشات المختلفة.
/// أدوات تطبيع النصوص العربية وأرقام الهواتف المصرية والبحث الذكي المتكافئة مع الباك-إند وReact.
/// Shared smart Arabic + Egyptian mobile phone normalization and multi-token search helper.
class ArabicSearchHelper {
  ArabicSearchHelper._();

  static const Map<String, String> _arabicIndicDigits = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
    '۰': '0',
    '۱': '1',
    '۲': '2',
    '۳': '3',
    '۴': '4',
    '۵': '5',
    '۶': '6',
    '۷': '7',
    '۸': '8',
    '۹': '9',
  };

  /// تطبيع الحروف العربية المتشابهة (أ/إ/آ -> ا، ة -> ه، ى -> ي، إزالة التشكيل وتوحيد الأرقام).
  static String normalize(String? input) {
    final raw = (input ?? '').trim();
    if (raw.isEmpty) return '';

    final buf = StringBuffer();
    for (var i = 0; i < raw.length; i++) {
      final ch = raw[i];
      buf.write(_arabicIndicDigits[ch] ?? ch);
    }

    return buf
        .toString()
        .toLowerCase()
        .replaceAll(RegExp(r'[\u064B-\u065F\u0670\u0640\u200E\u200F]'), '')
        .replaceAll(RegExp(r'[أإآٱ]'), 'ا')
        .replaceAll('ة', 'ه')
        .replaceAll('ى', 'ي')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
  }

  /// استخراج صيغ رقم الهاتف المصري البديلة (`010...` <-> `+2010...` <-> `2010...`).
  static List<String> extractPhoneVariants(String? input) {
    final digits = normalize(input).replaceAll(RegExp(r'[\s\-().]'), '');
    if (digits.isEmpty) return const [];
    final variants = <String>{digits};
    if (digits.startsWith('01')) {
      variants.add('+2$digits');
      variants.add('2$digits');
    } else if (digits.startsWith('+201')) {
      variants.add('0${digits.substring(3)}');
      variants.add(digits.substring(1));
    } else if (digits.startsWith('201')) {
      variants.add('+$digits');
      variants.add('0${digits.substring(2)}');
    }
    return variants.toList();
  }

  /// بناء نص تجميعي موحد مع إضافة الصيغ المكافئة لأرقام الهواتف.
  static String buildHaystack(Iterable<Object?> parts) {
    final chunks = <String>[];
    for (final part in parts) {
      if (part == null) continue;
      if (part is Iterable) {
        for (final sub in part) {
          if (sub != null) chunks.add(sub.toString());
        }
        continue;
      }
      final s = part.toString();
      chunks.add(s);
      if (RegExp(r'^\+?\d[\d\s\-()]{5,}$').hasMatch(s.trim())) {
        chunks.addAll(extractPhoneVariants(s));
      }
    }
    return normalize(chunks.join(' '));
  }

  /// التحقق من مطابقة جميع كلمات البحث (AND matching) مع تطبيع العربية والهواتف المصرية.
  static bool matches(Iterable<Object?> haystackParts, String? query) {
    final normQuery = normalize(query);
    if (normQuery.isEmpty) return true;

    final tokens = normQuery
        .split(RegExp(r'\s+'))
        .where((t) => t.isNotEmpty)
        .toSet();
    if (tokens.isEmpty) return true;

    final haystack = buildHaystack(haystackParts);
    if (haystack.isEmpty) return false;

    for (final tok in tokens) {
      if (haystack.contains(tok)) continue;
      if (RegExp(r'^\+?\d{3,}$').hasMatch(tok)) {
        final variants = extractPhoneVariants(tok);
        if (variants.any(haystack.contains)) continue;
      }
      return false;
    }
    return true;
  }
}

// --- Merged from chat_sanitizer.dart ---
// أداة مساعدة مشتركة في التطبيق (ChatSanitizationInspection, ChatSanitizer): دوال جاهزة بتستخدمها الشاشات المختلفة.
/// أداة فحص وتطهير محادثات الاستفسار الفورية (Pre-Booking Chat Sanitizer).
/// Exact Dart port of `frontend/src/lib/chat-sanitizer.ts` for real-time leakage prevention.
class ChatSanitizationInspection {
  final bool isClean;
  final String? violationType;
  final String? warningTitleAr;
  final String? warningMessageAr;
  final String? matchedSnippet;

  const ChatSanitizationInspection({
    required this.isClean,
    this.violationType,
    this.warningTitleAr,
    this.warningMessageAr,
    this.matchedSnippet,
  });
}

class ChatSanitizer {
  ChatSanitizer._();

  static const Map<String, String> _easternToWestern = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
  };

  static final List<RegExp> _spokenPatterns = [
    RegExp(
      r'(زيرو|صفر)\s*(عشرة|عشره|حداشر|إحداشر|احداشر|اتناشر|إتناشر|خمسة\s*عشر|خمستاشر)',
      caseSensitive: false,
    ),
    RegExp(r'(zero)\s*(ten|eleven|twelve|fifteen)', caseSensitive: false),
    RegExp(
      r'(?:(زيرو|صفر|واحد|اتنين|إتنين|اثنين|تلاتة|تلاته|ثلاثة|اربعة|أربعة|اربعه|خمسة|خمسه|ستة|سته|سبعة|سبعه|تمانية|تمانيه|ثمانية|تسعة|تسعه|عشرة|عشره|حداشر|اتناشر|خمستاشر)[\s،,-]*){3,}',
      caseSensitive: false,
    ),
  ];

  static final List<({RegExp regex, String label})> _offPlatformKeywords = [
    (
      regex: RegExp(
        r'واتس\s*اب|واتساب|وتساب|whatsapp|whats\s*app|w\.a\.me|wa\.me',
        caseSensitive: false,
      ),
      label: 'واتساب',
    ),
    (
      regex: RegExp(
        r'تليجرام|تلجرام|telegram|t\.me|فيسبوك|فيس\s*بوك|facebook|ماسنجر|messenger|انستجرام|instagram|سناب|snapchat|تيك\s*توك|tiktok',
        caseSensitive: false,
      ),
      label: 'منصة تواصل خارجية',
    ),
    (
      regex: RegExp(
        r'فودافون\s*كاش|vodafone\s*cash|اورانج\s*كاش|أورانج\s*كاش|orange\s*cash|اتصالات\s*كاش|etisalat\s*cash|وي\s*باي|we\s*pay|فوري|fawry|انستاباي|إنستاباي|انستا\s*باي|instapay|تحويل\s*بنكي|دفع\s*خارجي',
        caseSensitive: false,
      ),
      label: 'تحويل خارجي مباشر',
    ),
    (
      regex: RegExp(
        r'كاش\s*بره|بره\s*التطبيق|برا\s*التطبيق|خارج\s*التطبيق|خارج\s*المنصة|بدون\s*عمول[هة]|من\s*غير\s*التطبيق',
        caseSensitive: false,
      ),
      label: 'الدفع خارج المنصة',
    ),
    (
      regex: RegExp(
        r'كلمني\s*فون|رقمي\s*اهو|رن\s*عليا|اتصل\s*بيا|ابعت\s*رقمك|هات\s*رقمك|تليفوني',
        caseSensitive: false,
      ),
      label: 'تبادل أرقام الهواتف',
    ),
  ];

  static final RegExp _tatweelOrDiacritics = RegExp(r'[\u0640\u064B-\u065F]');
  static final RegExp _digitSeparators = RegExp(r'[\s\-._()]');
  static final RegExp _egyptianPhoneRegex = RegExp(r'(\+?20)?0?1[0125]\d{5,8}');
  static final RegExp _longDigitsRegex = RegExp(r'\d{8,}');
  static final RegExp _urlOrEmailRegex = RegExp(
    r'https?://|www\.|@[a-zA-Z0-9_]+\.[a-zA-Z]{2,}|[a-zA-Z0-9._%+-]+@(?:gmail|yahoo|outlook|hotmail|icloud)\.[a-zA-Z]{2,}',
    caseSensitive: false,
  );

  /// فحص نص رسالة الاستفسار فورياً للتأكد من خلوها من أرقام الهواتف ووسائل التواصل الخارجية.
  static ChatSanitizationInspection inspectInquiryMessage(String rawText) {
    if (rawText.trim().isEmpty) {
      return const ChatSanitizationInspection(isClean: true);
    }

    final stripped = rawText.replaceAll(_tatweelOrDiacritics, '');
    final buf = StringBuffer();
    for (final rune in stripped.runes) {
      final ch = String.fromCharCode(rune);
      buf.write(_easternToWestern[ch] ?? ch);
    }
    final normalizedDigits = buf.toString();
    final compactDigitsOnly = normalizedDigits.replaceAll(_digitSeparators, '');

    if (_egyptianPhoneRegex.hasMatch(compactDigitsOnly) ||
        _longDigitsRegex.hasMatch(compactDigitsOnly)) {
      return const ChatSanitizationInspection(
        isClean: false,
        violationType: 'egyptian_phone',
        warningTitleAr: 'تنبيه حماية: تم رصد رقم هاتف في الرسالة',
        warningMessageAr:
            'لحمايتك القانونية وضمان حقك في استرداد التأمين عبر محفظة الضمان (Escrow)، يُحظر مشاركة أرقام الهواتف قبل تأكيد الحجز. سيظهر لك رقم المضيف والعنوان التفصيلي تلقائياً فور الموافقة على الحجز.',
      );
    }

    for (final pattern in _spokenPatterns) {
      if (pattern.hasMatch(normalizedDigits)) {
        return const ChatSanitizationInspection(
          isClean: false,
          violationType: 'spoken_number_words',
          warningTitleAr: 'تنبيه حماية: تم رصد كتابة أرقام هاتفية بالحروف',
          warningMessageAr:
              'نظام الحماية الذكي في "رحال" يرصد الأرقام المكتوبة بالحروف (مثل: زيرو عشرة...). يرجى إبقاء التواصل داخل المنصة لضمان سريان العقد الرقمي والتأمين.',
        );
      }
    }

    for (final item in _offPlatformKeywords) {
      if (item.regex.hasMatch(normalizedDigits)) {
        return ChatSanitizationInspection(
          isClean: false,
          violationType: 'off_platform_keyword',
          matchedSnippet: item.label,
          warningTitleAr:
              'تنبيه أمان: محاولة تواصل أو دفع خارجي (${item.label})',
          warningMessageAr:
              'الدفع أو الاتفاق خارج منصة "رحال" يلغي العقد الإلكتروني ويفقدك حماية محفظة الضمان (Escrow) وتغطية التأمين.',
        );
      }
    }

    if (_urlOrEmailRegex.hasMatch(normalizedDigits)) {
      return const ChatSanitizationInspection(
        isClean: false,
        violationType: 'url_or_handle',
        warningTitleAr: 'تنبيه أمان: الروابط الخارجية غير مسموح بها قبل الحجز',
        warningMessageAr:
            'يرجى الاستفسار عن تفاصيل الغرفة والمرافق مباشرة داخل المحادثة المحمية بدون روابط خارجية.',
      );
    }

    return const ChatSanitizationInspection(isClean: true);
  }
}

// --- Merged from egyptian_national_id_parser.dart ---
// أداة مساعدة مشتركة في التطبيق (ParsedEgyptianNationalId, NationalIdParseResult, EgyptianNationalIdParser): دوال جاهزة بتستخدمها الشاشات المختلفة.
/// محلل الرقم القومي المصري المكون من 14 رقماً (خوارزمية السجل المدني المصري).
/// Exact Dart port of `parseEgyptianNationalId` from `frontend/src/lib/api-client.types.ts`.
class ParsedEgyptianNationalId {
  final String normalizedId;
  final String nationalIdMasked;
  final String fullNameAr;
  final String birthDate;
  final String governorateAr;
  final String gender;
  final String genderLabelAr;

  const ParsedEgyptianNationalId({
    required this.normalizedId,
    required this.nationalIdMasked,
    required this.fullNameAr,
    required this.birthDate,
    required this.governorateAr,
    required this.gender,
    required this.genderLabelAr,
  });
}

class NationalIdParseResult {
  final bool isValid;
  final String normalizedId;
  final String? errorAr;
  final ParsedEgyptianNationalId? parsed;

  const NationalIdParseResult({
    required this.isValid,
    required this.normalizedId,
    this.errorAr,
    this.parsed,
  });
}

class EgyptianNationalIdParser {
  EgyptianNationalIdParser._();

  static const Map<String, String> _govCodes = {
    '01': 'القاهرة',
    '02': 'الإسكندرية',
    '03': 'بورسعيد',
    '04': 'السويس',
    '11': 'دمياط',
    '12': 'الدقهلية',
    '13': 'الشرقية',
    '14': 'القليوبية',
    '15': 'كفر الشيخ',
    '16': 'الغربية',
    '17': 'المنوفية',
    '18': 'البحيرة',
    '19': 'الإسماعيلية',
    '21': 'الجيزة',
    '22': 'بني سويف',
    '23': 'الفيوم',
    '24': 'المنيا',
    '25': 'أسيوط',
    '26': 'سوهاج',
    '27': 'قنا',
    '28': 'أسوان',
    '29': 'الأقصر',
    '31': 'البحر الأحمر',
    '32': 'الوادي الجديد',
    '33': 'مطروح',
    '34': 'شمال سيناء',
    '35': 'جنوب سيناء',
    '88': 'خارج الجمهورية',
  };

  static const _easternDigits = '٠١٢٣٤٥٦٧٨٩';

  static String normalizeDigits(String raw) {
    final buf = StringBuffer();
    for (final rune in raw.runes) {
      final ch = String.fromCharCode(rune);
      final idx = _easternDigits.indexOf(ch);
      if (idx >= 0) {
        buf.write(idx);
      } else if (rune >= 48 && rune <= 57) {
        buf.write(ch);
      }
    }
    return buf.toString();
  }

  static NationalIdParseResult parse(String rawId, {String? fullNameAr}) {
    final normalized = normalizeDigits(rawId);
    if (normalized.length != 14) {
      return NationalIdParseResult(
        isValid: false,
        normalizedId: normalized,
        errorAr: 'يجب أن يتكون الرقم القومي المصري من 14 رقماً بالضبط.',
      );
    }

    final centuryDigit = normalized[0];
    if (centuryDigit != '2' && centuryDigit != '3') {
      return NationalIdParseResult(
        isValid: false,
        normalizedId: normalized,
        errorAr:
            'الرقم الأول في البطاقة يجب أن يكون (2 لمواليد 1900-1999 أو 3 لمواليد 2000 فما فوق).',
      );
    }

    final yearPart = int.parse(normalized.substring(1, 3));
    final monthPart = int.parse(normalized.substring(3, 5));
    final dayPart = int.parse(normalized.substring(5, 7));
    final govCode = normalized.substring(7, 9);
    final genderDigit = int.parse(normalized[12]);

    final fullYear = (centuryDigit == '2' ? 1900 : 2000) + yearPart;
    final currentYear = DateTime.now().year;

    final utcDate = DateTime.utc(fullYear, monthPart, dayPart);
    final validDate = utcDate.year == fullYear &&
        utcDate.month == monthPart &&
        utcDate.day == dayPart;

    if (monthPart < 1 ||
        monthPart > 12 ||
        dayPart < 1 ||
        dayPart > 31 ||
        !validDate ||
        fullYear > currentYear) {
      return NationalIdParseResult(
        isValid: false,
        normalizedId: normalized,
        errorAr: 'تاريخ الميلاد المدمج داخل الرقم القومي غير صحيح.',
      );
    }

    final govName = _govCodes[govCode];
    if (govName == null) {
      return NationalIdParseResult(
        isValid: false,
        normalizedId: normalized,
        errorAr:
            'كود المحافظة ($govCode) غير مسجل في السجل المدني المصري.',
      );
    }

    final age = (currentYear - fullYear).clamp(16, 120);
    final gender = genderDigit.isOdd ? 'male' : 'female';
    final masked = '${normalized.substring(0, 7)}******${normalized.substring(12)}';

    return NationalIdParseResult(
      isValid: true,
      normalizedId: normalized,
      parsed: ParsedEgyptianNationalId(
        normalizedId: normalized,
        nationalIdMasked: masked,
        fullNameAr: (fullNameAr ?? '').trim().isNotEmpty
            ? fullNameAr!.trim()
            : 'مواطن مصري موثق بالرقم القومي',
        birthDate:
            '${dayPart.toString().padLeft(2, '0')} / ${monthPart.toString().padLeft(2, '0')} / $fullYear ($age سنة)',
        governorateAr: '$govName (كود $govCode)',
        gender: gender,
        genderLabelAr: gender == 'male'
            ? 'ذكر (مستخرج آلياً من الرقم القومي)'
            : 'أنثى (مستخرج آلياً من الرقم القومي)',
      ),
    );
  }
}

// --- Merged from external_launcher_helper.dart ---
// أداة مساعدة مشتركة في التطبيق (ExternalLauncherHelper): دوال جاهزة بتستخدمها الشاشات المختلفة.

/// أداة مساعدة موحدة لفتح الروابط الخارجية والمكالمات الهاتفية وواتساب وخرائط جوجل.
class ExternalLauncherHelper {
  ExternalLauncherHelper._();

  /// فتح تطبيق الاتصال برقم الهاتف المحدد.
  static Future<bool> callPhone(String phone) async {
    final cleaned = phone.replaceAll(RegExp(r'[\s\-\(\)]'), '').trim();
    if (cleaned.isEmpty) return false;
    final uri = Uri(scheme: 'tel', path: cleaned);
    return _launch(uri);
  }

  /// فتح محادثة واتساب مباشرة مع معايرة الأرقام المصرية (01xxxxxxxxx -> 201xxxxxxxxx).
  static Future<bool> openWhatsApp(String phone, {String? message}) async {
    var digits = phone.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.isEmpty) return false;
    if (digits.startsWith('00')) {
      digits = digits.substring(2);
    } else if (digits.startsWith('01') && digits.length == 11) {
      digits = '2$digits';
    }
    final uri = Uri.https(
      'wa.me',
      '/$digits',
      (message != null && message.trim().isNotEmpty)
          ? {'text': message.trim()}
          : null,
    );
    return _launch(uri);
  }

  /// فتح الموقع الجغرافي في خرائط جوجل (التطبيق أو المتصفح).
  static Future<bool> openGoogleMaps(
    double lat,
    double lng, {
    String? label,
  }) async {
    final query = (label != null && label.trim().isNotEmpty)
        ? '$lat,$lng (${label.trim()})'
        : '$lat,$lng';
    final uri = Uri.https(
      'www.google.com',
      '/maps/search/',
      {'api': '1', 'query': query},
    );
    return _launch(uri);
  }

  /// فتح أي رابط خارجي بأمان في المتصفح أو التطبيق المناسب.
  static Future<bool> openExternalUrl(String url) async {
    final trimmed = url.trim();
    if (trimmed.isEmpty) return false;
    final uri = Uri.tryParse(trimmed);
    if (uri == null) return false;
    return _launch(uri);
  }

  static Future<bool> _launch(Uri uri) async {
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }
}

// --- Merged from image_helper.dart ---
// أداة مساعدة مشتركة في التطبيق (SafeNetworkImage): دوال جاهزة بتستخدمها الشاشات المختلفة.



/// تحويل مسارات الصور النسبية القادمة من الخادم إلى روابط صالحة للعرض،
/// مع معالجة الروابط الفارغة أو غير الصالحة بأمان.
/// Resolves relative backend `/uploads/...` paths into full URLs safely.
String resolveImageUrl(String? path) {
  final rawTrimmed = (path ?? '').trim();
  if (rawTrimmed.isEmpty) {
    return '';
  }
  if (rawTrimmed.startsWith('data:image/') ||
      rawTrimmed.startsWith('data:video/')) {
    return rawTrimmed;
  }
  // Strip any legacy ?token= or &token= query parameter so JWTs never leak in URLs.
  final trimmed = rawTrimmed
      .replaceAllMapped(
        RegExp(r'([?&])token=[^&]*(&|$)', caseSensitive: false),
        (m) => m.group(1) == '?' && (m.group(2) ?? '').isNotEmpty
            ? '?'
            : (m.group(2) ?? '').isNotEmpty
                ? '&'
                : '',
      )
      .replaceAll(RegExp(r'[?&]$'), '');
  // Redirect legacy public `/uploads/evidence/<file>` or `/disputes/evidence/<file>` paths to authenticated endpoint.
  final evidenceMatch = RegExp(
    r'^(?:https?:\/\/[^\/]+\/|^\/?)(?:uploads\/evidence|api\/v1\/disputes\/evidence|disputes\/evidence)\/([^/?#]+)(?:[?#].*)?$',
    caseSensitive: false,
  ).firstMatch(trimmed);
  if (evidenceMatch != null) {
    final rawFilename = evidenceMatch.group(1) ?? '';
    if (rawFilename.isNotEmpty) {
      final decoded = Uri.decodeComponent(rawFilename);
      return '${ApiConstants.baseUrl}${ApiConstants.disputeEvidence(decoded)}';
    }
  }
  if (RegExp(r'^ev-[a-zA-Z0-9._-]+$').hasMatch(trimmed)) {
    return '${ApiConstants.baseUrl}${ApiConstants.disputeEvidence(trimmed)}';
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    // Rewrite loopback/emulator origins so images render uniformly across Web, Emulator & USB devices.
    final localMatch = RegExp(
      r'^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2):3000(\/.*)$',
      caseSensitive: false,
    ).firstMatch(trimmed);
    if (localMatch != null) {
      return '${ApiConstants.serverOrigin}${localMatch.group(2)}';
    }
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return '${ApiConstants.serverOrigin}$trimmed';
  }
  return '${ApiConstants.serverOrigin}/$trimmed';
}

bool isProtectedBackendMediaUrl(String resolvedUrl) =>
    resolvedUrl.contains('/disputes/evidence/') ||
    resolvedUrl.contains('/kyc/documents/');

Map<String, String> buildProtectedMediaHttpHeaders(String resolvedUrl) {
  if (!isProtectedBackendMediaUrl(resolvedUrl)) {
    return const <String, String>{};
  }
  final token = CacheHelper.token?.trim();
  if (token == null || token.isEmpty) {
    return const <String, String>{};
  }
  final cleanToken =
      token.startsWith('Bearer ') ? token.substring(7).trim() : token;
  if (cleanToken.isEmpty) {
    return const <String, String>{};
  }
  return <String, String>{'Authorization': 'Bearer $cleanToken'};
}

bool isVideoMediaUrl(String? path) {
  final clean = (path ?? '').trim().toLowerCase();
  if (clean.isEmpty) return false;
  if (clean.startsWith('data:video/')) return true;
  final withoutQuery = clean.split('?').first.split('#').first;
  return withoutQuery.endsWith('.mp4') ||
      withoutQuery.endsWith('.webm') ||
      withoutQuery.endsWith('.mov') ||
      withoutQuery.endsWith('.avi') ||
      withoutQuery.endsWith('.mkv') ||
      withoutQuery.endsWith('.3gp') ||
      withoutQuery.endsWith('.m4v');
}

Map<String, String>? _authHeadersForUrl(String resolvedUrl) {
  final headers = buildProtectedMediaHttpHeaders(resolvedUrl);
  return headers.isEmpty ? null : headers;
}

/// ودجت آمنة لعرض الصور عبر الشبكة (أو Base64) مع صورة بديلة عند فشل التحميل.
/// SafeNetworkImage: renders network or data-URI images with graceful loading
/// and fallback placeholders so broken URLs never crash the UI.
class SafeNetworkImage extends StatelessWidget {
  final String? imagePath;
  final double? width;
  final double? height;
  final BoxFit fit;
  final BorderRadius? borderRadius;

  const SafeNetworkImage({
    super.key,
    required this.imagePath,
    this.width,
    this.height,
    this.fit = BoxFit.cover,
    this.borderRadius,
  });

  @override
  Widget build(BuildContext context) {
    final resolved = resolveImageUrl(imagePath);

    Widget content;
    if (resolved.isEmpty) {
      content = _buildPlaceholder();
    } else if (resolved.startsWith('data:image/')) {
      final bytes = _decodeDataUri(resolved);
      content = bytes != null
          ? Image.memory(
              bytes,
              width: width,
              height: height,
              fit: fit,
              errorBuilder: (_, _, _) => _buildPlaceholder(),
            )
          : _buildPlaceholder();
    } else {
      content = Image.network(
        resolved,
        headers: _authHeadersForUrl(resolved),
        width: width,
        height: height,
        fit: fit,
        loadingBuilder: (context, child, loadingProgress) {
          if (loadingProgress == null) return child;
          return Container(
            width: width,
            height: height,
            color: AppTheme.primaryLight.withValues(alpha: 0.35),
            child: const Center(
              child: SizedBox(
                width: 24,
                height: 24,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
            ),
          );
        },
        errorBuilder: (_, _, _) => _buildPlaceholder(),
      );
    }

    if (borderRadius != null) {
      return ClipRRect(
        borderRadius: borderRadius!,
        child: content,
      );
    }
    return content;
  }

  Uint8List? _decodeDataUri(String dataUri) {
    try {
      final commaIndex = dataUri.indexOf(',');
      if (commaIndex == -1) return null;
      return base64Decode(dataUri.substring(commaIndex + 1));
    } catch (_) {
      return null;
    }
  }

  Widget _buildPlaceholder() {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            AppTheme.primaryColor.withValues(alpha: 0.12),
            AppTheme.skyAccent.withValues(alpha: 0.16),
          ],
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
        ),
      ),
      child: Center(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Padding(
            padding: const EdgeInsets.all(6),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  LucideIcons.building2,
                  size: 40,
                  color: AppTheme.primaryColor.withValues(alpha: 0.65),
                ),
                const SizedBox(height: 4),
                Text(
                  'سكن رحال',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AppTheme.primaryColor.withValues(alpha: 0.75),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// --- Merged from location_service.dart ---
// أداة مساعدة مشتركة في التطبيق (CapturedLocation, LocationService): دوال جاهزة بتستخدمها الشاشات المختلفة.

/// إحداثيات الموقع الملتقطة عبر GPS مع تقدير الدقة بالأمتار.
class CapturedLocation {
  final double latitude;
  final double longitude;
  final double accuracyMeters;

  const CapturedLocation({
    required this.latitude,
    required this.longitude,
    required this.accuracyMeters,
  });
}

/// خدمة تحديد الموقع الجغرافي الفعلي عبر GPS / المتصفح مع فحص الأذونات ورسائل عربية واضحة.
class LocationService {
  LocationService._();

  static Future<CapturedLocation> getCurrentLocation() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      if (!kIsWeb) {
        try {
          await Geolocator.openLocationSettings();
        } catch (_) {}
      }
      throw Exception(
        'خدمة تحديد الموقع (GPS) غير مفعلة على الهاتف؛ يرجى تفعيل الموقع من الإعدادات ثم المحاولة مرة أخرى.',
      );
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }

    if (permission == LocationPermission.denied) {
      throw Exception(
        'تم رفض إذن الوصول للموقع الجغرافي. يرجى السماح بالوصول للموقع من النافذة المنبثقة.',
      );
    }

    if (permission == LocationPermission.deniedForever) {
      if (!kIsWeb) {
        try {
          await Geolocator.openAppSettings();
        } catch (_) {}
      }
      throw Exception(
        'إذن الموقع مرفوض نهائياً؛ تم فتح إعدادات التطبيق — يرجى تفعيل إذن الموقع ثم المحاولة مرة أخرى.',
      );
    }

    Position? position;
    final isAndroid =
        !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

    if (isAndroid) {
      // 1) Try Fused Location Provider (high accuracy — fast when Play Services + Wi-Fi/GPS available)
      try {
        position = await Geolocator.getCurrentPosition(
          locationSettings: AndroidSettings(
            accuracy: LocationAccuracy.high,
            timeLimit: const Duration(seconds: 12),
            forceLocationManager: false,
          ),
        );
      } catch (_) {
        // 2) Fallback to native Android LocationManager (Network + GPS providers — works indoors & without Play Services)
        try {
          position = await Geolocator.getCurrentPosition(
            locationSettings: AndroidSettings(
              accuracy: LocationAccuracy.medium,
              timeLimit: const Duration(seconds: 12),
              forceLocationManager: true,
            ),
          );
        } catch (_) {
          // 3) Fallback to last known real device fix (Fused, then LocationManager)
          try {
            position = await Geolocator.getLastKnownPosition(
              forceAndroidLocationManager: false,
            );
          } catch (_) {}
          position ??= await Geolocator.getLastKnownPosition(
            forceAndroidLocationManager: true,
          );
        }
      }
    } else {
      try {
        position = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.high,
            timeLimit: Duration(seconds: 12),
          ),
        );
      } catch (_) {
        try {
          position = await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(
              accuracy: LocationAccuracy.medium,
              timeLimit: Duration(seconds: 10),
            ),
          );
        } catch (_) {
          if (!kIsWeb) {
            position = await Geolocator.getLastKnownPosition();
          }
        }
      }
    }

    if (position == null) {
      throw Exception(
        'تعذر التقاط إشارة GPS حالياً؛ تأكد من تفعيل الموقع في الهاتف وحاول مرة أخرى.',
      );
    }

    return CapturedLocation(
      latitude: position.latitude,
      longitude: position.longitude,
      accuracyMeters: position.accuracy,
    );
  }
}
