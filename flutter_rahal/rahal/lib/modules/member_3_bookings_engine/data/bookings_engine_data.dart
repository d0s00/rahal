import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';

// --- Merged from booking_model.dart ---
// نماذج البيانات (Models) لميزة الحجوزات والضمان والتسليم (BookingModel, CouponValidationModel, DigitalContractClauseModel, DigitalContractModel): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.


/// نموذج بيانات الحجز المطابق لعقد الخادم (`SerializedBookingDto`).
/// Booking data model manually parsed without code generation.
class BookingModel {
  final String id;
  final String propertyId;
  final String propertyTitle;
  final String propertyImage;
  final String governorate;
  final String safeZoneName;
  final String guestId;
  final String guestName;
  final String hostId;
  final String hostName;
  final String checkInDate;
  final String checkOutDate;
  final int nightsCount;
  final int companionsCount;
  final String guestPurpose;
  final String status;
  final double grossRent;
  final double securityDeposit;
  final double totalHold;
  final String? checkInOtp;
  final String unlockedExactAddress;
  final double platformFee;
  final double netHostRent;
  final String? checkInQrToken;
  final String? checkOutOtp;
  final String? checkOutQrToken;
  final int trackingStageIndex;
  final String rentEscrowStatus;
  final String depositHoldStatus;
  final String unlockedHostPhone;
  final double approxLatitude;
  final double approxLongitude;
  final String? contractHashSha256;
  final String? guestSignatureHash;
  final String? hostSignatureHash;
  final String? evidenceSealHash;
  final String? policeReportNumber;
  final String? disputeId;
  final int roomsBooked;
  final bool acceptedLegalLiability;
  final String occupantRelation;
  final String? contractVersionId;
  final List<String> ownerRulesSnapshot;
  final List<String> houseRulesSnapshot;
  final String? inspectionExpiresAtIso;

  const BookingModel({
    required this.id,
    required this.propertyId,
    required this.propertyTitle,
    required this.propertyImage,
    required this.governorate,
    required this.safeZoneName,
    required this.guestId,
    required this.guestName,
    required this.hostId,
    required this.hostName,
    required this.checkInDate,
    required this.checkOutDate,
    required this.nightsCount,
    required this.companionsCount,
    required this.guestPurpose,
    required this.status,
    required this.grossRent,
    required this.securityDeposit,
    required this.totalHold,
    this.checkInOtp,
    required this.unlockedExactAddress,
    this.platformFee = 0.0,
    this.netHostRent = 0.0,
    this.checkInQrToken,
    this.checkOutOtp,
    this.checkOutQrToken,
    this.trackingStageIndex = 1,
    this.rentEscrowStatus = 'CAPTURED_IN_ESCROW',
    this.depositHoldStatus = 'AUTHORIZED_HOLD',
    this.unlockedHostPhone = '',
    this.approxLatitude = 30.0444,
    this.approxLongitude = 31.2357,
    this.contractHashSha256,
    this.guestSignatureHash,
    this.hostSignatureHash,
    this.evidenceSealHash,
    this.policeReportNumber,
    this.disputeId,
    this.roomsBooked = 1,
    this.acceptedLegalLiability = false,
    this.occupantRelation = 'لنفسي',
    this.contractVersionId,
    this.ownerRulesSnapshot = const [],
    this.houseRulesSnapshot = const [],
    this.inspectionExpiresAtIso,
  });

