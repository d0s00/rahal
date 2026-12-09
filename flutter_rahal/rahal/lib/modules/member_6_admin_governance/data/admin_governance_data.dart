import '../../../core/network/dio_client.dart';

// --- Merged from admin_models.dart ---
// نماذج البيانات (Models) لميزة لوحة الإدارة والحوكمة (RBAC) (AdminStatsModel, AdminPropertyModel, AdminUserModel, AdminDisputeModel): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
/// نماذج بيانات لوحة تحكم مدير النظام (الإحصائيات وقائمة الوحدات للإشراف).
/// Manual null-safe Admin DTO models for platform KPIs and property moderation.
class AdminStatsModel {
  final int totalUsers;
  final int verifiedUsers;
  final int activeProperties;
  final int totalBookings;
  final double totalEscrowHeldEgp;
  final int openDisputesCount;
  final int pendingPayoutsCount;
  final int activeCouponsCount;

  const AdminStatsModel({
    required this.totalUsers,
    required this.verifiedUsers,
    required this.activeProperties,
    required this.totalBookings,
    this.totalEscrowHeldEgp = 0.0,
    this.openDisputesCount = 0,
    this.pendingPayoutsCount = 0,
    this.activeCouponsCount = 0,
  });

  factory AdminStatsModel.fromJson(Map<String, dynamic> json) {
    return AdminStatsModel(
      totalUsers: _toInt(json['totalUsers']),
      verifiedUsers: _toInt(json['verifiedUsers']),
      activeProperties: _toInt(json['activeProperties']),
      totalBookings: _toInt(json['totalBookings']),
      totalEscrowHeldEgp: _toDouble(
        json['activeEscrowVolumeEgp'] ?? json['totalEscrowHeldEgp'],
      ),
      openDisputesCount: _toInt(json['openDisputesCount']),
      pendingPayoutsCount: _toInt(json['pendingPayoutsCount']),
      activeCouponsCount: _toInt(json['activeCouponsCount']),
    );
  }

  static int _toInt(dynamic raw) {
    if (raw is int) return raw;
    if (raw is num) return raw.toInt();
    return int.tryParse(raw?.toString() ?? '') ?? 0;
  }

  static double _toDouble(dynamic raw) {
    if (raw is num) return raw.toDouble();
    return double.tryParse(raw?.toString() ?? '') ?? 0.0;
  }
}

class AdminPropertyModel {
  final String id;
  final String hostId;
  final String hostName;
  final String hostPhone;
  final bool hostIsVerified;
  final String title;
  final String description;
  final String unitType;
  final String governorate;
  final String city;
  final double nightlyPrice;
  final double securityDeposit;
  final bool isActive;
  final bool isApproved;
  final String moderationStatus;
  final String? moderationNotes;
  final String imageUrl;
  final List<String> images;

  const AdminPropertyModel({
    required this.id,
    required this.hostId,
    required this.hostName,
    this.hostPhone = '',
    this.hostIsVerified = false,
    required this.title,
    this.description = '',
    this.unitType = 'APARTMENT',
    required this.governorate,
    required this.city,
    required this.nightlyPrice,
    this.securityDeposit = 0.0,
    required this.isActive,
    required this.isApproved,
    required this.moderationStatus,
    this.moderationNotes,
    this.imageUrl = '',
    this.images = const [],
  });

