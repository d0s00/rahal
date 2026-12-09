import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/utils/file_saver_helper.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../../core/widgets/rahal_video_player_widget.dart';
import '../data/bookings_engine_data.dart';

// --- Merged from booking_widgets.dart ---
// --- Merged from digital_contract_sheet.dart ---
// مكوّن واجهة مخصص لميزة الحجوزات والضمان والتسليم: جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// عارض العقد الإيجاري الموثق بصيغة بشرية واضحة (أطراف التعاقد وصورهم، الوحدة والعنوان المفكوك تشفيره، البنود القانونية، وتحميل PDF)
/// مع طيّ البصمات التشفيرية كمرجع ثانوي.
Future<void> showDigitalContractDialog(
  BuildContext context, {
  required String bookingId,
  DigitalContractModel? preloadedContract,
  BookingModel? fallbackBooking,
}) async {
  final repo = context.read<BookingRepository>();
  final messenger = ScaffoldMessenger.of(context);
  DigitalContractModel contract;
  try {
    contract = preloadedContract ?? await repo.getBookingContract(bookingId);
  } catch (e) {
    if (!context.mounted) return;
    messenger.showSnackBar(
      SnackBar(
        content: Text(DioClient.extractErrorMessage(e)),
        backgroundColor: AppTheme.errorColor,
      ),
    );
    return;
  }

  if (!context.mounted) return;
  final hostName = contract.hostName.isNotEmpty
      ? contract.hostName
      : (fallbackBooking?.hostName ?? 'المالك الموثق');
  final guestName = contract.guestName.isNotEmpty
      ? contract.guestName
      : (fallbackBooking?.guestName ?? 'المستأجر الموثق');
  final propertyTitle = contract.propertyTitle.isNotEmpty
      ? contract.propertyTitle
      : (fallbackBooking?.propertyTitle ?? 'وحدة سكنية موثقة');
  final address = contract.propertyExactAddress.isNotEmpty
      ? contract.propertyExactAddress
      : (fallbackBooking?.unlockedExactAddress.isNotEmpty == true
          ? fallbackBooking!.unlockedExactAddress
          : (fallbackBooking?.safeZoneName ?? 'عنوان موثق'));
  final checkIn = contract.checkInDate.isNotEmpty
      ? contract.checkInDate
      : (fallbackBooking?.checkInDate ?? '');
  final checkOut = contract.checkOutDate.isNotEmpty
      ? contract.checkOutDate
      : (fallbackBooking?.checkOutDate ?? '');
  final grossRent = contract.grossRentEgp > 0
      ? contract.grossRentEgp
      : (fallbackBooking?.grossRent ?? 0);
  final deposit = contract.securityDepositEgp > 0
      ? contract.securityDepositEgp
      : (fallbackBooking?.securityDeposit ?? 0);
  final netHost = contract.netHostRentEgp > 0
      ? contract.netHostRentEgp
      : (fallbackBooking?.netHostRent ?? 0);
  final ownerRules = contract.ownerRulesSnapshot.isNotEmpty
      ? contract.ownerRulesSnapshot
      : (fallbackBooking?.ownerRulesSnapshot ?? const <String>[]);

  await showDialog<void>(
    context: context,
    builder: (ctx) => Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 20),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 640, maxHeight: 740),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [Color(0xFF0F172A), Color(0xFF0284C7)],
                ),
                borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
              ),
              child: Row(
                children: [
                  const Icon(LucideIcons.scale, color: Colors.white, size: 22),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          contract.contractTitleAr,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${contract.contractVersionLabel.isNotEmpty ? '${contract.contractVersionLabel} • ' : ''}${contract.contractLawReferenceAr}',
                          style: const TextStyle(
                            color: Color(0xFFBAE6FD),
                            fontSize: 10.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(ctx).pop(),
                    icon: const Icon(LucideIcons.x, color: Colors.white, size: 18),
                  ),
                ],
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (contract.contractPreambleAr.isNotEmpty) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.iceBackground,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.borderSkyStrong),
                        ),
                        child: Text(
                          contract.contractPreambleAr,
                          style: const TextStyle(fontSize: 12, height: 1.55),
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    // Parties Cards with Avatars
                    _PartyCard(
                      roleLabel: 'الطرف الأول — المؤجر (المالك)',
                      name: hostName,
                      avatarUrl: contract.hostAvatarUrl,
                      isVerified: contract.hostIsKycVerified,
                      phone: contract.hostPhone,
                      signedBadge: contract.isHostSigned
                          ? 'وقّع إلكترونياً ✓'
                          : 'بانتظار اعتماد المالك',
                      signedPositive: contract.isHostSigned,
                    ),
                    const SizedBox(height: 8),
                    _PartyCard(
                      roleLabel: 'الطرف الثاني — المستأجر (النزيل)',
                      name: guestName,
                      avatarUrl: contract.guestAvatarUrl,
                      isVerified: contract.guestIsKycVerified,
                      phone: contract.guestPhone,
                      nationalIdMasked: contract.guestNationalIdMasked,
                      signedBadge: 'وقّع إلكترونياً ✓',
                      signedPositive: true,
                    ),
                    const SizedBox(height: 12),
                    // Property & Decrypted Address + Dates & Financials
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF8FAFC),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            propertyTitle,
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Icon(LucideIcons.mapPin,
                                  size: 14, color: AppTheme.successColor),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  'العنوان: $address${contract.governorate.isNotEmpty ? ' — ${contract.governorate}' : ''}',
                                  style: const TextStyle(fontSize: 12),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          if (checkIn.isNotEmpty || checkOut.isNotEmpty)
                            Text(
                              'فترة الإيجار: $checkIn ← $checkOut (${contract.nightsCount} ليالٍ) • الغرف: ${contract.roomsBooked}',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: [
                              _MetricChip('الإيجار الإجمالي',
                                  '${grossRent.toStringAsFixed(2)} ج.م'),
                              _MetricChip('مبلغ التأمين',
                                  '${deposit.toStringAsFixed(2)} ج.م'),
                              if (netHost > 0)
                                _MetricChip('صافي المالك',
                                    '${netHost.toStringAsFixed(2)} ج.م'),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    // Legal Clauses
                    const Text(
                      'البنود والشروط القانونية الملزمة',
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.primaryDark,
                      ),
                    ),
                    const SizedBox(height: 6),
                    if (contract.clauses.isNotEmpty)
                      ...contract.clauses.map(
                        (cl) => Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFE2E8F0)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'البند (${cl.clauseNumber}) — ${cl.titleAr}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.primaryColor,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                cl.bodyAr,
                                style: const TextStyle(fontSize: 12, height: 1.5),
                              ),
                            ],
                          ),
                        ),
                      )
                    else
                      Text(
                        contract.legalTextAr.isNotEmpty
                            ? contract.legalTextAr
                            : 'عقد إيجار موثق طبقاً لأحكام القانون رقم ٤ لسنة ١٩٩٦.',
                        style: const TextStyle(fontSize: 12.5, height: 1.6),
                      ),
                    if (ownerRules.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFFBEB),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFFDE68A)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'شروط المالك وقواعد المنزل المتفق عليها:',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF92400E),
                              ),
                            ),
                            const SizedBox(height: 4),
                            ...ownerRules.map(
                              (r) => Text(
                                '• $r',
                                style: const TextStyle(fontSize: 12, height: 1.45),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    // Secondary collapsed technical metadata
                    Theme(
                      data: Theme.of(ctx).copyWith(dividerColor: Colors.transparent),
                      child: ExpansionTile(
                        tilePadding: const EdgeInsets.symmetric(horizontal: 10),
                        collapsedBackgroundColor: const Color(0xFFF1F5F9),
                        backgroundColor: const Color(0xFFF8FAFC),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        collapsedShape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        leading: const Icon(
                          LucideIcons.fingerprint,
                          size: 16,
                          color: AppTheme.successColor,
                        ),
                        title: const Text(
                          'بيانات التحقق التشفيري والتوقيع الرقمي (مرجع ثانوي)',
                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700),
                        ),
                        childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                        children: [
                          if (contract.signedAt.isNotEmpty)
                            Align(
                              alignment: AlignmentDirectional.centerStart,
                              child: Text(
                                'تاريخ التوثيق: ${contract.signedAt}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: AppTheme.textSecondary,
                                ),
                              ),
                            ),
                          if (contract.contractHashSha256.isNotEmpty)
                            SelectableText(
                              'SHA-256: ${contract.contractHashSha256}',
                              textDirection: TextDirection.ltr,
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 10.5,
                              ),
                            ),
                          if (contract.guestSignatureHash.isNotEmpty)
                            SelectableText(
                              'Guest Sig: ${contract.guestSignatureHash}',
                              textDirection: TextDirection.ltr,
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 10.5,
                              ),
                            ),
                          if (contract.hostSignatureHash.isNotEmpty)
                            SelectableText(
                              'Host Sig: ${contract.hostSignatureHash}',
                              textDirection: TextDirection.ltr,
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 10.5,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
              decoration: const BoxDecoration(
                border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
              ),
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                alignment: WrapAlignment.end,
                children: [
                  FilledButton.icon(
                    onPressed: () async {
                      try {
                        final bytes = await repo.downloadContractPdf(bookingId);
                        final saved = await saveDownloadedFile(
                          bytes: bytes,
                          filename: 'rahal-contract-$bookingId.pdf',
                        );
                        messenger.showSnackBar(
                          SnackBar(
                            content: Text('تم تحميل العقد الرسمي PDF بنجاح: $saved'),
                            backgroundColor: AppTheme.successColor,
                          ),
                        );
                      } catch (e) {
                        messenger.showSnackBar(
                          SnackBar(
                            content: Text(DioClient.extractErrorMessage(e)),
                            backgroundColor: AppTheme.errorColor,
                          ),
                        );
                      }
                    },
                    icon: const Icon(LucideIcons.download, size: 15),
                    label: const Text('تحميل العقد PDF'),
                  ),
                  OutlinedButton.icon(
                    onPressed: () async {
                      try {
                        final bytes = await repo.downloadContractPdf(bookingId);
                        await shareDownloadedFile(
                          bytes: bytes,
                          filename: 'rahal-contract-$bookingId.pdf',
                          text: 'عقد الإيجار الإلكتروني الموثق — $propertyTitle',
                        );
                      } catch (e) {
                        messenger.showSnackBar(
                          SnackBar(
                            content: Text(DioClient.extractErrorMessage(e)),
                            backgroundColor: AppTheme.errorColor,
                          ),
                        );
                      }
                    },
                    icon: const Icon(LucideIcons.share2, size: 15),
                    label: const Text('مشاركة PDF'),
                  ),
                  if (contract.contractHashSha256.isNotEmpty)
                    TextButton(
                      onPressed: () {
                        Clipboard.setData(
                          ClipboardData(text: contract.contractHashSha256),
                        );
                        messenger.showSnackBar(
                          const SnackBar(
                            content: Text('تم نسخ المرجع التشفيري للعقد'),
                          ),
                        );
                      },
                      child: const Text('نسخ المرجع'),
                    ),
                  TextButton(
                    onPressed: () => Navigator.of(ctx).pop(),
                    child: const Text('إغلاق'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _PartyCard extends StatelessWidget {
  final String roleLabel;
  final String name;
  final String? avatarUrl;
  final bool isVerified;
  final String phone;
  final String? nationalIdMasked;
  final String signedBadge;
  final bool signedPositive;

  const _PartyCard({
    required this.roleLabel,
    required this.name,
    this.avatarUrl,
    required this.isVerified,
    required this.phone,
    this.nationalIdMasked,
    required this.signedBadge,
    required this.signedPositive,
  });

  @override
  Widget build(BuildContext context) {
    final initial = name.trim().isNotEmpty ? name.trim().substring(0, 1) : 'م';
    return Container(
      padding: const EdgeInsets.all(11),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          if (avatarUrl != null && avatarUrl!.trim().isNotEmpty)
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SafeNetworkImage(
                imagePath: avatarUrl,
                width: 44,
                height: 44,
                fit: BoxFit.cover,
              ),
            )
          else
            Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: AppTheme.primaryColor.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                initial,
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 16,
                  color: AppTheme.primaryColor,
                ),
              ),
            ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  roleLabel,
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    color: AppTheme.primaryColor,
                  ),
                ),
                Text(
                  name,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 3),
                Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    _MiniStatusPill(
                      text: isVerified ? 'موثوق' : 'غير موثوق',
                      positive: isVerified,
                    ),
                    _MiniStatusPill(
                      text: signedBadge,
                      positive: signedPositive,
                    ),
                  ],
                ),
                if (phone.isNotEmpty || (nationalIdMasked ?? '').isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    [
                      if ((nationalIdMasked ?? '').isNotEmpty)
                        'الرقم القومي: $nationalIdMasked',
                      if (phone.isNotEmpty) 'الهاتف: $phone',
                    ].join(' • '),
                    style: const TextStyle(
                      fontSize: 11,
                      color: AppTheme.textSecondary,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MiniStatusPill extends StatelessWidget {
  final String text;
  final bool positive;

  const _MiniStatusPill({required this.text, required this.positive});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: positive ? const Color(0xFFDCFCE7) : const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w800,
          color: positive ? const Color(0xFF166534) : AppTheme.textSecondary,
        ),
      ),
    );
  }
}