  /// تحويل كائن JSON القادم من الخادم يدوياً إلى BookingModel آمن.
  /// Manual null-safe JSON deserialization matching NestJS SerializedBookingDto.
  factory BookingModel.fromJson(Map<String, dynamic> json) {
    final propertyMap = json['property'] as Map<String, dynamic>?;
    final guestMap = json['guest'] as Map<String, dynamic>?;
    final hostMap = json['host'] as Map<String, dynamic>?;
    final financialsMap = json['financials'] as Map<String, dynamic>?;
    final handshakesMap = json['handshakes'] as Map<String, dynamic>?;
    final revealedMap = json['confirmedReveal'] as Map<String, dynamic>?;
    final contractMap = json['digitalContract'] as Map<String, dynamic>?;
    final disputeMap = json['dispute'] as Map<String, dynamic>?;

    final snapshotsMap = json['snapshots'] as Map<String, dynamic>?;
    final rawRules = snapshotsMap?['houseRulesSnapshot'] ??
        json['houseRulesSnapshot'] ??
        propertyMap?['houseRules'];
    final parsedRules = rawRules is List
        ? rawRules
            .map((e) => e?.toString().trim() ?? '')
            .where((e) => e.isNotEmpty)
            .toList()
        : const <String>[];

    final rawStatus =
        (json['rawStatus'] ?? json['status'] ?? 'AWAITING_HOST_APPROVAL')
            .toString()
            .trim()
            .toUpperCase();

    return BookingModel(
      id: (json['id'] ?? json['bookingId'] ?? '').toString(),
      propertyId: (json['propertyId'] ?? propertyMap?['id'] ?? '').toString(),
      propertyTitle:
          (json['propertyTitleAr'] ?? propertyMap?['title'] ?? '').toString(),
      propertyImage:
          (json['propertyImage'] ?? propertyMap?['imageUrl'] ?? '').toString(),
      governorate:
          (json['governorateAr'] ?? propertyMap?['governorate'] ?? '')
              .toString(),
      safeZoneName:
          (json['safeZoneNameAr'] ?? propertyMap?['safeZoneName'] ?? '')
              .toString(),
      guestId: (json['guestId'] ?? guestMap?['id'] ?? '').toString(),
      guestName: (json['guestFullNameAr'] ??
              json['guestNameAr'] ??
              guestMap?['fullName'] ??
              '')
          .toString(),
      hostId: (json['hostId'] ?? hostMap?['id'] ?? '').toString(),
      hostName: (json['hostFullNameAr'] ??
              json['hostNameAr'] ??
              hostMap?['fullName'] ??
              '')
          .toString(),
      checkInDate: _shortDate((json['checkInDate'] ?? '').toString()),
      checkOutDate: _shortDate((json['checkOutDate'] ?? '').toString()),
      nightsCount: _toInt(json['nightsCount'], fallback: 1),
      companionsCount: _toInt(json['companionsCount'], fallback: 1),
      guestPurpose: (json['guestPurpose'] ?? '').toString(),
      status: rawStatus,
      grossRent: _toDouble(
        json['grossRentEgp'] ?? financialsMap?['grossRent'],
      ),
      securityDeposit: _toDouble(
        json['securityDepositEgp'] ?? financialsMap?['securityDeposit'],
      ),
      totalHold: _toDouble(
        json['totalEscrowHoldEgp'] ?? financialsMap?['totalHeld'],
      ),
      checkInOtp: (json['checkInOtp'] ??
              json['checkInOtpCode'] ??
              handshakesMap?['checkInOtp'])
          ?.toString(),
      unlockedExactAddress: (json['unlockedExactAddressAr'] ??
              revealedMap?['exactAddress'] ??
              '')
          .toString(),
      platformFee: _toDouble(
        json['platformFeeEgp'] ?? financialsMap?['platformFee'],
      ),
      netHostRent: _toDouble(
        json['netRentEgp'] ?? financialsMap?['netHostRent'],
      ),
      checkInQrToken: (json['checkInQrToken'] ??
              handshakesMap?['checkInQrToken'])
          ?.toString(),
      checkOutOtp: (json['checkOutOtp'] ?? handshakesMap?['checkOutOtp'])
          ?.toString(),
      checkOutQrToken: (json['checkOutQrToken'] ??
              handshakesMap?['checkOutQrToken'])
          ?.toString(),
      trackingStageIndex: _toInt(json['trackingStageIndex'], fallback: 1),
      rentEscrowStatus: (json['rentEscrowStatus'] ??
              ((json['status'] ?? '').toString().toUpperCase() ==
                      'AWAITING_HOST_APPROVAL'
                  ? 'AUTHORIZED_HOLD'
                  : 'CAPTURED_IN_ESCROW'))
          .toString(),
      depositHoldStatus:
          (json['depositHoldStatus'] ?? 'AUTHORIZED_HOLD').toString(),
      unlockedHostPhone: (json['unlockedHostPhone'] ??
              revealedMap?['hostPhone'] ??
              '')
          .toString(),
      approxLatitude: _toDouble(
        revealedMap?['exactLat'] ?? json['approxLatitude'],
        fallback: 30.0444,
      ),
      approxLongitude: _toDouble(
        revealedMap?['exactLng'] ?? json['approxLongitude'],
        fallback: 31.2357,
      ),
      contractHashSha256: (json['contractHashSha256'] ??
              contractMap?['contractHashSha256'])
          ?.toString(),
      guestSignatureHash: (json['guestSignatureHash'] ??
              contractMap?['guestSignatureHash'])
          ?.toString(),
      hostSignatureHash: (json['hostSignatureHash'] ??
              contractMap?['hostSignatureHash'])
          ?.toString(),
      evidenceSealHash: (json['evidenceSealHash'] ??
              disputeMap?['evidenceSealHash'])
          ?.toString(),
      policeReportNumber: (json['policeReportNumber'] ??
              disputeMap?['policeReportNumber'])
          ?.toString(),
      disputeId: disputeMap?['id']?.toString(),
      roomsBooked: _toInt(json['roomsBooked'], fallback: 1),
      acceptedLegalLiability: json['acceptedLegalLiability'] == true,
      occupantRelation: (json['occupantRelation'] ?? 'لنفسي').toString(),
      contractVersionId: (json['contractVersionId'] ??
              contractMap?['contractVersionId'])
          ?.toString(),
      ownerRulesSnapshot: (json['ownerRulesSnapshot'] as List?)
              ?.map((e) => e.toString())
              .where((e) => e.isNotEmpty)
              .toList() ??
          const [],
      houseRulesSnapshot: parsedRules,
      inspectionExpiresAtIso: (handshakesMap?['inspectionExpiresAt'] ??
              json['inspectionExpiresAtIso'] ??
              json['inspectionExpiresAt'])
          ?.toString(),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'propertyId': propertyId,
      'propertyTitle': propertyTitle,
      'checkInDate': checkInDate,
      'checkOutDate': checkOutDate,
      'nightsCount': nightsCount,
      'companionsCount': companionsCount,
      'guestPurpose': guestPurpose,
      'status': status,
      'grossRent': grossRent,
    };
  }

  bool get canCheckIn => status == 'CONFIRMED';
  bool get canCheckOut =>
      status == 'CHECKED_IN' || status == 'CHECKOUT_PENDING_INSPECTION';

  DateTime? get inspectionExpiresAt =>
      DateTime.tryParse(inspectionExpiresAtIso ?? '');

  String get rentEscrowStatusLabelAr {
    switch (rentEscrowStatus.toUpperCase()) {
      case 'AUTHORIZED_HOLD':
        return 'تفويض مبدئي بانتظار موافقة المضيف';
      case 'CAPTURED_IN_ESCROW':
        return 'محجوز بأمان في حساب الضمان';
      case 'RELEASED_TO_HOST':
        return 'تم تحريره لمحفظة المضيف';
      case 'REFUNDED_TO_GUEST':
        return 'تم رده لمحفظة الضيف';
      case 'FROZEN_FOR_DISPUTE':
        return 'مجمد بسبب نزاع قائم';
      default:
        return rentEscrowStatus;
    }
  }

  String get depositHoldStatusLabelAr {
    switch (depositHoldStatus.toUpperCase()) {
      case 'AUTHORIZED_HOLD':
      case 'HELD':
      case 'HELD_IN_ESCROW':
        return 'مبلغ التأمين محتجز في الضمان';
      case 'RELEASED_TO_GUEST':
      case 'REFUNDED':
      case 'REFUNDED_TO_GUEST':
        return 'تم رد التأمين للضيف 100%';
      case 'CLAIMED_BY_HOST':
      case 'DEDUCTED':
        return 'تم خصمه كتعويض تلفيات';
      case 'PARTIALLY_SETTLED':
        return 'تمت تسوية التأمين جزئياً';
      case 'FROZEN_FOR_DISPUTE':
        return 'مجمد للفحص / النزاع';
      default:
        return depositHoldStatus;
    }
  }
  bool get isExactAddressUnlocked =>
      status == 'CONFIRMED' ||
      status == 'CHECKED_IN' ||
      status == 'CHECKOUT_PENDING_INSPECTION' ||
      status == 'COMPLETED' ||
      status == 'DISPUTED';
  bool get canCancel =>
      status == 'AWAITING_HOST_APPROVAL' || status == 'CONFIRMED';
  bool get canHostRespond => status == 'AWAITING_HOST_APPROVAL';
  bool get isContractIssued =>
      status == 'CHECKED_IN' ||
      status == 'CHECKOUT_PENDING_INSPECTION' ||
      status == 'COMPLETED' ||
      status == 'DISPUTED';

  bool get isDisputeWindowOpen {
    if (status == 'COMPLETED' ||
        status == 'CANCELLED' ||
        status == 'EXPIRED' ||
        depositHoldStatus == 'AUTO_RELEASED' ||
        depositHoldStatus == 'PARTIALLY_DEDUCTED' ||
        depositHoldStatus == 'CAPTURED_FOR_DAMAGES') {
      return false;
    }
    if (status == 'CHECKOUT_PENDING_INSPECTION' &&
        inspectionExpiresAtIso != null &&
        inspectionExpiresAtIso!.isNotEmpty) {
      final exp = DateTime.tryParse(inspectionExpiresAtIso!);
      if (exp != null && exp.isBefore(DateTime.now())) {
        return false;
      }
    }
    return status == 'CHECKED_IN' ||
        status == 'CHECKOUT_PENDING_INSPECTION';
  }

