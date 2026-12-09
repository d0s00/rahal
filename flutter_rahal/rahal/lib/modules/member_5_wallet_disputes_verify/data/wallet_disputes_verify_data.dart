import 'dart:typed_data';

import 'package:dio/dio.dart';

import '../../../core/network/dio_client.dart';

// --- Merged from wallet_repository.dart ---

// --- Merged from wallet_model.dart ---
// نماذج البيانات (Models) لميزة المحفظة المالية والإيداع والسحب (WalletLedgerEntryModel, WalletPayoutRequestModel, WalletDepositRequestModel, WalletSummaryModel): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
/// نماذج بيانات المحفظة المالية ودفتر الأستاذ المزدوج وطلبات السحب.
/// Manual null-safe models matching NestJS `HostWalletResponseDto` & `PlatformFinancialConfig`.
class WalletLedgerEntryModel {
  final String id;
  final String? bookingId;
  final String type;
  final String direction;
  final double amountEgp;
  final double balanceAfterEgp;
  final String descriptionAr;
  final String createdAt;

  const WalletLedgerEntryModel({
    required this.id,
    this.bookingId,
    required this.type,
    required this.direction,
    required this.amountEgp,
    required this.balanceAfterEgp,
    required this.descriptionAr,
    required this.createdAt,
  });

  factory WalletLedgerEntryModel.fromJson(Map<String, dynamic> json) {
    return WalletLedgerEntryModel(
      id: (json['id'] ?? '').toString(),
      bookingId: json['bookingId']?.toString(),
      type: (json['type'] ?? json['entryType'] ?? '').toString(),
      direction: (json['direction'] ?? 'CREDIT').toString().toUpperCase(),
      amountEgp: _toDouble(json['amountEgp'] ?? json['amount']),
      balanceAfterEgp: _toDouble(json['balanceAfterEgp'] ?? json['balanceAfter']),
      descriptionAr: (json['descriptionAr'] ?? json['description'] ?? '').toString(),
      createdAt: _shortDate((json['createdAt'] ?? '').toString()),
    );
  }

  bool get isCredit => direction == 'CREDIT';

  static double _toDouble(dynamic raw) {
    if (raw is num) return raw.toDouble();
    return double.tryParse(raw?.toString() ?? '') ?? 0.0;
  }