  factory AdminPropertyModel.fromJson(Map<String, dynamic> json) {
    final hostMap = json['host'] as Map<String, dynamic>?;
    final rawImages = (json['images'] as List?)
            ?.map((e) => e?.toString().trim() ?? '')
            .where((e) => e.isNotEmpty)
            .toList() ??
        const <String>[];
    final directImg = (json['imageUrl'] ?? '').toString().trim();
    final images =
        rawImages.isNotEmpty ? rawImages : (directImg.isNotEmpty ? [directImg] : const <String>[]);
    return AdminPropertyModel(
      id: (json['id'] ?? '').toString(),
      hostId: (json['hostId'] ?? hostMap?['id'] ?? '').toString(),
      hostName: (json['hostName'] ?? hostMap?['fullName'] ?? hostMap?['fullNameAr'] ?? '').toString(),
      hostPhone: (json['hostPhone'] ?? hostMap?['phoneNumber'] ?? '').toString(),
      hostIsVerified: json['hostIsVerified'] == true || hostMap?['isVerified'] == true,
      title: (json['title'] ?? json['titleAr'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      unitType: (json['unitType'] ?? 'APARTMENT').toString(),
      governorate: (json['governorateAr'] ?? json['governorate'] ?? '').toString(),
      city: (json['city'] ?? '').toString(),
      nightlyPrice: _toDouble(json['nightlyPrice'] ?? json['pricePerNightEgp']),
      securityDeposit: _toDouble(json['securityDeposit'] ?? json['securityDepositAmount']),
      isActive: json['isActive'] == true,
      isApproved: json['isApproved'] == true,
      moderationStatus: (json['moderationStatus'] ?? '').toString(),
      moderationNotes: json['moderationNotes']?.toString(),
      imageUrl: directImg.isNotEmpty ? directImg : (images.isNotEmpty ? images.first : ''),
      images: images,
    );
  }

  String get primaryImage =>
      imageUrl.isNotEmpty ? imageUrl : (images.isNotEmpty ? images.first : '');

  String get statusLabelAr {
    switch (moderationStatus.toUpperCase()) {
      case 'APPROVED':
        return 'معتمدة ومنشورة';
      case 'REJECTED':
        return 'مرفوضة';
      case 'SUSPENDED':
        return 'معلقة إدارياً';
      case 'PAUSED':
        return 'موقوفة مؤقتاً';
      default:
        return 'بانتظار المراجعة';
    }
  }

  bool get isPending {
    final upper = moderationStatus.toUpperCase();
    return !isApproved &&
        upper != 'REJECTED' &&
        upper != 'SUSPENDED' &&
        upper != 'PAUSED';
  }

  static double _toDouble(dynamic raw) {
    if (raw is num) return raw.toDouble();
    return double.tryParse(raw?.toString() ?? '') ?? 0.0;
  }
}

class AdminUserModel {
  final String id;
  final String fullName;
  final String email;
  final String phoneNumber;
  final String nationalIdMasked;
  final String role;
  final String adminRoleTier;
  final double trustScore;
  final double availableWalletBalance;
  final double escrowHeldBalance;
  final bool isKycVerified;
  final String kycStatus;
  final String? kycRejectionReason;
  final String governorateAr;
  final String gender;
  final bool isActive;
  final String accountStatus;
  final String? suspensionReason;
  final int riskScore;
  final String riskLevel;
  final int flaggedChatCount;
  final String createdAt;
  final String? avatarUrl;
  final String? nationalIdFrontUrl;
  final String? nationalIdBackUrl;
  final String? selfieWithIdUrl;
  final String? intentProofType;
  final String? intentProofUrl;
  final String? specialCaseType;
  final String? specialCaseInstitution;
  final String? specialCaseDocUrl;
  final String? specialCaseStatus;
  final String? emergencyContactPhone;
  final String? preferredPayoutHandle;
  final String? kycSubmittedAt;

  const AdminUserModel({
    required this.id,
    required this.fullName,
    required this.email,
    required this.phoneNumber,
    required this.nationalIdMasked,
    required this.role,
    this.adminRoleTier = '',
    required this.trustScore,
    required this.availableWalletBalance,
    required this.escrowHeldBalance,
    required this.isKycVerified,
    required this.kycStatus,
    this.kycRejectionReason,
    required this.governorateAr,
    required this.gender,
    required this.isActive,
    required this.accountStatus,
    this.suspensionReason,
    this.riskScore = 0,
    this.riskLevel = 'LOW',
    this.flaggedChatCount = 0,
    required this.createdAt,
    this.avatarUrl,
    this.nationalIdFrontUrl,
    this.nationalIdBackUrl,
    this.selfieWithIdUrl,
    this.intentProofType,
    this.intentProofUrl,
    this.specialCaseType,
    this.specialCaseInstitution,
    this.specialCaseDocUrl,
    this.specialCaseStatus,
    this.emergencyContactPhone,
    this.preferredPayoutHandle,
    this.kycSubmittedAt,
  });

  factory AdminUserModel.fromJson(Map<String, dynamic> json) {
    final risk = (json['riskSummary'] as Map<String, dynamic>?) ?? const {};
    String? nonEmptyStr(dynamic v) {
      final s = (v ?? '').toString().trim();
      return s.isEmpty ? null : s;
    }
    return AdminUserModel(
      id: (json['id'] ?? json['userId'] ?? '').toString(),
      fullName: (json['fullNameAr'] ?? json['fullName'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      phoneNumber: (json['phoneNumber'] ?? json['phone'] ?? '').toString(),
      nationalIdMasked: (json['nationalIdMasked'] ?? json['nationalIdNumber'] ?? '').toString(),
      role: (json['role'] ?? 'GUEST').toString().toUpperCase(),
      adminRoleTier: (json['adminRoleTier'] ?? json['adminTier'] ?? '').toString().toLowerCase(),
      trustScore: _adminToDouble(json['trustScore']),
      availableWalletBalance: _adminToDouble(json['availableWalletBalance']),
      escrowHeldBalance: _adminToDouble(json['escrowHeldBalance']),
      isKycVerified: json['isKycVerified'] == true || json['isVerified'] == true,
      kycStatus: (json['kycStatus'] ?? 'pending').toString().toLowerCase(),
      kycRejectionReason: nonEmptyStr(json['kycRejectionReason']),
      governorateAr: (json['governorateAr'] ?? json['governorate'] ?? '').toString(),
      gender: (json['gender'] ?? 'male').toString().toLowerCase(),
      isActive: json['isActive'] != false,
      accountStatus:
          (json['accountStatus'] ?? 'ACTIVE').toString().toUpperCase(),
      suspensionReason: nonEmptyStr(json['suspensionReason']),
      riskScore: _adminToInt(risk['riskScore']),
      riskLevel: (risk['riskLevel'] ?? 'LOW').toString().toUpperCase(),
      flaggedChatCount: _adminToInt(risk['flaggedChatCount']),
      createdAt: _adminShortDate((json['createdAt'] ?? '').toString()),
      avatarUrl: nonEmptyStr(json['avatarUrl']),
      nationalIdFrontUrl: nonEmptyStr(json['nationalIdFrontUrl']),
      nationalIdBackUrl: nonEmptyStr(json['nationalIdBackUrl']),
      selfieWithIdUrl: nonEmptyStr(json['selfieWithIdUrl']),
      intentProofType: nonEmptyStr(json['intentProofType']),
      intentProofUrl: nonEmptyStr(json['intentProofUrl']),
      specialCaseType: nonEmptyStr(json['specialCaseType']),
      specialCaseInstitution: nonEmptyStr(json['specialCaseInstitution']),
      specialCaseDocUrl: nonEmptyStr(json['specialCaseDocUrl']),
      specialCaseStatus: nonEmptyStr(json['specialCaseStatus']),
      emergencyContactPhone: nonEmptyStr(json['emergencyContactPhone']),
      preferredPayoutHandle: nonEmptyStr(json['preferredPayoutHandle']),
      kycSubmittedAt: json['kycSubmittedAt'] != null
          ? _adminShortDate(json['kycSubmittedAt'].toString())
          : null,
    );
  }
}

class AdminDisputeModel {
  final String id;
  final String bookingId;
  final String recordKind;
  final String initiatorName;
  final String reasonCode;
  final String description;
  final double claimedAmount;
  final List<String> evidenceImageUrls;
  final String status;
  final String? resolutionType;
  final String? adminNotes;
  final String propertyTitle;
  final String safeZoneName;
  final String hostName;
  final String hostPhone;
  final String guestName;
  final String guestPhone;
  final String checkInDate;
  final String checkOutDate;
  final double grossRentEgp;
  final double securityDepositEgp;
  final String bookingStatus;
  final String? caseRef;
  final String? officialPoliceReportNumber;
  final String? officialPoliceStationAr;
  final String? officialPoliceReportDate;
  final String? respondentDefenseAr;
  final String? policeReportNumber;
  final String? contractId;
  final String? contractHashSha256;
  final String? renterSignatureHash;
  final String? ownerSignatureHash;
  final String? evidenceSealHash;
  final String? evidenceBundleHash;
  final String createdAt;
  final String? resolvedAt;

  const AdminDisputeModel({
    required this.id,
    required this.bookingId,
    required this.recordKind,
    required this.initiatorName,
    required this.reasonCode,
    required this.description,
    required this.claimedAmount,
    required this.evidenceImageUrls,
    required this.status,
    this.resolutionType,
    this.adminNotes,
    required this.propertyTitle,
    required this.safeZoneName,
    required this.hostName,
    required this.hostPhone,
    required this.guestName,
    required this.guestPhone,
    required this.checkInDate,
    required this.checkOutDate,
    required this.grossRentEgp,
    required this.securityDepositEgp,
    required this.bookingStatus,
    this.caseRef,
    this.officialPoliceReportNumber,
    this.officialPoliceStationAr,
    this.officialPoliceReportDate,
    this.respondentDefenseAr,
    this.policeReportNumber,
    this.contractId,
    this.contractHashSha256,
    this.renterSignatureHash,
    this.ownerSignatureHash,
    this.evidenceSealHash,
    this.evidenceBundleHash,
    required this.createdAt,
    this.resolvedAt,
  });

  factory AdminDisputeModel.fromJson(Map<String, dynamic> json) {
    final imgs = (json['evidenceImageUrls'] as List?) ??
        (json['evidencePhotos'] as List?) ??
        const [];
    return AdminDisputeModel(
      id: (json['id'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      recordKind: (json['recordKind'] ?? 'DISPUTE').toString(),
      initiatorName: (json['initiatorName'] ?? '').toString(),
      reasonCode: (json['reasonCode'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      claimedAmount: _adminToDouble(
        json['claimedAmount'] ?? json['claimedAmountEgp'],
      ),
      evidenceImageUrls: imgs
          .map((e) => e?.toString() ?? '')
          .where((e) => e.isNotEmpty)
          .toList(),
      status: (json['status'] ?? 'OPEN').toString().toUpperCase(),
      resolutionType: json['resolutionType']?.toString(),
      adminNotes: json['adminNotes']?.toString(),
      propertyTitle: (json['propertyTitle'] ?? 'وحدة سكنية').toString(),
      safeZoneName: (json['safeZoneName'] ?? '').toString(),
      hostName: (json['hostName'] ?? '').toString(),
      hostPhone: (json['hostPhone'] ?? '').toString(),
      guestName: (json['guestName'] ?? '').toString(),
      guestPhone: (json['guestPhone'] ?? '').toString(),
      checkInDate: _adminShortDate((json['checkInDate'] ?? '').toString()),
      checkOutDate: _adminShortDate((json['checkOutDate'] ?? '').toString()),
      grossRentEgp: _adminToDouble(json['grossRentEgp']),
      securityDepositEgp: _adminToDouble(json['securityDepositEgp']),
      bookingStatus: (json['bookingStatus'] ?? '').toString(),
      caseRef: json['caseRef']?.toString(),
      officialPoliceReportNumber:
          json['officialPoliceReportNumber']?.toString(),
      officialPoliceStationAr: json['officialPoliceStationAr']?.toString(),
      officialPoliceReportDate: json['officialPoliceReportDate']?.toString(),
      respondentDefenseAr: json['respondentDefenseAr']?.toString(),
      policeReportNumber: json['policeReportNumber']?.toString(),
      contractId: json['contractId']?.toString(),
      contractHashSha256: json['contractHashSha256']?.toString(),
      renterSignatureHash: json['renterSignatureHash']?.toString(),
      ownerSignatureHash: json['ownerSignatureHash']?.toString(),
      evidenceSealHash:
          (json['evidenceBundleHash'] ?? json['evidenceSealHash'])?.toString(),
      evidenceBundleHash:
          (json['evidenceBundleHash'] ?? json['evidenceSealHash'])?.toString(),
      createdAt: _adminShortDate((json['createdAt'] ?? '').toString()),
      resolvedAt: json['resolvedAt'] != null
          ? _adminShortDate(json['resolvedAt'].toString())
          : null,
    );
  }

  bool get isOpen =>
      status == 'OPEN' || status == 'PENDING' || status == 'UNDER_REVIEW';
}

class AdminPayoutModel {
  final String id;
  final String hostId;
  final String hostName;
  final String hostPhone;
  final double amountEgp;
  final String method;
  final String accountIdentifier;
  final String status;
  final String? adminNotes;
  final String? transactionRef;
  final String? receiptUrl;
  final String? processedByName;
  final String createdAt;
  final String? processedAt;

  const AdminPayoutModel({
    required this.id,
    required this.hostId,
    required this.hostName,
    required this.hostPhone,
    required this.amountEgp,
    required this.method,
    required this.accountIdentifier,
    required this.status,
    this.adminNotes,
    this.transactionRef,
    this.receiptUrl,
    this.processedByName,
    required this.createdAt,
    this.processedAt,
  });

  factory AdminPayoutModel.fromJson(Map<String, dynamic> json) {
    return AdminPayoutModel(
      id: (json['id'] ?? '').toString(),
      hostId: (json['hostId'] ?? '').toString(),
      hostName: (json['hostName'] ?? 'مستخدم').toString(),
      hostPhone: (json['hostPhone'] ?? '').toString(),
      amountEgp: _adminToDouble(json['amountEgp']),
      method: (json['method'] ?? 'INSTAPAY').toString().toUpperCase(),
      accountIdentifier: (json['accountIdentifier'] ?? '').toString(),
      status: (json['status'] ?? 'PENDING').toString().toUpperCase(),
      adminNotes: json['adminNotes']?.toString(),
      transactionRef: json['transactionRef']?.toString(),
      receiptUrl: json['receiptUrl']?.toString(),
      processedByName: json['processedByName']?.toString(),
      createdAt: _adminShortDate((json['createdAt'] ?? '').toString()),
      processedAt: json['processedAt'] != null
          ? _adminShortDate(json['processedAt'].toString())
          : null,
    );
  }

  bool get isPending => status == 'PENDING';
}

class AdminDepositRequestModel {
  final String id;
  final String userId;
  final String userName;
  final String userPhone;
  final String userEmail;
  final String userRole;
  final double amountEgp;
  final String method;
  final String senderIdentifier;
  final String? receiptUrl;
  final String status;
  final String? adminNotes;
  final String? transactionRef;
  final String? processedByName;
  final String createdAt;
  final String? processedAt;

  const AdminDepositRequestModel({
    required this.id,
    required this.userId,
    required this.userName,
    required this.userPhone,
    required this.userEmail,
    required this.userRole,
    required this.amountEgp,
    required this.method,
    required this.senderIdentifier,
    this.receiptUrl,
    required this.status,
    this.adminNotes,
    this.transactionRef,
    this.processedByName,
    required this.createdAt,
    this.processedAt,
  });

  factory AdminDepositRequestModel.fromJson(Map<String, dynamic> json) {
    return AdminDepositRequestModel(
      id: (json['id'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      userName: (json['userName'] ?? 'مستخدم').toString(),
      userPhone: (json['userPhone'] ?? '').toString(),
      userEmail: (json['userEmail'] ?? '').toString(),
      userRole: (json['userRole'] ?? 'GUEST').toString().toUpperCase(),
      amountEgp: _adminToDouble(json['amountEgp']),
      method: (json['method'] ?? 'INSTAPAY').toString().toUpperCase(),
      senderIdentifier: (json['senderIdentifier'] ?? '').toString(),
      receiptUrl: json['receiptUrl']?.toString(),
      status: (json['status'] ?? 'PENDING').toString().toUpperCase(),
      adminNotes: json['adminNotes']?.toString(),
      transactionRef: json['transactionRef']?.toString(),
      processedByName: json['processedByName']?.toString(),
      createdAt: _adminShortDate((json['createdAt'] ?? '').toString()),
      processedAt: json['processedAt'] != null
          ? _adminShortDate(json['processedAt'].toString())
          : null,
    );
  }

  bool get isPending => status == 'PENDING';
}

class AdminCouponModel {
  final String id;
  final String code;
  final String descriptionAr;
  final String discountType;
  final double discountValue;
  final int maxUses;
  final int usedCount;
  final bool isActive;
  final String validFrom;
  final String validUntil;

  const AdminCouponModel({
    required this.id,
    required this.code,
    required this.descriptionAr,
    required this.discountType,
    required this.discountValue,
    required this.maxUses,
    required this.usedCount,
    required this.isActive,
    required this.validFrom,
    required this.validUntil,
  });

  factory AdminCouponModel.fromJson(Map<String, dynamic> json) {
    return AdminCouponModel(
      id: (json['id'] ?? '').toString(),
      code: (json['code'] ?? '').toString(),
      descriptionAr: (json['descriptionAr'] ?? '').toString(),
      discountType: (json['discountType'] ?? 'PERCENTAGE').toString(),
      discountValue: _adminToDouble(json['discountValue']),
      maxUses: _adminToInt(json['maxUses']),
      usedCount: _adminToInt(json['usedCount']),
      isActive: json['isActive'] != false,
      validFrom: _adminShortDate((json['validFrom'] ?? '').toString()),
      validUntil: _adminShortDate((json['validUntil'] ?? '').toString()),
    );
  }
}

class AdminFlaggedInquiryModel {
  final String id;
  final String propertyId;
  final String propertyTitle;
  final bool propertyIsActive;
  final String propertyModerationStatus;
  final String senderId;
  final String senderName;
  final String senderRole;
  final bool senderIsActive;
  final String senderAccountStatus;
  final String receiverName;
  final String messageText;
  final String maskedContent;
  final String sanitizedText;
  final String source;
  final String reviewStatus;
  final String? adminAction;
  final String? adminNotes;
  final int redactedCount;
  final List<String> violations;
  final String flaggedReason;
  final String createdAt;

  const AdminFlaggedInquiryModel({
    required this.id,
    required this.propertyId,
    required this.propertyTitle,
    this.propertyIsActive = true,
    this.propertyModerationStatus = 'APPROVED',
    required this.senderId,
    required this.senderName,
    required this.senderRole,
    this.senderIsActive = true,
    required this.senderAccountStatus,
    required this.receiverName,
    required this.messageText,
    this.maskedContent = '',
    required this.sanitizedText,
    this.source = 'INQUIRY_CHAT',
    this.reviewStatus = 'OPEN',
    this.adminAction,
    this.adminNotes,
    required this.redactedCount,
    required this.violations,
    required this.flaggedReason,
    required this.createdAt,
  });

  factory AdminFlaggedInquiryModel.fromJson(Map<String, dynamic> json) {
    final vRaw = (json['violations'] as List?) ?? const [];
    final sanitized = (json['sanitizedText'] ?? json['maskedContent'] ?? '').toString();
    return AdminFlaggedInquiryModel(
      id: (json['id'] ?? '').toString(),
      propertyId: (json['propertyId'] ?? '').toString(),
      propertyTitle: (json['propertyTitle'] ?? json['propertyTitleAr'] ?? 'وحدة سكنية').toString(),
      propertyIsActive: json['propertyIsActive'] != false,
      propertyModerationStatus: (json['propertyModerationStatus'] ?? 'APPROVED').toString(),
      senderId: (json['senderId'] ?? '').toString(),
      senderName: (json['senderName'] ?? json['senderNameAr'] ?? '').toString(),
      senderRole: (json['senderRole'] ?? '').toString(),
      senderIsActive: json['senderIsActive'] != false,
      senderAccountStatus: (json['senderAccountStatus'] ?? 'ACTIVE').toString(),
      receiverName: (json['receiverName'] ?? '').toString(),
      messageText: (json['messageText'] ?? '').toString(),
      maskedContent: (json['maskedContent'] ?? sanitized).toString(),
      sanitizedText: sanitized,
      source: (json['source'] ?? 'INQUIRY_CHAT').toString(),
      reviewStatus: (json['reviewStatus'] ?? 'OPEN').toString(),
      adminAction: json['adminAction']?.toString(),
      adminNotes: json['adminNotes']?.toString(),
      redactedCount: _adminToInt(json['redactedCount']),
      violations: vRaw
          .map((e) => e?.toString() ?? '')
          .where((e) => e.isNotEmpty)
          .toList(),
      flaggedReason: (json['flaggedReason'] ?? '').toString(),
      createdAt: _adminShortDate((json['createdAt'] ?? '').toString()),
    );
  }
}

class AdminAuditLogModel {
  final String id;
  final String actorId;
  final String actorName;
  final String action;
  final String moduleName;
  final String targetId;
  final String details;
  final String createdAt;

  const AdminAuditLogModel({
    required this.id,
    required this.actorId,
    required this.actorName,
    required this.action,
    required this.moduleName,
    required this.targetId,
    required this.details,
    required this.createdAt,
  });

  factory AdminAuditLogModel.fromJson(Map<String, dynamic> json) {
    return AdminAuditLogModel(
      id: (json['id'] ?? '').toString(),
      actorId: (json['actorId'] ?? '').toString(),
      actorName: (json['actorName'] ?? 'النظام').toString(),
      action: (json['action'] ?? '').toString(),
      moduleName: (json['moduleName'] ?? '').toString(),
      targetId: (json['targetId'] ?? '').toString(),
      details: (json['metadataJson'] ?? json['details'] ?? '').toString(),
      createdAt: _adminShortDate((json['createdAt'] ?? '').toString()),
    );
  }
}

class AdminDossierPropertyModel {
  final String id;
  final String titleAr;
  final String governorateAr;
  final String safeZoneNameAr;
  final String unitType;
  final double pricePerNightEgp;
  final double securityDepositEgp;
  final String moderationStatus;
  final bool isApproved;
  final bool isActive;
  final String imageUrl;
  final List<String> images;
  final int bookingsCount;

  const AdminDossierPropertyModel({
    required this.id,
    required this.titleAr,
    required this.governorateAr,
    required this.safeZoneNameAr,
    this.unitType = 'APARTMENT',
    required this.pricePerNightEgp,
    this.securityDepositEgp = 0.0,
    required this.moderationStatus,
    required this.isApproved,
    required this.isActive,
    this.imageUrl = '',
    this.images = const [],
    this.bookingsCount = 0,
  });

  factory AdminDossierPropertyModel.fromJson(Map<String, dynamic> json) {
    final imgs = (json['images'] as List?)
            ?.map((e) => e?.toString().trim() ?? '')
            .where((e) => e.isNotEmpty)
            .toList() ??
        const <String>[];
    final img = (json['imageUrl'] ?? '').toString().trim();
    return AdminDossierPropertyModel(
      id: (json['id'] ?? '').toString(),
      titleAr: (json['titleAr'] ?? json['title'] ?? '').toString(),
      governorateAr: (json['governorateAr'] ?? json['governorate'] ?? '').toString(),
      safeZoneNameAr: (json['safeZoneNameAr'] ?? json['safeZoneName'] ?? '').toString(),
      unitType: (json['unitType'] ?? 'APARTMENT').toString(),
      pricePerNightEgp:
          _adminToDouble(json['pricePerNightEgp'] ?? json['nightlyPrice']),
      securityDepositEgp: _adminToDouble(
          json['securityDepositEgp'] ?? json['securityDeposit']),
      moderationStatus: (json['moderationStatus'] ?? 'PENDING').toString().toUpperCase(),
      isApproved: json['isApproved'] == true,
      isActive: json['isActive'] == true,
      imageUrl: img.isNotEmpty ? img : (imgs.isNotEmpty ? imgs.first : ''),
      images: imgs.isNotEmpty ? imgs : (img.isNotEmpty ? [img] : const []),
      bookingsCount: _adminToInt(json['bookingsCount']),
    );
  }
}

class AdminDossierDocumentModel {
  final String category;
  final String labelAr;
  final String url;
  final String? status;

  const AdminDossierDocumentModel({
    required this.category,
    required this.labelAr,
    required this.url,
    this.status,
  });

  factory AdminDossierDocumentModel.fromJson(Map<String, dynamic> json) {
    return AdminDossierDocumentModel(
      category: (json['category'] ?? '').toString(),
      labelAr: (json['labelAr'] ?? '').toString(),
      url: (json['url'] ?? '').toString(),
      status: json['status']?.toString(),
    );
  }
}

class AdminDossierBookingModel {
  final String id;
  final String propertyId;
  final String propertyTitleAr;
  final String guestId;
  final String guestName;
  final String hostId;
  final String hostName;
  final String status;
  final String rentEscrowStatus;
  final String depositHoldStatus;
  final String checkInDate;
  final String checkOutDate;
  final int nightsCount;
  final double totalAmountEgp;
  final String contractId;

  const AdminDossierBookingModel({
    required this.id,
    required this.propertyId,
    required this.propertyTitleAr,
    required this.guestId,
    required this.guestName,
    required this.hostId,
    required this.hostName,
    required this.status,
    required this.rentEscrowStatus,
    required this.depositHoldStatus,
    required this.checkInDate,
    required this.checkOutDate,
    required this.nightsCount,
    required this.totalAmountEgp,
    required this.contractId,
  });

  factory AdminDossierBookingModel.fromJson(Map<String, dynamic> json) {
    return AdminDossierBookingModel(
      id: (json['id'] ?? '').toString(),
      propertyId: (json['propertyId'] ?? '').toString(),
      propertyTitleAr: (json['propertyTitleAr'] ?? json['propertyTitle'] ?? '').toString(),
      guestId: (json['guestId'] ?? '').toString(),
      guestName: (json['guestName'] ?? '').toString(),
      hostId: (json['hostId'] ?? '').toString(),
      hostName: (json['hostName'] ?? '').toString(),
      status: (json['status'] ?? '').toString().toUpperCase(),
      rentEscrowStatus: (json['rentEscrowStatus'] ?? '').toString().toUpperCase(),
      depositHoldStatus: (json['depositHoldStatus'] ?? '').toString().toUpperCase(),
      checkInDate: _adminShortDate((json['checkInDate'] ?? '').toString()),
      checkOutDate: _adminShortDate((json['checkOutDate'] ?? '').toString()),
      nightsCount: _adminToInt(json['nightsCount']),
      totalAmountEgp: _adminToDouble(json['totalAmountEgp'] ?? json['totalPaidByGuest']),
      contractId: (json['contractId'] ?? '').toString(),
    );
  }
}

class AdminUserDossierModel {
  final AdminUserModel user;
  final int riskScore;
  final String riskLevel;
  final int flaggedChatCount;
  final int disputesCount;
  final int warningsCount;
  final bool isSuspended;
  final List<AdminFlaggedInquiryModel> flaggedInquiries;
  final List<AdminDisputeModel> disputes;
  final List<AdminAuditLogModel> adminActions;
  final List<AdminDossierPropertyModel> properties;
  final List<AdminDossierDocumentModel> documents;
  final List<AdminDossierBookingModel> bookingsAsGuest;
  final List<AdminDossierBookingModel> bookingsAsHost;
  final List<AdminPayoutModel> payoutRequests;
  final List<AdminLedgerEntryModel> ledgerEntries;
  final List<AdminDepositClaimModel> depositClaims;
  final int propertiesCount;
  final int bookingsAsGuestCount;
  final int bookingsAsHostCount;
  final int payoutRequestsCount;
  final int ledgerEntriesCount;
  final int notificationsCount;

  const AdminUserDossierModel({
    required this.user,
    required this.riskScore,
    required this.riskLevel,
    required this.flaggedChatCount,
    required this.disputesCount,
    required this.warningsCount,
    required this.isSuspended,
    required this.flaggedInquiries,
    required this.disputes,
    required this.adminActions,
    this.properties = const [],
    this.documents = const [],
    this.bookingsAsGuest = const [],
    this.bookingsAsHost = const [],
    this.payoutRequests = const [],
    this.ledgerEntries = const [],
    this.depositClaims = const [],
    required this.propertiesCount,
    required this.bookingsAsGuestCount,
    required this.bookingsAsHostCount,
    required this.payoutRequestsCount,
    required this.ledgerEntriesCount,
    required this.notificationsCount,
  });

  factory AdminUserDossierModel.fromJson(Map<String, dynamic> json) {
    final userMap = (json['user'] as Map<String, dynamic>?) ?? const {};
    final risk = (json['riskSummary'] as Map<String, dynamic>?) ?? const {};
    final flaggedRaw = (json['flaggedInquiries'] as List?) ?? const [];
    final disputesRaw = (json['disputes'] as List?) ?? const [];
    final actionsRaw = (json['adminActions'] as List?) ?? const [];
    final propertiesRaw = (json['properties'] as List?) ?? const [];
    final documentsRaw = (json['documents'] as List?) ?? const [];
    final guestBookingsRaw = (json['bookingsAsGuest'] as List?) ?? const [];
    final hostBookingsRaw = (json['bookingsAsHost'] as List?) ?? const [];
    final payoutsRaw = (json['payoutRequests'] as List?) ?? const [];
    final ledgerRaw = (json['ledgerEntries'] as List?) ?? const [];
    final claimsRaw = (json['depositClaims'] as List?) ?? const [];

    return AdminUserDossierModel(
      user: AdminUserModel.fromJson(userMap),
      riskScore: _adminToInt(risk['riskScore']),
      riskLevel: (risk['riskLevel'] ?? 'LOW').toString().toUpperCase(),
      flaggedChatCount: _adminToInt(risk['flaggedChatCount']),
      disputesCount: _adminToInt(risk['disputesCount']),
      warningsCount: _adminToInt(risk['warningsCount']),
      isSuspended: risk['isSuspended'] == true,
      flaggedInquiries: flaggedRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminFlaggedInquiryModel.fromJson)
          .toList(),
      disputes: disputesRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminDisputeModel.fromJson)
          .toList(),
      adminActions: actionsRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminAuditLogModel.fromJson)
          .toList(),
      properties: propertiesRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminDossierPropertyModel.fromJson)
          .toList(),
      documents: documentsRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminDossierDocumentModel.fromJson)
          .toList(),
      bookingsAsGuest: guestBookingsRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminDossierBookingModel.fromJson)
          .toList(),
      bookingsAsHost: hostBookingsRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminDossierBookingModel.fromJson)
          .toList(),
      payoutRequests: payoutsRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminPayoutModel.fromJson)
          .toList(),
      ledgerEntries: ledgerRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminLedgerEntryModel.fromJson)
          .toList(),
      depositClaims: claimsRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminDepositClaimModel.fromJson)
          .toList(),
      propertiesCount: propertiesRaw.length,
      bookingsAsGuestCount: guestBookingsRaw.length,
      bookingsAsHostCount: hostBookingsRaw.length,
      payoutRequestsCount: payoutsRaw.length,
      ledgerEntriesCount: ledgerRaw.length,
      notificationsCount: ((json['notifications'] as List?) ?? const []).length,
    );
  }
}

