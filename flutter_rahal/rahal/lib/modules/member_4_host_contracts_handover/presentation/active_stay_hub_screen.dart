import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/storage/cache_helper.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/qr_camera_scanner_screen.dart';
import '../../../core/widgets/rahal_qr_code_widget.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../../core/widgets/safe_zone_map_widget.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_4_host_contracts_handover/logic/host_contracts_handover_cubit.dart';
import '../../member_5_wallet_disputes_verify/presentation/verification_widgets.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';
import '../../member_3_bookings_engine/logic/bookings_engine_cubit.dart';
import '../../member_3_bookings_engine/presentation/booking_widgets.dart';

// --- Merged from active_stay_hub_screen.dart ---
// شاشة في ميزة الحجوزات والضمان والتسليم (ActiveStayHubScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



/// شاشة إدارة الإقامة النشطة ومصافحات الاستلام والمغادرة (`bookings/[id]/active/page.tsx`).
/// Active Stay Hub: 5-stage tracker, SafeZone reveal, QR/OTP handshakes, Digital Contract, Extend Stay & Police Kit.
class ActiveStayHubScreen extends StatefulWidget {
  final BookingModel initialBooking;
  final bool isHostView;

  const ActiveStayHubScreen({
    super.key,
    required this.initialBooking,
    this.isHostView = false,
  });

  @override
  State<ActiveStayHubScreen> createState() => _ActiveStayHubScreenState();
}

class _ActiveStayHubScreenState extends State<ActiveStayHubScreen> {
  late BookingModel _booking;
  final _otpInputController = TextEditingController();
  bool _isBusy = false;
  List<BookingLedgerEntryModel> _ledgerEntries = const [];
  bool _isLoadingLedger = true;
  String? _confirmedExactAddress;
  String? _confirmedHostPhone;
  Timer? _inspectionTimer;
  Duration? _inspectionRemaining;

  @override
  void initState() {
    super.initState();
    _booking = widget.initialBooking;
    _syncInspectionTimer();
    WidgetsBinding.instance.addPostFrameCallback((_) => _refreshBooking());
  }

  @override
  void dispose() {
    _inspectionTimer?.cancel();
    _otpInputController.dispose();
    super.dispose();
  }

  void _syncInspectionTimer() {
    _inspectionTimer?.cancel();
    final expiresAt = _booking.inspectionExpiresAt;
    if (_booking.status != 'CHECKOUT_PENDING_INSPECTION' || expiresAt == null) {
      if (_inspectionRemaining != null && mounted) {
        setState(() => _inspectionRemaining = null);
      } else {
        _inspectionRemaining = null;
      }
      return;
    }

    void updateRemaining() {
      final diff = expiresAt.toLocal().difference(DateTime.now());
      final next = diff.isNegative ? Duration.zero : diff;
      if (!mounted) return;
      setState(() => _inspectionRemaining = next);
      if (next == Duration.zero) {
        _inspectionTimer?.cancel();
      }
    }

    updateRemaining();
    _inspectionTimer = Timer.periodic(
      const Duration(seconds: 1),
      (_) => updateRemaining(),
    );
  }