  String get statusLabelAr {
    switch (status) {
      case 'AWAITING_HOST_APPROVAL':
        return 'بانتظار موافقة المضيف';
      case 'CONFIRMED':
        return 'مؤكد — جاهز للاستلام';
      case 'CHECKED_IN':
        return 'تم استلام السكن';
      case 'CHECKOUT_PENDING_INSPECTION':
        return 'بانتظار مراجعة المغادرة';
      case 'COMPLETED':
        return 'مكتمل';
      case 'CANCELLED':
        return 'ملغي';
      case 'EXPIRED':
        return 'منتهي الصلاحية';
      case 'DISPUTED':
        return 'قيد المراجعة';
      default:
        return status;
    }
  }

  Color get statusColor {
    switch (status) {
      case 'CONFIRMED':
        return AppTheme.primaryColor;
      case 'CHECKED_IN':
      case 'COMPLETED':
        return AppTheme.successColor;
      case 'AWAITING_HOST_APPROVAL':
      case 'CHECKOUT_PENDING_INSPECTION':
        return AppTheme.warningColor;
      case 'CANCELLED':
      case 'EXPIRED':
      case 'DISPUTED':
        return AppTheme.errorColor;
      default:
        return AppTheme.textSecondary;
    }
  }

  static String _shortDate(String raw) {
    if (raw.length >= 10) return raw.substring(0, 10);
    return raw;
  }

  static int _toInt(dynamic raw, {int fallback = 0}) {
    if (raw is int) return raw;
    if (raw is num) return raw.toInt();
    return int.tryParse(raw?.toString() ?? '') ?? fallback;
  }

  static double _toDouble(dynamic raw, {double fallback = 0.0}) {
    if (raw is num) return raw.toDouble();
    return double.tryParse(raw?.toString() ?? '') ?? fallback;
  }
}

class CouponValidationModel {
  final bool isValid;
  final String code;
  final double baseRent;
  final double basePlatformFee;
  final double finalPlatformFee;
  final double csrDiscountAmount;
  final double couponDiscountAmount;
  final double securityDeposit;
  final double totalWithDeposit;
  final String notesAr;

  const CouponValidationModel({
    required this.isValid,
    required this.code,
    required this.baseRent,
    required this.basePlatformFee,
    required this.finalPlatformFee,
    required this.csrDiscountAmount,
    required this.couponDiscountAmount,
    required this.securityDeposit,
    required this.totalWithDeposit,
    required this.notesAr,
  });

  factory CouponValidationModel.fromJson(Map<String, dynamic> json) {
    final bd = (json['breakdown'] as Map<String, dynamic>?) ?? const {};
    return CouponValidationModel(
      isValid: json['isValid'] == true || json['valid'] == true,
      code: (json['code'] ?? '').toString(),
      baseRent: BookingModel._toDouble(bd['listRent'] ?? json['baseRent']),
      basePlatformFee: BookingModel._toDouble(
        bd['basePlatformFee'] ?? json['basePlatformFee'],
      ),
      finalPlatformFee: BookingModel._toDouble(
        bd['finalPlatformFee'] ?? json['finalPlatformFee'],
      ),
      csrDiscountAmount: BookingModel._toDouble(
        bd['csrDiscountFromCommission'],
      ),
      couponDiscountAmount: BookingModel._toDouble(
        bd['couponDiscountFromCommission'] ?? json['commissionDiscountAmount'],
      ),
      securityDeposit: BookingModel._toDouble(
        bd['securityDeposit'] ?? json['securityDeposit'],
      ),
      totalWithDeposit: BookingModel._toDouble(
        bd['totalGuestPayable'] ?? json['totalWithDeposit'],
      ),
      notesAr: (json['messageAr'] ?? json['notesAr'] ?? '').toString(),
    );
  }
}

class DigitalContractClauseModel {
  final int clauseNumber;
  final String titleAr;
  final String bodyAr;

  const DigitalContractClauseModel({
    required this.clauseNumber,
    required this.titleAr,
    required this.bodyAr,
  });

  factory DigitalContractClauseModel.fromJson(
    Map<String, dynamic> json, [
    int fallbackIndex = 1,
  ]) {
    final numRaw = json['clauseNumber'] ?? json['number'];
    final parsedNum = numRaw is num
        ? numRaw.toInt()
        : int.tryParse(numRaw?.toString() ?? '') ?? fallbackIndex;
    return DigitalContractClauseModel(
      clauseNumber: parsedNum,
      titleAr: (json['titleAr'] ?? json['title'] ?? 'البند $parsedNum')
          .toString()
          .trim(),
      bodyAr: (json['bodyAr'] ?? json['textAr'] ?? json['body'] ?? '')
          .toString()
          .trim(),
    );
  }
}

class DigitalContractModel {
  final String id;
  final String bookingId;
  final String contractHashSha256;
  final String legalTextAr;
  final String guestSignatureHash;
  final String hostSignatureHash;
  final String signedAt;
  final String contractVersionLabel;
  final String contractTitleAr;
  final String contractLawReferenceAr;
  final String contractPreambleAr;
  final List<DigitalContractClauseModel> clauses;
  final List<String> legalTermsSnapshot;
  final List<String> ownerRulesSnapshot;
  final String hostName;
  final String? hostAvatarUrl;
  final String hostPhone;
  final bool hostIsKycVerified;
  final String guestName;
  final String? guestAvatarUrl;
  final String guestPhone;
  final String? guestNationalIdMasked;
  final bool guestIsKycVerified;
  final String propertyTitle;
  final String propertyExactAddress;
  final String governorate;
  final String safeZoneName;
  final String? propertyImageUrl;
  final String checkInDate;
  final String checkOutDate;
  final int nightsCount;
  final int roomsBooked;
  final String occupantRelation;
  final double grossRentEgp;
  final double netHostRentEgp;
  final double platformFeeEgp;
  final double securityDepositEgp;
  final bool isHostSigned;

