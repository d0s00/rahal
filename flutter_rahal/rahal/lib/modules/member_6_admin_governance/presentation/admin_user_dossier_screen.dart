import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/guards/role_guard.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../data/admin_governance_data.dart';
import '../logic/admin_governance_cubit.dart';

// --- Merged from admin_user_dossier_screen.dart ---
// شاشة في ميزة لوحة الإدارة والحوكمة (RBAC) (AdminUserDossierScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة الملف الرقابي والمخاطر الشامل للمستخدم (`admin/users/[id]/page.tsx`).
/// Displays user KYC, balance/escrow, risk summary, flagged inquiries, disputes, audit trail, and governance controls.
class AdminUserDossierScreen extends StatefulWidget {
  final String userId;

  const AdminUserDossierScreen({super.key, required this.userId});

  @override
  State<AdminUserDossierScreen> createState() => _AdminUserDossierScreenState();
}

class _AdminUserDossierScreenState extends State<AdminUserDossierScreen> {
  AdminUserDossierModel? _dossier;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data =
          await context.read<AdminCubit>().repository.getUserDossier(widget.userId);
      if (!mounted) return;
      setState(() {
        _dossier = data;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = DioClient.extractErrorMessage(e);
        _loading = false;
      });
    }
  }

  Future<void> _applyGovernance({
    bool? isActive,
    String? accountStatus,
    String? kycStatus,
    bool? isKycVerified,
    String? kycRejectionReason,
    String? suspensionReason,
    required String message,
  }) async {
    await context.read<AdminCubit>().moderateUserStatus(
          userId: widget.userId,
          isActive: isActive,
          accountStatus: accountStatus,
          kycStatus: kycStatus,
          isKycVerified: isKycVerified,
          kycRejectionReason: kycRejectionReason,
          suspensionReason: suspensionReason,
          successMessage: message,
        );
    if (!mounted) return;
    await _load();
  }

  Future<void> _rejectKycWithDialog() async {
    final ctrl = TextEditingController();
    try {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('رفض توثيق الهوية (KYC)'),
          content: TextField(
            controller: ctrl,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'سبب رفض المستندات',
              hintText: 'مثال: الصورة غير واضحة أو السيلفي لا يطابق البطاقة...',
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppTheme.errorColor),
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('تأكيد الرفض'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
      final reason = ctrl.text.trim().isNotEmpty
          ? ctrl.text.trim()
          : 'المستندات غير واضحة أو غير مطابقة لشروط التوثيق';
      await _applyGovernance(
        isKycVerified: false,
        kycStatus: 'rejected',
        kycRejectionReason: reason,
        message: 'تم رفض توثيق الهوية وتسجيل السبب.',
      );
    } finally {
      ctrl.dispose();
    }
  }

  void _openImageLightbox(String title, String rawUrl) {
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black,
            foregroundColor: Colors.white,
            title: Text(
              title,
              style: const TextStyle(color: Colors.white, fontSize: 14),
            ),
          ),
          body: InteractiveViewer(
            child: Center(
              child: SafeNetworkImage(
                imagePath: rawUrl,
                fit: BoxFit.contain,
              ),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _confirmAndDeleteUser(AdminUserModel u) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأكيد حذف / تعطيل الحساب'),
        content: Text(
          'هل تريد حذف/تعطيل حساب "${u.fullName}" نهائياً من قائمة المستخدمين؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppTheme.errorColor),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('حذف الحساب'),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    await context.read<AdminCubit>().deleteUser(u.id);
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _openDirectMessageDialog(String targetUserId, String fullName) async {
    final titleCtrl = TextEditingController();
    final bodyCtrl = TextEditingController();
    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('رسالة إدارية مباشرة إلى $fullName'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(labelText: 'عنوان الرسالة'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: bodyCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'نص التوجيه أو التنبيه'),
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
              child: const Text('إرسال'),
            ),
          ],
        ),
      );
      if (ok == true &&
          titleCtrl.text.trim().isNotEmpty &&
          bodyCtrl.text.trim().isNotEmpty &&
          mounted) {
        final err = await context.read<AdminCubit>().sendDirectNotification(
              targetUserId: targetUserId,
              titleAr: titleCtrl.text.trim(),
              bodyAr: bodyCtrl.text.trim(),
            );
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                err ?? 'تم إرسال الرسالة الإدارية المباشرة بنجاح.',
              ),
              backgroundColor:
                  err != null ? AppTheme.errorColor : AppTheme.successColor,
            ),
          );
        }
        if (err == null) {
          await _load();
        }
      }
    } finally {
      titleCtrl.dispose();
      bodyCtrl.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    return RoleGuardWidget(
      allowedRoles: const ['SUPER_ADMIN'],
      requiredAnyPermissions: const ['manage_users', 'manage_staff'],
      screenNameAr: 'ملف الرقابة والمخاطر 360°',
      child: Scaffold(
        appBar: AppBar(
          title: const Text('ملف الرقابة والمخاطر للمستخدم'),
          actions: [
            IconButton(
              tooltip: 'تحديث',
              onPressed: _load,
              icon: const Icon(LucideIcons.refreshCw),
            ),
          ],
        ),
        body: ResponsiveConstrainedBox(
          maxWidth: 960,
          child: _loading
              ? const LoadingWidget(message: 'جاري تحميل الملف الرقابي...')
              : _error != null
                  ? ErrorStateWidget(message: _error!, onRetry: _load)
                  : _dossier == null
                      ? const EmptyStateWidget(
                          title: 'لم يتم العثور على ملف المستخدم',
                        )
                      : _buildBody(_dossier!),
        ),
      ),
    );
  }

  Widget _buildBody(AdminUserDossierModel d) {
    final u = d.user;
    final authState = context.watch<AuthCubit>().state;
    final currentUser =
        authState is AuthAuthenticated ? authState.user : null;
    final canDeleteUser = currentUser != null &&
        (currentUser.isRootSuperAdmin ||
            currentUser.hasAdminPermission('manage_staff'));

    // Collect deduplicated document/image records across legacy fields & normalized documents[]
    final docCards = <AdminDossierDocumentModel>[];
    final seenUrls = <String>{};
    void addDoc(String category, String labelAr, String? url, {String? status}) {
      final clean = (url ?? '').trim();
      if (clean.isEmpty || seenUrls.contains(clean)) return;
      seenUrls.add(clean);
      docCards.add(
        AdminDossierDocumentModel(
          category: category,
          labelAr: labelAr,
          url: clean,
          status: status,
        ),
      );
    }

    addDoc('KYC_FRONT', 'البطاقة الشخصية — الوجه الأمامي', u.nationalIdFrontUrl);
    addDoc('KYC_BACK', 'البطاقة الشخصية — الوجه الخلفي', u.nationalIdBackUrl);
    addDoc('KYC_SELFIE', 'صورة السيلفي مع البطاقة', u.selfieWithIdUrl);
    addDoc(
      'INTENT_PROOF',
      'إثبات غرض الإقامة (${u.intentProofType ?? 'مستند'})',
      u.intentProofUrl,
    );
    addDoc(
      'SPECIAL_CASE',
      'مستند الحالة التكميلية (${u.specialCaseType ?? 'خاص'})',
      u.specialCaseDocUrl,
      status: u.specialCaseStatus,
    );
    for (final doc in d.documents) {
      addDoc(doc.category, doc.labelAr, doc.url, status: doc.status);
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        RahalHeaderBanner(
          badgeText: '${u.role} • ${u.accountStatus}',
          badgeIcon: LucideIcons.shield,
          title: u.fullName,
          subtitle: '${u.email} • ${u.phoneNumber} • ${u.governorateAr}',
        ),
        const SizedBox(height: 14),
        RahalLuxuryCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'مؤشر المخاطر والتوثيق والأرصدة',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  RahalTrustBadge(
                    variant: u.isKycVerified
                        ? RahalBadgeVariant.verified
                        : RahalBadgeVariant.warning,
                    label: 'KYC: ${u.kycStatus}',
                  ),
                  RahalTrustBadge(
                    variant: RahalBadgeVariant.trustScore,
                    label: 'الثقة: ${u.trustScore.toStringAsFixed(2)}',
                  ),
                  RahalTrustBadge(
                    variant: d.riskScore >= 40
                        ? RahalBadgeVariant.error
                        : RahalBadgeVariant.safeZone,
                    label: 'المخاطر: ${d.riskLevel} (${d.riskScore})',
                  ),
                  RahalTrustBadge(
                    variant: RahalBadgeVariant.safeZone,
                    label:
                        'الرصيد: ${u.availableWalletBalance.toStringAsFixed(2)} ج.م',
                  ),
                  RahalTrustBadge(
                    variant: RahalBadgeVariant.warning,
                    label:
                        'الضمان المحتجز: ${u.escrowHeldBalance.toStringAsFixed(2)} ج.م',
                  ),
                  if (u.nationalIdMasked.isNotEmpty)
                    RahalTrustBadge(
                      variant: RahalBadgeVariant.verified,
                      label: 'قومي: ${u.nationalIdMasked}',
                    ),
                ],
              ),
              if ((u.specialCaseType ?? '').isNotEmpty ||
                  (u.specialCaseInstitution ?? '').isNotEmpty ||
                  (u.kycRejectionReason ?? '').isNotEmpty ||
                  (u.suspensionReason ?? '').isNotEmpty) ...[
                const SizedBox(height: 10),
                if ((u.specialCaseType ?? '').isNotEmpty)
                  Text(
                    'مستند تكميلي داخلي (للإدارة فقط): ${u.specialCaseType}${(u.specialCaseInstitution ?? '').isNotEmpty ? ' • ${u.specialCaseInstitution}' : ''}${(u.specialCaseStatus ?? '').isNotEmpty ? ' (${u.specialCaseStatus})' : ''}',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.primaryDark,
                    ),
                  ),
                if ((u.kycRejectionReason ?? '').isNotEmpty ||
                    (u.suspensionReason ?? '').isNotEmpty)
                  Text(
                    'سبب القرار الإداري: ${u.suspensionReason ?? u.kycRejectionReason}',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.errorColor,
                    ),
                  ),
              ],
              const Divider(height: 20),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (!u.isKycVerified)
                    ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.successColor,
                      ),
                      onPressed: () => _applyGovernance(
                        isKycVerified: true,
                        kycStatus: 'verified',
                        message: 'تم اعتماد هوية KYC للمستخدم بنجاح.',
                      ),
                      icon: const Icon(LucideIcons.shieldCheck, size: 17),
                      label: const Text('اعتماد KYC'),
                    ),
                  if (u.kycStatus != 'rejected')
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.warningColor,
                      ),
                      onPressed: _rejectKycWithDialog,
                      icon: const Icon(LucideIcons.xCircle, size: 17),
                      label: const Text('رفض KYC'),
                    ),
                  OutlinedButton.icon(
                    onPressed: () => _openDirectMessageDialog(u.id, u.fullName),
                    icon: const Icon(LucideIcons.send, size: 17),
                    label: const Text('رسالة مباشرة'),
                  ),
                  if (u.phoneNumber.trim().isNotEmpty) ...[
                    OutlinedButton.icon(
                      onPressed: () =>
                          ExternalLauncherHelper.callPhone(u.phoneNumber),
                      icon: const Icon(LucideIcons.phone, size: 17),
                      label: const Text('اتصال'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () =>
                          ExternalLauncherHelper.openWhatsApp(u.phoneNumber),
                      icon: const Icon(LucideIcons.messageCircle, size: 17),
                      label: const Text('واتساب'),
                    ),
                  ],
                  if (u.isActive && u.accountStatus != 'SUSPENDED')
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.errorColor,
                      ),
                      onPressed: () => _applyGovernance(
                        isActive: false,
                        accountStatus: 'SUSPENDED',
                        suspensionReason: 'إيقاف إداري من ملف الرقابة',
                        message: 'تم إيقاف الحساب إدارياً.',
                      ),
                      icon: const Icon(LucideIcons.ban, size: 17),
                      label: const Text('إيقاف الحساب'),
                    )
                  else
                    ElevatedButton.icon(
                      onPressed: () => _applyGovernance(
                        isActive: true,
                        accountStatus: 'ACTIVE',
                        message: 'تم إعادة تفعيل الحساب بنجاح.',
                      ),
                      icon: const Icon(LucideIcons.circleCheck, size: 17),
                      label: const Text('إعادة تفعيل الحساب'),
                    ),
                  if (canDeleteUser && u.role.toUpperCase() != 'SUPER_ADMIN')
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.errorColor,
                        side: const BorderSide(color: AppTheme.errorBorder),
                      ),
                      onPressed: () => _confirmAndDeleteUser(u),
                      icon: const Icon(LucideIcons.trash2, size: 17),
                      label: const Text('حذف الحساب'),
                    ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        RahalLuxuryCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'ملخص النشاط والسجل الرقابي',
                style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              Text(
                'الوحدات: ${d.properties.length} • حجوزات كطالب: ${d.bookingsAsGuest.length} • كمضيف: ${d.bookingsAsHost.length}\nوثائق مرفوعة: ${docCards.length} • رسائل محجوبة: ${d.flaggedChatCount} • نزاعات: ${d.disputesCount} • مطالبات تأمين: ${d.depositClaims.length} • سحوبات: ${d.payoutRequests.length} • قيود دفتر الأستاذ: ${d.ledgerEntries.length}',
                style: const TextStyle(
                  fontSize: 12.5,
                  color: AppTheme.textSecondary,
                  height: 1.6,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        RahalLuxuryCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'الوثائق والمستندات المرفوعة (${docCards.length})',
                style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              if (docCards.isEmpty)
                const Text(
                  'لم يرفع المستخدم وثائق هوية أو مستندات تكميلية حتى الآن.',
                  style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
                )
              else
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: docCards.map((doc) {
                    return SizedBox(
                      width: 170,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _openImageLightbox(doc.labelAr, doc.url),
                        child: Container(
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppTheme.borderSkyStrong),
                            color: AppTheme.iceBackground,
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              SizedBox(
                                height: 105,
                                child: SafeNetworkImage(
                                  imagePath: doc.url,
                                  width: 170,
                                  height: 105,
                                ),
                              ),
                              Padding(
                                padding: const EdgeInsets.all(8),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      doc.labelAr,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                    if ((doc.status ?? '').isNotEmpty)
                                      Text(
                                        'الحالة: ${doc.status}',
                                        style: const TextStyle(
                                          fontSize: 10.5,
                                          color: AppTheme.primaryDark,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        RahalLuxuryCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'الوحدات والعقارات المسجلة للمستخدم (${d.properties.length})',
                style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              if (d.properties.isEmpty)
                const Text(
                  'لا توجد وحدات أو عقارات مملوكة لهذا المستخدم.',
                  style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
                )
              else
                ...d.properties.map((prop) {
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppTheme.borderSkyStrong),
                      color: AppTheme.iceBackground,
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(10),
                          child: SizedBox(
                            width: 68,
                            height: 68,
                            child: SafeNetworkImage(
                              imagePath: prop.imageUrl,
                              width: 68,
                              height: 68,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                prop.titleAr.isNotEmpty
                                    ? prop.titleAr
                                    : 'وحدة بدون عنوان',
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                '${prop.governorateAr}${prop.safeZoneNameAr.isNotEmpty ? ' • ${prop.safeZoneNameAr}' : ''}',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: AppTheme.textSecondary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                children: [
                                  RahalTrustBadge(
                                    variant: prop.isApproved
                                        ? RahalBadgeVariant.verified
                                        : RahalBadgeVariant.warning,
                                    label: prop.moderationStatus,
                                  ),
                                  Text(
                                    '${prop.pricePerNightEgp.toStringAsFixed(0)} ج.م/ليلة • حجوزات: ${prop.bookingsCount}',
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: AppTheme.primaryDark,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'معاينة الإعلان بالكامل',
                          onPressed: () => Navigator.of(context)
                              .pushNamed('/properties/${prop.id}'),
                          icon: const Icon(
                            LucideIcons.externalLink,
                            size: 18,
                            color: AppTheme.primaryColor,
                          ),
                        ),
                      ],
                    ),
                  );
                }),
            ],
          ),
        ),
        if (d.bookingsAsGuest.isNotEmpty || d.bookingsAsHost.isNotEmpty) ...[
          const SizedBox(height: 14),
          RahalLuxuryCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'سجل الحجوزات (طالب: ${d.bookingsAsGuest.length} • مضيف: ${d.bookingsAsHost.length})',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                ...d.bookingsAsGuest.take(15).map(
                      (b) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Text(
                          '• [كطالب] ${b.propertyTitleAr} (${b.checkInDate} → ${b.checkOutDate}) • ${b.totalAmountEgp.toStringAsFixed(0)} ج.م • حالة: ${b.status} • ضمان: ${b.rentEscrowStatus}',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ),
                    ),
                ...d.bookingsAsHost.take(15).map(
                      (b) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Text(
                          '• [كمضيف] ${b.propertyTitleAr} — الضيف: ${b.guestName} • ${b.totalAmountEgp.toStringAsFixed(0)} ج.م • حالة: ${b.status} • ضمان: ${b.rentEscrowStatus}',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ),
                    ),
              ],
            ),
          ),
        ],
        if (d.depositClaims.isNotEmpty) ...[
          const SizedBox(height: 14),
          RahalLuxuryCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'مطالبات التأمين (${d.depositClaims.length})',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                ...d.depositClaims.map(
                  (c) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '• ${c.propertyTitle} — ${c.claimedAmountEgp.toStringAsFixed(0)} ج.م (${c.status})',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        if (c.description.isNotEmpty)
                          Text(
                            c.description,
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.textSecondary,
                            ),
                          ),
                        if (c.evidencePhotos.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Wrap(
                              spacing: 6,
                              children: c.evidencePhotos
                                  .map(
                                    (ph) => GestureDetector(
                                      onTap: () => _openImageLightbox(
                                        'دليل مطالبة تأمين',
                                        ph,
                                      ),
                                      child: SizedBox(
                                        width: 60,
                                        height: 60,
                                        child: SafeNetworkImage(
                                          imagePath: ph,
                                          width: 60,
                                          height: 60,
                                        ),
                                      ),
                                    ),
                                  )
                                  .toList(),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
        if (d.payoutRequests.isNotEmpty || d.ledgerEntries.isNotEmpty) ...[
          const SizedBox(height: 14),
          RahalLuxuryCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'السحوبات (${d.payoutRequests.length}) والقيود المالية (${d.ledgerEntries.length})',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                ...d.payoutRequests.take(10).map(
                      (p) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                '• سحب ${p.amountEgp.toStringAsFixed(2)} ج.م (${p.method}) — ${p.status} [${p.createdAt}]',
                                style: const TextStyle(fontSize: 12),
                              ),
                            ),
                            if ((p.receiptUrl ?? '').isNotEmpty)
                              TextButton.icon(
                                onPressed: () => _openImageLightbox(
                                  'إيصال تحويل السحب',
                                  p.receiptUrl!,
                                ),
                                icon: const Icon(LucideIcons.receipt, size: 14),
                                label: const Text('الإيصال'),
                              ),
                          ],
                        ),
                      ),
                    ),
                ...d.ledgerEntries.take(12).map(
                      (l) => Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: Text(
                          '• [${l.createdAt}] ${l.type} (${l.direction}): ${l.amountEgp.toStringAsFixed(2)} ج.م — ${l.descriptionAr}',
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                      ),
                    ),
              ],
            ),
          ),
        ],
        if (d.flaggedInquiries.isNotEmpty) ...[
          const SizedBox(height: 14),
          RahalLuxuryCard(
            borderColor: AppTheme.errorBorder,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'الرسائل المخالفة (${d.flaggedInquiries.length})',
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.errorColor,
                  ),
                ),
                const SizedBox(height: 8),
                ...d.flaggedInquiries.map(
                  (m) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      '• ${m.propertyTitle}: "${m.sanitizedText.isNotEmpty ? m.sanitizedText : m.messageText}" (${m.flaggedReason})',
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
        if (d.adminActions.isNotEmpty) ...[
          const SizedBox(height: 14),
          RahalLuxuryCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'سجل التدقيق الإداري (${d.adminActions.length})',
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 8),
                ...d.adminActions.map(
                  (a) => Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text(
                      '• [${a.createdAt}] ${a.action} — ${a.actorName}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}
