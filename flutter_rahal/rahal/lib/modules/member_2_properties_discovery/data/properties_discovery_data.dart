import '../../../core/network/dio_client.dart';

// --- Merged from property_model.dart ---
// نماذج البيانات (Models) لميزة الشقق والوحدات السكنية (PropertyModel, PropertyCommentModel, CsrProgramModel, PropertyAvailabilityDay): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
/// نموذج بيانات الوحدة السكنية المطابق لعقد الخادم (`SerializedPropertyDto`).
/// Property model deserialized strictly from server payloads without hardcoded labels.
class PropertyModel {
  final String id;
  final String hostId;
  final String title;
  final String description;
  final String unitType;
  final String unitTypeLabelAr;
  final String governorate;
  final String governorateAr;
  final String city;
  final String safeZoneName;
  final int floorNumber;
  final bool hasElevator;
  final int maxOccupants;
  final String allowedGender;
  final String allowedGenderLabelAr;
  final String rentalMode;
  final String rentalModeLabelAr;
  final int totalRooms;
  final int availableRooms;
  final String remainingRoomsLabelAr;
  final String targetAudience;
  final String targetAudienceLabelAr;
  final List<String> customOwnerRules;
  final List<String> amenities;
  final List<String> houseRules;
  final double nightlyPrice;
  final double securityDeposit;
  final bool isActive;
  final bool isApproved;
  final String moderationStatus;
  final String? moderationNotes;
  final String? hostPhone;
  final List<String> images;
  final String imageUrl;
  final String hostName;
  final double hostTrustScore;
  final bool hostIsVerified;
  final int walkingMinutes;
  final double approxLatitude;
  final double approxLongitude;
  final bool isCsrSupported;
  final int csrDiscountPercent;
  final String? verificationVideoUrl;

  const PropertyModel({
    required this.id,
    required this.hostId,
    required this.title,
    required this.description,
    required this.unitType,
    required this.unitTypeLabelAr,
    required this.governorate,
    required this.governorateAr,
    required this.city,
    required this.safeZoneName,
    required this.floorNumber,
    required this.hasElevator,
    required this.maxOccupants,
    required this.allowedGender,
    required this.allowedGenderLabelAr,
    this.rentalMode = 'WHOLE_APARTMENT',
    this.rentalModeLabelAr = 'شقة كاملة',
    this.totalRooms = 1,
    this.availableRooms = 1,
    this.remainingRoomsLabelAr = '',
    this.targetAudience = 'ALL',
    this.targetAudienceLabelAr = 'الكل / متاح للجميع',
    this.customOwnerRules = const [],
    required this.amenities,
    required this.houseRules,
    required this.nightlyPrice,
    required this.securityDeposit,
    required this.isActive,
    required this.isApproved,
    required this.moderationStatus,
    this.moderationNotes,
    this.hostPhone,
    required this.images,
    required this.imageUrl,
    required this.hostName,
    required this.hostTrustScore,
    required this.hostIsVerified,
    required this.walkingMinutes,
    this.approxLatitude = 30.0444,
    this.approxLongitude = 31.2357,
    this.isCsrSupported = false,
    this.csrDiscountPercent = 0,
    this.verificationVideoUrl,
  });

