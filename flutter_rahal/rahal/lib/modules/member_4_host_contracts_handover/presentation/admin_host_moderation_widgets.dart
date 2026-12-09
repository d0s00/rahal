// ============================================================================
// Member 4 (Host Management, Inquiries, Digital Contracts & Listing Moderation)
// Extracted Admin Listing Moderation & Flagged Inquiry Moderation sections
// used inside AdminDashboardScreen.
// ============================================================================
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_5_wallet_disputes_verify/presentation/admin_finance_treasury_widgets.dart';
import '../../member_6_admin_governance/data/admin_governance_data.dart';
import '../../member_6_admin_governance/logic/admin_governance_cubit.dart';
import '../../member_6_admin_governance/presentation/admin_user_dossier_screen.dart';

class AdminPropertiesModerationSection extends StatelessWidget {
  final AdminSuccess success;
  final int pendingCount;
  final String propFilter;
  final TextEditingController searchController;
  final ValueChanged<String> onFilterChanged;
  final VoidCallback onSearchChanged;

  const AdminPropertiesModerationSection({
    super.key,
    required this.success,
    required this.pendingCount,
    required this.propFilter,
    required this.searchController,
    required this.onFilterChanged,
    required this.onSearchChanged,
  });

  List<AdminPropertyModel> _applyFilter(List<AdminPropertyModel> items) {
    switch (propFilter) {
      case 'PENDING':
        return items.where((p) => p.isPending).toList();
      case 'APPROVED':
        return items
            .where((p) => p.moderationStatus.toUpperCase() == 'APPROVED')
            .toList();
      case 'REJECTED':
        return items
            .where((p) => p.moderationStatus.toUpperCase() == 'REJECTED')
            .toList();
      default:
        return items;
    }
  }


  @override
  Widget build(BuildContext context) {
    final q = searchController.text.trim();
    final filtered = _applyFilter(success.properties)
        .where(
          (p) => q.isEmpty
              ? true
              : ArabicSearchHelper.matches([
                  p.id,
                  p.title,
                  p.governorate,
                  p.city,
                  p.hostName,
                  p.moderationStatus,
                ], q),
        )
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          controller: searchController,
          onChanged: (_) => onSearchChanged(),
          decoration: InputDecoration(
            hintText: 'بحث ذكي في العقارات (العنوان، المحافظة، المالك)...',
            prefixIcon: const Icon(LucideIcons.search, size: 18),
            isDense: true,
            suffixIcon: searchController.text.isNotEmpty
                ? IconButton(
                    onPressed: () {
                      searchController.clear();
                      onSearchChanged();
                    },
                    icon: const Icon(LucideIcons.x, size: 16),
                  )
                : null,
          ),
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            AdminFilterChipItem(
              label: 'الكل (${success.properties.length})',
              selected: propFilter == 'ALL',
              onTap: () => onFilterChanged('ALL'),
            ),
            AdminFilterChipItem(
              label: 'قيد المراجعة ($pendingCount)',
              selected: propFilter == 'PENDING',
              onTap: () => onFilterChanged('PENDING'),
            ),
            AdminFilterChipItem(
              label: 'معتمدة',
              selected: propFilter == 'APPROVED',
              onTap: () => onFilterChanged('APPROVED'),
            ),
            AdminFilterChipItem(
              label: 'مرفوضة',
              selected: propFilter == 'REJECTED',
              onTap: () => onFilterChanged('REJECTED'),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (filtered.isEmpty)
          const EmptyStateWidget(
            icon: LucideIcons.listFilter,
            title: 'لا توجد وحدات ضمن هذا التصنيف',
          )
        else
          ...filtered.map(
            (item) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: AdminPropertyModerationCard(property: item),
            ),
          ),
      ],
    );
  }
}

class AdminSecurityAlertsSection extends StatelessWidget {
  final List<AdminFlaggedInquiryModel> flagged;
  final String flaggedFilter;
  final ValueChanged<String> onFilterChanged;

  const AdminSecurityAlertsSection({
    super.key,
    required this.flagged,
    required this.flaggedFilter,
    required this.onFilterChanged,
  });

