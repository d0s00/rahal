import 'dart:typed_data';

import 'package:dio/dio.dart';

import '../../../core/network/dio_client.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';

// --- Merged from host_repository.dart ---
// مستودع الاتصال بالـ API لميزة لوحة المالك وإدارة عقاراته (HostRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.



/// مستودع المضيف: يدير وحدات المضيف وإضافة/حذف العقارات والرد على طلبات الحجز.
/// HostRepository: encapsulates host property management and booking approval endpoints.
class HostRepository {
  final DioClient _dioClient;

  HostRepository(this._dioClient);

  /// جلب جميع الوحدات السكنية المملوكة للمضيف الحالي.
  /// Fetches authenticated host's units from GET /properties/host/my.
  Future<List<PropertyModel>> getMyProperties() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.hostProperties,
    );
    final list = _extractList(response.data);
    return list.map(PropertyModel.fromJson).toList();
  }

  static DioMediaType _imageMediaType(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.png')) return DioMediaType('image', 'png');
    if (lower.endsWith('.webp')) return DioMediaType('image', 'webp');
    return DioMediaType('image', 'jpeg');
  }

  static DioMediaType _videoMediaType(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.webm')) return DioMediaType('video', 'webm');
    if (lower.endsWith('.mov')) return DioMediaType('video', 'quicktime');
    return DioMediaType('video', 'mp4');
  }

  /// رفع دفعة صور للعقار (حتى 8 صور) عبر Multipart Form-Data إلى الخادم.
  Future<List<String>> uploadPropertyImages(
    List<({Uint8List bytes, String filename})> files, {
    String prefix = 'prop',
  }) async {
    if (files.isEmpty) return const [];
    const maxImageBytes = 10 * 1024 * 1024;
    final batch = files.take(8).toList();
    for (final file in batch) {
      if (file.bytes.isEmpty || file.bytes.length > maxImageBytes) {
        throw const ApiException(
          statusCode: 400,
          message: 'حجم إحدى الصور غير صالح أو يتجاوز 10 ميجابايت.',
        );
      }
    }
    final formData = FormData.fromMap({
      'files': [
        for (final file in batch)
          MultipartFile.fromBytes(
            file.bytes,
            filename: file.filename.isNotEmpty ? file.filename : 'image.jpg',
            contentType: _imageMediaType(file.filename),
          ),
      ],
    });
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      '${ApiConstants.uploadPropertyImages}?prefix=$prefix',
      data: formData,
      options: Options(
        contentType: 'multipart/form-data',
        sendTimeout: const Duration(seconds: 60),
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    final urls = response.data?['urls'];
    if (urls is List) {
      return urls.map((e) => e.toString()).where((u) => u.isNotEmpty).toList();
    }
    final relUrls = response.data?['relativeUrls'];
    if (relUrls is List) {
      return relUrls.map((e) => e.toString()).where((u) => u.isNotEmpty).toList();
    }
    return const [];
  }

  /// رفع صورة مفردة (شخصية / عقار / مستند) عبر Multipart Form-Data إلى الخادم.
  Future<String> uploadSingleImage({
    required Uint8List bytes,
    required String filename,
    String prefix = 'prop',
  }) async {
    const maxImageBytes = 10 * 1024 * 1024;
    if (bytes.isEmpty || bytes.length > maxImageBytes) {
      throw const ApiException(
        statusCode: 400,
        message: 'حجم الصورة غير صالح أو يتجاوز 10 ميجابايت.',
      );
    }
    final safeName = filename.isNotEmpty ? filename : 'image.jpg';
    final formData = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: safeName,
        contentType: _imageMediaType(safeName),
      ),
    });
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      '${ApiConstants.uploadSingleImage}?prefix=$prefix',
      data: formData,
      options: Options(
        contentType: 'multipart/form-data',
        sendTimeout: const Duration(seconds: 60),
        receiveTimeout: const Duration(seconds: 60),
      ),
    );
    return (response.data?['url'] ?? response.data?['relativeUrl'] ?? '').toString();
  }

  /// رفع فيديو معاينة للوحدة السكنية (`POST /properties/upload-video`).
  Future<String> uploadPropertyVideo({
    required Uint8List bytes,
    required String filename,
  }) async {
    const maxVideoBytes = 100 * 1024 * 1024;
    if (bytes.isEmpty || bytes.length > maxVideoBytes) {
      throw const ApiException(
        statusCode: 400,
        message: 'حجم الفيديو غير صالح أو يتجاوز الحد المسموح (100 ميجابايت).',
      );
    }
    final safeName = filename.isNotEmpty ? filename : 'walkthrough.mp4';
    final formData = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        bytes,
        filename: safeName,
        contentType: _videoMediaType(safeName),
      ),
    });
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.uploadPropertyVideo,
      data: formData,
      options: Options(
        contentType: 'multipart/form-data',
        sendTimeout: const Duration(minutes: 3),
        receiveTimeout: const Duration(minutes: 3),
      ),
    );
    return (response.data?['relativeVideoUrl'] ??
            response.data?['videoUrl'] ??
            '')
        .toString();
  }

  /// إنشاء وحدة سكنية جديدة مطابقة لعقد CreatePropertyRequestDto في الخادم.
  /// Creates a new property unit via POST /properties.
  Future<PropertyModel> createProperty(Map<String, dynamic> payload) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.properties,
      data: payload,
    );
    return PropertyModel.fromJson(response.data ?? const {});
  }

  /// تعديل بيانات أو سعر أو حالة وحدة سكنية قائمة (`PATCH /properties/:id`).
  /// Updates an existing host property unit via PATCH /properties/:id.
  Future<PropertyModel> updateProperty(
    String propertyId,
    Map<String, dynamic> payload,
  ) async {
    final response = await _dioClient.dio.patch<Map<String, dynamic>>(
      ApiConstants.propertyDetails(propertyId),
      data: payload,
    );
    return PropertyModel.fromJson(DioClient.extractMap(response.data));
  }

  /// حذف وحدة سكنية (أو أرشفتها بأمان من الخادم إذا ارتبطت بحجوزات سابقة).
  /// Deletes or deactivates a host property via DELETE /properties/:id.
  Future<void> deleteProperty(String propertyId) async {
    await _dioClient.dio.delete<dynamic>(
      ApiConstants.propertyDetails(propertyId),
    );
  }

  /// جلب طلبات الحجز الواردة على وحدات المضيف الحالي.
  /// Fetches incoming booking requests via GET /bookings/host/my.
  Future<List<BookingModel>> getIncomingBookings() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.hostBookings,
    );
    final list = _extractList(response.data);
    return list.map(BookingModel.fromJson).toList();
  }

  /// موافقة المضيف على طلب حجز طالب وتحويل حالته إلى مؤكد.
  /// Approves a student booking request via POST /bookings/:id/approve.
  Future<BookingModel> approveBooking(String bookingId) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.approveBooking(bookingId),
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  /// رفض المضيف لطلب الحجز مع إرسال سبب اختياري.
  /// Rejects a student booking request via POST /bookings/:id/reject.
  Future<BookingModel> rejectBooking(
    String bookingId, {
    String? reason,
  }) async {
    final response = await _dioClient.dio.post<Map<String, dynamic>>(
      ApiConstants.rejectBooking(bookingId),
      data: {
        'reason': (reason != null && reason.trim().isNotEmpty)
            ? reason.trim()
            : 'عذراً، الوحدة غير متاحة خلال الفترة المطلوبة',
      },
    );
    return BookingModel.fromJson(response.data ?? const {});
  }

  List<Map<String, dynamic>> _extractList(dynamic raw) {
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
}