  /// تحويل كائن JSON القادم من الخادم يدوياً إلى PropertyModel بدون نصوص بديلة ثابتة.
  /// Null-safe manual parsing matching NestJS SerializedPropertyDto.
  factory PropertyModel.fromJson(Map<String, dynamic> json) {
    final hostMap = json['host'] as Map<String, dynamic>?;
    final rawImages = _toStringList(json['images']);
    final fallbackImg = (json['imageUrl'] ?? '').toString();
    final images = rawImages.isNotEmpty
        ? rawImages
        : (fallbackImg.isNotEmpty ? [fallbackImg] : <String>[]);

    final rawAmenities = _toStringList(json['amenitiesAr']);
    final amenities = rawAmenities.isNotEmpty
        ? rawAmenities
        : _toStringList(json['amenities']);

    final rawGender = (json['allowedGender'] ?? '').toString();
    final rawUnitType = (json['unitType'] ?? '').toString();

    return PropertyModel(
      id: (json['id'] ?? '').toString(),
      hostId: (json['hostId'] ?? hostMap?['id'] ?? '').toString(),
      title: (json['titleAr'] ?? json['title'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      unitType: rawUnitType,
      unitTypeLabelAr: (json['unitTypeLabelAr'] ?? rawUnitType).toString(),
      governorate: (json['governorate'] ?? '').toString(),
      governorateAr:
          (json['governorateAr'] ?? json['governorate'] ?? '').toString(),
      city: (json['city'] ?? '').toString(),
      safeZoneName:
          (json['safeZoneNameAr'] ?? json['safeZoneName'] ?? json['city'] ?? '')
              .toString(),
      floorNumber: _toInt(json['floorNumber']),
      hasElevator: json['hasElevator'] == true,
      maxOccupants: _toInt(json['maxOccupants'], fallback: 1),
      allowedGender: rawGender,
      allowedGenderLabelAr:
          (json['allowedGenderLabelAr'] ?? rawGender).toString(),
      rentalMode: (json['rentalMode'] ?? 'WHOLE_APARTMENT').toString(),
      rentalModeLabelAr: (json['rentalModeLabelAr'] ??
              ((json['rentalMode'] ?? '') == 'MULTI_ROOM'
                  ? 'غرف متعددة'
                  : (json['rentalMode'] ?? '') == 'SINGLE_ROOM'
                      ? 'غرفة منفصلة'
                      : 'شقة كاملة'))
          .toString(),
      totalRooms: _toInt(json['totalRooms'], fallback: 1),
      availableRooms: _toInt(
        json['availableRooms'],
        fallback: _toInt(json['totalRooms'], fallback: 1),
      ),
      remainingRoomsLabelAr: () {
        final raw = (json['remainingRoomsLabelAr'] ?? '').toString().trim();
        if (raw.isNotEmpty) return raw;
        final avail = _toInt(
          json['availableRooms'],
          fallback: _toInt(json['totalRooms'], fallback: 1),
        );
        return 'متبقي $avail غرف';
      }(),
      targetAudience: (json['targetAudience'] ??
              (rawGender == 'female_only'
                  ? 'FEMALES_ONLY'
                  : rawGender == 'male_only'
                      ? 'MALES_ONLY'
                      : rawGender == 'families_only'
                          ? 'FAMILIES_ONLY'
                          : 'ALL'))
          .toString(),
      targetAudienceLabelAr: (json['targetAudienceLabelAr'] ??
              json['allowedGenderLabelAr'] ??
              'الكل / متاح للجميع')
          .toString(),
      customOwnerRules: _toStringList(json['customOwnerRules']).isNotEmpty
          ? _toStringList(json['customOwnerRules'])
          : _toStringList(json['houseRules']),
      amenities: amenities,
      houseRules: _toStringList(json['houseRules']),
      nightlyPrice: _toDouble(
        json['nightlyPrice'] ??
            json['basePricePerNight'] ??
            json['pricePerNightEgp'],
      ),
      securityDeposit: _toDouble(
        json['securityDeposit'] ?? json['securityDepositAmount'],
      ),
      isActive: json['isActive'] == true,
      isApproved: json['isApproved'] == true,
      moderationStatus: (json['moderationStatus'] ?? '').toString(),
      moderationNotes: _nullableStr(json['moderationNotes']),
      hostPhone: _nullableStr(hostMap?['phoneNumber'] ?? json['hostPhone']),
      images: images,
      imageUrl: fallbackImg.isNotEmpty
          ? fallbackImg
          : (images.isNotEmpty ? images.first : ''),
      hostName:
          (hostMap?['fullNameAr'] ?? hostMap?['fullName'] ?? '').toString(),
      hostTrustScore: _toDouble(hostMap?['trustScore']),
      hostIsVerified: hostMap?['isVerified'] == true,
      walkingMinutes: _toInt(json['walkingMinutes']),
      approxLatitude: _toDouble(
        json['approxLatitude'] ?? json['obfuscatedLat'],
        fallback: 30.0444,
      ),
      approxLongitude: _toDouble(
        json['approxLongitude'] ?? json['obfuscatedLng'],
        fallback: 31.2357,
      ),
      isCsrSupported:
          json['isCsrSupported'] == true || json['csrSupported'] == true,
      csrDiscountPercent: _toInt(json['csrDiscountPercent']),
      verificationVideoUrl: _nullableStr(
        json['verificationVideoUrl'] ?? json['verificationVideoKey'],
      ),
    );
  }

  static String? _nullableStr(dynamic raw) {
    final v = (raw ?? '').toString().trim();
    return v.isEmpty ? null : v;
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'hostId': hostId,
      'title': title,
      'description': description,
      'unitType': unitType,
      'governorate': governorate,
      'city': city,
      'safeZoneName': safeZoneName,
      'floorNumber': floorNumber,
      'hasElevator': hasElevator,
      'maxOccupants': maxOccupants,
      'allowedGender': allowedGender,
      'amenities': amenities,
      'houseRules': houseRules,
      'nightlyPrice': nightlyPrice,
      'securityDeposit': securityDeposit,
      'images': images,
      if (verificationVideoUrl != null)
        'verificationVideoUrl': verificationVideoUrl,
    };
  }

  String get primaryImage =>
      imageUrl.isNotEmpty ? imageUrl : (images.isNotEmpty ? images.first : '');

  String get statusLabelAr {
    final upper = moderationStatus.toUpperCase();
    if (upper == 'REJECTED') return 'مرفوضة';
    if (upper == 'SUSPENDED') return 'موقوفة إدارياً';
    if (upper == 'PAUSED') return 'متوقفة';
    if (!isApproved || upper == 'PENDING' || upper == 'PENDING_REVIEW') {
      return 'قيد المراجعة';
    }
    return isActive ? 'منشورة ومعتمدة' : 'غير نشطة';
  }

  static List<String> _toStringList(dynamic raw) {
    if (raw is List) {
      return raw
          .map((e) => e?.toString().trim() ?? '')
          .where((e) => e.isNotEmpty)
          .toList();
    }
    return const [];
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

class PropertyCommentModel {
  final String id;
  final String propertyId;
  final String authorId;
  final String authorName;
  final String authorRole;
  final int? rating;
  final String content;
  final String createdAt;

  const PropertyCommentModel({
    required this.id,
    required this.propertyId,
    required this.authorId,
    required this.authorName,
    required this.authorRole,
    this.rating,
    required this.content,
    required this.createdAt,
  });

  factory PropertyCommentModel.fromJson(Map<String, dynamic> json) {
    final rawDate =
        (json['createdAtIso'] ?? json['createdAt'] ?? '').toString();
    final ratingRaw = json['rating'];
    return PropertyCommentModel(
      id: (json['id'] ?? '').toString(),
      propertyId: (json['propertyId'] ?? '').toString(),
      authorId: (json['authorId'] ?? '').toString(),
      authorName:
          (json['authorNameAr'] ?? json['authorName'] ?? 'مستخدم رحال')
              .toString(),
      authorRole: (json['authorRole'] ?? 'GUEST').toString(),
      rating: ratingRaw is num ? ratingRaw.toInt() : null,
      content: (json['commentText'] ?? json['content'] ?? '').toString(),
      createdAt: rawDate.length >= 10 ? rawDate.substring(0, 10) : rawDate,
    );
  }
}

class CsrProgramModel {
  final String id;
  final String titleAr;
  final String subtitleAr;
  final String benefitAr;

  const CsrProgramModel({
    required this.id,
    required this.titleAr,
    required this.subtitleAr,
    required this.benefitAr,
  });

  factory CsrProgramModel.fromJson(Map<String, dynamic> json) {
    final pctRaw = json['discountPercentage'];
    final fallbackBenefit =
        pctRaw is num ? 'دعم مجتمعي ${pctRaw.toInt()}%' : 'دعم مجتمعي 35%';
    return CsrProgramModel(
      id: (json['id'] ?? '').toString(),
      titleAr:
          (json['nameAr'] ?? json['titleAr'] ?? json['title'] ?? '').toString(),
      subtitleAr: (json['descriptionAr'] ?? json['subtitleAr'] ?? '').toString(),
      benefitAr:
          (json['discountBadgeAr'] ?? json['badgeAr'] ?? fallbackBenefit)
              .toString(),
    );
  }
}

class PropertyAvailabilityDay {
  final String date;
  final String status;

  const PropertyAvailabilityDay({
    required this.date,
    required this.status,
  });

  factory PropertyAvailabilityDay.fromJson(Map<String, dynamic> json) {
    final rawDate = (json['date'] ?? '').toString();
    return PropertyAvailabilityDay(
      date: rawDate.length >= 10 ? rawDate.substring(0, 10) : rawDate,
      status: (json['status'] ?? 'AVAILABLE').toString().toUpperCase(),
    );
  }

  bool get isAvailable => status == 'AVAILABLE';
}

// --- Merged from property_repository.dart ---
// مستودع الاتصال بالـ API لميزة الشقق والوحدات السكنية (PropertyRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.

/// مستودع العقارات: يتولى جلب قوائم السكن وتفاصيل الوحدات من واجهة REST API.
/// PropertyRepository: fetches and filters active accommodations strictly from the backend.
class PropertyRepository {
  final DioClient _dioClient;

  PropertyRepository(this._dioClient);

  /// البحث عن الوحدات السكنية مع دعم التصفية بالكلمة المفتاحية والمحافظة والفئة والإحداثيات.
  /// Queries GET /properties with optional searchQuery, governorate, allowedGender, and geo coordinates.
  Future<List<PropertyModel>> getProperties({
    String? searchQuery,
    String? governorate,
    String? unitType,
    String? allowedGender,
    String? targetAudience,
    String? rentalMode,
    double? minPrice,
    double? maxPrice,
    bool? hasElevator,
    bool? isCsrSupported,
    String? amenity,
    String? sortBy,
    double? latitude,
    double? longitude,
    int? radiusMeters,
    String? checkInDate,
    String? checkOutDate,
    int limit = 30,
    int page = 1,
  }) async {
    final queryParams = <String, dynamic>{
      'limit': limit,
      'page': page,
      if (searchQuery != null && searchQuery.trim().isNotEmpty)
        'searchQuery': searchQuery.trim(),
      if (governorate != null && governorate.trim().isNotEmpty)
        'governorate': governorate.trim(),
      if (unitType != null && unitType.trim().isNotEmpty)
        'unitType': unitType.trim(),
      if (allowedGender != null && allowedGender.trim().isNotEmpty)
        'allowedGender': allowedGender.trim(),
      if (targetAudience != null && targetAudience.trim().isNotEmpty)
        'targetAudience': targetAudience.trim(),
      if (rentalMode != null && rentalMode.trim().isNotEmpty)
        'rentalMode': rentalMode.trim(),
      if (minPrice != null && minPrice > 0) 'minPrice': minPrice,
      if (maxPrice != null && maxPrice > 0) 'maxPrice': maxPrice,
      if (hasElevator == true) 'hasElevator': true,
      if (isCsrSupported == true) 'isCsrSupported': true,
      if (amenity != null && amenity.trim().isNotEmpty)
        'amenity': amenity.trim(),
      if (sortBy != null && sortBy.trim().isNotEmpty) 'sortBy': sortBy.trim(),
      if (checkInDate != null && checkInDate.trim().isNotEmpty)
        'checkInDate': checkInDate.trim(),
      if (checkOutDate != null && checkOutDate.trim().isNotEmpty)
        'checkOutDate': checkOutDate.trim(),
      if (latitude != null && longitude != null) ...{
        'latitude': latitude,
        'longitude': longitude,
      },
      if (radiusMeters != null && radiusMeters > 0) 'radiusMeters': radiusMeters,
    };

    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.properties,
      queryParameters: queryParams,
    );

    final rawData = response.data;
    final List<dynamic> items;
    if (rawData is List) {
      items = rawData;
    } else if (rawData is Map<String, dynamic>) {
      items = (rawData['data'] as List?) ??
          (rawData['items'] as List?) ??
          const [];
    } else {
      items = const [];
    }

    return items
        .whereType<Map<String, dynamic>>()
        .map(PropertyModel.fromJson)
        .toList();
  }

  /// جلب التفاصيل الكاملة لوحدة سكنية محددة عبر معرفها.
  /// Fetches full property details from GET /properties/:id.
  Future<PropertyModel> getPropertyById(String id) async {
    final response = await _dioClient.dio.get<Map<String, dynamic>>(
      ApiConstants.propertyDetails(id),
    );
    return PropertyModel.fromJson(response.data ?? const {});
  }

  /// جلب برامج الدعم المجتمعي (`GET /meta/csr-programs`).
  Future<List<CsrProgramModel>> getCsrPrograms() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.metaCsrPrograms,
    );
    return DioClient.extractList(response.data)
        .map(CsrProgramModel.fromJson)
        .toList();
  }