  String _formatRemainingDuration(Duration d) {
    final totalSeconds = d.inSeconds;
    if (totalSeconds <= 0) return '00:00';
    final hours = totalSeconds ~/ 3600;
    final mins = (totalSeconds % 3600) ~/ 60;
    final secs = totalSeconds % 60;
    if (hours > 0) {
      return '${hours.toString().padLeft(2, '0')}:${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
    }
    return '${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }

  Future<void> _refreshBooking() async {
    if (!mounted) return;
    final repo = context.read<BookingRepository>();
    try {
      final fresh = await repo.getBookingById(_booking.id);
      if (!mounted) return;
      setState(() => _booking = fresh);
      _syncInspectionTimer();
    } catch (_) {
      // الاحتفاظ بالحالة المعروضة إذا كان الخادم لا يدعم الجلب المفرد لبعض الصلاحيات.
    }
    try {
      final ledger = await repo.getBookingLedger(_booking.id);
      if (!mounted) return;
      setState(() {
        _ledgerEntries = ledger;
        _isLoadingLedger = false;
      });
    } catch (_) {
      if (mounted) setState(() => _isLoadingLedger = false);
    }
    if (_booking.isExactAddressUnlocked) {
      try {
        final conf = await repo.getConfirmedBookingDetails(_booking.id);
        if (!mounted) return;
        final reveal = conf['confirmedReveal'] is Map
            ? conf['confirmedReveal'] as Map
            : const <String, dynamic>{};
        final addr = (conf['unlockedExactAddressAr'] ??
                reveal['exactAddress'] ??
                conf['exactAddressAr'] ??
                '')
            .toString()
            .trim();
        final phone = (conf['unlockedHostPhone'] ??
                reveal['hostPhone'] ??
                conf['hostPhone'] ??
                '')
            .toString()
            .trim();
        if (addr.isNotEmpty || phone.isNotEmpty) {
          setState(() {
            if (addr.isNotEmpty) _confirmedExactAddress = addr;
            if (phone.isNotEmpty) _confirmedHostPhone = phone;
          });
        }
      } catch (_) {}
    }
  }

  void _showSnack(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          backgroundColor: isError ? AppTheme.errorColor : AppTheme.successColor,
        ),
      );
  }

  Future<void> _syncRelatedCubits() async {
    if (!mounted) return;
    try {
      await context.read<BookingCubit>().loadMyBookings();
    } catch (_) {}
    if (!mounted) return;
    try {
      await context.read<HostCubit>().loadDashboard();
    } catch (_) {}
    if (!mounted) return;
    try {
      await context.read<AuthCubit>().refreshProfileSilently();
    } catch (_) {}
  }

  Future<void> _executeAction(
    Future<void> Function() action, {
    required String successMessage,
  }) async {
    setState(() => _isBusy = true);
    try {
      await action();
      await _refreshBooking();
      await _syncRelatedCubits();
      _showSnack(successMessage);
    } catch (e) {
      _showSnack(DioClient.extractErrorMessage(e), isError: true);
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  Future<void> _verifyCheckInOtp([String? prefilled]) async {
    final code = (prefilled ?? _otpInputController.text).trim();
    if (code.isEmpty) {
      _showSnack('يرجى إدخال رمز الاستلام (OTP أو QR Token) أولاً.', isError: true);
      return;
    }
    await _executeAction(
      () => context.read<BookingRepository>().confirmCheckIn(
            bookingId: _booking.id,
            checkInOtp: code,
          ),
      successMessage: 'تم إتمام مصافحة استلام المفتاح بنجاح!',
    );
    _otpInputController.clear();
  }

  Future<void> _verifyCheckOutOtp([String? prefilled]) async {
    final code = (prefilled ?? _otpInputController.text).trim();
    if (code.isEmpty) {
      _showSnack('يرجى إدخال رمز المغادرة (OTP أو QR Token) أولاً.', isError: true);
      return;
    }
    await _executeAction(
      () => context.read<BookingRepository>().confirmCheckOut(
            bookingId: _booking.id,
            codeOrToken: code,
          ),
      successMessage: 'تم تسجيل المغادرة ورد مبلغ التأمين بنجاح!',
    );
    _otpInputController.clear();
  }

  Future<void> _openExtendStayDialog() async {
    int nights = 2;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: const Text('تمديد فترة الإقامة'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'اختر عدد الليالي الإضافية لتمديد العقد وحماية الضمان المالي تلقائياً:',
              ),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  IconButton.outlined(
                    onPressed: nights > 1
                        ? () => setDlgState(() => nights--)
                        : null,
                    icon: const Icon(LucideIcons.minus),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 18),
                    child: Text(
                      '$nights ليلة',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.primaryColor,
                      ),
                    ),
                  ),
                  IconButton.outlined(
                    onPressed: nights < 30
                        ? () => setDlgState(() => nights++)
                        : null,
                    icon: const Icon(LucideIcons.plus),
                  ),
                ],
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('تأكيد التمديد'),
            ),
          ],
        ),
      ),
    );

    if (confirmed == true && mounted) {
      await _executeAction(
        () => context.read<BookingRepository>().extendBookingStay(
              bookingId: _booking.id,
              additionalNights: nights,
            ),
        successMessage: 'تم تمديد الإقامة $nights ليالٍ إضافية بنجاح!',
      );
    }
  }

  Future<void> _openContractModal() async {
    await showDigitalContractDialog(
      context,
      bookingId: _booking.id,
      fallbackBooking: _booking,
    );
  }

  Future<void> _openDisputeOrClaimDialog({required bool isDamageClaim}) async {
    final descCtrl = TextEditingController();
    final amountCtrl = TextEditingController(
      text: (_booking.securityDeposit > 0 ? _booking.securityDeposit : 500)
          .toStringAsFixed(0),
    );
    final policeNoCtrl = TextEditingController();
    final policeStationCtrl = TextEditingController();
    const categories = <(String, String)>[
      ('PROPERTY_DAMAGE', 'تلفيات ممتلكات'),
      ('CONTRACT_BREACH', 'مخالفة شروط العقد'),
      ('HANDOVER_ISSUE', 'مشكلة استلام/تسليم'),
      ('NOT_AS_DESCRIBED', 'عدم مطابقة المواصفات'),
      ('FINANCIAL_CLAIM', 'نزاع مالي'),
      ('OTHER', 'أخرى'),
    ];
    String selectedCategory = 'PROPERTY_DAMAGE';
    final selectedViolatedRules = <String>{};
    final evidenceBytes = <Uint8List>[];
    final evidenceDataUris = <String>[];
    final evidenceSha256s = <String>[];
    bool uploadingEvidence = false;

    void fillFormalTemplate(void Function(VoidCallback) setDlgState) {
      final catLabel = categories
          .firstWhere((c) => c.$1 == selectedCategory, orElse: () => categories.first)
          .$2;
      final nowStr = DateTime.now().toIso8601String().substring(0, 16).replaceFirst('T', ' الساعة ');
      final amtText = amountCtrl.text.trim().isEmpty
          ? _booking.securityDeposit.toStringAsFixed(0)
          : amountCtrl.text.trim();
      descCtrl.text =
          'أقرّ أنا مقدم البلاغ بوقوع واقعة من فئة ($catLabel) بالوحدة "${_booking.propertyTitle}" (حجز رقم ${_booking.id.substring(0, 8).toUpperCase()}) بتاريخ $nowStr. تفاصيل التلف أو المخالفة: [اذكر الوصف الدقيق هنا]. قيمة التعويض المطلوبة: $amtText ج.م. وأطلب تجميد الضمان وإصدار محضر إثبات الواقعة المعتمد.';
      setDlgState(() {});
    }

    Future<void> pickEvidence(
      ImageSource source,
      void Function(VoidCallback) setDlgState,
    ) async {
      try {
        final picker = ImagePicker();
        final file = await picker.pickImage(
          source: source,
          maxWidth: 1600,
          imageQuality: 85,
        );
        if (file == null || !mounted) return;
        final bytes = await file.readAsBytes();
        if (!mounted) return;
        setDlgState(() => uploadingEvidence = true);
        String resolvedUri = '';
        String resolvedSha256 = '';
        try {
          final uploaded = await context
              .read<BookingRepository>()
              .uploadDisputeEvidenceWithSha256(
                bytes: bytes,
                filename: file.name.isNotEmpty ? file.name : 'evidence.jpg',
              );
          resolvedUri = (uploaded['url'] ?? '').toString();
          resolvedSha256 = (uploaded['sha256'] ?? '').toString();
        } catch (_) {
          // Fallback to standard upload if needed
        }
        if (resolvedUri.isEmpty) {
          resolvedUri = 'data:image/jpeg;base64,${base64Encode(bytes)}';
        }
        setDlgState(() {
          uploadingEvidence = false;
          evidenceBytes.add(bytes);
          evidenceDataUris.add(resolvedUri);
          evidenceSha256s.add(resolvedSha256);
        });
      } catch (_) {
        setDlgState(() => uploadingEvidence = false);
        if (mounted) {
          _showSnack(
            'تعذر فتح الكاميرا؛ يمكنك استخدام اختيار صورة مباشرة من الجهاز.',
            isError: true,
          );
        }
      }
    }

    try {
      final submitted = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlgState) => AlertDialog(
            title: Text(
              isDamageClaim
                  ? 'تحرير مطالبة تلفيات رسمية (حجز التأمين)'
                  : 'تحرير محضر واقعة وفتح نزاع (تجميد الضمان)',
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (!isDamageClaim) ...[
                    const Text(
                      '١. تصنيف الواقعة:',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: categories.map((c) {
                        final active = selectedCategory == c.$1;
                        return ChoiceChip(
                          label: Text(
                            c.$2,
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          selected: active,
                          onSelected: (_) =>
                              setDlgState(() => selectedCategory = c.$1),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                  ],
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF0F9FF),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFBAE6FD)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'إرشادات الصياغة القانونية:\n• متى وقعت المشكلة؟\n• ما هو الوصف الدقيق للتلف أو المخالفة؟\n• ما هي قيمة التعويض أو الإجراء المطلوب؟',
                          style: TextStyle(fontSize: 11, height: 1.45),
                        ),
                        const SizedBox(height: 6),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            visualDensity: VisualDensity.compact,
                          ),
                          onPressed: () => fillFormalTemplate(setDlgState),
                          icon: const Icon(LucideIcons.sparkles, size: 14),
                          label: const Text('تعبئة نموذج صياغة رسمية'),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  if (!isDamageClaim && _booking.houseRulesSnapshot.isNotEmpty) ...[
                    const Text(
                      'شروط صاحب الشقة الخاصة المخالفة (تُوثق بالمحضر):',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: _booking.houseRulesSnapshot.map((rule) {
                        final active = selectedViolatedRules.contains(rule);
                        return FilterChip(
                          label: Text(
                            rule,
                            style: const TextStyle(fontSize: 11),
                          ),
                          selected: active,
                          onSelected: (val) => setDlgState(() {
                            if (val) {
                              selectedViolatedRules.add(rule);
                            } else {
                              selectedViolatedRules.remove(rule);
                            }
                          }),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                  ],
                  TextField(
                    controller: descCtrl,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      labelText: '٢. أقوال وبيان الواقعة التفصيلي',
                      hintText: 'اذكر تفاصيل الواقعة بوضوح لإدراجها بالمحضر الرسمي...',
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: amountCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'المبلغ المطالب بتجميده/تعويضه (ج.م)',
                    ),
                  ),
                  if (!isDamageClaim) ...[
                    const SizedBox(height: 10),
                    TextField(
                      controller: policeNoCtrl,
                      decoration: const InputDecoration(
                        labelText: 'رقم محضر الشرطة الرسمي (اختياري)',
                        hintText: 'مثال: 4521/2026 إداري',
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: policeStationCtrl,
                      decoration: const InputDecoration(
                        labelText: 'قسم / مركز الشرطة (اختياري)',
                        isDense: true,
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  const Text(
                    '٣. أدلة مصورة موثقة ببصمة SHA-256 (إلزامي — صورة واحدة على الأقل):',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: uploadingEvidence
                            ? null
                            : () =>
                                pickEvidence(ImageSource.camera, setDlgState),
                        icon: const Icon(LucideIcons.camera, size: 15),
                        label: const Text('التقاط بالكاميرا'),
                      ),
                      OutlinedButton.icon(
                        onPressed: uploadingEvidence
                            ? null
                            : () =>
                                pickEvidence(ImageSource.gallery, setDlgState),
                        icon: uploadingEvidence
                            ? const SizedBox(
                                width: 13,
                                height: 13,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(LucideIcons.image, size: 15),
                        label: Text(
                          uploadingEvidence
                              ? 'جاري التوثيق...'
                              : 'إرفاق دليل وتوثيق SHA-256',
                        ),
                      ),
                    ],
                  ),
                  if (evidenceBytes.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    ...List.generate(evidenceBytes.length, (i) {
                      final hashStr =
                          i < evidenceSha256s.length ? evidenceSha256s[i] : '';
                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFFECFDF5),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFA7F3D0)),
                        ),
                        child: Row(
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: Image.memory(
                                evidenceBytes[i],
                                width: 46,
                                height: 46,
                                fit: BoxFit.cover,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    '✓ تم توثيق البصمة الرقمية للملف (SHA-256)',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w800,
                                      color: Color(0xFF065F46),
                                    ),
                                  ),
                                  if (hashStr.isNotEmpty)
                                    Text(
                                      hashStr,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      textDirection: TextDirection.ltr,
                                      style: const TextStyle(
                                        fontFamily: 'monospace',
                                        fontSize: 10,
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            IconButton(
                              onPressed: () => setDlgState(() {
                                evidenceBytes.removeAt(i);
                                evidenceDataUris.removeAt(i);
                                if (i < evidenceSha256s.length) {
                                  evidenceSha256s.removeAt(i);
                                }
                              }),
                              icon: const Icon(LucideIcons.x, size: 15),
                              visualDensity: VisualDensity.compact,
                            ),
                          ],
                        ),
                      );
                    }),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('إلغاء'),
              ),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: AppTheme.errorColor,
                ),
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('اعتماد المحضر وتجميد الضمان'),
              ),
            ],
          ),
        ),
      );

      if (submitted == true && mounted) {
        final desc = descCtrl.text.trim();
        final amount = double.tryParse(amountCtrl.text.trim()) ?? 0;
        if (desc.length < 15 ||
            desc.contains('[اذكر الوصف الدقيق') ||
            desc.contains('[اكتب الوصف الدقيق')) {
          _showSnack(
            'يرجى كتابة كل ما حدث تفصيلياً (15 حرفاً على الأقل) واستبدال أي نص إرشادي بين الأقواس.',
            isError: true,
          );
          return;
        }
        if (amount < 0 || (isDamageClaim && amount < 1)) {
          _showSnack('يرجى إدخال مبلغ صحيح.', isError: true);
          return;
        }
        if (evidenceDataUris.isEmpty) {
          _showSnack(
            'يجب إرفاق صورة دليل واحدة على الأقل لتوثيق البلاغ قبل الإرسال.',
            isError: true,
          );
          return;
        }
        await _executeAction(
          () => isDamageClaim
              ? context.read<BookingRepository>().fileDamageClaim(
                    bookingId: _booking.id,
                    description: desc,
                    claimedAmount: amount,
                    evidenceImages: evidenceDataUris,
                  )
              : context.read<BookingRepository>().reportDispute(
                    bookingId: _booking.id,
                    description: desc,
                    claimedAmount: amount,
                    incidentCategory: selectedCategory,
                    incidentOccurredAt: DateTime.now().toIso8601String(),
                    violatedHouseRules: selectedViolatedRules.toList(),
                    officialPoliceReportNumber: policeNoCtrl.text.trim(),
                    officialPoliceStationAr: policeStationCtrl.text.trim(),
                    evidenceImages: evidenceDataUris,
                  ),
          successMessage: isDamageClaim
              ? 'تم تقديم مطالبة التلفيات وتجميد التأمين للمراجعة.'
              : 'تم تحرير محضر الواقعة وتجميد أموال الضمان للتحكيم الإداري.',
        );
      }
    } finally {
      descCtrl.dispose();
      amountCtrl.dispose();
      policeNoCtrl.dispose();
      policeStationCtrl.dispose();
    }
  }

  Future<void> _openPoliceKitAndVerify() async {
    await showPoliceReportKitDialog(context, bookingId: _booking.id);
  }

  Future<void> _openCsrVoucherDialog() async {
    final partnerCtrl = TextEditingController();
    final hospitalCtrl = TextEditingController();
    final amountCtrl = TextEditingController(text: '150');
    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('إصدار قسيمة دعم مجتمعي (CSR Voucher)'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: partnerCtrl,
                  decoration: const InputDecoration(
                    labelText: 'اسم الجهة الشريكة / الصندوق الداعم',
                    hintText: 'مثال: صندوق رحال للرعاية الطبية',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: hospitalCtrl,
                  decoration: const InputDecoration(
                    labelText: 'المستشفى أو الجامعة المستفيدة',
                    hintText: 'مثال: مستشفيات قصر العيني ومعهد الأورام',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: amountCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'قيمة القسيمة (ج.م)',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('إصدار القسيمة'),
            ),
          ],
        ),
      );
      if (ok != true || !mounted) return;
      setState(() => _isBusy = true);
      try {
        final voucher = await context.read<BookingRepository>().issueCsrVoucher(
              bookingId: _booking.id,
              partnerOrganizationName: partnerCtrl.text.trim(),
              beneficiaryHospital: hospitalCtrl.text.trim(),
              amountEgp: double.tryParse(amountCtrl.text.trim()),
            );
        if (!mounted) return;
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('تم إصدار قسيمة التكافل المعتمدة ✓'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'رمز القسيمة: ${voucher.voucherCode}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    color: AppTheme.successColor,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'الجهة: ${voucher.partnerOrganizationName}\nالمستفيد: ${voucher.beneficiaryHospital}\nالقيمة: ${voucher.amountEgp.toStringAsFixed(0)} ج.م',
                  style: const TextStyle(fontSize: 12.5, height: 1.5),
                ),
                if (voucher.sha256TaxSeal.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  SelectableText(
                    'الختم الضريبي SHA-256:\n${voucher.sha256TaxSeal}',
                    style: const TextStyle(
                      fontSize: 11,
                      color: AppTheme.primaryDark,
                    ),
                  ),
                ],
              ],
            ),
            actions: [
              FilledButton(
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text('حسناً'),
              ),
            ],
          ),
        );
      } catch (e) {
        if (mounted) _showSnack(DioClient.extractErrorMessage(e), isError: true);
      } finally {
        if (mounted) setState(() => _isBusy = false);
      }
    } finally {
      partnerCtrl.dispose();
      hospitalCtrl.dispose();
      amountCtrl.dispose();
    }
  }

  bool _isBookingOwner(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final currentUserId = authState is AuthAuthenticated
        ? authState.user.id.trim()
        : (CacheHelper.userId ?? '').trim();
    if (currentUserId.isNotEmpty && _booking.hostId.isNotEmpty) {
      return currentUserId == _booking.hostId;
    }
    return widget.isHostView;
  }

  @override
  Widget build(BuildContext context) {
    final isBookingOwner = _isBookingOwner(context);
    final canVerifyHandover = _booking.canCheckIn || _booking.canCheckOut;
    final activeOtp = _booking.canCheckIn
        ? (_booking.checkInOtp ?? '')
        : (_booking.checkOutOtp ?? '');
    final activeQr = _booking.canCheckIn
        ? (_booking.checkInQrToken ?? 'RAHAL-CI-${_booking.id}')
        : (_booking.checkOutQrToken ?? 'RAHAL-CO-${_booking.id}');

    return Scaffold(
      appBar: AppBar(
        title: const Text('مركز الإقامة النشطة والضمان'),
        actions: [
          IconButton(
            tooltip: 'تحديث الحجز',
            onPressed: _isBusy ? null : _refreshBooking,
            icon: const Icon(LucideIcons.refreshCw),
          ),
        ],
      ),
      body: ResponsiveConstrainedBox(
        maxWidth: 940,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            RahalHeaderBanner(
              badgeText: _booking.statusLabelAr,
              badgeIcon: LucideIcons.shield,
              title: _booking.propertyTitle,
              subtitle:
                  'من ${_booking.checkInDate} إلى ${_booking.checkOutDate} • ${_booking.nightsCount} ليالٍ • رقم المرجع ${_booking.id}',
            ),
            const SizedBox(height: 14),
            OrderTrackingStepper(
              currentStageIndex: _booking.trackingStageIndex,
              bookingStatus: _booking.status,
            ),
            const SizedBox(height: 14),
            SafeZoneMapWidget(
              centerLat: _booking.approxLatitude,
              centerLng: _booking.approxLongitude,
              zoneTitle: _booking.safeZoneName.isNotEmpty
                  ? _booking.safeZoneName
                  : _booking.governorate,
              isExactLocationUnlocked: _booking.isExactAddressUnlocked,
              unlockedAddress: _confirmedExactAddress ?? _booking.unlockedExactAddress,
            ),
            const SizedBox(height: 14),
            RahalLuxuryCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const SizedBox(width: 6),
                      SafeNetworkImage(
                        imagePath: _booking.propertyImage,
                        width: 66,
                        height: 66,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              isBookingOwner
                                  ? 'النزيل: ${_booking.guestName}'
                                  : 'المضيف: ${_booking.hostName}',
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 4),
                            if ((_confirmedHostPhone ?? _booking.unlockedHostPhone).isNotEmpty) ...[
                              Text(
                                'هاتف التواصل الموثق: ${_confirmedHostPhone ?? _booking.unlockedHostPhone}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppTheme.successColor,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Wrap(
                                spacing: 8,
                                runSpacing: 6,
                                children: [
                                  OutlinedButton.icon(
                                    onPressed: () =>
                                        ExternalLauncherHelper.callPhone(
                                      _confirmedHostPhone ?? _booking.unlockedHostPhone,
                                    ),
                                    icon: const Icon(LucideIcons.phone, size: 14),
                                    label: const Text('اتصال'),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: () =>
                                        ExternalLauncherHelper.openWhatsApp(
                                      _confirmedHostPhone ?? _booking.unlockedHostPhone,
                                    ),
                                    icon: const Icon(
                                      LucideIcons.messageCircle,
                                      size: 14,
                                    ),
                                    label: const Text('واتساب'),
                                  ),
                                  if (_booking.isExactAddressUnlocked)
                                    OutlinedButton.icon(
                                      onPressed: () =>
                                          ExternalLauncherHelper.openGoogleMaps(
                                        _booking.approxLatitude,
                                        _booking.approxLongitude,
                                        label: _booking.unlockedExactAddress
                                                .isNotEmpty
                                            ? _booking.unlockedExactAddress
                                            : _booking.propertyTitle,
                                      ),
                                      icon: const Icon(
                                        LucideIcons.mapPin,
                                        size: 14,
                                      ),
                                      label: const Text('خرائط جوجل'),
                                    ),
                                ],
                              ),
                            ],
                            if (_booking.unlockedExactAddress.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Text(
                                'العنوان الدقيق: ${_booking.unlockedExactAddress}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppTheme.textSecondary,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                  const Divider(height: 22),
                  Wrap(
                    spacing: 12,
                    runSpacing: 8,
                    children: [
                      RahalTrustBadge(
                        variant: RahalBadgeVariant.safeZone,
                        label:
                            'الإيجار: ${_booking.grossRent.toStringAsFixed(0)} ج.م',
                      ),
                      RahalTrustBadge(
                        variant: RahalBadgeVariant.warning,
                        label:
                            'التأمين المسترد: ${_booking.securityDeposit.toStringAsFixed(0)} ج.م',
                      ),
                      RahalTrustBadge(
                        variant: RahalBadgeVariant.verified,
                        label:
                            'إجمالي الضمان: ${_booking.totalHold.toStringAsFixed(0)} ج.م',
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: (_booking.status == 'DISPUTED' ||
                              _booking.rentEscrowStatus.toUpperCase() ==
                                  'FROZEN_FOR_DISPUTE' ||
                              _booking.depositHoldStatus.toUpperCase() ==
                                  'FROZEN_FOR_DISPUTE')
                          ? AppTheme.errorTint
                          : _booking.status == 'CHECKOUT_PENDING_INSPECTION'
                              ? AppTheme.warningTint
                              : AppTheme.iceBackground,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: (_booking.status == 'DISPUTED' ||
                                _booking.rentEscrowStatus.toUpperCase() ==
                                    'FROZEN_FOR_DISPUTE' ||
                                _booking.depositHoldStatus.toUpperCase() ==
                                    'FROZEN_FOR_DISPUTE')
                            ? AppTheme.errorColor.withValues(alpha: 0.35)
                            : _booking.status == 'CHECKOUT_PENDING_INSPECTION'
                                ? AppTheme.warningBorder
                                : AppTheme.borderSkyStrong,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Icon(
                              (_booking.status == 'DISPUTED' ||
                                      _booking.rentEscrowStatus.toUpperCase() ==
                                          'FROZEN_FOR_DISPUTE')
                                  ? LucideIcons.shieldAlert
                                  : LucideIcons.lock,
                              size: 16,
                              color: (_booking.status == 'DISPUTED' ||
                                      _booking.rentEscrowStatus.toUpperCase() ==
                                          'FROZEN_FOR_DISPUTE')
                                  ? AppTheme.errorColor
                                  : AppTheme.primaryColor,
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                'حالة الضمان المالي: ${_booking.rentEscrowStatusLabelAr}',
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'حالة مبلغ التأمين: ${_booking.depositHoldStatusLabelAr}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTheme.textSecondary,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        if (_booking.status == 'CHECKOUT_PENDING_INSPECTION') ...[
                          const SizedBox(height: 6),
                          Text(
                            _inspectionRemaining != null
                                ? (_inspectionRemaining == Duration.zero
                                    ? 'انتهت مهلة فحص المغادرة (120 دقيقة) — يمكنك تحديث الصفحة أو إتمام التحرير.'
                                    : 'مهلة فحص الوحدة قبل فك التأمين: ${_formatRemainingDuration(_inspectionRemaining!)} (يظل الضمان والتأمين محجوزين لحين انتهاء الفحص).')
                                : 'الحجز في فترة فحص المغادرة (120 دقيقة) ويظل التأمين محجوزاً بالضمان.',
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: AppTheme.warningColor,
                            ),
                          ),
                        ],
                        if (_booking.status == 'DISPUTED' ||
                            _booking.rentEscrowStatus.toUpperCase() ==
                                'FROZEN_FOR_DISPUTE' ||
                            _booking.depositHoldStatus.toUpperCase() ==
                                'FROZEN_FOR_DISPUTE') ...[
                          const SizedBox(height: 6),
                          const Text(
                            'تم تجميد أموال الإيجار والتأمين داخل حساب الضمان تلقائياً؛ يُمنع التحرير أو الصرف لأي طرف لحين قرار الإدارة.',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: AppTheme.errorColor,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
            if (canVerifyHandover) ...[
              const SizedBox(height: 14),
              if (isBookingOwner)
                RahalQrCodeWidget(
                  bookingId: _booking.id,
                  phase: _booking.canCheckIn ? 'CHECK_IN' : 'CHECK_OUT',
                  tokenPayload: activeQr,
                  otpCode: activeOtp.isNotEmpty
                      ? activeOtp
                      : 'بانتظار رمز الخادم',
                  title: _booking.canCheckIn
                      ? 'مصافحة #1 (للمالك): رمز QR و كود تسليم الشقة'
                      : 'مصافحة #2 (للمالك): رمز QR و كود إخلاء الطرف',
                  subtitle: _booking.canCheckIn
                      ? 'أظهر هذا الرمز أو الرقم للمستأجر عند تسليم المفتاح؛ يقوم المستأجر بمسحه أو إدخاله من حسابه لتوثيق الاستلام.'
                      : 'لا تُظهر هذا الرمز للمستأجر إلا بعد فحص الشقة واستلام المفتاح والتأكد من خلوها من التلفيات.',
                  accentColor: _booking.canCheckIn
                      ? AppTheme.primaryColor
                      : AppTheme.successColor,
                )
              else
                RahalLuxuryCard(
                  borderColor: (_booking.canCheckIn
                          ? AppTheme.primaryColor
                          : AppTheme.successColor)
                      .withValues(alpha: 0.35),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              gradient: _booking.canCheckIn
                                  ? AppTheme.primaryButtonGradient
                                  : AppTheme.brandAccentGradient,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: const Icon(
                              LucideIcons.scanQrCode,
                              color: Colors.white,
                              size: 20,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  _booking.canCheckIn
                                      ? 'توثيق استلام الشقة من صاحب الشقة'
                                      : 'توثيق المغادرة وإخلاء الطرف من صاحب الشقة',
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w800,
                                    color: AppTheme.textPrimary,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  _booking.canCheckIn
                                      ? 'اطلب من صاحب الشقة إظهار رمز الـ QR أو الرقم السري عند الاستلام وأدخله هنا لتفعيل الإقامة بأمان.'
                                      : 'بعد فحص الشقة وتسليم المفتاح، اطلب كود المغادرة أو امسح QR من هاتف صاحب الشقة لاسترداد التأمين فوراً.',
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    color: AppTheme.textSecondary,
                                    height: 1.4,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: _isBusy
                            ? null
                            : () async {
                                final scanned = await Navigator.of(
                                  context,
                                ).push<String>(
                                  MaterialPageRoute<String>(
                                    builder: (_) =>
                                        const QrCameraScannerScreen(),
                                  ),
                                );
                                if (scanned != null &&
                                    scanned.trim().isNotEmpty &&
                                    mounted) {
                                  setState(() {
                                    _otpInputController.text = scanned.trim();
                                  });
                                  _showSnack(
                                    'تم مسح رمز QR بنجاح — اضغط تأكيد لإتمام المصافحة.',
                                  );
                                }
                              },
                        icon: const Icon(LucideIcons.scanQrCode, size: 16),
                        label: const Text('مسح رمز QR بالكاميرا'),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _otpInputController,
                              enabled: !_isBusy,
                              decoration: const InputDecoration(
                                labelText: 'كود صاحب الشقة أو QR الممسوح',
                                hintText: 'أدخل الرقم (6 أرقام) أو الصق QR Token',
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          OutlinedButton.icon(
                            onPressed: _isBusy
                                ? null
                                : () async {
                                    final clip = await Clipboard.getData(
                                      'text/plain',
                                    );
                                    final pasted = clip?.text?.trim() ?? '';
                                    if (pasted.isNotEmpty) {
                                      _otpInputController.text = pasted;
                                    }
                                  },
                            icon: const Icon(LucideIcons.clipboardPaste, size: 15),
                            label: const Text('لصق'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      RahalGradientButton(
                        label: _booking.canCheckIn
                            ? 'تأكيد استلام المفتاح (Check-In)'
                            : 'تأكيد المغادرة ورد التأمين (Check-Out)',
                        icon: LucideIcons.shieldCheck,
                        isLoading: _isBusy,
                        gradient: _booking.canCheckIn
                            ? AppTheme.primaryButtonGradient
                            : AppTheme.brandAccentGradient,
                        onPressed: _isBusy
                            ? null
                            : () => _booking.canCheckIn
                                ? _verifyCheckInOtp()
                                : _verifyCheckOutOtp(),
                      ),
                    ],
                  ),
                ),
            ],
            const SizedBox(height: 14),
            if (_booking.status == 'DISPUTED' || _booking.disputeId != null) ...[
              PoliceReportLinkingCard(
                disputeOrBookingId: _booking.disputeId ?? _booking.id,
                caseRef: _booking.policeReportNumber,
                onUpdated: (_) => _refreshBooking(),
              ),
              const SizedBox(height: 14),
            ],
            RahalLuxuryCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Row(
                        children: [
                          Icon(
                            LucideIcons.wallet,
                            size: 18,
                            color: AppTheme.primaryColor,
                          ),
                          SizedBox(width: 8),
                          Text(
                            'دفتر القيود المحاسبية للحجز (Ledger)',
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ],
                      ),
                      Text(
                        '${_ledgerEntries.length} قيود',
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.primaryDark,
                        ),
                      ),
                    ],
                  ),
                  const Divider(height: 16),
                  if (_isLoadingLedger)
                    const Center(
                      child: Padding(
                        padding: EdgeInsets.all(8),
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    )
                  else if (_ledgerEntries.isEmpty)
                    const Text(
                      'لا توجد قيود مالية مسجلة لهذا الحجز حتى الآن.',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                      ),
                    )
                  else
                    ..._ledgerEntries.map((entry) {
                      final isCredit = entry.direction == 'CREDIT';
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          children: [
                            Icon(
                              isCredit
                                  ? LucideIcons.arrowDownLeft
                                  : LucideIcons.arrowUpRight,
                              size: 15,
                              color: isCredit
                                  ? AppTheme.successColor
                                  : AppTheme.errorColor,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    entry.descriptionAr.isNotEmpty
                                        ? entry.descriptionAr
                                        : entry.type,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  Text(
                                    '${entry.type} • ${entry.createdAt}',
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      color: AppTheme.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  '${isCredit ? '+' : '-'}${entry.amountEgp.toStringAsFixed(0)} ج.م',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: isCredit
                                        ? AppTheme.successColor
                                        : AppTheme.errorColor,
                                  ),
                                ),
                                Text(
                                  'الرصيد: ${entry.balanceAfterEgp.toStringAsFixed(0)} ج.م',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    color: AppTheme.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    }),
                ],
              ),
            ),
            if (_booking.isContractIssued) ...[
              const SizedBox(height: 14),
              CryptographicSealsCard(
                bookingId: _booking.id,
                caseRef: _booking.policeReportNumber,
                contractId: 'RAHAL-EG-${_booking.id.length >= 8 ? _booking.id.substring(0, 8).toUpperCase() : _booking.id.toUpperCase()}',
                contractHashSha256: _booking.contractHashSha256,
                renterSignatureHash: _booking.guestSignatureHash,
                ownerSignatureHash: _booking.hostSignatureHash,
                evidenceSealHash: _booking.evidenceSealHash,
                policeReportNumber: _booking.policeReportNumber,
              ),
            ],
            const SizedBox(height: 14),
            RahalLuxuryCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'الأدوات القانونية وإجراءات الإقامة',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                  ),
                  if (!_booking.isContractIssued) ...[
                    const SizedBox(height: 6),
                    const Text(
                      'لا يصدر العقد الإيجاري الموثق ولا يُتاح تحرير محضر واقعة إلا بعد إتمام مصافحة استلام الشقة فعلياً (Check-In). يمكنك مراجعة الشروط والبنود العامة قبل الاستلام.',
                      style: TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      if (_booking.isContractIssued)
                        OutlinedButton.icon(
                          onPressed: _isBusy ? null : _openContractModal,
                          icon: const Icon(LucideIcons.fileText, size: 18),
                          label: const Text('عرض العقد الإيجاري الموثق'),
                        )
                      else
                        OutlinedButton.icon(
                          onPressed: _isBusy
                              ? null
                              : () async {
                                  final repo =
                                      context.read<BookingRepository>();
                                  String termsText = '';
                                  try {
                                    termsText =
                                        await repo.getContractTemplateText();
                                  } catch (_) {}
                                  if (!context.mounted) return;
                                  await showDialog<void>(
                                    context: context,
                                    builder: (ctx) => AlertDialog(
                                      title: const Text(
                                        'الشروط والبنود العامة قبل الاستلام',
                                      ),
                                      content: ConstrainedBox(
                                        constraints: const BoxConstraints(
                                          maxWidth: 500,
                                          maxHeight: 380,
                                        ),
                                        child: SingleChildScrollView(
                                          child: Text(
                                            termsText.trim().isNotEmpty
                                                ? termsText
                                                : 'تُطبق شروط وأحكام الإقامة الموثقة بقانون ٤ لسنة ١٩٩٦، ويصدر العقد النهائي الموثق فور إتمام مصافحة استلام الوحدة.',
                                            style: const TextStyle(
                                              fontSize: 12.5,
                                              height: 1.6,
                                            ),
                                          ),
                                        ),
                                      ),
                                      actions: [
                                        FilledButton(
                                          onPressed: () =>
                                              Navigator.of(ctx).pop(),
                                          child: const Text('إغلاق'),
                                        ),
                                      ],
                                    ),
                                  );
                                },
                          icon: const Icon(LucideIcons.scrollText, size: 18),
                          label: const Text('الشروط والبنود قبل الاستلام'),
                        ),
                      OutlinedButton.icon(
                        onPressed: _isBusy ? null : _openCsrVoucherDialog,
                        icon: const Icon(LucideIcons.heartHandshake, size: 18),
                        label: const Text('إصدار قسيمة دعم مجتمعي CSR'),
                      ),
                      if (_booking.canCheckOut && !isBookingOwner)
                        OutlinedButton.icon(
                          onPressed: _isBusy ? null : _openExtendStayDialog,
                          icon: const Icon(LucideIcons.circlePlus, size: 18),
                          label: const Text('تمديد الإقامة'),
                        ),
                      if (_booking.status == 'CHECKED_IN' && !isBookingOwner)
                        OutlinedButton.icon(
                          onPressed: _isBusy
                              ? null
                              : () => _executeAction(
                                    () => context
                                        .read<BookingRepository>()
                                        .unilateralCheckout(_booking.id),
                                    successMessage:
                                        'تم تسجيل المغادرة الأحادي وبانتظار مراجعة المضيف.',
                                  ),
                          icon: const Icon(LucideIcons.logOut, size: 18),
                          label: const Text('تسجيل مغادرة أحادي'),
                        ),
                      if (_booking.canCancel && !isBookingOwner)
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppTheme.errorColor,
                          ),
                          onPressed: _isBusy
                              ? null
                              : () => _executeAction(
                                    () => context
                                        .read<BookingRepository>()
                                        .cancelBooking(
                                          bookingId: _booking.id,
                                          currentStatus: _booking.status,
                                          checkInDateIso: _booking.checkInDate,
                                        ),
                                    successMessage: 'تم إلغاء الحجز بنجاح.',
                                  ),
                          icon: const Icon(LucideIcons.circleX, size: 18),
                          label: const Text('إلغاء الحجز'),
                        ),
                      if (_booking.isDisputeWindowOpen) ...[
                        if (isBookingOwner &&
                            (_booking.status == 'CHECKED_IN' ||
                                _booking.status ==
                                    'CHECKOUT_PENDING_INSPECTION'))
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppTheme.errorColor,
                            ),
                            onPressed: _isBusy
                                ? null
                                : () => _openDisputeOrClaimDialog(
                                      isDamageClaim: true,
                                    ),
                            icon: const Icon(LucideIcons.shieldAlert, size: 18),
                            label: const Text('مطالبة تلفيات على التأمين'),
                          ),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppTheme.errorColor,
                          ),
                          onPressed: _isBusy
                              ? null
                              : () => _openDisputeOrClaimDialog(
                                    isDamageClaim: false,
                                  ),
                          icon: const Icon(LucideIcons.gavel, size: 18),
                          label: const Text('تحرير محضر واقعة ورفع نزاع'),
                        ),
                      ],
                      if (_booking.status == 'DISPUTED' ||
                          (_booking.disputeId != null &&
                              _booking.disputeId!.isNotEmpty))
                        OutlinedButton.icon(
                          onPressed: _isBusy ? null : _openPoliceKitAndVerify,
                          icon: const Icon(LucideIcons.siren, size: 18),
                          label: const Text('حزمة محضر الشرطة PDF والتحقق الجنائي'),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),
            const RahalGlobalFooter(),
          ],
        ),
      ),
    );
  }
}