  const DigitalContractModel({
    required this.id,
    required this.bookingId,
    required this.contractHashSha256,
    required this.legalTextAr,
    required this.guestSignatureHash,
    required this.hostSignatureHash,
    required this.signedAt,
    this.contractVersionLabel = '',
    this.contractTitleAr = 'عقد الإيجار الإلكتروني الموحد — منصة رحال',
    this.contractLawReferenceAr =
        'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
    this.contractPreambleAr = '',
    this.clauses = const [],
    this.legalTermsSnapshot = const [],
    this.ownerRulesSnapshot = const [],
    this.hostName = '',
    this.hostAvatarUrl,
    this.hostPhone = '',
    this.hostIsKycVerified = false,
    this.guestName = '',
    this.guestAvatarUrl,
    this.guestPhone = '',
    this.guestNationalIdMasked,
    this.guestIsKycVerified = false,
    this.propertyTitle = '',
    this.propertyExactAddress = '',
    this.governorate = '',
    this.safeZoneName = '',
    this.propertyImageUrl,
    this.checkInDate = '',
    this.checkOutDate = '',
    this.nightsCount = 1,
    this.roomsBooked = 1,
    this.occupantRelation = 'لنفسي',
    this.grossRentEgp = 0,
    this.netHostRentEgp = 0,
    this.platformFeeEgp = 0,
    this.securityDepositEgp = 0,
    this.isHostSigned = true,
  });