  static String _shortDate(String raw) {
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

class WalletPayoutRequestModel {
  final String id;
  final double amountEgp;
  final String method;
  final String accountIdentifier;
  final String status;
  final String? adminNotes;
  final String createdAt;

  const WalletPayoutRequestModel({
    required this.id,
    required this.amountEgp,
    required this.method,
    required this.accountIdentifier,
    required this.status,
    this.adminNotes,
    required this.createdAt,
  });

  factory WalletPayoutRequestModel.fromJson(Map<String, dynamic> json) {
    return WalletPayoutRequestModel(
      id: (json['id'] ?? '').toString(),
      amountEgp: WalletLedgerEntryModel._toDouble(
        json['amountEgp'] ?? json['amount'],
      ),
      method: (json['method'] ?? json['payoutMethod'] ?? 'INSTAPAY')
          .toString()
          .toUpperCase(),
      accountIdentifier:
          (json['accountIdentifier'] ?? json['destinationAccount'] ?? '')
              .toString(),
      status: (json['status'] ?? 'PENDING').toString().toUpperCase(),
      adminNotes: json['adminNotes']?.toString(),
      createdAt: WalletLedgerEntryModel._shortDate(
        (json['createdAt'] ?? '').toString(),
      ),
    );
  }

  String get statusLabelAr {
    switch (status) {
      case 'PAID':
      case 'APPROVED':
        return 'تم التحويل بنجاح';
      case 'REJECTED':
        return 'مرفوض';
      default:
        return 'تم عمل الطلب (قيد التنفيذ)';
    }
  }
}

class WalletDepositRequestModel {
  final String id;
  final double amountEgp;
  final String method;
  final String senderIdentifier;
  final String? transactionRef;
  final String status;
  final String? adminNotes;
  final String? processedAt;
  final String createdAt;

  const WalletDepositRequestModel({
    required this.id,
    required this.amountEgp,
    required this.method,
    required this.senderIdentifier,
    this.transactionRef,
    required this.status,
    this.adminNotes,
    this.processedAt,
    required this.createdAt,
  });

  factory WalletDepositRequestModel.fromJson(Map<String, dynamic> json) {
    return WalletDepositRequestModel(
      id: (json['id'] ?? '').toString(),
      amountEgp: WalletLedgerEntryModel._toDouble(
        json['amountEgp'] ?? json['amount'],
      ),
      method: (json['method'] ?? json['paymentMethod'] ?? 'INSTAPAY')
          .toString()
          .toUpperCase(),
      senderIdentifier:
          (json['senderIdentifier'] ?? json['referenceIdentifier'] ?? '')
              .toString(),
      transactionRef: json['transactionRef']?.toString(),
      status: (json['status'] ?? 'PENDING').toString().toUpperCase(),
      adminNotes: json['adminNotes']?.toString(),
      processedAt: json['processedAt'] != null
          ? WalletLedgerEntryModel._shortDate(json['processedAt'].toString())
          : null,
      createdAt: WalletLedgerEntryModel._shortDate(
        (json['createdAt'] ?? '').toString(),
      ),
    );
  }

  String get statusLabelAr {
    switch (status) {
      case 'PAID':
      case 'APPROVED':
        return 'تم التحويل بنجاح';
      case 'REJECTED':
        return 'مرفوض';
      default:
        return 'تم عمل الطلب (قيد التنفيذ)';
    }
  }
}

class WalletSummaryModel {
  final String userId;
  final String fullName;
  final double availableBalance;
  final double grossBalance;
  final double pendingPayoutsTotal;
  final double pendingDepositsTotal;
  final double escrowHeldBalance;
  final List<WalletLedgerEntryModel> ledgerEntries;
  final List<WalletPayoutRequestModel> payoutRequests;
  final List<WalletDepositRequestModel> depositRequests;

  const WalletSummaryModel({
    required this.userId,
    required this.fullName,
    required this.availableBalance,
    required this.grossBalance,
    required this.pendingPayoutsTotal,
    this.pendingDepositsTotal = 0,
    required this.escrowHeldBalance,
    required this.ledgerEntries,
    required this.payoutRequests,
    this.depositRequests = const [],
  });

  factory WalletSummaryModel.fromJson(Map<String, dynamic> json) {
    final rawLedger = (json['ledgerEntries'] as List?) ?? const [];
    final rawPayouts = (json['payoutRequests'] as List?) ?? const [];
    final rawDeposits = (json['depositRequests'] as List?) ?? const [];
    final parsedDeposits = rawDeposits
        .whereType<Map<String, dynamic>>()
        .map(WalletDepositRequestModel.fromJson)
        .toList();
    final computedPendingDeposits = parsedDeposits
        .where((d) => d.status == 'PENDING')
        .fold<double>(0.0, (sum, d) => sum + d.amountEgp);

    return WalletSummaryModel(
      userId: (json['userId'] ?? '').toString(),
      fullName: (json['fullName'] ?? '').toString(),
      availableBalance: WalletLedgerEntryModel._toDouble(
        json['availableWalletBalance'],
      ),
      grossBalance: WalletLedgerEntryModel._toDouble(
        json['grossWalletBalance'],
      ),
      pendingPayoutsTotal: WalletLedgerEntryModel._toDouble(
        json['pendingPayoutsTotal'],
      ),
      pendingDepositsTotal: json['pendingDepositsTotal'] != null
          ? WalletLedgerEntryModel._toDouble(json['pendingDepositsTotal'])
          : computedPendingDeposits,
      escrowHeldBalance: WalletLedgerEntryModel._toDouble(
        json['escrowHeldBalance'],
      ),
      ledgerEntries: rawLedger
          .whereType<Map<String, dynamic>>()
          .map(WalletLedgerEntryModel.fromJson)
          .toList(),
      payoutRequests: rawPayouts
          .whereType<Map<String, dynamic>>()
          .map(WalletPayoutRequestModel.fromJson)
          .toList(),
      depositRequests: parsedDeposits,
    );
  }
}

class FinancialConfigModel {
  final double commissionValue;
  final String commissionType;
  final String csrCommissionDiscountType;
  final double csrDiscountPercent;
  final bool csrDiscountEnabled;
  final double minPayoutAmountEgp;
  final double maxPayoutAmountEgp;

  const FinancialConfigModel({
    required this.commissionValue,
    required this.commissionType,
    this.csrCommissionDiscountType = 'PERCENTAGE',
    required this.csrDiscountPercent,
    this.csrDiscountEnabled = true,
    required this.minPayoutAmountEgp,
    required this.maxPayoutAmountEgp,
  });

  factory FinancialConfigModel.fromJson(Map<String, dynamic> json) {
    return FinancialConfigModel(
      commissionValue: WalletLedgerEntryModel._toDouble(
        json['commissionValue'] ?? 8.0,
      ),
      commissionType: (json['commissionType'] ?? 'PERCENTAGE').toString(),
      csrCommissionDiscountType:
          (json['csrCommissionDiscountType'] ?? 'PERCENTAGE').toString(),
      csrDiscountPercent: WalletLedgerEntryModel._toDouble(
        json['csrCommissionDiscountValue'] ?? 35.0,
      ),
      csrDiscountEnabled: json['csrDiscountEnabled'] != false,
      minPayoutAmountEgp: WalletLedgerEntryModel._toDouble(
        json['minPayoutAmountEgp'] ?? 100.0,
      ),
      maxPayoutAmountEgp: WalletLedgerEntryModel._toDouble(
        json['maxPayoutAmountEgp'] ?? 250000.0,
      ),
    );
  }
}

// --- Merged from wallet_repository.dart ---
// مستودع الاتصال بالـ API لميزة المحفظة المالية والإيداع والسحب (WalletRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.

/// مستودع المحفظة والمدفوعات: يتواصل مع نقاط النهاية `/payments/*`.
class WalletRepository {
  final DioClient _dioClient;

  WalletRepository(this._dioClient);

  Future<WalletSummaryModel> getMyWallet() async {
    final response = await _dioClient.dio.get<dynamic>(ApiConstants.walletMy);
    return WalletSummaryModel.fromJson(DioClient.extractMap(response.data));
  }

  Future<FinancialConfigModel> getFinancialConfig() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.paymentsFinancialConfig,
    );
    return FinancialConfigModel.fromJson(DioClient.extractMap(response.data));
  }