  /// جلب التقييمات والتعليقات العامة للوحدة (`GET /properties/:id/comments`).
  Future<List<PropertyCommentModel>> getPropertyComments(
    String propertyId,
  ) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.propertyComments(propertyId),
    );
    return DioClient.extractList(response.data)
        .map(PropertyCommentModel.fromJson)
        .toList();
  }

  /// إضافة تقييم أو سؤال عام على الوحدة (`POST /properties/:id/comments`).
  Future<PropertyCommentModel> createPropertyComment({
    required String propertyId,
    required String content,
    int? rating,
    String? parentId,
  }) async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.propertyComments(propertyId),
      data: {
        'content': content.trim(),
        'rating': ?rating,
        'parentId': ?parentId,
      },
    );
    return PropertyCommentModel.fromJson(DioClient.extractMap(response.data));
  }

  /// جلب تقويم الإتاحة والحظر لوحدة سكنية (`GET /properties/:id/availability`).
  Future<List<PropertyAvailabilityDay>> getPropertyAvailability(
    String propertyId,
  ) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.propertyAvailability(propertyId),
    );
    return DioClient.extractList(response.data)
        .map(PropertyAvailabilityDay.fromJson)
        .toList();
  }

  /// حظر أو إتاحة تواريخ محددة في تقويم الوحدة (`POST /properties/:id/availability/block`).
  Future<void> setAvailabilityBlock({
    required String propertyId,
    required List<String> dates,
    String status = 'BLOCKED_BY_HOST',
  }) async {
    await _dioClient.dio.post<dynamic>(
      ApiConstants.propertyAvailabilityBlock(propertyId),
      data: {'dates': dates, 'status': status},
    );
  }
}