  factory DigitalContractModel.fromJson(Map<String, dynamic> json) {
    final rawLegal = json['legalTermsSnapshot'];
    final legalLines = <String>[];
    final parsedClauses = <DigitalContractClauseModel>[];

    if (json['clauses'] is List) {
      final list = json['clauses'] as List;
      for (var i = 0; i < list.length; i++) {
        final item = list[i];
        if (item is Map) {
          final clause = DigitalContractClauseModel.fromJson(
            Map<String, dynamic>.from(item),
            i + 1,
          );
          parsedClauses.add(clause);
          final combined = [clause.titleAr, clause.bodyAr]
              .where((s) => s.isNotEmpty)
              .join(': ');
          if (combined.isNotEmpty) legalLines.add(combined);
        }
      }
    }

    if (parsedClauses.isEmpty) {
      if (rawLegal is List) {
        for (var i = 0; i < rawLegal.length; i++) {
          final item = rawLegal[i];
          if (item is Map) {
            final clause = DigitalContractClauseModel.fromJson(
              Map<String, dynamic>.from(item),
              i + 1,
            );
            parsedClauses.add(clause);
            final combined = [clause.titleAr, clause.bodyAr]
                .where((s) => s.isNotEmpty)
                .join(': ');
            if (combined.isNotEmpty) legalLines.add(combined);
          } else {
            final str = item.toString().trim();
            if (str.isNotEmpty) legalLines.add(str);
          }
        }
      } else if (rawLegal is Map && rawLegal['clauses'] is List) {
        final list = rawLegal['clauses'] as List;
        for (var i = 0; i < list.length; i++) {
          final item = list[i];
          if (item is Map) {
            final clause = DigitalContractClauseModel.fromJson(
              Map<String, dynamic>.from(item),
              i + 1,
            );
            parsedClauses.add(clause);
            final combined = [clause.titleAr, clause.bodyAr]
                .where((s) => s.isNotEmpty)
                .join(': ');
            if (combined.isNotEmpty) legalLines.add(combined);
          }
        }
      }
    }

    final rawOwner =
        json['ownerRules'] ?? json['ownerRulesSnapshot'] ?? json['houseRulesSnapshot'];
    final ownerLines = rawOwner is List
        ? rawOwner.map((e) => e.toString().trim()).where((s) => s.isNotEmpty).toList()
        : const <String>[];

    final legalMap = rawLegal is Map ? Map<String, dynamic>.from(rawLegal) : const <String, dynamic>{};
    final verNum = json['contractVersionNumber'] ?? legalMap['versionNumber'];
    final verTitle = (json['contractTitleAr'] ?? legalMap['title'] ?? '').toString().trim();
    String versionLabel = '';
    if (verNum != null && verNum.toString().trim().isNotEmpty) {
      versionLabel = 'الإصدار القانوني #$verNum';
    } else if (json['contractVersion'] is Map) {
      final cv = json['contractVersion'] as Map;
      versionLabel = 'الإصدار #${cv['versionNumber'] ?? 1} — ${cv['title'] ?? ''}'.trim();
    }

    final bookingStatus = (json['bookingStatus'] ?? '').toString();
    final hostSig = (json['hostSignatureHash'] ?? '').toString();
    final isHostSigned = json['isHostSigned'] is bool
        ? json['isHostSigned'] as bool
        : bookingStatus != 'AWAITING_HOST_APPROVAL' &&
            hostSig.isNotEmpty &&
            hostSig != 'PENDING_HOST_APPROVAL';

    return DigitalContractModel(
      id: (json['id'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      contractHashSha256: (json['contractHashSha256'] ?? '').toString(),
      legalTextAr: (json['legalTextAr'] ?? '').toString(),
      guestSignatureHash: (json['guestSignatureHash'] ?? '').toString(),
      hostSignatureHash: hostSig,
      signedAt: BookingModel._shortDate((json['signedAt'] ?? '').toString()),
      contractVersionLabel: versionLabel,
      contractTitleAr: verTitle.isNotEmpty
          ? verTitle
          : 'عقد الإيجار الإلكتروني الموحد — منصة رحال',
      contractLawReferenceAr: (json['contractLawReferenceAr'] ??
              legalMap['lawReferenceAr'] ??
              'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤')
          .toString(),
      contractPreambleAr:
          (json['contractPreambleAr'] ?? legalMap['preambleAr'] ?? '').toString(),
      clauses: parsedClauses,
      legalTermsSnapshot: legalLines,
      ownerRulesSnapshot: ownerLines,
      hostName:
          (json['hostFullNameAr'] ?? json['hostName'] ?? '').toString().trim(),
      hostAvatarUrl: json['hostAvatarUrl']?.toString(),
      hostPhone: (json['hostPhone'] ?? '').toString(),
      hostIsKycVerified: json['hostIsKycVerified'] == true,
      guestName:
          (json['guestFullNameAr'] ?? json['guestName'] ?? '').toString().trim(),
      guestAvatarUrl: json['guestAvatarUrl']?.toString(),
      guestPhone: (json['guestPhone'] ?? '').toString(),
      guestNationalIdMasked: json['guestNationalIdMasked']?.toString(),
      guestIsKycVerified: json['guestIsKycVerified'] == true,
      propertyTitle:
          (json['propertyTitleAr'] ?? json['propertyTitle'] ?? '').toString().trim(),
      propertyExactAddress:
          (json['propertyExactAddressAr'] ?? json['safeZoneNameAr'] ?? '').toString(),
      governorate: (json['governorateAr'] ?? '').toString(),
      safeZoneName: (json['safeZoneNameAr'] ?? '').toString(),
      propertyImageUrl: json['propertyImageUrl']?.toString(),
      checkInDate: BookingModel._shortDate(
        (json['checkInDate'] ?? json['bookingStartDate'] ?? '').toString(),
      ),
      checkOutDate: BookingModel._shortDate(
        (json['checkOutDate'] ?? json['bookingEndDate'] ?? '').toString(),
      ),
      nightsCount: BookingModel._toDouble(json['nightsCount']).round().clamp(1, 3650),
      roomsBooked: BookingModel._toDouble(json['roomsBooked']).round().clamp(1, 100),
      occupantRelation: (json['occupantRelation'] ?? 'لنفسي').toString(),
      grossRentEgp: BookingModel._toDouble(json['grossRentEgp']),
      netHostRentEgp: BookingModel._toDouble(json['netHostRentEgp']),
      platformFeeEgp: BookingModel._toDouble(json['platformFeeEgp']),
      securityDepositEgp: BookingModel._toDouble(json['securityDepositEgp']),
      isHostSigned: isHostSigned,
    );
  }
}

class PoliceReportKitModel {
  final String referenceNumber;
  final String sha256Hash;
  final String legalSummaryAr;
  final String propertyTitle;
  final String hostName;
  final String guestName;
  final String bookingId;
  final String contractId;
  final String generatedAtIso;
  final String governorateAr;
  final String safeZoneNameAr;
  final String exactAddressAr;
  final String hostPhone;
  final String hostEmail;
  final String guestPhone;
  final String guestEmail;
  final String guestNationalIdMasked;
  final String checkInDate;
  final String checkOutDate;
  final int nightsCount;
  final double grossRentEgp;
  final double securityDepositEgp;
  final double claimedAmountEgp;
  final String disputeId;
  final String disputeStatus;
  final String disputeReasonAr;
  final String resolutionType;
  final String adminNotes;
  final String guestSignatureHash;
  final String hostSignatureHash;
  final String contractHashSha256;
  final List<String> liveEvidencePhotos;
  final String incidentCategoryLabelAr;
  final String complainantRole;
  final List<String> violatedHouseRules;
  final List<String> houseRulesSnapshot;

  const PoliceReportKitModel({
    required this.referenceNumber,
    required this.sha256Hash,
    required this.legalSummaryAr,
    required this.propertyTitle,
    required this.hostName,
    required this.guestName,
    this.bookingId = '',
    this.contractId = '',
    this.generatedAtIso = '',
    this.governorateAr = '',
    this.safeZoneNameAr = '',
    this.exactAddressAr = '',
    this.hostPhone = '',
    this.hostEmail = '',
    this.guestPhone = '',
    this.guestEmail = '',
    this.guestNationalIdMasked = '',
    this.checkInDate = '',
    this.checkOutDate = '',
    this.nightsCount = 0,
    this.grossRentEgp = 0.0,
    this.securityDepositEgp = 0.0,
    this.claimedAmountEgp = 0.0,
    this.disputeId = '',
    this.disputeStatus = '',
    this.disputeReasonAr = '',
    this.resolutionType = '',
    this.adminNotes = '',
    this.guestSignatureHash = '',
    this.hostSignatureHash = '',
    this.contractHashSha256 = '',
    this.liveEvidencePhotos = const [],
    this.incidentCategoryLabelAr = '',
    this.complainantRole = 'HOST',
    this.violatedHouseRules = const [],
    this.houseRulesSnapshot = const [],
  });

  factory PoliceReportKitModel.fromJson(Map<String, dynamic> json) {
    final baseSummary = (json['legalSummaryAr'] ??
            json['incidentSummaryAr'] ??
            json['disputeReasonAr'] ??
            '')
        .toString()
        .trim();
    final exactAddr = (json['exactAddressAr'] ?? '').toString().trim();
    final combinedSummary = exactAddr.isNotEmpty && !baseSummary.contains(exactAddr)
        ? (baseSummary.isNotEmpty
            ? '$baseSummary\nالعنوان الموثق: $exactAddr'
            : 'العنوان الموثق: $exactAddr')
        : baseSummary;
    final rawPhotos = (json['liveEvidencePhotos'] as List?) ??
        (json['liveEvidenceKeys'] as List?) ??
        const [];

    return PoliceReportKitModel(
      referenceNumber: (json['reportNumber'] ??
              json['referenceNumber'] ??
              json['policeReportReference'] ??
              '')
          .toString(),
      sha256Hash:
          (json['sha256EvidenceSeal'] ?? json['sha256Hash'] ?? '').toString(),
      legalSummaryAr: combinedSummary,
      propertyTitle:
          (json['propertyTitleAr'] ?? json['propertyTitle'] ?? '').toString(),
      hostName: (json['hostFullNameAr'] ?? json['hostName'] ?? '').toString(),
      guestName:
          (json['guestFullNameAr'] ?? json['guestName'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      contractId: (json['contractId'] ?? '').toString(),
      generatedAtIso: (json['generatedAtIso'] ?? '').toString(),
      governorateAr: (json['governorateAr'] ?? '').toString(),
      safeZoneNameAr: (json['safeZoneNameAr'] ?? '').toString(),
      exactAddressAr: exactAddr,
      hostPhone: (json['hostPhone'] ?? '').toString(),
      hostEmail: (json['hostEmail'] ?? '').toString(),
      guestPhone: (json['guestPhone'] ?? '').toString(),
      guestEmail: (json['guestEmail'] ?? '').toString(),
      guestNationalIdMasked: (json['guestNationalIdMasked'] ?? '').toString(),
      checkInDate: (json['checkInDate'] ?? '').toString(),
      checkOutDate: (json['checkOutDate'] ?? '').toString(),
      nightsCount: (json['nightsCount'] as num?)?.toInt() ?? 0,
      grossRentEgp: BookingModel._toDouble(json['grossRentEgp']),
      securityDepositEgp: BookingModel._toDouble(json['securityDepositEgp']),
      claimedAmountEgp: BookingModel._toDouble(json['claimedAmountEgp']),
      disputeId: (json['disputeId'] ?? '').toString(),
      disputeStatus: (json['disputeStatus'] ?? '').toString(),
      disputeReasonAr: (json['disputeReasonAr'] ?? '').toString(),
      resolutionType: (json['resolutionType'] ?? '').toString(),
      adminNotes: (json['adminNotes'] ?? '').toString(),
      guestSignatureHash: (json['guestSignatureHash'] ?? '').toString(),
      hostSignatureHash: (json['hostSignatureHash'] ?? '').toString(),
      contractHashSha256: (json['contractHashSha256'] ?? '').toString(),
      liveEvidencePhotos: rawPhotos
          .map((e) => e?.toString().trim() ?? '')
          .where((e) => e.isNotEmpty)
          .toList(),
      incidentCategoryLabelAr:
          (json['incidentCategoryLabelAr'] ?? '').toString(),
      complainantRole: (json['complainantRole'] ?? 'HOST').toString(),
      violatedHouseRules: ((json['violatedHouseRules'] as List?) ?? const [])
          .map((e) => e?.toString().trim() ?? '')
          .where((e) => e.isNotEmpty)
          .toList(),
      houseRulesSnapshot: ((json['houseRulesSnapshot'] as List?) ?? const [])
          .map((e) => e?.toString().trim() ?? '')
          .where((e) => e.isNotEmpty)
          .toList(),
    );
  }
}

class HashVerificationModel {
  final bool verified;
  final String documentTypeLabelAr;
  final String referenceNumber;
  final String sha256Hash;
  final String? propertyTitleAr;
  final String? hostFullNameAr;
  final String? guestFullNameAr;

  const HashVerificationModel({
    required this.verified,
    required this.documentTypeLabelAr,
    required this.referenceNumber,
    required this.sha256Hash,
    this.propertyTitleAr,
    this.hostFullNameAr,
    this.guestFullNameAr,
  });

  factory HashVerificationModel.fromJson(Map<String, dynamic> json) {
    return HashVerificationModel(
      verified: json['verified'] == true,
      documentTypeLabelAr: (json['documentTypeLabelAr'] ?? '').toString(),
      referenceNumber: (json['referenceNumber'] ?? '').toString(),
      sha256Hash: (json['sha256Hash'] ?? '').toString(),
      propertyTitleAr: json['propertyTitleAr']?.toString(),
      hostFullNameAr: json['hostFullNameAr']?.toString(),
      guestFullNameAr: json['guestFullNameAr']?.toString(),
    );
  }
}

class CsrVoucherModel {
  final String voucherCode;
  final String bookingId;
  final String partnerOrganizationName;
  final double amountEgp;
  final String beneficiaryHospital;
  final String sha256TaxSeal;

  const CsrVoucherModel({
    required this.voucherCode,
    required this.bookingId,
    required this.partnerOrganizationName,
    required this.amountEgp,
    required this.beneficiaryHospital,
    required this.sha256TaxSeal,
  });

  factory CsrVoucherModel.fromJson(Map<String, dynamic> json) {
    return CsrVoucherModel(
      voucherCode: (json['voucherCode'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      partnerOrganizationName: (json['partnerOrganizationName'] ?? '').toString(),
      amountEgp: BookingModel._toDouble(json['amountEgp']),
      beneficiaryHospital: (json['beneficiaryHospital'] ?? '').toString(),
      sha256TaxSeal: (json['sha256TaxSeal'] ?? '').toString(),
    );
  }
}

class BookingLedgerEntryModel {
  final String id;
  final String bookingId;
  final String userId;
  final String type;
  final String direction;
  final double amountEgp;
  final double balanceAfterEgp;
  final String descriptionAr;
  final String createdAt;

  const BookingLedgerEntryModel({
    required this.id,
    required this.bookingId,
    required this.userId,
    required this.type,
    required this.direction,
    required this.amountEgp,
    required this.balanceAfterEgp,
    required this.descriptionAr,
    required this.createdAt,
  });

  factory BookingLedgerEntryModel.fromJson(Map<String, dynamic> json) {
    return BookingLedgerEntryModel(
      id: (json['id'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      type: (json['type'] ?? 'ESCROW_CAPTURE').toString(),
      direction: (json['direction'] ?? 'DEBIT').toString().toUpperCase(),
      amountEgp: BookingModel._toDouble(json['amountEgp']),
      balanceAfterEgp: BookingModel._toDouble(json['balanceAfterEgp']),
      descriptionAr: (json['descriptionAr'] ?? '').toString(),
      createdAt: BookingModel._shortDate((json['createdAt'] ?? '').toString()),
    );
  }
}

// --- Merged from booking_repository.dart ---
// مستودع الاتصال بالـ API لميزة الحجوزات والضمان والتسليم (BookingRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.



/// مستودع الحجوزات: يدير إنشاء طلب الحجز وجلب حجوزات الطالب وتأكيد الاستلام والإلغاء.
/// BookingRepository: bridges BookingCubit with NestJS `/bookings` REST endpoints.
class BookingRepository {
  final DioClient _dioClient;

  BookingRepository(this._dioClient);

  /// إرسال طلب حجز جديد مع دعم كوبون الخصم، الدعم المجتمعي CSR، وطريقة الدفع.
  Future<BookingModel> createBooking({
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
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.bookingRequest,
      data: {
        'propertyId': propertyId,
        'checkInDate': checkInDate,
        'checkOutDate': checkOutDate,
        'companionsCount': companionsCount,
        'guestPurpose': guestPurpose.trim(),
        'paymentMethod': paymentMethod,
        'applyCsrSubsidy': applyCsrSubsidy,
        'roomsBooked': roomsBooked,
        'occupantRelation': occupantRelation,
        'acceptedLegalLiability': acceptedLegalLiability,
        if (promoCouponCode != null && promoCouponCode.trim().isNotEmpty)
          'promoCouponCode': promoCouponCode.trim().toUpperCase(),
      },
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  /// التحقق الفوري من كوبون الخصم الترويجي وحساب تفاصيل التكلفة.
  Future<CouponValidationModel> validateCoupon({
    required String code,
    required String propertyId,
    required int nightsCount,
    bool applyCsrDiscount = false,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.validateCoupon,
      data: {
        'code': code.trim().toUpperCase(),
        'propertyId': propertyId,
        'nightsCount': nightsCount,
        'applyCsrDiscount': applyCsrDiscount,
      },
    );
    return CouponValidationModel.fromJson(response.data ?? const {});
  }

  /// جلب نموذج العقد الإلكتروني الموحد (`GET /contracts/template`).
  Future<String> getContractTemplateText() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.contractTemplate,
    );
    final map = DioClient.extractMap(response.data);
    final header = (map['contractTitleAr'] ??
            map['titleAr'] ??
            'عقد إيجار إلكتروني موحد')
        .toString()
        .trim();
    final lawRef = (map['contractLawReferenceAr'] ?? '').toString().trim();
    final preamble = (map['contractPreambleAr'] ?? '').toString().trim();
    final clauses = (map['contractClauses'] as List?) ??
        (map['clauses'] as List?) ??
        const [];
    final items = clauses.whereType<Map<String, dynamic>>().map((c) {
      final num = (c['clauseNumber'] ?? '').toString().trim();
      final title = (c['titleAr'] ?? '').toString().trim();
      final body = (c['bodyAr'] ?? '').toString().trim();
      final prefix = num.isNotEmpty ? '• $num ($title)' : '• $title';
      return '$prefix: $body';
    }).join('\n');

    final sections = <String>[
      if (header.isNotEmpty) header,
      if (lawRef.isNotEmpty) lawRef,
      if (preamble.isNotEmpty) preamble,
      if (items.isNotEmpty) items,
    ];
    return sections.join('\n\n');
  }

  /// جلب العقد الرقمي الموثق لحجز محدد (`GET /contracts/:bookingId`).
  Future<DigitalContractModel> getBookingContract(String bookingId) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.bookingContract(bookingId),
    );
    return DigitalContractModel.fromJson(DioClient.extractMap(response.data));
  }

  /// جلب تفاصيل حجز محدد (`GET /bookings/:id`).
  Future<BookingModel> getBookingById(String bookingId) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.bookingById(bookingId),
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  /// جلب العنوان التفصيلي وهاتف المالك للحجز المؤكد (`GET /bookings/:id/confirmed-details`).
  Future<Map<String, dynamic>> getConfirmedBookingDetails(
    String bookingId,
  ) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.confirmedBookingDetails(bookingId),
    );
    return DioClient.extractMap(response.data);
  }

  /// جلب قيود دفتر الأستاذ المزدوجة الخاصة بحجز معين (`GET /payments/booking/:bookingId`).
  Future<List<BookingLedgerEntryModel>> getBookingLedger(
    String bookingId,
  ) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.bookingLedger(bookingId),
    );
    return DioClient.extractList(response.data)
        .map(BookingLedgerEntryModel.fromJson)
        .toList();
  }

  /// مصافحة المغادرة #2 (إخلاء الطرف عبر OTP / QR واسترداد التأمين).
  Future<BookingModel> confirmCheckOut({
    required String bookingId,
    required String codeOrToken,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.checkOutBooking(bookingId),
      data: {
        'checkOutOtp': codeOrToken.trim(),
        'codeOrToken': codeOrToken.trim(),
      },
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  /// تسجيل المغادرة الأحادي (`POST /bookings/:id/unilateral-checkout`).
  Future<BookingModel> unilateralCheckout(String bookingId) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.unilateralCheckout(bookingId),
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  /// تمديد مدة الإقامة الحالية (`POST /bookings/:id/extend`).
  Future<BookingModel> extendBookingStay({
    required String bookingId,
    required int additionalNights,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.extendBooking(bookingId),
      data: {'additionalNights': additionalNights},
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  /// رفع نزاع وتجميد التأمين المالي مع التصنيف المنظم والبنود التفصيلية (`POST /disputes/report`).
  Future<void> reportDispute({
    required String bookingId,
    required String description,
    required double claimedAmount,
    String incidentCategory = 'PROPERTY_DAMAGE',
    String? incidentOccurredAt,
    List<String> violatedHouseRules = const [],
    List<Map<String, dynamic>> itemizedClaims = const [],
    String? officialPoliceReportNumber,
    String? officialPoliceStationAr,
    List<String> evidenceImages = const [],
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.reportDispute,
      data: {
        'bookingId': bookingId,
        'reasonCode': incidentCategory,
        'incidentCategory': incidentCategory,
        if (incidentOccurredAt != null && incidentOccurredAt.isNotEmpty)
          'incidentOccurredAt': incidentOccurredAt,
        'description': description.trim(),
        'claimedAmount': claimedAmount,
        'claimedAmountEgp': claimedAmount,
        if (violatedHouseRules.isNotEmpty)
          'violatedHouseRules': violatedHouseRules,
        if (itemizedClaims.isNotEmpty) 'itemizedClaims': itemizedClaims,
        if (officialPoliceReportNumber != null &&
            officialPoliceReportNumber.trim().isNotEmpty)
          'officialPoliceReportNumber': officialPoliceReportNumber.trim(),
        if (officialPoliceStationAr != null &&
            officialPoliceStationAr.trim().isNotEmpty)
          'officialPoliceStationAr': officialPoliceStationAr.trim(),
        if (evidenceImages.isNotEmpty) 'evidenceImages': evidenceImages,
        if (evidenceImages.isNotEmpty) 'evidencePhotos': evidenceImages,
      },
    );
  }

  static DioMediaType _mediaTypeForFilename(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.png')) return DioMediaType('image', 'png');
    if (lower.endsWith('.webp')) return DioMediaType('image', 'webp');
    if (lower.endsWith('.pdf')) return DioMediaType('application', 'pdf');
    return DioMediaType('image', 'jpeg');
  }

  /// رفع ملف دليل وحساب بصمته التشفيرية الحقيقية SHA-256 فورياً (`POST /disputes/evidence/upload`).
  Future<Map<String, dynamic>> uploadDisputeEvidenceWithSha256({
    required Uint8List bytes,
    required String filename,
  }) async {
    const maxBytes = 10 * 1024 * 1024;
    if (bytes.isEmpty || bytes.length > maxBytes) {
      throw const ApiException(
        statusCode: 400,
        message: 'حجم ملف الدليل غير صالح أو يتجاوز 10 ميجابايت.',
      );
    }
    final safeName = filename.trim().isNotEmpty ? filename.trim() : 'evidence.jpg';
    final formData = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: safeName,
        contentType: _mediaTypeForFilename(safeName),
      ),
    });
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.uploadDisputeEvidence,
      data: formData,
      options: Options(
        contentType: 'multipart/form-data',
        sendTimeout: const Duration(seconds: 60),
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    final raw = response.data;
    final payload =
        (raw is Map && raw['data'] is Map) ? raw['data'] : raw;
    if (payload is Map) {
      return Map<String, dynamic>.from(payload);
    }
    return const <String, dynamic>{};
  }

  /// ربط أو تحديث رقم محضر الشرطة الرسمي وقسم الشرطة والتاريخ ورد المشكو في حقه (`PATCH /disputes/:id/police-report`).
  Future<Map<String, dynamic>> updateDisputePoliceReport({
    required String disputeOrBookingId,
    String? officialPoliceReportNumber,
    String? officialPoliceStationAr,
    String? officialPoliceReportDate,
    String? respondentDefenseAr,
  }) async {
    final payloadMap = <String, dynamic>{};
    if (officialPoliceReportNumber != null) {
      payloadMap['officialPoliceReportNumber'] = officialPoliceReportNumber;
    }
    if (officialPoliceStationAr != null) {
      payloadMap['officialPoliceStationAr'] = officialPoliceStationAr;
    }
    if (officialPoliceReportDate != null) {
      payloadMap['officialPoliceReportDate'] = officialPoliceReportDate;
    }
    if (respondentDefenseAr != null) {
      payloadMap['respondentDefenseAr'] = respondentDefenseAr;
    }
    final response = await _dioClient.dio.patch<dynamic>(
      ApiConstants.disputePoliceReport(disputeOrBookingId),
      data: payloadMap,
    );
    final raw = response.data;
    final payload =
        (raw is Map && raw['data'] is Map) ? raw['data'] : raw;
    if (payload is Map) {
      return Map<String, dynamic>.from(payload);
    }
    return const <String, dynamic>{};
  }

  /// رفع صورة دليل جنائي للنزاع/المطالبة عبر مسار الأدلة المحمي (`POST /disputes/evidence/upload`).
  Future<String> uploadEvidenceImage({
    required Uint8List bytes,
    required String filename,
  }) async {
    final uploaded = await uploadDisputeEvidenceWithSha256(
      bytes: bytes,
      filename: filename,
    );
    final url = (uploaded['url'] ??
            uploaded['relativeUrl'] ??
            uploaded['protectedUrl'] ??
            '')
        .toString()
        .trim();
    if (url.isNotEmpty) return url;
    final savedName = (uploaded['filename'] ?? '').toString().trim();
    if (savedName.isNotEmpty) {
      return '${ApiConstants.baseUrl}${ApiConstants.disputeEvidence(savedName)}';
    }
    return '';
  }

  /// جلب ملف دليل جنائي محمي عبر ترويسة Authorization Bearer (`GET /disputes/evidence/:filename`).
  Future<Uint8List> downloadDisputeEvidence(String filename) async {
    final response = await _dioClient.dio.get<List<int>>(
      ApiConstants.disputeEvidence(filename),
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(response.data ?? const <int>[]);
  }

  /// تنزيل ملف PDF الرسمي للعقد الإيجاري الموثق (`GET /contracts/:bookingId/download`).
  Future<Uint8List> downloadContractPdf(String bookingId) async {
    final response = await _dioClient.dio.get<List<int>>(
      ApiConstants.contractDownload(bookingId),
      options: Options(
        responseType: ResponseType.bytes,
        headers: const {'Accept': 'application/pdf'},
      ),
    );
    return Uint8List.fromList(response.data ?? const <int>[]);
  }

  /// تنزيل ملف PDF الرسمي لمحضر الشرطة والتقرير الجنائي (`GET /disputes/booking/:bookingId/police-report.pdf`).
  Future<Uint8List> downloadPoliceReportPdf(String bookingId) async {
    final response = await _dioClient.dio.get<List<int>>(
      ApiConstants.policeReportPdf(bookingId),
      options: Options(
        responseType: ResponseType.bytes,
        headers: const {'Accept': 'application/pdf'},
      ),
    );
    return Uint8List.fromList(response.data ?? const <int>[]);
  }

  /// رفع مطالبة تلفيات من المضيف (`POST /bookings/:id/damage-claim`).
  Future<void> fileDamageClaim({
    required String bookingId,
    required String description,
    required double claimedAmount,
    List<String> evidenceImages = const [],
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.damageClaimBooking(bookingId),
      data: {
        'description': description.trim(),
        'claimedAmount': claimedAmount,
        'claimedAmountEgp': claimedAmount,
        if (evidenceImages.isNotEmpty) 'evidenceImages': evidenceImages,
      },
    );
  }

  /// البحث عن محضر أو نزاع برقم المرجع الجنائي (`GET /disputes/reference/:refNumber`).
  Future<Map<String, dynamic>> lookupDisputeByReference(
    String refNumber,
  ) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.disputeByReference(refNumber.trim()),
    );
    return DioClient.extractMap(response.data);
  }

  /// إصدار وتوثيق قسيمة دعم مجتمعي معتمدة ضريبياً (`POST /contracts/:bookingId/csr-voucher`).
  Future<CsrVoucherModel> issueCsrVoucher({
    required String bookingId,
    String? partnerOrganizationName,
    double? amountEgp,
    String? beneficiaryHospital,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.issueCsrVoucher(bookingId),
      data: {
        if (partnerOrganizationName != null &&
            partnerOrganizationName.trim().isNotEmpty)
          'partnerOrganizationName': partnerOrganizationName.trim(),
        'amountEgp': ?amountEgp,
        if (beneficiaryHospital != null &&
            beneficiaryHospital.trim().isNotEmpty)
          'beneficiaryHospital': beneficiaryHospital.trim(),
      },
    );
    return CsrVoucherModel.fromJson(response.data ?? const {});
  }

  /// استخراج حزمة محضر الشرطة الجنائي (`GET /disputes/booking/:bookingId/police-report-kit`).
  Future<PoliceReportKitModel> getPoliceReportKit(String bookingId) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.policeReportKit(bookingId),
    );
    return PoliceReportKitModel.fromJson(response.data ?? const {});
  }

  /// التحقق التشفيري من البصمة أو الرقم المرجعي (`GET /disputes/verify-hash/:hash`).
  Future<HashVerificationModel> verifyDocumentHash(String hashOrRef) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.verifyHash(hashOrRef.trim()),
    );
    return HashVerificationModel.fromJson(response.data ?? const {});
  }

  /// جلب كافة الحجوزات الخاصة بالطالب المسجل حالياً من الخادم.
  /// Fetches authenticated student's bookings via GET /bookings/guest/my.
  Future<List<BookingModel>> getMyBookings() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.guestBookings,
    );
    final raw = response.data;
    final List<dynamic> list;
    if (raw is List) {
      list = raw;
    } else if (raw is Map<String, dynamic>) {
      list = (raw['data'] as List?) ?? (raw['items'] as List?) ?? const [];
    } else {
      list = const [];
    }

    return list
        .whereType<Map<String, dynamic>>()
        .map(BookingModel.fromJson)
        .toList();
  }

  /// تأكيد استلام السكن باستخدام رمز التحقق الفعلي القادم من سجل الحجز في الخادم.
  /// Executes check-in confirmation via POST /bookings/:id/checkin with server OTP.
  Future<BookingModel> confirmCheckIn({
    required String bookingId,
    required String? checkInOtp,
  }) async {
    final token = checkInOtp?.trim() ?? '';
    if (token.isEmpty) {
      throw const ApiException(
        message: 'رمز تأكيد الاستلام غير متوفر من الخادم لهذا الحجز.',
      );
    }

    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.checkInBooking(bookingId),
      data: {
        'checkInOtp': token,
        'codeOrToken': token,
      },
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  /// إلغاء الحجز من قبل الطالب مع تمرير سيناريو الإلغاء المناسب لحالة الحجز الحالية.
  /// Cancels a pending or confirmed booking via POST /bookings/:id/abort.
  Future<BookingModel> cancelBooking({
    required String bookingId,
    required String currentStatus,
    String? checkInDateIso,
  }) async {
    String scenario;
    if (currentStatus == 'AWAITING_HOST_APPROVAL') {
      scenario = 'BEFORE_APPROVAL';
    } else {
      final parsedCheckIn = DateTime.tryParse(checkInDateIso ?? '');
      final hoursUntilCheckIn =
          parsedCheckIn?.difference(DateTime.now()).inHours;
      scenario = hoursUntilCheckIn != null && hoursUntilCheckIn <= 24
          ? 'GUEST_LATE_CANCEL_OR_NO_SHOW'
          : 'GUEST_EARLY_CANCEL';
    }

    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.abortBooking(bookingId),
      data: {
        'scenario': scenario,
        'notes': 'تم إلغاء الحجز بناءً على طلب الطالب من تطبيق الهاتف',
      },
    );
    return BookingModel.fromJson(response.data ?? const {});
  }
}