  Future<void> deposit({
    required double amountEgp,
    required String paymentMethod,
    String? referenceIdentifier,
    String? receiptUrl,
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.walletDeposit,
      data: {
        'amountEgp': amountEgp,
        'paymentMethod': paymentMethod,
        if (referenceIdentifier != null &&
            referenceIdentifier.trim().isNotEmpty)
          'referenceIdentifier': referenceIdentifier.trim(),
        if (receiptUrl != null && receiptUrl.trim().isNotEmpty)
          'receiptUrl': receiptUrl.trim(),
      },
    );
  }

  Future<void> requestPayout({
    required double amountEgp,
    required String method,
    required String accountIdentifier,
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.payoutsRequest,
      data: {
        'amountEgp': amountEgp,
        'method': method,
        'accountIdentifier': accountIdentifier.trim(),
      },
    );
  }
}

// --- Merged from verification_repository.dart ---

// --- Merged from verification_models.dart ---
// نماذج البيانات (Models) لميزة التحقق التشفيري وبصمات SHA-256 (EvidenceFileHashItem, VerificationHashesModel, VerificationLookupModel, VerifyFileResultModel): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
// نماذج بيانات مركز التحقق التشفيري وفحص السلامة (SHA-256) وسجل العقود.
// Data models for Cryptographic Hash Lookup, File Integrity Verification, and Admin Contracts.

class EvidenceFileHashItem {
  final String url;
  final String sha256;
  final String? fileName;
  final String? uploadedAtIso;
  final String? uploaderRole;

  const EvidenceFileHashItem({
    required this.url,
    required this.sha256,
    this.fileName,
    this.uploadedAtIso,
    this.uploaderRole,
  });

  factory EvidenceFileHashItem.fromJson(Map<String, dynamic> json) {
    return EvidenceFileHashItem(
      url: (json['url'] ?? '').toString(),
      sha256: (json['sha256'] ?? '').toString(),
      fileName: json['fileName']?.toString(),
      uploadedAtIso: json['uploadedAtIso']?.toString(),
      uploaderRole: json['uploaderRole']?.toString(),
    );
  }
}