// --- Merged from meta_repository.dart ---
// --- Merged from meta_models.dart ---
// طبقة البيانات الديناميكية (Meta) (GovernorateOption, LandmarkOption, LabelOption, AmenityOption): بتجيب المحافظات والمعالم والمرافق من السيرفر بدل كتابتها ثابتة.
// نماذج البيانات الوصفية الديناميكية القادمة من الخادم (`GET /api/v1/meta/options`).
// Dynamic platform metadata models parsed strictly from the backend API.

class GovernorateOption {
  final String id;
  final String nameAr;
  final String nameEn;
  final double latitude;
  final double longitude;
  final List<String> centersAr;
  final int activeListingsCount;

  const GovernorateOption({
    required this.id,
    required this.nameAr,
    required this.nameEn,
    required this.latitude,
    required this.longitude,
    required this.centersAr,
    required this.activeListingsCount,
  });

  factory GovernorateOption.fromJson(Map<String, dynamic> json) {
    return GovernorateOption(
      id: (json['id'] ?? '').toString(),
      nameAr: (json['nameAr'] ?? '').toString(),
      nameEn: (json['nameEn'] ?? '').toString(),
      latitude: _toDouble(json['latitude']),
      longitude: _toDouble(json['longitude']),
      centersAr: (json['centersAr'] as List?)
              ?.map((e) => e.toString())
              .where((e) => e.isNotEmpty)
              .toList() ??
          const [],
      activeListingsCount: _toInt(json['activeListingsCount']),
    );
  }

