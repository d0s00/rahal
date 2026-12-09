import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/guards/role_guard.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../../core/widgets/rahal_video_player_widget.dart';
import '../../member_3_bookings_engine/presentation/booking_widgets.dart';
import '../../member_6_admin_governance/data/admin_governance_data.dart';
import '../../member_6_admin_governance/logic/admin_governance_cubit.dart';
import 'verification_widgets.dart';

// --- Merged from admin_dispute_detail_screen.dart ---
// شاشة في ميزة لوحة الإدارة والحوكمة (RBAC) (AdminDisputeDetailScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة التحكيم وتفاصيل النزاع ومطالبة التأمين (`admin/disputes/[id]/page.tsx`).
/// Dispute Arbitration screen with Escrow breakdown, Forensic Police Kit & Resolution controls.
class AdminDisputeDetailScreen extends StatefulWidget {
  final AdminDisputeModel dispute;

  const AdminDisputeDetailScreen({super.key, required this.dispute});

  @override
  State<AdminDisputeDetailScreen> createState() =>
      _AdminDisputeDetailScreenState();
}

class _AdminDisputeDetailScreenState extends State<AdminDisputeDetailScreen> {
  String _resolutionAction = 'split_mediation';
  late final TextEditingController _hostAmountCtrl;
  late final TextEditingController _guestAmountCtrl;
  final _notesCtrl = TextEditingController();
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    final half = (widget.dispute.claimedAmount > 0
            ? widget.dispute.claimedAmount
            : widget.dispute.securityDepositEgp) /
        2;
    _hostAmountCtrl = TextEditingController(text: half.toStringAsFixed(0));
    _guestAmountCtrl = TextEditingController(text: half.toStringAsFixed(0));
  }

  @override
  void dispose() {
    _hostAmountCtrl.dispose();
    _guestAmountCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  double get _totalHeldEgp => widget.dispute.claimedAmount > 0
      ? widget.dispute.claimedAmount
      : widget.dispute.securityDepositEgp;

  void _selectResolutionAction(String action) {
    final total = _totalHeldEgp;
    final half = total / 2;
    setState(() {
      _resolutionAction = action;
      if (action == 'refund_to_guest') {
        _hostAmountCtrl.text = '0';
        _guestAmountCtrl.text = total.toStringAsFixed(0);
      } else if (action == 'pay_host_damages') {
        _hostAmountCtrl.text = total.toStringAsFixed(0);
        _guestAmountCtrl.text = '0';
      } else {
        _hostAmountCtrl.text = half.toStringAsFixed(0);
        _guestAmountCtrl.text = half.toStringAsFixed(0);
      }
    });
  }

  Future<void> _submitResolution() async {
    if (_submitting) return;
    final hostAmt = double.tryParse(_hostAmountCtrl.text.trim());
    final guestAmt = double.tryParse(_guestAmountCtrl.text.trim());
    if (_resolutionAction == 'split_mediation' ||
        _resolutionAction == 'partial_split') {
      final h = hostAmt ?? -1;
      final g = guestAmt ?? -1;
      if (h < 0 || g < 0 || (h + g) > (_totalHeldEgp + 0.01)) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'مبالغ التسوية غير صالحة: يجب أن تكون غير سالبة ولا يتجاوز مجموعها ${_totalHeldEgp.toStringAsFixed(0)} ج.م.',
            ),
            backgroundColor: AppTheme.errorColor,
          ),
        );
        return;
      }
    }
    setState(() => _submitting = true);
    try {
      if (widget.dispute.recordKind == 'DEPOSIT_CLAIM') {
        final decision = _resolutionAction == 'refund_to_guest'
            ? 'REJECTED_REFUND_GUEST'
            : _resolutionAction == 'pay_host_damages'
                ? 'APPROVED_HOST_AWARD'
                : 'PARTIAL_SETTLEMENT';
        final awarded = _resolutionAction == 'refund_to_guest'
            ? 0.0
            : _resolutionAction == 'pay_host_damages'
                ? _totalHeldEgp
                : (hostAmt ?? (_totalHeldEgp / 2));
        await context.read<AdminCubit>().resolveDepositClaim(
              claimId: widget.dispute.id,
              decision: decision,
              awardedAmountEgp: awarded,
              adminNotes: _notesCtrl.text.trim(),
            );
      } else {
        await context.read<AdminCubit>().resolveDispute(
              disputeId: widget.dispute.id,
              resolutionAction: _resolutionAction,
              hostAwardAmountEgp: hostAmt,
              guestRefundAmountEgp: guestAmt,
              adminNotes: _notesCtrl.text.trim(),
            );
      }
      if (!mounted) return;
      Navigator.of(context).pop();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _openPoliceKit() async {
    await showPoliceReportKitDialog(context, bookingId: widget.dispute.bookingId);
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.dispute;
    return RoleGuardWidget(
      allowedRoles: const ['SUPER_ADMIN'],
      requiredAnyPermissions: const ['manage_disputes'],
      screenNameAr: 'ملف التحكيم والنزاع',
      child: Scaffold(
        appBar: AppBar(title: const Text('تفاصيل النزاع والتحكيم')),
        body: ResponsiveConstrainedBox(
          maxWidth: 920,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              RahalHeaderBanner(
                badgeText: '${d.status} • ${d.recordKind}',
                badgeIcon: LucideIcons.gavel,
                badgeAccentColor: const Color(0xFFFCD34D),
                title: d.propertyTitle,
                subtitle:
                    'الحجز: ${d.bookingId} • من ${d.checkInDate} إلى ${d.checkOutDate}',
              ),
              const SizedBox(height: 14),
              CryptographicSealsCard(
                bookingId: d.bookingId,
                caseRef: d.caseRef ?? d.policeReportNumber,
                officialPoliceReportNumber: d.officialPoliceReportNumber,
                officialPoliceStationAr: d.officialPoliceStationAr,
                contractId: d.contractId,
                contractHashSha256: d.contractHashSha256,
                renterSignatureHash: d.renterSignatureHash,
                ownerSignatureHash: d.ownerSignatureHash,
                evidenceSealHash: d.evidenceBundleHash ?? d.evidenceSealHash,
                policeReportNumber: d.caseRef ?? d.policeReportNumber,
                initiallyExpanded: true,
                isAdminRoute: true,
              ),
              const SizedBox(height: 14),
              PoliceReportLinkingCard(
                disputeOrBookingId: d.id.isNotEmpty ? d.id : d.bookingId,
                caseRef: d.caseRef ?? d.policeReportNumber,
                initialOfficialNumber: d.officialPoliceReportNumber,
                initialPoliceStationAr: d.officialPoliceStationAr,
                initialReportDateIso: d.officialPoliceReportDate,
                initialRespondentDefenseAr: d.respondentDefenseAr,
              ),
              const SizedBox(height: 14),
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'السبب: ${d.reasonCode}',
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      d.description,
                      style: const TextStyle(fontSize: 13, height: 1.55),
                    ),
                    const Divider(height: 20),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        RahalTrustBadge(
                          variant: RahalBadgeVariant.error,
                          label:
                              'المبلغ المطالب به: ${d.claimedAmount.toStringAsFixed(0)} ج.م',
                        ),
                        RahalTrustBadge(
                          variant: RahalBadgeVariant.warning,
                          label:
                              'التأمين المحتجز: ${d.securityDepositEgp.toStringAsFixed(0)} ج.م',
                        ),
                        RahalTrustBadge(
                          variant: RahalBadgeVariant.safeZone,
                          label:
                              'صور الأدلة المرفقة: ${d.evidenceImageUrls.length}',
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    if (d.evidenceImageUrls.isNotEmpty) ...[
                      Text(
                        'معرض الأدلة الجنائية الموثقة (${d.evidenceImageUrls.length}):',
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 8),
                      ...d.evidenceImageUrls.where(isVideoMediaUrl).map(
                            (videoUrl) => Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: RahalVideoPlayerWidget(
                                videoUrl: videoUrl,
                                maxHeight: 210,
                              ),
                            ),
                          ),
                      if (d.evidenceImageUrls.any((u) => !isVideoMediaUrl(u)))
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: d.evidenceImageUrls
                              .where((u) => !isVideoMediaUrl(u))
                              .map(
                                (imgUrl) => ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: SafeNetworkImage(
                                    imagePath: imgUrl,
                                    width: 92,
                                    height: 92,
                                    fit: BoxFit.cover,
                                  ),
                                ),
                              )
                              .toList(),
                        ),
                      const SizedBox(height: 12),
                    ],
                    Text(
                      'المضيف: ${d.hostName} (${d.hostPhone})\nالطالب: ${d.guestName} (${d.guestPhone})',
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppTheme.textSecondary,
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: _openPoliceKit,
                      icon: const Icon(LucideIcons.siren, size: 18),
                      label: const Text('استخراج حزمة محضر الشرطة الجنائي SHA-256'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              if (d.isOpen)
                RahalLuxuryCard(
                  borderColor: AppTheme.borderSkyStrong,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'إصدار الحكم التحكيمي وتسوية حساب الضمان',
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          ChoiceChip(
                            label: const Text('رد المبلغ للطالب'),
                            selected: _resolutionAction == 'refund_to_guest',
                            onSelected: (_) =>
                                _selectResolutionAction('refund_to_guest'),
                          ),
                          ChoiceChip(
                            label: const Text('تسوية 50/50'),
                            selected: _resolutionAction == 'split_mediation',
                            onSelected: (_) =>
                                _selectResolutionAction('split_mediation'),
                          ),
                          ChoiceChip(
                            label: const Text('تعويض المضيف'),
                            selected: _resolutionAction == 'pay_host_damages',
                            onSelected: (_) =>
                                _selectResolutionAction('pay_host_damages'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _hostAmountCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'حصة المضيف (ج.م)',
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: _guestAmountCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'رد للطالب (ج.م)',
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _notesCtrl,
                        maxLines: 2,
                        decoration: const InputDecoration(
                          labelText: 'حيثيات الحكم وملاحظات التحكيم',
                        ),
                      ),
                      const SizedBox(height: 14),
                      RahalGradientButton(
                        label: 'تنفيذ الحكم وتوزيع الأموال',
                        icon: LucideIcons.gavel,
                        isLoading: _submitting,
                        gradient: AppTheme.brandAccentGradient,
                        onPressed: _submitting ? null : _submitResolution,
                      ),
                    ],
                  ),
                )
              else
                RahalLuxuryCard(
                  borderColor: AppTheme.successBorder,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      RahalTrustBadge(
                        variant: RahalBadgeVariant.verified,
                        label: 'تم الفصل في النزاع (${d.resolutionType ?? d.status})',
                      ),
                      if ((d.adminNotes ?? '').isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text('ملاحظات التحكيم: ${d.adminNotes}'),
                      ],
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