class VerificationHashesModel {
  final String? contractHashSha256;
  final String? renterSignatureHash;
  final String? ownerSignatureHash;
  final String? evidenceSealHash;
  final String? evidenceBundleHash;
  final List<EvidenceFileHashItem> evidenceFileHashes;

  const VerificationHashesModel({
    this.contractHashSha256,
    this.renterSignatureHash,
    this.ownerSignatureHash,
    this.evidenceSealHash,
    this.evidenceBundleHash,
    this.evidenceFileHashes = const [],
  });

  factory VerificationHashesModel.fromJson(Map<String, dynamic>? json) {
    if (json == null) return const VerificationHashesModel();
    final rawFiles = (json['evidenceFileHashes'] as List?) ?? const [];
    return VerificationHashesModel(
      contractHashSha256: json['contractHashSha256']?.toString(),
      renterSignatureHash: json['renterSignatureHash']?.toString(),
      ownerSignatureHash: json['ownerSignatureHash']?.toString(),
      evidenceSealHash:
          (json['evidenceBundleHash'] ?? json['evidenceSealHash'])?.toString(),
      evidenceBundleHash:
          (json['evidenceBundleHash'] ?? json['evidenceSealHash'])?.toString(),
      evidenceFileHashes: rawFiles
          .whereType<Map>()
          .map((e) => EvidenceFileHashItem.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }
}

class VerificationLookupModel {
  final bool found;
  final String status;
  final String verificationStatus;
  final String query;
  final String? matchType;
  final String? matchTypeLabelAr;
  final String verifiedAt;
  final bool isAuthorizedParty;
  final String accessScope;
  final String? caseRef;
  final String? contractId;
  final String? bookingId;
  final String? disputeId;
  final String? policeReportNumber;
  final String? officialPoliceReportNumber;
  final String? officialPoliceStationAr;
  final String? officialPoliceReportDateIso;
  final String? incidentCategory;
  final String? incidentCategoryLabelAr;
  final String? propertyTitleAr;
  final String? governorateAr;
  final String? renterNameAr;
  final String? ownerNameAr;
  final String? bookingStatus;
  final String? disputeStatus;
  final String? contractSignedAt;
  final String? disputeCreatedAt;
  final String? verificationUrl;
  final VerificationHashesModel hashes;
  final String? navigationPath;
  final String? navigationLabelAr;

  const VerificationLookupModel({
    required this.found,
    this.status = 'NOT_FOUND',
    required this.verificationStatus,
    required this.query,
    this.matchType,
    this.matchTypeLabelAr,
    required this.verifiedAt,
    required this.isAuthorizedParty,
    required this.accessScope,
    this.caseRef,
    this.contractId,
    this.bookingId,
    this.disputeId,
    this.policeReportNumber,
    this.officialPoliceReportNumber,
    this.officialPoliceStationAr,
    this.officialPoliceReportDateIso,
    this.incidentCategory,
    this.incidentCategoryLabelAr,
    this.propertyTitleAr,
    this.governorateAr,
    this.renterNameAr,
    this.ownerNameAr,
    this.bookingStatus,
    this.disputeStatus,
    this.contractSignedAt,
    this.disputeCreatedAt,
    this.verificationUrl,
    required this.hashes,
    this.navigationPath,
    this.navigationLabelAr,
  });

  factory VerificationLookupModel.fromJson(Map<String, dynamic> json) {
    final hashesRaw = json['hashes'];
    final hashesMap =
        hashesRaw is Map ? Map<String, dynamic>.from(hashesRaw) : json;
    final verified = json['verified'] == true ||
        json['found'] == true ||
        json['status']?.toString() == 'AUTHENTIC_VERIFIED' ||
        json['verificationStatus']?.toString() == 'VERIFIED_AUTHENTIC';
    final isAuth = json['isAuthorizedFullView'] == true ||
        json['isAuthorizedParty'] == true;
    final navPath = json['navigationPath']?.toString();
    final scope = json['accessScope']?.toString() ??
        (isAuth
            ? (navPath != null && navPath.startsWith('/admin/')
                ? 'ADMIN_STAFF'
                : 'INVOLVED_PARTY')
            : 'MASKED_PUBLIC');

    return VerificationLookupModel(
      found: verified,
      status: verified ? 'AUTHENTIC_VERIFIED' : 'NOT_FOUND',
      verificationStatus:
          verified ? 'VERIFIED_AUTHENTIC' : 'NOT_FOUND',
      query: (json['query'] ?? '').toString(),
      matchType: json['matchType']?.toString(),
      matchTypeLabelAr: json['matchTypeLabelAr']?.toString(),
      verifiedAt: (json['verifiedAt'] ?? '').toString(),
      isAuthorizedParty: isAuth,
      accessScope: scope,
      caseRef: json['caseRef']?.toString(),
      contractId: json['contractId']?.toString(),
      bookingId: json['bookingId']?.toString(),
      disputeId: json['disputeId']?.toString(),
      policeReportNumber: json['policeReportNumber']?.toString(),
      officialPoliceReportNumber: json['officialPoliceReportNumber']?.toString(),
      officialPoliceStationAr: json['officialPoliceStationAr']?.toString(),
      officialPoliceReportDateIso: json['officialPoliceReportDateIso']?.toString(),
      incidentCategory: json['incidentCategory']?.toString(),
      incidentCategoryLabelAr: json['incidentCategoryLabelAr']?.toString(),
      propertyTitleAr: json['propertyTitleAr']?.toString(),
      governorateAr: json['governorateAr']?.toString(),
      renterNameAr:
          (json['guestFullNameAr'] ?? json['renterNameAr'])?.toString(),
      ownerNameAr:
          (json['hostFullNameAr'] ?? json['ownerNameAr'])?.toString(),
      bookingStatus: json['bookingStatus']?.toString(),
      disputeStatus: json['disputeStatus']?.toString(),
      contractSignedAt:
          (json['issuedAtIso'] ?? json['contractSignedAt'])?.toString(),
      disputeCreatedAt:
          (json['disputeCreatedAt'] ?? json['issuedAtIso'])?.toString(),
      verificationUrl: json['verificationUrl']?.toString(),
      hashes: VerificationHashesModel.fromJson(hashesMap),
      navigationPath: navPath,
      navigationLabelAr: json['navigationLabelAr']?.toString() ??
          (navPath != null && navPath.startsWith('/admin/disputes/')
              ? 'الانتقال المباشر إلى ملف النزاع والتحكيم'
              : navPath != null && navPath.startsWith('/bookings/')
                  ? 'الانتقال المباشر إلى العقد والحجز النشط'
                  : null),
    );
  }
}

class VerifyFileResultModel {
  final String status;
  final String integrityStatus;
  final String messageAr;
  final String fileName;
  final int fileSizeBytes;
  final String mimeType;
  final String computedSha256;
  final String verifiedAt;
  final String? matchedBy;
  final VerificationLookupModel? matchedRecord;

  const VerifyFileResultModel({
    required this.status,
    required this.integrityStatus,
    required this.messageAr,
    required this.fileName,
    required this.fileSizeBytes,
    required this.mimeType,
    required this.computedSha256,
    required this.verifiedAt,
    this.matchedBy,
    this.matchedRecord,
  });

  bool get isAuthentic =>
      integrityStatus == 'MATCH_CONFIRMED_UNALTERED' ||
      status == 'AUTHENTIC_MATCH';

  factory VerifyFileResultModel.fromJson(Map<String, dynamic> json) {
    final matchedRaw = json['matchedRecord'];
    final resolvedIntegrity = (json['integrityStatus'] ?? '').toString();
    final resolvedStatus =
        (json['verificationStatus'] ?? json['status'] ?? 'TAMPERED_OR_UNKNOWN')
            .toString();
    final isAuth = resolvedIntegrity == 'MATCH_CONFIRMED_UNALTERED' ||
        resolvedStatus == 'AUTHENTIC_MATCH' ||
        json['verified'] == true;
    return VerifyFileResultModel(
      status: isAuth ? 'AUTHENTIC_MATCH' : 'TAMPERED_OR_UNKNOWN',
      integrityStatus:
          isAuth ? 'MATCH_CONFIRMED_UNALTERED' : 'NO_MATCH_OR_MODIFIED',
      messageAr: (json['matchSourceAr'] ?? json['messageAr'] ?? '').toString(),
      fileName: (json['fileName'] ?? '').toString(),
      fileSizeBytes: (json['fileSizeBytes'] is num)
          ? (json['fileSizeBytes'] as num).toInt()
          : int.tryParse('${json['fileSizeBytes'] ?? 0}') ?? 0,
      mimeType: (json['mimeType'] ?? '').toString(),
      computedSha256: (json['computedSha256'] ?? '').toString(),
      verifiedAt: (json['verifiedAt'] ?? '').toString(),
      matchedBy: json['matchedBy']?.toString(),
      matchedRecord: matchedRaw is Map
          ? VerificationLookupModel.fromJson(
              Map<String, dynamic>.from(matchedRaw),
            )
          : null,
    );
  }
}

class AdminContractModel {
  final String contractId;
  final String bookingId;
  final String propertyId;
  final String propertyTitleAr;
  final String propertyExactAddressAr;
  final String governorateAr;
  final String hostId;
  final String hostFullNameAr;
  final String? hostAvatarUrl;
  final bool hostIsKycVerified;
  final String guestId;
  final String guestFullNameAr;
  final String? guestAvatarUrl;
  final bool guestIsKycVerified;
  final String bookingStatus;
  final String checkInDate;
  final String checkOutDate;
  final double grossRentEgp;
  final double securityDepositEgp;
  final String signedAt;
  final String contractHashSha256;
  final String renterSignatureHash;
  final String ownerSignatureHash;
  final String? disputeId;
  final String? policeReportNumber;
  final String? evidenceSealHash;

  const AdminContractModel({
    required this.contractId,
    required this.bookingId,
    required this.propertyId,
    required this.propertyTitleAr,
    this.propertyExactAddressAr = '',
    required this.governorateAr,
    required this.hostId,
    required this.hostFullNameAr,
    this.hostAvatarUrl,
    this.hostIsKycVerified = false,
    required this.guestId,
    required this.guestFullNameAr,
    this.guestAvatarUrl,
    this.guestIsKycVerified = false,
    required this.bookingStatus,
    required this.checkInDate,
    required this.checkOutDate,
    this.grossRentEgp = 0,
    this.securityDepositEgp = 0,
    required this.signedAt,
    required this.contractHashSha256,
    required this.renterSignatureHash,
    required this.ownerSignatureHash,
    this.disputeId,
    this.policeReportNumber,
    this.evidenceSealHash,
  });

  factory AdminContractModel.fromJson(Map<String, dynamic> json) {
    final disputeId = json['disputeId']?.toString();
    final hasDispute = disputeId != null && disputeId.trim().isNotEmpty;
    return AdminContractModel(
      contractId: (json['contractId'] ?? json['id'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      propertyId: (json['propertyId'] ?? '').toString(),
      propertyTitleAr:
          (json['propertyTitleAr'] ?? json['propertyTitle'] ?? 'وحدة سكنية')
              .toString(),
      propertyExactAddressAr:
          (json['propertyExactAddressAr'] ?? json['safeZoneNameAr'] ?? '')
              .toString(),
      governorateAr: (json['governorateAr'] ?? '').toString(),
      hostId: (json['hostId'] ?? '').toString(),
      hostFullNameAr:
          (json['hostFullNameAr'] ?? json['hostName'] ?? 'المالك الموثق')
              .toString(),
      hostAvatarUrl: json['hostAvatarUrl']?.toString(),
      hostIsKycVerified: json['hostIsKycVerified'] == true,
      guestId: (json['guestId'] ?? '').toString(),
      guestFullNameAr:
          (json['guestFullNameAr'] ?? json['guestName'] ?? 'المستأجر الموثق')
              .toString(),
      guestAvatarUrl: json['guestAvatarUrl']?.toString(),
      guestIsKycVerified: json['guestIsKycVerified'] == true,
      bookingStatus: (json['bookingStatus'] ?? '').toString(),
      checkInDate: (json['checkInDate'] ?? '').toString(),
      checkOutDate: (json['checkOutDate'] ?? '').toString(),
      grossRentEgp: (json['grossRentEgp'] is num)
          ? (json['grossRentEgp'] as num).toDouble()
          : double.tryParse((json['grossRentEgp'] ?? '0').toString()) ?? 0,
      securityDepositEgp: (json['securityDepositEgp'] is num)
          ? (json['securityDepositEgp'] as num).toDouble()
          : double.tryParse((json['securityDepositEgp'] ?? '0').toString()) ?? 0,
      signedAt: (json['signedAt'] ?? '').toString(),
      contractHashSha256: (json['contractHashSha256'] ?? '').toString(),
      renterSignatureHash: (json['renterSignatureHash'] ?? '').toString(),
      ownerSignatureHash: (json['ownerSignatureHash'] ?? '').toString(),
      disputeId: hasDispute ? disputeId : null,
      policeReportNumber:
          hasDispute ? json['policeReportNumber']?.toString() : null,
      evidenceSealHash:
          hasDispute ? json['evidenceSealHash']?.toString() : null,
    );
  }
}

// --- Merged from verification_repository.dart ---
// مستودع الاتصال بالـ API لميزة التحقق التشفيري وبصمات SHA-256 (VerificationRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.



/// مستودع التحقق التشفيري (SHA-256) وفحص سلامة الملفات وسجل العقود.
/// Repository calling real NestJS `/verification/*` and `/admin/contracts` endpoints.
class VerificationRepository {
  final DioClient _dioClient;

  const VerificationRepository(this._dioClient);

  dynamic _unwrap(dynamic raw) {
    if (raw is Map && raw.containsKey('data') && raw['data'] != null) {
      return raw['data'];
    }
    return raw;
  }

  /// استعلام والتحقق من بصمة SHA-256 أو رقم محضر شرطة أو معرّف نزاع.
  Future<VerificationLookupModel> lookupHash(String hash) async {
    final clean = hash.trim();
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.verificationLookup,
      queryParameters: {'q': clean},
    );
    final payload = _unwrap(response.data);
    if (payload is Map) {
      return VerificationLookupModel.fromJson(
        Map<String, dynamic>.from(payload),
      );
    }
    throw Exception('استجابة غير صالحة من خدمة التحقق التشفيري.');
  }

  /// رفع ملف دليل (صورة أو PDF) لحساب بصمته الحية SHA-256 ومطابقتها بقاعدة البيانات.
  Future<VerifyFileResultModel> verifyFile({
    required Uint8List bytes,
    required String fileName,
  }) async {
    const maxBytes = 10 * 1024 * 1024;
    if (bytes.isEmpty || bytes.length > maxBytes) {
      throw const ApiException(
        statusCode: 400,
        message: 'حجم الملف غير صالح أو يتجاوز 10 ميجابايت.',
      );
    }
    final safeName = fileName.trim().isEmpty ? 'evidence-file.bin' : fileName.trim();
    final lower = safeName.toLowerCase();
    final contentType = lower.endsWith('.pdf')
        ? DioMediaType('application', 'pdf')
        : lower.endsWith('.png')
            ? DioMediaType('image', 'png')
            : lower.endsWith('.webp')
                ? DioMediaType('image', 'webp')
                : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
                    ? DioMediaType('image', 'jpeg')
                    : DioMediaType('application', 'octet-stream');
    final formData = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: safeName,
        contentType: contentType,
      ),
    });

    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.verificationVerifyFile,
      data: formData,
      options: Options(contentType: 'multipart/form-data'),
    );

    final payload = _unwrap(response.data);
    if (payload is Map) {
      return VerifyFileResultModel.fromJson(
        Map<String, dynamic>.from(payload),
      );
    }
    throw Exception('تعذر قراءة نتيجة فحص سلامة الملف.');
  }

  /// جلب والبحث في سجل العقود الرقمية وبصماتها التشفيرية للإدارة.
  Future<List<AdminContractModel>> listAdminContracts({String? search}) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminContracts,
      queryParameters:
          (search != null && search.trim().isNotEmpty)
              ? {'search': search.trim()}
              : null,
    );
    final payload = _unwrap(response.data);
    final list = payload is List
        ? payload
        : (payload is Map && payload['contracts'] is List)
            ? payload['contracts'] as List
            : (payload is Map && payload['items'] is List)
                ? payload['items'] as List
                : (payload is Map && payload['data'] is List)
                    ? payload['data'] as List
                    : const [];
    return list
        .whereType<Map>()
        .map((e) => AdminContractModel.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }
}