class AdminLookupPropertyItem {
  final String id;
  final String titleAr;
  final String governorateAr;
  final String safeZoneNameAr;
  final String hostName;
  final double pricePerNightEgp;
  final String moderationStatus;

  const AdminLookupPropertyItem({
    required this.id,
    required this.titleAr,
    required this.governorateAr,
    required this.safeZoneNameAr,
    required this.hostName,
    required this.pricePerNightEgp,
    required this.moderationStatus,
  });

  factory AdminLookupPropertyItem.fromJson(Map<String, dynamic> json) {
    return AdminLookupPropertyItem(
      id: (json['id'] ?? '').toString(),
      titleAr: (json['titleAr'] ?? json['title'] ?? 'وحدة سكنية').toString(),
      governorateAr: (json['governorateAr'] ?? json['governorate'] ?? '').toString(),
      safeZoneNameAr: (json['safeZoneNameAr'] ?? json['safeZoneName'] ?? '').toString(),
      hostName: (json['hostName'] ?? 'المالك').toString(),
      pricePerNightEgp: _adminToDouble(json['pricePerNightEgp'] ?? json['nightlyPrice']),
      moderationStatus: (json['moderationStatus'] ?? 'APPROVED').toString(),
    );
  }
}

class AdminLookupResultModel {
  final String query;
  final List<AdminUserModel> users;
  final List<AdminLookupPropertyItem> properties;
  final List<AdminDisputeModel> disputes;
  final int bookingsCount;
  final bool hashVerified;
  final String hashDocumentTypeAr;
  final String hashReferenceNumber;
  final String hashSummaryAr;
  final String hashBookingId;