class _MetricChip extends StatelessWidget {
  final String label;
  final String value;

  const _MetricChip(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFFBAE6FD)),
      ),
      child: Text(
        '$label: $value',
        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
      ),
    );
  }
}

// --- Merged from order_tracking_stepper.dart ---
// مكوّن واجهة مخصص لميزة الحجوزات والضمان والتسليم (OrderTrackingStepper): جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// شريط تتبع مراحل دورة حياة الحجز الخمس (`OrderTrackingStepper.tsx`).
/// 5-stage visual progress bar mirroring React Active Stay lifecycle.
class OrderTrackingStepper extends StatelessWidget {
  final int currentStageIndex;
  final String bookingStatus;

  const OrderTrackingStepper({
    super.key,
    required this.currentStageIndex,
    required this.bookingStatus,
  });

  static const List<({String title, IconData icon})> _stages = [
    (title: 'إرسال الطلب', icon: LucideIcons.send),
    (title: 'موافقة المضيف', icon: LucideIcons.badgeCheck),
    (title: 'حماية الضمان', icon: LucideIcons.lock),
    (title: 'استلام المفتاح', icon: LucideIcons.qrCode),
    (title: 'إخلاء ورد التأمين', icon: LucideIcons.circleCheck),
  ];

  @override
  Widget build(BuildContext context) {
    final isDisputed = bookingStatus == 'DISPUTED';
    final isCancelled =
        bookingStatus == 'CANCELLED' || bookingStatus == 'EXPIRED';

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      borderColor: isDisputed
          ? AppTheme.errorBorder
          : isCancelled
              ? AppTheme.slateBorder
              : AppTheme.borderSkyStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(LucideIcons.trendingUp, color: AppTheme.primaryColor),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  isDisputed
                      ? 'متابعة الحالة: الحجز قيد المراجعة التحكيمية وتجميد الضمان'
                      : 'مراحل تتبع الحجز والضمان المالي',
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w800,
                    color: isDisputed ? AppTheme.errorColor : AppTheme.textPrimary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: List.generate(_stages.length, (i) {
              final stageNum = i + 1;
              final completed = !isCancelled && currentStageIndex >= stageNum;
              final stage = _stages[i];
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: completed
                      ? (isDisputed && stageNum >= 4
                          ? AppTheme.errorTint
                          : AppTheme.primaryLight)
                      : AppTheme.scaffoldBackground,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: completed
                        ? (isDisputed && stageNum >= 4
                            ? AppTheme.errorBorder
                            : AppTheme.primaryColor)
                        : AppTheme.slateBorder,
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      stage.icon,
                      size: 15,
                      color: completed
                          ? (isDisputed && stageNum >= 4
                              ? AppTheme.errorColor
                              : AppTheme.primaryDark)
                          : AppTheme.textSecondary,
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Text(
                        '$stageNum. ${stage.title}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight:
                              completed ? FontWeight.w800 : FontWeight.w600,
                          color: completed
                              ? AppTheme.textPrimary
                              : AppTheme.textSecondary,
                        ),
                      ),
                    ),
                  ],
                ),
              );
            }),
          ),
        ],
      ),
    );
  }
}