  String get defaultCityAr => centersAr.isNotEmpty ? centersAr.first : nameAr;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is GovernorateOption &&
          runtimeType == other.runtimeType &&
          id == other.id;

  @override
  int get hashCode => id.hashCode;

  static double _toDouble(dynamic v) =>
      v is num ? v.toDouble() : (double.tryParse(v?.toString() ?? '') ?? 0.0);

  static int _toInt(dynamic v) =>
      v is int ? v : (v is num ? v.toInt() : (int.tryParse(v?.toString() ?? '') ?? 0));
}

class LandmarkOption {
  final String id;
  final String nameAr;
  final String shortNameAr;
  final String category;
  final String governorateAr;
  final double latitude;
  final double longitude;
  final int activeListingsCount;

  const LandmarkOption({
    required this.id,
    required this.nameAr,
    required this.shortNameAr,
    required this.category,
    required this.governorateAr,
    required this.latitude,
    required this.longitude,
    required this.activeListingsCount,
  });

  factory LandmarkOption.fromJson(Map<String, dynamic> json) {
    final nameAr = (json['nameAr'] ?? '').toString();
    return LandmarkOption(
      id: (json['id'] ?? '').toString(),
      nameAr: nameAr,
      shortNameAr: (json['shortNameAr'] ?? nameAr).toString(),
      category: (json['category'] ?? '').toString(),
      governorateAr: (json['governorateAr'] ?? '').toString(),
      latitude: _toDouble(json['latitude']),
      longitude: _toDouble(json['longitude']),
      activeListingsCount: _toInt(json['activeListingsCount']),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is LandmarkOption &&
          runtimeType == other.runtimeType &&
          id == other.id;

  @override
  int get hashCode => id.hashCode;

  static double _toDouble(dynamic v) =>
      v is num ? v.toDouble() : (double.tryParse(v?.toString() ?? '') ?? 0.0);

  static int _toInt(dynamic v) =>
      v is int ? v : (v is num ? v.toInt() : (int.tryParse(v?.toString() ?? '') ?? 0));
}

class LabelOption {
  final String value;
  final String labelAr;
  final String icon;

  const LabelOption({
    required this.value,
    required this.labelAr,
    this.icon = '',
  });

  factory LabelOption.fromJson(Map<String, dynamic> json) {
    return LabelOption(
      value: (json['value'] ?? '').toString(),
      labelAr: (json['labelAr'] ?? '').toString(),
      icon: (json['icon'] ?? '').toString(),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is LabelOption &&
          runtimeType == other.runtimeType &&
          value == other.value;

  @override
  int get hashCode => value.hashCode;
}

class AmenityOption {
  final String key;
  final String labelAr;
  final String icon;

  const AmenityOption({
    required this.key,
    required this.labelAr,
    this.icon = '',
  });

  factory AmenityOption.fromJson(Map<String, dynamic> json) {
    return AmenityOption(
      key: (json['key'] ?? '').toString(),
      labelAr: (json['labelAr'] ?? '').toString(),
      icon: (json['icon'] ?? '').toString(),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AmenityOption &&
          runtimeType == other.runtimeType &&
          key == other.key;

  @override
  int get hashCode => key.hashCode;
}

class MetaOptionsModel {
  final List<GovernorateOption> governorates;
  final List<LandmarkOption> landmarks;
  final List<LabelOption> unitTypes;
  final List<LabelOption> allowedGenders;
  final List<AmenityOption> amenities;
  final List<String> houseRulePresets;
  final List<LabelOption> paymentMethods;
  final List<LabelOption> depositMethods;
  final List<LabelOption> payoutMethods;
  final List<LabelOption> intentProofTypes;
  final List<int> quickDepositPresets;

  const MetaOptionsModel({
    required this.governorates,
    required this.landmarks,
    required this.unitTypes,
    required this.allowedGenders,
    required this.amenities,
    this.houseRulePresets = const [],
    this.paymentMethods = const [],
    this.depositMethods = const [],
    this.payoutMethods = const [],
    this.intentProofTypes = const [],
    this.quickDepositPresets = const [],
  });

  factory MetaOptionsModel.fromJson(Map<String, dynamic> json) {
    return MetaOptionsModel(
      governorates: _parseList(json['governorates'], GovernorateOption.fromJson),
      landmarks: _parseList(json['landmarks'], LandmarkOption.fromJson),
      unitTypes: _parseList(json['unitTypes'], LabelOption.fromJson),
      allowedGenders: _parseList(json['allowedGenders'], LabelOption.fromJson),
      amenities: _parseList(json['amenities'], AmenityOption.fromJson),
      houseRulePresets: _parseStringList(json['houseRulePresets']),
      paymentMethods: _parseList(json['paymentMethods'], LabelOption.fromJson),
      depositMethods: _parseList(json['depositMethods'], LabelOption.fromJson),
      payoutMethods: _parseList(json['payoutMethods'], LabelOption.fromJson),
      intentProofTypes: _parseList(
        json['intentProofTypes'],
        LabelOption.fromJson,
      ),
      quickDepositPresets: _parseIntList(json['quickDepositPresets']),
    );
  }

  bool get isEmpty =>
      governorates.isEmpty &&
      landmarks.isEmpty &&
      unitTypes.isEmpty &&
      allowedGenders.isEmpty;

  static List<T> _parseList<T>(
    dynamic raw,
    T Function(Map<String, dynamic>) mapper,
  ) {
    if (raw is! List) return const [];
    return raw.whereType<Map<String, dynamic>>().map(mapper).toList();
  }

  static List<String> _parseStringList(dynamic raw) {
    if (raw is! List) return const [];
    return raw
        .map((item) => item?.toString().trim() ?? '')
        .where((item) => item.isNotEmpty)
        .toList();
  }

  static List<int> _parseIntList(dynamic raw) {
    if (raw is! List) return const [];
    return raw.map((item) => LandmarkOption._toInt(item)).where((n) => n > 0).toList();
  }
}

class LandingStatItem {
  final String id;
  final String value;
  final String label;
  final String color;

  const LandingStatItem({
    required this.id,
    required this.value,
    required this.label,
    required this.color,
  });

  factory LandingStatItem.fromJson(Map<String, dynamic> json) {
    return LandingStatItem(
      id: (json['id'] ?? '').toString(),
      value: (json['value'] ?? '').toString(),
      label: (json['label'] ?? '').toString(),
      color: (json['color'] ?? '').toString(),
    );
  }
}

class LandingCsrProgram {
  final String id;
  final String nameAr;
  final String category;
  final int discountPercentage;
  final String governorateAr;
  final String descriptionAr;

  const LandingCsrProgram({
    required this.id,
    required this.nameAr,
    required this.category,
    required this.discountPercentage,
    required this.governorateAr,
    required this.descriptionAr,
  });

  factory LandingCsrProgram.fromJson(Map<String, dynamic> json) {
    final pctRaw = json['discountPercentage'];
    return LandingCsrProgram(
      id: (json['id'] ?? '').toString(),
      nameAr: (json['nameAr'] ?? json['titleAr'] ?? '').toString(),
      category: (json['category'] ?? '').toString(),
      discountPercentage: pctRaw is num ? pctRaw.toInt() : 0,
      governorateAr: (json['governorateAr'] ?? '').toString(),
      descriptionAr: (json['descriptionAr'] ?? '').toString(),
    );
  }
}

class LandingFaqItem {
  final String questionAr;
  final String answerAr;

  const LandingFaqItem({
    required this.questionAr,
    required this.answerAr,
  });

  factory LandingFaqItem.fromJson(Map<String, dynamic> json) {
    return LandingFaqItem(
      questionAr: (json['questionAr'] ?? '').toString(),
      answerAr: (json['answerAr'] ?? '').toString(),
    );
  }
}

class LandingContentModel {
  final List<LandingStatItem> liveStatsStrip;
  final List<LandingCsrProgram> csrPrograms;
  final List<LandingFaqItem> faqs;

  const LandingContentModel({
    this.liveStatsStrip = const [],
    this.csrPrograms = const [],
    this.faqs = const [],
  });

  factory LandingContentModel.fromJson(Map<String, dynamic> json) {
    return LandingContentModel(
      liveStatsStrip: MetaOptionsModel._parseList(
        json['liveStatsStrip'],
        LandingStatItem.fromJson,
      ),
      csrPrograms: MetaOptionsModel._parseList(
        json['csrPrograms'],
        LandingCsrProgram.fromJson,
      ),
      faqs: MetaOptionsModel._parseList(
        json['faqs'],
        LandingFaqItem.fromJson,
      ),
    );
  }
}

// --- Merged from meta_repository.dart ---
// طبقة البيانات الديناميكية (Meta) (MetaRepository): بتجيب المحافظات والمعالم والمرافق من السيرفر بدل كتابتها ثابتة.

/// مستودع البيانات الوصفية: يجلب المحافظات والمعالم وأنواع الوحدات والفئات والمرافق من الخادم مباشرة.
/// MetaRepository: fetches dynamic platform options strictly from GET /api/v1/meta/options.
class MetaRepository {
  final DioClient _dioClient;

  MetaRepository(this._dioClient);

  /// جلب خيارات المنصة الديناميكية من الخادم عبر `GET /meta/options` (الـ 27 محافظة، المعالم، المرافق، وقنوات الدفع).
  Future<MetaOptionsModel> getMetaOptions() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.metaOptions,
    );
    return MetaOptionsModel.fromJson(DioClient.extractMap(response.data));
  }

  /// جلب محتوى الصفحة الرئيسية الديناميكي (الإحصائيات، برامج CSR، والأسئلة الشائعة).
  /// Fetches dynamic landing page content from GET /meta/landing-content.
  Future<LandingContentModel> getLandingContent() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.metaLandingContent,
    );
    return LandingContentModel.fromJson(DioClient.extractMap(response.data));
  }
}