  const AdminLookupResultModel({
    required this.query,
    required this.users,
    this.properties = const [],
    required this.disputes,
    required this.bookingsCount,
    required this.hashVerified,
    required this.hashDocumentTypeAr,
    required this.hashReferenceNumber,
    required this.hashSummaryAr,
    this.hashBookingId = '',
  });

  factory AdminLookupResultModel.fromJson(Map<String, dynamic> json) {
    final usersRaw = (json['users'] as List?) ?? const [];
    final propertiesRaw = (json['properties'] as List?) ?? const [];
    final disputesRaw = (json['disputes'] as List?) ?? const [];
    final bookingsRaw = (json['bookings'] as List?) ?? const [];
    final hv = (json['hashVerification'] as Map<String, dynamic>?) ?? const {};

    return AdminLookupResultModel(
      query: (json['query'] ?? '').toString(),
      users: usersRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminUserModel.fromJson)
          .toList(),
      properties: propertiesRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminLookupPropertyItem.fromJson)
          .toList(),
      disputes: disputesRaw
          .whereType<Map<String, dynamic>>()
          .map(AdminDisputeModel.fromJson)
          .toList(),
      bookingsCount: bookingsRaw.length,
      hashVerified: hv['verified'] == true,
      hashDocumentTypeAr: (hv['documentTypeLabelAr'] ?? '').toString(),
      hashReferenceNumber: (hv['referenceNumber'] ?? '').toString(),
      hashSummaryAr: (hv['summaryAr'] ?? '').toString(),
      hashBookingId: (hv['bookingId'] ?? '').toString(),
    );
  }
}