  Future<void> _openInquiryThreadDialog(BuildContext context, AdminFlaggedInquiryModel m) async {
    try {
      final msgs = await context.read<AdminCubit>().repository.getInquiryThread(
            propertyId: m.propertyId,
            senderId: m.senderId,
          );
      if (!context.mounted) return;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('سجل المحادثة — ${m.propertyTitle}'),
          content: SizedBox(
            width: 440,
            child: SingleChildScrollView(
              child: msgs.isEmpty
                  ? const Text('لا توجد رسائل مسجلة في هذا الخيط.')
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      mainAxisSize: MainAxisSize.min,
                      children: msgs.map((msg) {
                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: msg.wasBlocked
                                ? AppTheme.errorTint
                                : AppTheme.iceBackground,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: msg.wasBlocked
                                  ? AppTheme.errorBorder
                                  : AppTheme.borderSkyStrong,
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${msg.senderName} (${msg.senderRole}) • ${msg.createdAt}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                msg.messageText,
                                style: const TextStyle(fontSize: 12),
                              ),
                            ],
                          ),
                        );
                      }).toList(),
                    ),
            ),
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('إغلاق'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    }
  }


  @override
  Widget build(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final currentUser = authState is AuthAuthenticated ? authState.user : null;
    bool can(String perm) =>
        currentUser != null && currentUser.hasAdminPermission(perm);
    final canManageUsers = can('manage_users');
    final canManageProperties = can('manage_properties');

    final filtered = flagged.where((item) {
      if (flaggedFilter == 'OPEN') return item.reviewStatus == 'OPEN';
      if (flaggedFilter == 'HANDLED') return item.reviewStatus != 'OPEN';
      return true;
    }).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              'تنبيهات الشات والمخالفات الأمنية (${flagged.length})',
              style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800),
            ),
            Wrap(
              spacing: 6,
              children: [
                AdminFilterChipItem(
                  label: 'الكل (${flagged.length})',
                  selected: flaggedFilter == 'ALL',
                  onTap: () => onFilterChanged('ALL'),
                ),
                AdminFilterChipItem(
                  label: 'مفتوح',
                  selected: flaggedFilter == 'OPEN',
                  onTap: () => onFilterChanged('OPEN'),
                ),
                AdminFilterChipItem(
                  label: 'تمت المعالجة',
                  selected: flaggedFilter == 'HANDLED',
                  onTap: () => onFilterChanged('HANDLED'),
                ),
              ],
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (filtered.isEmpty)
          const EmptyStateWidget(
            icon: LucideIcons.shieldCheck,
            title: 'لا توجد تنبيهات مخالفة مطابقة للفلتر',
          )
        else
          ...filtered.map(
            (m) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(14),
                borderColor: m.reviewStatus == 'OPEN'
                    ? AppTheme.errorBorder
                    : AppTheme.borderSkyStrong,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          '${m.senderName} ← ${m.receiverName} (${m.propertyTitle})',
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 12.5,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: AppTheme.iceBackground,
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(color: AppTheme.borderSkyStrong),
                          ),
                          child: Text(
                            m.source == 'PUBLIC_COMMENT'
                                ? 'تعليق عام'
                                : 'دردشة قبل الحجز',
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.primaryDark,
                            ),
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: m.reviewStatus == 'OPEN'
                                ? AppTheme.errorTint
                                : AppTheme.successTint,
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(
                              color: m.reviewStatus == 'OPEN'
                                  ? AppTheme.errorBorder
                                  : AppTheme.successBorder,
                            ),
                          ),
                          child: Text(
                            m.reviewStatus == 'ACTION_TAKEN'
                                ? 'تم اتخاذ إجراء'
                                : m.reviewStatus == 'REVIEWED'
                                    ? 'تمت المراجعة'
                                    : m.reviewStatus == 'DISMISSED'
                                        ? 'تم التجاهل'
                                        : 'مفتوح للمراجعة',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              color: m.reviewStatus == 'OPEN'
                                  ? AppTheme.errorColor
                                  : AppTheme.successColor,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'المحتوى الأصلي: ${m.messageText}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.errorColor,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (m.maskedContent.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Text(
                        'النص المطهر: ${m.maskedContent}',
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: AppTheme.successColor,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                    if (m.flaggedReason.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        'السبب: ${m.flaggedReason} • ${m.createdAt}',
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        if (m.propertyId.isNotEmpty && m.senderId.isNotEmpty)
                          OutlinedButton.icon(
                            onPressed: () => _openInquiryThreadDialog(context, m),
                            icon: const Icon(LucideIcons.messageSquare, size: 14),
                            label: const Text('عرض المحادثة'),
                          ),
                        if (m.senderId.isNotEmpty)
                          OutlinedButton.icon(
                            onPressed: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => AdminUserDossierScreen(
                                  userId: m.senderId,
                                ),
                              ),
                            ),
                            icon: const Icon(LucideIcons.userCheck, size: 14),
                            label: const Text('الملف الشامل 360°'),
                          ),
                        FilledButton.tonalIcon(
                          onPressed: () => context
                              .read<AdminCubit>()
                              .takeFlaggedInquiryAction(
                                inquiryId: m.id,
                                action: 'WARN_USER',
                                notes:
                                    'تحذير أمني إثر محاولة مشاركة بيانات تواصل خارجية على (${m.propertyTitle}).',
                              ),
                          icon: const Icon(LucideIcons.send, size: 14),
                          label: const Text('تحذير / بلاغ'),
                        ),
                        if (canManageUsers && m.senderIsActive)
                          FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: AppTheme.errorColor,
                            ),
                            onPressed: () => context
                                .read<AdminCubit>()
                                .takeFlaggedInquiryAction(
                                  inquiryId: m.id,
                                  action: 'SUSPEND_USER',
                                  notes:
                                      'تعليق الحساب لمحاولة تجاوز سياسة الأمان في المحادثات',
                                ),
                            icon: const Icon(LucideIcons.ban, size: 14),
                            label: const Text('تجميد الحساب'),
                          ),
                        if (canManageProperties && m.propertyIsActive)
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppTheme.errorColor,
                            ),
                            onPressed: () => context
                                .read<AdminCubit>()
                                .takeFlaggedInquiryAction(
                                  inquiryId: m.id,
                                  action: 'SUSPEND_LISTING',
                                  notes:
                                      'تعليق الإعلان مؤقتاً إثر مخالفة سياسة التواصل الآمن',
                                ),
                            icon: const Icon(LucideIcons.pauseCircle, size: 14),
                            label: const Text('تعليق الوحدة'),
                          ),
                        OutlinedButton.icon(
                          onPressed: () => context
                              .read<AdminCubit>()
                              .takeFlaggedInquiryAction(
                                inquiryId: m.id,
                                action: 'REVIEWED',
                              ),
                          icon: const Icon(LucideIcons.checkCircle2, size: 14),
                          label: const Text('تمت المراجعة'),
                        ),
                        TextButton.icon(
                          onPressed: () => context
                              .read<AdminCubit>()
                              .takeFlaggedInquiryAction(
                                inquiryId: m.id,
                                action: 'DISMISSED',
                              ),
                          icon: const Icon(LucideIcons.xCircle, size: 14),
                          label: const Text('تجاهل'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

}

class AdminPropertyModerationCard extends StatelessWidget {
  final AdminPropertyModel property;

  const AdminPropertyModerationCard({super.key, required this.property});

  @override
  Widget build(BuildContext context) {
    final upperStatus = property.moderationStatus.toUpperCase();
    final statusColor = upperStatus == 'APPROVED'
        ? AppTheme.successColor
        : upperStatus == 'REJECTED'
            ? AppTheme.errorColor
            : AppTheme.warningColor;

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final titleInfo = Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (property.primaryImage.isNotEmpty) ...[
                    ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: SizedBox(
                        width: 64,
                        height: 64,
                        child: SafeNetworkImage(
                          imagePath: property.primaryImage,
                          width: 64,
                          height: 64,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          property.title,
                          style: const TextStyle(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'المضيف: ${property.hostName} • ${property.governorate}${property.city.isNotEmpty ? ' • ${property.city}' : ''}',
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: AppTheme.textSecondary,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        if (property.hostPhone.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            'هاتف المضيف: ${property.hostPhone}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.primaryDark,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              );
              final statusBadge = Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 11,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: statusColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: statusColor.withValues(alpha: 0.35),
                  ),
                ),
                child: Text(
                  property.statusLabelAr,
                  style: TextStyle(
                    color: statusColor,
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              );

              if (constraints.maxWidth < 310) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    titleInfo,
                    const SizedBox(height: 8),
                    statusBadge,
                  ],
                );
              }

              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: titleInfo),
                  const SizedBox(width: 8),
                  statusBadge,
                ],
              );
            },
          ),
          if (property.description.trim().isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              property.description,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12,
                color: AppTheme.textSecondary,
              ),
            ),
          ],
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: AppTheme.iceBackground,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppTheme.borderSkyStrong),
                ),
                child: Text(
                  'السعر: ${property.nightlyPrice.toStringAsFixed(0)} ج.م / ليلة${property.securityDeposit > 0 ? ' • تأمين: ${property.securityDeposit.toStringAsFixed(0)} ج.م' : ''}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primaryDark,
                    fontSize: 12.5,
                  ),
                ),
              ),
              OutlinedButton.icon(
                onPressed: () => Navigator.of(context)
                    .pushNamed('/properties/${property.id}'),
                icon: const Icon(LucideIcons.eye, size: 15),
                label: const Text('معاينة الإعلان بالكامل'),
              ),
            ],
          ),
          const Divider(height: 22),
          LayoutBuilder(
            builder: (context, constraints) {
              final approveBtn = RahalGradientButton(
                label: 'اعتماد الوحدة',
                icon: LucideIcons.shieldCheck,
                gradient: AppTheme.brandAccentGradient,
                onPressed: upperStatus == 'APPROVED'
                    ? null
                    : () => context.read<AdminCubit>().moderateProperty(
                          propertyId: property.id,
                          approve: true,
                          notes: 'تمت مراجعة الوحدة واعتمادها للنشر',
                        ),
              );
              final rejectBtn = OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppTheme.errorColor,
                  backgroundColor: AppTheme.errorTint,
                  side: const BorderSide(color: AppTheme.errorBorder),
                  padding: const EdgeInsets.symmetric(vertical: 13),
                ),
                onPressed: upperStatus == 'REJECTED'
                    ? null
                    : () => context.read<AdminCubit>().moderateProperty(
                          propertyId: property.id,
                          approve: false,
                          notes: 'تم إيقاف الوحدة لعدم استيفاء شروط المراجعة',
                        ),
                icon: const Icon(LucideIcons.ban, size: 18),
                label: const Text('رفض الوحدة'),
              );

              if (constraints.maxWidth < 400) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    approveBtn,
                    const SizedBox(height: 10),
                    rejectBtn,
                  ],
                );
              }

              return Row(
                children: [
                  Expanded(child: approveBtn),
                  const SizedBox(width: 10),
                  Expanded(child: rejectBtn),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