// --- Merged from inquiry_repository.dart ---

// --- Merged from inquiry_model.dart ---
// نماذج البيانات (Models) لميزة الاستفسارات والشات المحمي قبل الحجز (InquiryMessageModel): بتحوّل JSON القادم من السيرفر لكائنات Dart آمنة.
/// نموذج بيانات رسالة الاستفسار المحمية قبل الحجز (`InquiryMessage`).
class InquiryMessageModel {
  final String id;
  final String propertyId;
  final String propertyTitle;
  final String senderId;
  final String senderName;
  final String senderRole;
  final String receiverId;
  final String? receiverName;
  final String messageText;
  final bool isSanitized;
  final bool isFlagged;
  final String? flaggedReason;
  final String createdAt;

  const InquiryMessageModel({
    required this.id,
    required this.propertyId,
    required this.propertyTitle,
    required this.senderId,
    required this.senderName,
    required this.senderRole,
    required this.receiverId,
    this.receiverName,
    required this.messageText,
    required this.isSanitized,
    required this.isFlagged,
    this.flaggedReason,
    required this.createdAt,
  });

  factory InquiryMessageModel.fromJson(Map<String, dynamic> json) {
    final senderMap = json['sender'] as Map<String, dynamic>?;
    final receiverMap = json['receiver'] as Map<String, dynamic>?;
    final propMap = json['property'] as Map<String, dynamic>?;

    return InquiryMessageModel(
      id: (json['id'] ?? '').toString(),
      propertyId: (json['propertyId'] ?? propMap?['id'] ?? '').toString(),
      propertyTitle: (json['propertyTitle'] ??
              json['propertyTitleAr'] ??
              propMap?['title'] ??
              '')
          .toString(),
      senderId: (json['senderId'] ?? senderMap?['id'] ?? '').toString(),
      senderName: (json['senderName'] ??
              json['senderNameAr'] ??
              senderMap?['fullName'] ??
              'مستخدم رحال')
          .toString(),
      senderRole:
          (json['senderRole'] ?? senderMap?['role'] ?? 'GUEST').toString(),
      receiverId:
          (json['receiverId'] ?? receiverMap?['id'] ?? '').toString(),
      receiverName: (json['receiverName'] ??
              json['receiverNameAr'] ??
              receiverMap?['fullName'])
          ?.toString(),
      messageText: (json['messageText'] ?? '').toString(),
      isSanitized: json['isSanitized'] == true,
      isFlagged: json['isFlagged'] == true || json['isBlockedAttempt'] == true,
      flaggedReason:
          (json['flaggedReason'] ?? json['blockedReasonAr'])?.toString(),
      createdAt: _shortTime((json['createdAt'] ?? '').toString()),
    );
  }