class AdminFinancialConfigModel {
  final String commissionType;
  final double commissionValue;
  final String securityDepositMode;
  final double defaultSecurityDepositValue;
  final double minSecurityDepositEgp;
  final double maxSecurityDepositEgp;
  final bool csrDiscountEnabled;
  final String csrCommissionDiscountType;
  final double csrCommissionDiscountValue;
  final double minPayoutAmountEgp;
  final double maxPayoutAmountEgp;
  final String defaultInstapayHandle;
  final String defaultVodafoneCashPhone;

  const AdminFinancialConfigModel({
    this.commissionType = 'PERCENTAGE',
    this.commissionValue = 8.0,
    this.securityDepositMode = 'HOST_DEFINED',
    this.defaultSecurityDepositValue = 500.0,
    this.minSecurityDepositEgp = 0.0,
    this.maxSecurityDepositEgp = 50000.0,
    this.csrDiscountEnabled = true,
    this.csrCommissionDiscountType = 'PERCENTAGE',
    this.csrCommissionDiscountValue = 35.0,
    this.minPayoutAmountEgp = 100.0,
    this.maxPayoutAmountEgp = 250000.0,
    this.defaultInstapayHandle = '',
    this.defaultVodafoneCashPhone = '',
  });

  factory AdminFinancialConfigModel.fromJson(Map<String, dynamic> json) {
    return AdminFinancialConfigModel(
      commissionType: (json['commissionType'] ?? 'PERCENTAGE').toString(),
      commissionValue: _adminToDouble(json['commissionValue']),
      securityDepositMode:
          (json['securityDepositMode'] ?? 'HOST_DEFINED').toString(),
      defaultSecurityDepositValue:
          _adminToDouble(json['defaultSecurityDepositValue']),
      minSecurityDepositEgp: _adminToDouble(json['minSecurityDepositEgp']),
      maxSecurityDepositEgp: _adminToDouble(json['maxSecurityDepositEgp']),
      csrDiscountEnabled: json['csrDiscountEnabled'] != false,
      csrCommissionDiscountType:
          (json['csrCommissionDiscountType'] ?? 'PERCENTAGE').toString(),
      csrCommissionDiscountValue:
          _adminToDouble(json['csrCommissionDiscountValue']),
      minPayoutAmountEgp: _adminToDouble(json['minPayoutAmountEgp']),
      maxPayoutAmountEgp: _adminToDouble(json['maxPayoutAmountEgp']),
      defaultInstapayHandle: (json['defaultInstapayHandle'] ?? '').toString(),
      defaultVodafoneCashPhone:
          (json['defaultVodafoneCashPhone'] ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        'commissionType': commissionType,
        'commissionValue': commissionValue,
        'securityDepositMode': securityDepositMode,
        'defaultSecurityDepositValue': defaultSecurityDepositValue,
        'minSecurityDepositEgp': minSecurityDepositEgp,
        'maxSecurityDepositEgp': maxSecurityDepositEgp,
        'csrDiscountEnabled': csrDiscountEnabled,
        'csrCommissionDiscountType': csrCommissionDiscountType,
        'csrCommissionDiscountValue': csrCommissionDiscountValue,
        'minPayoutAmountEgp': minPayoutAmountEgp,
        'maxPayoutAmountEgp': maxPayoutAmountEgp,
        if (defaultInstapayHandle.isNotEmpty)
          'defaultInstapayHandle': defaultInstapayHandle,
        if (defaultVodafoneCashPhone.isNotEmpty)
          'defaultVodafoneCashPhone': defaultVodafoneCashPhone,
      };
}

class AdminStaffModel {
  final String id;
  final String fullName;
  final String email;
  final String phoneNumber;
  final String role;
  final String adminRoleTier;
  final List<String> adminPermissions;
  final bool isActive;
  final String staffHashId;

  static const List<String> allPermissionKeys = [
    'manage_users',
    'manage_properties',
    'manage_disputes',
    'manage_finances',
    'manage_financial_config',
    'manage_staff',
    'manage_notifications',
    'view_audit_logs',
  ];

  static List<String> defaultPermissionsForTier(String tier) {
    switch (tier.toLowerCase()) {
      case 'super_admin':
        return List<String>.from(allPermissionKeys);
      case 'finance_admin':
        return const [
          'manage_finances',
          'manage_financial_config',
          'view_audit_logs',
        ];
      case 'trust_safety_admin':
        return const [
          'manage_users',
          'manage_properties',
          'manage_disputes',
          'view_audit_logs',
        ];
      case 'ops_moderator':
      default:
        return const [
          'manage_properties',
          'manage_notifications',
        ];
    }
  }

  const AdminStaffModel({
    required this.id,
    required this.fullName,
    required this.email,
    required this.phoneNumber,
    required this.role,
    required this.adminRoleTier,
    this.adminPermissions = const [],
    required this.isActive,
    this.staffHashId = '',
  });

  factory AdminStaffModel.fromJson(Map<String, dynamic> json) {
    final tier = (json['adminRoleTier'] ?? json['adminTier'] ?? 'ops_moderator')
        .toString()
        .toLowerCase();
    final rawPerms = json['adminPermissions'];
    final parsedPerms = rawPerms is List
        ? rawPerms.map((e) => e.toString()).toList()
        : defaultPermissionsForTier(tier);
    final rawId = (json['id'] ?? json['userId'] ?? '').toString();
    final rawHash = (json['staffHashId'] ??
            json['employeeHashId'] ??
            json['immutableStaffHash'] ??
            json['staffCode'] ??
            '')
        .toString()
        .trim();
    return AdminStaffModel(
      id: rawId,
      fullName: (json['fullName'] ?? json['fullNameAr'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      phoneNumber: (json['phoneNumber'] ?? json['phone'] ?? '').toString(),
      role: (json['role'] ?? 'SUPER_ADMIN').toString(),
      adminRoleTier: tier,
      adminPermissions: parsedPerms,
      isActive: json['isActive'] != false,
      staffHashId: rawHash.isNotEmpty
          ? rawHash
          : (rawId.length >= 8
              ? 'STF-${rawId.substring(0, 8).toUpperCase()}'
              : rawId),
    );
  }
}

class AdminDepositClaimModel {
  final String id;
  final String bookingId;
  final String propertyTitle;
  final String hostName;
  final String guestName;
  final double claimedAmountEgp;
  final double resolvedAmountEgp;
  final double securityDepositEgp;
  final String description;
  final String status;
  final List<String> evidencePhotos;

  const AdminDepositClaimModel({
    required this.id,
    required this.bookingId,
    required this.propertyTitle,
    required this.hostName,
    required this.guestName,
    required this.claimedAmountEgp,
    required this.resolvedAmountEgp,
    required this.securityDepositEgp,
    required this.description,
    required this.status,
    this.evidencePhotos = const [],
  });

  factory AdminDepositClaimModel.fromJson(Map<String, dynamic> json) {
    final photos = (json['evidencePhotos'] as List?)
            ?.map((e) => e?.toString().trim() ?? '')
            .where((e) => e.isNotEmpty)
            .toList() ??
        const <String>[];
    return AdminDepositClaimModel(
      id: (json['id'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      propertyTitle:
          (json['propertyTitle'] ?? json['propertyTitleAr'] ?? '').toString(),
      hostName: (json['hostName'] ?? '').toString(),
      guestName: (json['guestName'] ?? '').toString(),
      claimedAmountEgp:
          _adminToDouble(json['claimedAmountEgp'] ?? json['claimedAmount']),
      resolvedAmountEgp: _adminToDouble(
          json['resolvedAmountEgp'] ?? json['approvedHostAmountEgp']),
      securityDepositEgp: _adminToDouble(json['securityDepositEgp']),
      description: (json['description'] ?? json['reasonAr'] ?? '').toString(),
      status: (json['status'] ?? 'PENDING_REVIEW').toString().toUpperCase(),
      evidencePhotos: photos,
    );
  }
}

class AdminLedgerEntryModel {
  final String id;
  final String bookingId;
  final String bookingStatus;
  final String rentEscrowStatus;
  final String depositStatus;
  final double netRentEgp;
  final double securityDepositEgp;
  final double platformFeeEgp;
  final String userName;
  final String type;
  final String direction;
  final double amountEgp;
  final double balanceAfterEgp;
  final String descriptionAr;
  final String propertyTitle;
  final String createdAt;

  const AdminLedgerEntryModel({
    required this.id,
    required this.bookingId,
    this.bookingStatus = '',
    this.rentEscrowStatus = '',
    this.depositStatus = '',
    this.netRentEgp = 0,
    this.securityDepositEgp = 0,
    this.platformFeeEgp = 0,
    required this.userName,
    required this.type,
    required this.direction,
    required this.amountEgp,
    required this.balanceAfterEgp,
    required this.descriptionAr,
    required this.propertyTitle,
    required this.createdAt,
  });

  factory AdminLedgerEntryModel.fromJson(Map<String, dynamic> json) {
    final rentEscrowStatus =
        (json['rentEscrowStatus'] ?? '').toString().toUpperCase();
    final depositStatus = (json['depositStatus'] ??
            json['depositHoldStatus'] ??
            '')
        .toString()
        .toUpperCase();
    final netRent = _adminToDouble(json['netRentEgp'] ?? json['netHostRentEgp']);
    final deposit = _adminToDouble(json['securityDepositEgp']);
    final fee = _adminToDouble(
      json['platformFeeEgp'] ?? json['platformCommissionEgp'],
    );
    final rawDesc = (json['descriptionAr'] ?? json['description'] ?? '').toString();
    final propertyTitle = (json['propertyTitle'] ?? '').toString();
    final guestName = (json['guestName'] ?? '').toString();
    final hostName = (json['hostName'] ?? '').toString();
    final userName = (json['userName'] ??
            (guestName.isNotEmpty || hostName.isNotEmpty
                ? '${guestName.isNotEmpty ? guestName : 'ضيف'} ← ${hostName.isNotEmpty ? hostName : 'مضيف'}'
                : ''))
        .toString();

    final summaryDesc = rawDesc.isNotEmpty
        ? rawDesc
        : (propertyTitle.isNotEmpty
            ? 'ملخص ضمان: $propertyTitle'
            : 'ملخص ضمان الحجز #${(json['bookingId'] ?? json['id'] ?? '').toString()}');

    return AdminLedgerEntryModel(
      id: (json['id'] ?? json['bookingId'] ?? '').toString(),
      bookingId: (json['bookingId'] ?? '').toString(),
      bookingStatus: (json['bookingStatus'] ?? json['status'] ?? '').toString(),
      rentEscrowStatus: rentEscrowStatus,
      depositStatus: depositStatus,
      netRentEgp: netRent,
      securityDepositEgp: deposit,
      platformFeeEgp: fee,
      userName: userName,
      type: (json['type'] ?? json['entryType'] ?? 'ESCROW_SUMMARY').toString(),
      direction: (json['direction'] ??
              (rentEscrowStatus == 'RELEASED_TO_HOST' ? 'CREDIT' : 'HOLD'))
          .toString()
          .toUpperCase(),
      amountEgp: _adminToDouble(
        json['amountEgp'] ?? json['amount'] ?? json['grossTotalEgp'],
      ),
      balanceAfterEgp:
          _adminToDouble(json['balanceAfterEgp'] ?? json['balanceAfter']),
      descriptionAr: summaryDesc,
      propertyTitle: propertyTitle,
      createdAt: _adminShortDate(
        (json['createdAt'] ?? json['checkOutDate'] ?? '').toString(),
      ),
    );
  }
}

class AdminInquiryThreadMessageModel {
  final String id;
  final String senderName;
  final String senderRole;
  final String messageText;
  final bool wasBlocked;
  final String createdAt;

  const AdminInquiryThreadMessageModel({
    required this.id,
    required this.senderName,
    required this.senderRole,
    required this.messageText,
    required this.wasBlocked,
    required this.createdAt,
  });

  factory AdminInquiryThreadMessageModel.fromJson(Map<String, dynamic> json) {
    return AdminInquiryThreadMessageModel(
      id: (json['id'] ?? '').toString(),
      senderName: (json['senderName'] ?? '').toString(),
      senderRole: (json['senderRole'] ?? '').toString(),
      messageText: (json['messageText'] ?? json['sanitizedText'] ?? '').toString(),
      wasBlocked: json['isFlagged'] == true ||
          json['wasBlocked'] == true ||
          json['wasFlagged'] == true,
      createdAt: _adminShortDate((json['createdAt'] ?? '').toString()),
    );
  }
}

int _adminToInt(dynamic raw) {
  if (raw is int) return raw;
  if (raw is num) return raw.toInt();
  return int.tryParse(raw?.toString() ?? '') ?? 0;
}

double _adminToDouble(dynamic raw) {
  if (raw is num) return raw.toDouble();
  return double.tryParse(raw?.toString() ?? '') ?? 0.0;
}

String _adminShortDate(String raw) {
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

class ContractClauseModel {
  final String clauseNumber;
  final String titleAr;
  final String bodyAr;
  final bool isMandatory;

  const ContractClauseModel({
    required this.clauseNumber,
    required this.titleAr,
    required this.bodyAr,
    this.isMandatory = true,
  });

  factory ContractClauseModel.fromJson(Map<String, dynamic> json) {
    return ContractClauseModel(
      clauseNumber: (json['clauseNumber'] ?? '').toString(),
      titleAr: (json['titleAr'] ?? '').toString(),
      bodyAr: (json['bodyAr'] ?? '').toString(),
      isMandatory: json['isMandatory'] != false,
    );
  }

  Map<String, dynamic> toJson() => {
        'clauseNumber': clauseNumber,
        'titleAr': titleAr,
        'bodyAr': bodyAr,
        'isMandatory': isMandatory,
      };
}

class ContractVersionModel {
  final String id;
  final int versionNumber;
  final String title;
  final String lawReferenceAr;
  final String preambleAr;
  final List<ContractClauseModel> content;
  final String effectiveFrom;
  final String? effectiveTo;
  final String status;
  final int bookingsCount;

  const ContractVersionModel({
    required this.id,
    required this.versionNumber,
    required this.title,
    required this.lawReferenceAr,
    required this.preambleAr,
    required this.content,
    required this.effectiveFrom,
    this.effectiveTo,
    required this.status,
    this.bookingsCount = 0,
  });

  factory ContractVersionModel.fromJson(Map<String, dynamic> json) {
    final rawClauses = (json['content'] as List?) ?? const [];
    return ContractVersionModel(
      id: (json['id'] ?? '').toString(),
      versionNumber: _adminToInt(json['versionNumber']),
      title: (json['title'] ?? '').toString(),
      lawReferenceAr: (json['lawReferenceAr'] ?? '').toString(),
      preambleAr: (json['preambleAr'] ?? '').toString(),
      content: rawClauses
          .whereType<Map<String, dynamic>>()
          .map(ContractClauseModel.fromJson)
          .toList(),
      effectiveFrom: (json['effectiveFrom'] ?? '').toString(),
      effectiveTo: json['effectiveTo']?.toString(),
      status: (json['status'] ?? 'DRAFT').toString().toUpperCase(),
      bookingsCount: _adminToInt(json['bookingsCount']),
    );
  }
}

// --- Merged from admin_repository.dart ---
// مستودع الاتصال بالـ API لميزة لوحة الإدارة والحوكمة (RBAC) (AdminRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.

/// مستودع الإدارة والرقابة: يتواصل مع كافة مسارات `/admin/*` المحمية بدور `SUPER_ADMIN`.
/// Full Admin Repository: KPIs, Users Governance & Dossier, Properties Moderation, Disputes Arbitration, Payouts, Coupons, Flagged Chats, Audit Logs, Global Lookup & Broadcasts.
class AdminRepository {
  final DioClient _dioClient;

  AdminRepository(this._dioClient);

  /// جلب مؤشرات الأداء العامة والمالية للمنصة (`GET /admin/kpis`).
  Future<AdminStatsModel> getStats() async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.adminKpis,
    );
    return AdminStatsModel.fromJson(response.data ?? const {});
  }

  /// جلب قائمة جميع الوحدات السكنية لمراجعتها (`GET /admin/properties`).
  Future<List<AdminPropertyModel>> getAllProperties() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminProperties,
    );
    return DioClient.extractList(response.data)
        .map(AdminPropertyModel.fromJson)
        .toList();
  }

  /// تنفيذ قرار الإشراف الإداري على الوحدة (`PATCH /admin/properties/:id/moderate`).
  Future<void> moderateProperty({
    required String propertyId,
    required bool approve,
    String? notes,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      ApiConstants.moderateProperty(propertyId),
      data: {
        'action': approve ? 'approve' : 'reject',
        'isApproved': approve,
        'isActive': approve,
        'moderationStatus': approve ? 'APPROVED' : 'REJECTED',
        if (notes != null && notes.trim().isNotEmpty)
          'moderationNotes': notes.trim(),
      },
    );
  }

  /// جلب كافة المستخدمين (`GET /admin/users`).
  Future<List<AdminUserModel>> getUsers() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminUsers,
    );
    return DioClient.extractList(response.data)
        .map(AdminUserModel.fromJson)
        .toList();
  }

  /// جلب الملف الرقابي الكامل لمستخدم (`GET /admin/users/:id/dossier`).
  Future<AdminUserDossierModel> getUserDossier(String userId) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.adminUserDossier(userId),
    );
    return AdminUserDossierModel.fromJson(response.data ?? const {});
  }

  /// تحديث حالة الحساب أو KYC لمستخدم (`PATCH /admin/users/:id/status`).
  Future<void> moderateUserStatus({
    required String userId,
    bool? isActive,
    String? accountStatus,
    String? kycStatus,
    bool? isKycVerified,
    String? kycRejectionReason,
    String? suspensionReason,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      ApiConstants.adminUserStatus(userId),
      data: {
        'isActive': ?isActive,
        'accountStatus': ?accountStatus,
        'kycStatus': ?kycStatus,
        'isKycVerified': ?isKycVerified,
        if (kycRejectionReason != null && kycRejectionReason.trim().isNotEmpty)
          'kycRejectionReason': kycRejectionReason.trim(),
        if (suspensionReason != null && suspensionReason.trim().isNotEmpty)
          'suspensionReason': suspensionReason.trim(),
      },
    );
  }

  /// جلب قائمة النزاعات المفتوحة والسابقة (`GET /admin/disputes`).
  Future<List<AdminDisputeModel>> getDisputes() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminDisputes,
    );
    return DioClient.extractList(response.data)
        .map(AdminDisputeModel.fromJson)
        .toList();
  }

  /// جلب تفاصيل نزاع محدد (`GET /admin/disputes/:id`).
  Future<AdminDisputeModel> getDisputeById(String id) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.adminDisputeById(id),
    );
    return AdminDisputeModel.fromJson(response.data ?? const {});
  }

  /// إصدار حكم التحكيم في نزاع (`PATCH /admin/disputes/:id/resolve`).
  Future<void> resolveDispute({
    required String disputeId,
    required String resolutionAction,
    double? hostAwardAmountEgp,
    double? guestRefundAmountEgp,
    String? adminNotes,
  }) async {
    final normalized =
        resolutionAction.trim().toUpperCase().replaceAll(RegExp(r'[\s-]+'), '_');
    final String resolutionType;
    final String canonicalAction;
    if (normalized == 'PAY_HOST_DAMAGES' ||
        normalized == 'RELEASE_TO_HOST' ||
        normalized == 'APPROVED_HOST_AWARD') {
      resolutionType = 'RELEASE_TO_HOST';
      canonicalAction = 'pay_host_damages';
    } else if (normalized == 'SPLIT_MEDIATION' ||
        normalized == 'SPLIT_50_50' ||
        normalized == 'PARTIAL_SETTLEMENT') {
      resolutionType = 'SPLIT_50_50';
      canonicalAction = 'split_mediation';
    } else {
      resolutionType = 'FULL_REFUND_TO_GUEST';
      canonicalAction = 'refund_to_guest';
    }

    await _dioClient.dio.patch<dynamic>(
      ApiConstants.adminResolveDispute(disputeId),
      data: {
        'resolutionAction': canonicalAction,
        'resolutionType': resolutionType,
        'hostAwardAmountEgp': ?hostAwardAmountEgp,
        'guestRefundAmountEgp': ?guestRefundAmountEgp,
        if (adminNotes != null && adminNotes.trim().isNotEmpty)
          'adminNotes': adminNotes.trim(),
      },
    );
  }

  /// جلب طلبات إيداع وشحن المحافظ (`GET /admin/deposits`).
  Future<List<AdminDepositRequestModel>> getDeposits() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminDeposits,
    );
    return DioClient.extractList(response.data)
        .map(AdminDepositRequestModel.fromJson)
        .toList();
  }

  /// اعتماد أو رفض طلب إيداع رصيد (`PATCH /admin/deposits/:id/approve|reject`).
  Future<void> decideDeposit({
    required String depositId,
    required bool approve,
    String? transactionRef,
    String? adminNotes,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      approve
          ? ApiConstants.adminApproveDeposit(depositId)
          : ApiConstants.adminRejectDeposit(depositId),
      data: {
        'decision': approve ? 'APPROVE' : 'REJECT',
        if (transactionRef != null && transactionRef.trim().isNotEmpty)
          'transactionRef': transactionRef.trim(),
        if (adminNotes != null && adminNotes.trim().isNotEmpty)
          'adminNotes': adminNotes.trim(),
      },
    );
  }

  /// جلب طلبات السحب المالي للمضيفين (`GET /admin/payouts`).
  Future<List<AdminPayoutModel>> getPayouts() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminPayouts,
    );
    final raw = response.data;
    final List<Map<String, dynamic>> rows;
    if (raw is Map<String, dynamic> && raw['payoutRequests'] is List) {
      rows = (raw['payoutRequests'] as List)
          .whereType<Map<String, dynamic>>()
          .toList();
    } else {
      rows = DioClient.extractList(raw);
    }
    return rows.map(AdminPayoutModel.fromJson).toList();
  }

  /// اعتماد أو رفض طلب سحب أرباح (`PATCH /admin/payouts/:id/approve|reject`).
  Future<void> decidePayout({
    required String payoutId,
    required bool approve,
    String? transactionRef,
    String? adminNotes,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      approve
          ? ApiConstants.adminApprovePayout(payoutId)
          : ApiConstants.adminRejectPayout(payoutId),
      data: {
        'decision': approve ? 'APPROVE' : 'REJECT',
        if (transactionRef != null && transactionRef.trim().isNotEmpty)
          'transactionRef': transactionRef.trim(),
        if (adminNotes != null && adminNotes.trim().isNotEmpty)
          'adminNotes': adminNotes.trim(),
      },
    );
  }

  /// جلب أكواد الخصم الترويجية (`GET /admin/coupons`).
  Future<List<AdminCouponModel>> getCoupons() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminCoupons,
    );
    return DioClient.extractList(response.data)
        .map(AdminCouponModel.fromJson)
        .toList();
  }

  /// إنشاء كود خصم ترويجي (`POST /admin/coupons`).
  Future<void> createCoupon({
    required String code,
    required String descriptionAr,
    required String discountType,
    required double discountValue,
    int maxUses = 500,
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.adminCoupons,
      data: {
        'code': code.trim().toUpperCase(),
        'descriptionAr': descriptionAr.trim(),
        'discountType': discountType,
        'discountValue': discountValue,
        'maxUses': maxUses,
        'isActive': true,
      },
    );
  }

  /// تفعيل/تعطيل كود خصم (`PATCH /admin/coupons/:id`).
  Future<void> toggleCouponStatus({
    required String couponId,
    required bool isActive,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      ApiConstants.adminCouponById(couponId),
      data: {'isActive': isActive},
    );
  }

  /// حذف كود خصم (`DELETE /admin/coupons/:id`).
  Future<void> deleteCoupon(String couponId) async {
    await _dioClient.dio.delete<dynamic>(
      ApiConstants.adminCouponById(couponId),
    );
  }

  /// جلب الرسائل المحجوبة بجدار الحماية (`GET /admin/inquiries/flagged`).
  Future<List<AdminFlaggedInquiryModel>> getFlaggedInquiries() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminFlaggedInquiries,
    );
    return DioClient.extractList(response.data)
        .map(AdminFlaggedInquiryModel.fromJson)
        .toList();
  }

  /// جلب سجلات التدقيق الرقابي (`GET /admin/audit-logs`).
  Future<List<AdminAuditLogModel>> getAuditLogs() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminAuditLogs,
    );
    return DioClient.extractList(response.data)
        .map(AdminAuditLogModel.fromJson)
        .toList();
  }

  /// البحث الشامل بالرقم المرجعي أو SHA-256 (`GET /admin/lookup?q=...`).
  Future<AdminLookupResultModel> lookup(String query) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.adminLookup,
      queryParameters: {'q': query.trim()},
    );
    return AdminLookupResultModel.fromJson(response.data ?? const {});
  }

  /// بث إشعار جماعي لجميع المستخدمين أو فئة/مجموعة محددة (`POST /admin/notifications/broadcast`).
  Future<int> broadcastNotification({
    required String targetAudience,
    required String titleAr,
    required String bodyAr,
    List<String>? targetUserIds,
    String? governorate,
    String? actionUrl,
    String? type,
    bool isPinned = true,
  }) async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.adminBroadcastNotification,
      data: {
        'targetAudience': targetAudience,
        if (targetUserIds != null && targetUserIds.isNotEmpty)
          'targetUserIds': targetUserIds,
        'titleAr': titleAr.trim(),
        'bodyAr': bodyAr.trim(),
        if (actionUrl != null && actionUrl.trim().isNotEmpty)
          'actionUrl': actionUrl.trim(),
        if (type != null && type.trim().isNotEmpty) 'type': type.trim(),
        'isPinned': isPinned,
      },
    );
    final map = DioClient.extractMap(response.data);
    final rawCount = map['deliveredCount'] ?? map['recipientsCount'] ?? 0;
    return rawCount is num ? rawCount.toInt() : int.tryParse('$rawCount') ?? 0;
  }

  /// إرسال إشعار مباشر ومخصص لمستخدم محدد (`POST /admin/notifications/direct`).
  Future<void> sendDirectNotification({
    required String targetUserId,
    required String titleAr,
    required String bodyAr,
    String? actionUrl,
    String? type,
    bool isPinned = true,
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.adminDirectNotification,
      data: {
        'targetUserId': targetUserId,
        'titleAr': titleAr.trim(),
        'bodyAr': bodyAr.trim(),
        if (actionUrl != null && actionUrl.trim().isNotEmpty)
          'actionUrl': actionUrl.trim(),
        if (type != null && type.trim().isNotEmpty) 'type': type.trim(),
        'isPinned': isPinned,
      },
    );
  }

  /// جلب إعدادات المحرك المالي للمنصة (`GET /admin/financial-config`).
  Future<AdminFinancialConfigModel> getFinancialConfig() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminFinancialConfig,
    );
    return AdminFinancialConfigModel.fromJson(
      DioClient.extractMap(response.data),
    );
  }

  /// تحديث إعدادات المحرك المالي (`PUT /admin/financial-config`).
  Future<AdminFinancialConfigModel> updateFinancialConfig(
    AdminFinancialConfigModel config,
  ) async {
    final response = await _dioClient.dio.put<dynamic>(
      ApiConstants.adminFinancialConfig,
      data: config.toJson(),
    );
    return AdminFinancialConfigModel.fromJson(
      DioClient.extractMap(response.data),
    );
  }

  /// جلب قائمة فريق الإدارة والمشرفين (`GET /admin/staff`).
  Future<List<AdminStaffModel>> getStaff() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminStaff,
    );
    return DioClient.extractList(response.data)
        .map(AdminStaffModel.fromJson)
        .toList();
  }

  /// إنشاء أو ترقية حساب مشرف إداري جديد (`POST /admin/staff`).
  Future<void> createStaff({
    required String fullName,
    required String email,
    required String phoneNumber,
    required String adminRoleTier,
    List<String>? adminPermissions,
    String? password,
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.adminStaff,
      data: {
        'fullName': fullName.trim(),
        'email': email.trim(),
        'phoneNumber': phoneNumber.trim(),
        'adminRoleTier': adminRoleTier,
        'adminPermissions': ?adminPermissions,
        if (password != null && password.trim().isNotEmpty)
          'password': password.trim(),
      },
    );
  }

  /// ترقية مستخدم مسجّل حالياً إلى عضو في فريق الإدارة (`POST /admin/staff` بـ `userId`).
  Future<void> promoteExistingUserToStaff({
    required String userId,
    required String adminRoleTier,
    List<String>? adminPermissions,
    String? reason,
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.adminStaff,
      data: {
        'userId': userId.trim(),
        'adminRoleTier': adminRoleTier,
        'adminPermissions': ?adminPermissions,
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
  }

  /// تحديث رتبة وصلاحيات وحالة عضو الفريق الإداري (`PATCH /admin/staff/:id/role`).
  Future<void> updateStaffGovernance({
    required String userId,
    String? role,
    String? adminRoleTier,
    bool clearAdminRoleTier = false,
    List<String>? adminPermissions,
    bool? isActive,
    String? reason,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      ApiConstants.adminStaffRole(userId),
      data: {
        'role': ?role,
        if (clearAdminRoleTier)
          'adminRoleTier': null
        else
          'adminRoleTier': ?adminRoleTier,
        'adminPermissions': ?adminPermissions,
        'isActive': ?isActive,
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
  }

  /// جلب مطالبات التأمين المفتوحة والمكتملة (`GET /admin/deposits/claims`).
  Future<List<AdminDepositClaimModel>> getDepositClaims() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminDepositClaims,
    );
    return DioClient.extractList(response.data)
        .map(AdminDepositClaimModel.fromJson)
        .toList();
  }

  /// الفصل في مطالبة تلفيات على مبلغ التأمين (`PATCH /admin/deposits/claims/:id/resolve`).
  Future<void> resolveDepositClaim({
    required String claimId,
    required String decision,
    double? awardedAmountEgp,
    String? adminNotes,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      ApiConstants.adminResolveDepositClaim(claimId),
      data: {
        'decision': decision,
        'resolvedAmountEgp': ?awardedAmountEgp,
        'approvedHostAmountEgp': ?awardedAmountEgp,
        if (adminNotes != null && adminNotes.trim().isNotEmpty)
          'adminNotes': adminNotes.trim(),
      },
    );
  }

  /// جلب دفتر القيود المالية لحساب الضمان والعمولات (`GET /admin/finances/ledger`).
  Future<List<AdminLedgerEntryModel>> getFinancialLedger() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminFinancesLedger,
    );
    final raw = response.data;
    final List<Map<String, dynamic>> rows;
    if (raw is Map<String, dynamic> &&
        raw['escrowSummaries'] is List &&
        (raw['escrowSummaries'] as List).isNotEmpty) {
      rows = (raw['escrowSummaries'] as List)
          .whereType<Map<String, dynamic>>()
          .toList();
    } else if (raw is Map<String, dynamic> && raw['ledgerEntries'] is List) {
      rows = (raw['ledgerEntries'] as List)
          .whereType<Map<String, dynamic>>()
          .toList();
    } else {
      rows = DioClient.extractList(raw);
    }
    return rows.map(AdminLedgerEntryModel.fromJson).toList();
  }

  /// جلب محادثة الاستفسار الكاملة بين طالب ووحدة (`GET /admin/inquiries/thread`).
  Future<List<AdminInquiryThreadMessageModel>> getInquiryThread({
    required String propertyId,
    required String senderId,
    String? receiverId,
  }) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminInquiryThread,
      queryParameters: {
        'propertyId': propertyId,
        'senderId': senderId,
        if (receiverId != null && receiverId.trim().isNotEmpty)
          'receiverId': receiverId.trim(),
      },
    );
    final raw = response.data;
    final List<Map<String, dynamic>> rows;
    if (raw is Map<String, dynamic> && raw['messages'] is List) {
      rows = (raw['messages'] as List)
          .whereType<Map<String, dynamic>>()
          .toList();
    } else {
      rows = DioClient.extractList(raw);
    }
    return rows.map(AdminInquiryThreadMessageModel.fromJson).toList();
  }

  /// اتخاذ إجراء إداري على تنبيه محادثة/تعليق محجوب (`PATCH /admin/inquiries/flagged/:id/action`).
  Future<void> takeFlaggedInquiryAction({
    required String inquiryId,
    required String action,
    String? notes,
  }) async {
    await _dioClient.dio.patch<dynamic>(
      ApiConstants.adminFlaggedInquiryAction(inquiryId),
      data: {
        'action': action,
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
      },
    );
  }

  /// حذف/تعطيل حساب مستخدم نهائياً مع حماية السوبر أدمن (`DELETE /admin/users/:id`).
  Future<void> deleteUser(String userId) async {
    await _dioClient.dio.delete<dynamic>(
      ApiConstants.adminDeleteUser(userId),
    );
  }

  /// تحرير جميع أموال الضمان المستحقة تلقائياً للمضيفين (`POST /payments/escrow/release-eligible`).
  Future<void> releaseEligibleEscrows() async {
    await _dioClient.dio.post<dynamic>(ApiConstants.escrowReleaseEligible);
  }

  /// تحرير ضمان حجز فردي يدوياً من قبل الإدارة (`POST /payments/escrow/release/:bookingId`).
  Future<void> releaseSingleBookingEscrow(String bookingId) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.escrowReleaseBooking(bookingId),
    );
  }

  /// تحرير الأقفال المؤقتة المنتهية الصلاحية (30 دقيقة) على تواريخ العقارات (`POST /bookings/maintenance/release-expired-locks`).
  Future<int> releaseExpiredSoftLocks() async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.releaseExpiredLocks,
    );
    final map = DioClient.extractMap(response.data);
    final raw = map['releasedCount'];
    if (raw is int) return raw;
    if (raw is num) return raw.toInt();
    return int.tryParse(raw?.toString() ?? '') ?? 0;
  }

  Future<List<ContractVersionModel>> getContractVersions() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.adminContractVersions,
    );
    return DioClient.extractList(response.data)
        .map(ContractVersionModel.fromJson)
        .toList();
  }

  Future<ContractVersionModel> createContractVersion({
    required String title,
    String? lawReferenceAr,
    String? preambleAr,
    required List<ContractClauseModel> content,
    required String effectiveFrom,
    String? effectiveTo,
    bool publishImmediately = false,
  }) async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.adminContractVersions,
      data: {
        'title': title.trim(),
        if (lawReferenceAr != null && lawReferenceAr.trim().isNotEmpty)
          'lawReferenceAr': lawReferenceAr.trim(),
        if (preambleAr != null && preambleAr.trim().isNotEmpty)
          'preambleAr': preambleAr.trim(),
        'content': content.map((c) => c.toJson()).toList(),
        'effectiveFrom': effectiveFrom,
        if (effectiveTo != null && effectiveTo.trim().isNotEmpty)
          'effectiveTo': effectiveTo,
        'publishImmediately': publishImmediately,
      },
    );
    return ContractVersionModel.fromJson(DioClient.extractMap(response.data));
  }

  Future<ContractVersionModel> updateContractVersion({
    required String id,
    String? title,
    String? lawReferenceAr,
    String? preambleAr,
    List<ContractClauseModel>? content,
    String? effectiveFrom,
    String? effectiveTo,
  }) async {
    final response = await _dioClient.dio.patch<dynamic>(
      ApiConstants.adminContractVersionById(id),
      data: {
        if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
        if (lawReferenceAr != null && lawReferenceAr.trim().isNotEmpty)
          'lawReferenceAr': lawReferenceAr.trim(),
        if (preambleAr != null && preambleAr.trim().isNotEmpty)
          'preambleAr': preambleAr.trim(),
        if (content != null && content.isNotEmpty)
          'content': content.map((c) => c.toJson()).toList(),
        if (effectiveFrom != null && effectiveFrom.trim().isNotEmpty)
          'effectiveFrom': effectiveFrom.trim(),
        if (effectiveTo != null)
          'effectiveTo': effectiveTo.trim().isEmpty ? null : effectiveTo.trim(),
      },
    );
    return ContractVersionModel.fromJson(DioClient.extractMap(response.data));
  }

  Future<ContractVersionModel> publishContractVersion(String id) async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.adminContractVersionPublish(id),
    );
    return ContractVersionModel.fromJson(DioClient.extractMap(response.data));
  }

  Future<ContractVersionModel> archiveContractVersion(String id) async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.adminContractVersionArchive(id),
    );
    return ContractVersionModel.fromJson(DioClient.extractMap(response.data));
  }
}