// --- Merged from police_report_kit_dialog.dart ---
// مكوّن واجهة مخصص لميزة الحجوزات والضمان والتسليم: جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// نافذة موحدة لعرض حقيبة محضر الشرطة الجنائي، التحقق من بصمة SHA-256،
/// وتنزيل أو مشاركة مستند PDF الرسمي المولد من الخادم.
Future<void> showPoliceReportKitDialog(
  BuildContext context, {
  required String bookingId,
}) async {
  final messenger = ScaffoldMessenger.of(context);
  final repo = context.read<BookingRepository>();

  try {
    final PoliceReportKitModel kit = await repo.getPoliceReportKit(bookingId);
    HashVerificationModel? hashResult;
    if (kit.sha256Hash.isNotEmpty) {
      try {
        hashResult = await repo.verifyDocumentHash(kit.sha256Hash);
      } catch (e) {
        debugPrint('Police kit hash verification notice: $e');
      }
    }
    if (!context.mounted) return;

    await showDialog<void>(
      context: context,
      builder: (ctx) {
        bool isDownloading = false;
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            Future<void> handlePdf({required bool share}) async {
              if (isDownloading) return;
              setDialogState(() => isDownloading = true);
              try {
                final bytes = await repo.downloadPoliceReportPdf(bookingId);
                final safeRef = kit.referenceNumber.isNotEmpty
                    ? kit.referenceNumber.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '')
                    : 'EG-FORENSIC-${bookingId.toUpperCase()}';
                final filename = '$safeRef.pdf';
                if (share) {
                  await shareDownloadedFile(
                    bytes: bytes,
                    filename: filename,
                    text: 'محضر الشرطة الجنائي الموثق — ${kit.referenceNumber}',
                  );
                } else {
                  final saved = await saveDownloadedFile(
                    bytes: bytes,
                    filename: filename,
                  );
                  messenger
                    ..hideCurrentSnackBar()
                    ..showSnackBar(
                      SnackBar(
                        content: Text('تم تحميل وفتح محضر الشرطة PDF: $saved'),
                        backgroundColor: AppTheme.successColor,
                      ),
                    );
                }
              } catch (e) {
                messenger
                  ..hideCurrentSnackBar()
                  ..showSnackBar(
                    SnackBar(
                      content: Text(DioClient.extractErrorMessage(e)),
                      backgroundColor: AppTheme.errorColor,
                    ),
                  );
              } finally {
                if (ctx.mounted) setDialogState(() => isDownloading = false);
              }
            }

            return AlertDialog(
              title: const Row(
                children: [
                  Icon(LucideIcons.siren, color: AppTheme.errorColor, size: 20),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'حزمة محضر الشرطة الجنائي الرسمي',
                      style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
              content: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: SelectableText(
                            'المرجع: ${kit.referenceNumber}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              color: AppTheme.primaryDark,
                              fontSize: 13.5,
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'نسخ رقم المحضر المرجعي',
                          icon: const Icon(LucideIcons.copy, size: 16),
                          onPressed: () {
                            Clipboard.setData(
                              ClipboardData(text: kit.referenceNumber),
                            );
                            messenger
                              ..hideCurrentSnackBar()
                              ..showSnackBar(
                                const SnackBar(
                                  content: Text('تم نسخ رقم المحضر المرجعي'),
                                  backgroundColor: AppTheme.primaryColor,
                                ),
                              );
                          },
                        ),
                      ],
                    ),
                    if (hashResult != null) ...[
                      const SizedBox(height: 6),
                      RahalTrustBadge(
                        variant: hashResult.verified
                            ? RahalBadgeVariant.verified
                            : RahalBadgeVariant.warning,
                        label: hashResult.verified
                            ? 'بصمة موثقة: ${hashResult.documentTypeLabelAr}'
                            : 'بانتظار المطابقة التشفيرية',
                      ),
                    ],
                    const SizedBox(height: 10),
                    _KitRow(label: 'الوحدة', value: kit.propertyTitle),
                    if (kit.governorateAr.isNotEmpty || kit.safeZoneNameAr.isNotEmpty)
                      _KitRow(
                        label: 'النطاق',
                        value: '${kit.governorateAr} — ${kit.safeZoneNameAr}',
                      ),
                    if (kit.exactAddressAr.isNotEmpty)
                      _KitRow(label: 'العنوان الموثق', value: kit.exactAddressAr),
                    if (kit.checkInDate.isNotEmpty)
                      _KitRow(
                        label: 'الإقامة',
                        value:
                            '${kit.checkInDate} → ${kit.checkOutDate} (${kit.nightsCount} ليالٍ)',
                      ),
                    _KitRow(
                      label: 'المالك',
                      value: kit.hostPhone.isNotEmpty
                          ? '${kit.hostName} (${kit.hostPhone})'
                          : kit.hostName,
                    ),
                    _KitRow(
                      label: 'النزيل',
                      value: kit.guestPhone.isNotEmpty
                          ? '${kit.guestName} (${kit.guestPhone})'
                          : kit.guestName,
                    ),
                    if (kit.guestNationalIdMasked.isNotEmpty)
                      _KitRow(label: 'حالة الهوية', value: kit.guestNationalIdMasked),
                    if (kit.securityDepositEgp > 0 || kit.claimedAmountEgp > 0)
                      _KitRow(
                        label: 'الضمان / المطالبة',
                        value:
                            'تأمين مجمد: ${kit.securityDepositEgp.toStringAsFixed(0)} ج.م • المطالبة: ${kit.claimedAmountEgp.toStringAsFixed(0)} ج.م',
                      ),
                    if (kit.disputeStatus.isNotEmpty)
                      _KitRow(label: 'حالة النزاع', value: kit.disputeStatus),
                    _KitRow(
                      label: 'صفة الشاكي',
                      value: kit.complainantRole == 'GUEST'
                          ? 'المستأجر / النزيل'
                          : 'المالك / المضيف',
                    ),
                    if (kit.incidentCategoryLabelAr.isNotEmpty)
                      _KitRow(
                        label: 'تصنيف الواقعة',
                        value: kit.incidentCategoryLabelAr,
                      ),
                    if (kit.resolutionType.isNotEmpty)
                      _KitRow(label: 'قرار التحكيم', value: kit.resolutionType),
                    if (kit.adminNotes.isNotEmpty)
                      _KitRow(label: 'ملاحظات الإدارة', value: kit.adminNotes),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.iceBackground,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: Text(
                        kit.disputeReasonAr.isNotEmpty
                            ? kit.disputeReasonAr
                            : kit.legalSummaryAr,
                        style: const TextStyle(fontSize: 12, height: 1.5),
                      ),
                    ),
                    if (kit.violatedHouseRules.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFF1F2),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: const Color(0xFFFDA4AF)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'شروط المالك الخاصة المخالفة بالعقد:',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF9F1239),
                              ),
                            ),
                            const SizedBox(height: 4),
                            ...kit.violatedHouseRules.map(
                              (r) => Text(
                                '• $r',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: Color(0xFF881337),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    if (kit.sha256Hash.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      SelectableText(
                        'SHA-256: ${kit.sha256Hash}',
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontFamily: 'monospace',
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ],
                    if (kit.liveEvidencePhotos.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Text(
                        'صور الأدلة المرفقة (${kit.liveEvidencePhotos.length}):',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: kit.liveEvidencePhotos.map((url) {
                          if (isVideoMediaUrl(url)) {
                            return SizedBox(
                              width: 260,
                              child: RahalVideoPlayerWidget(
                                videoUrl: url,
                                maxHeight: 170,
                              ),
                            );
                          }
                          return ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: SafeNetworkImage(
                              imagePath: url,
                              width: 72,
                              height: 72,
                              fit: BoxFit.cover,
                            ),
                          );
                        }).toList(),
                      ),
                    ],
                  ],
                ),
              ),
              actions: [
                FilledButton.icon(
                  onPressed: isDownloading ? null : () => handlePdf(share: false),
                  icon: isDownloading
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(LucideIcons.download, size: 15),
                  label: Text(
                    isDownloading ? 'جاري التجهيز...' : 'تحميل وفتح PDF الرسمي',
                  ),
                ),
                OutlinedButton.icon(
                  onPressed: isDownloading ? null : () => handlePdf(share: true),
                  icon: const Icon(LucideIcons.share2, size: 15),
                  label: const Text('مشاركة PDF'),
                ),
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: const Text('إغلاق'),
                ),
              ],
            );
          },
        );
      },
    );
  } catch (e) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
  }
}

class _KitRow extends StatelessWidget {
  final String label;
  final String value;

  const _KitRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    if (value.trim().isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: RichText(
        text: TextSpan(
          style: const TextStyle(fontSize: 12, color: AppTheme.textPrimary),
          children: [
            TextSpan(
              text: '$label: ',
              style: const TextStyle(
                fontWeight: FontWeight.w800,
                color: AppTheme.textSecondary,
              ),
            ),
            TextSpan(text: value),
          ],
        ),
      ),
    );
  }
}