  static String _shortTime(String raw) {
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
    return trimmed;
  }
}

// --- Merged from inquiry_repository.dart ---
// مستودع الاتصال بالـ API لميزة الاستفسارات والشات المحمي قبل الحجز (InquiryRepository): بيجمع كل طلبات Dio الخاصة بالميزة في مكان واحد.

/// مستودع الاستفسارات والمحادثة الآمنة قبل الحجز (`/inquiries/*`).
class InquiryRepository {
  final DioClient _dioClient;

  InquiryRepository(this._dioClient);

  Future<List<InquiryMessageModel>> getPropertyInquiries(
    String propertyId, {
    String? guestId,
  }) async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.propertyInquiries(propertyId),
      queryParameters: {
        if (guestId != null && guestId.isNotEmpty) 'guestId': guestId,
      },
    );
    return DioClient.extractList(response.data)
        .map(InquiryMessageModel.fromJson)
        .toList();
  }

  Future<List<InquiryMessageModel>> getHostInquiries() async {
    final response = await _dioClient.dio.get<dynamic>(
      ApiConstants.hostInquiries,
    );
    return DioClient.extractList(response.data)
        .map(InquiryMessageModel.fromJson)
        .toList();
  }

  Future<InquiryMessageModel> sendInquiry({
    required String propertyId,
    required String messageText,
    String? receiverId,
  }) async {
    final response = await _dioClient.dio.post<dynamic>(
      ApiConstants.propertyInquiries(propertyId),
      data: {
        'messageText': messageText.trim(),
        if (receiverId != null && receiverId.isNotEmpty)
          'receiverId': receiverId,
      },
    );
    return InquiryMessageModel.fromJson(DioClient.extractMap(response.data));
  }
}
