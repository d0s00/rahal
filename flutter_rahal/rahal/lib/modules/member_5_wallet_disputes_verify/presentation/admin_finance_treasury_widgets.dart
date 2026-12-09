// ============================================================================
// Member 5 (Wallet, Disputes, Treasury & SHA-256 Verification)
// Extracted Admin Financial Treasury, Disputes, Ledger, Deposit Claims &
// Financial Configuration UI sections used inside AdminDashboardScreen.
// ============================================================================
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_3_bookings_engine/presentation/booking_widgets.dart';
import '../../member_6_admin_governance/data/admin_governance_data.dart';
import '../../member_6_admin_governance/logic/admin_governance_cubit.dart';
import 'admin_dispute_detail_screen.dart';
import 'verification_widgets.dart';

class AdminFilterChipItem extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const AdminFilterChipItem({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return ChoiceChip(
      label: Text(
        label,
        style: TextStyle(
          color: selected ? Colors.white : AppTheme.textPrimary,
          fontWeight: FontWeight.w700,
        ),
      ),
      selected: selected,
      checkmarkColor: Colors.white,
      onSelected: (_) => onTap(),
    );
  }
}

class AdminDisputesSection extends StatelessWidget {
  final List<AdminDisputeModel> disputes;
  final TextEditingController searchController;
  final VoidCallback onSearchChanged;

  const AdminDisputesSection({
    super.key,
    required this.disputes,
    required this.searchController,
    required this.onSearchChanged,
  });

  @override
  Widget build(BuildContext context) {
    final q = searchController.text.trim();
    final filtered = q.isEmpty
        ? disputes
        : disputes
            .where(
              (d) => ArabicSearchHelper.matches([
                d.id,
                d.bookingId,
                d.caseRef ?? '',
                d.officialPoliceReportNumber ?? '',
                d.policeReportNumber ?? '',
                d.contractId ?? '',
                d.contractHashSha256 ?? '',
                d.renterSignatureHash ?? '',
                d.ownerSignatureHash ?? '',
                d.evidenceBundleHash ?? '',
                d.evidenceSealHash ?? '',
                d.propertyTitle,
                d.safeZoneName,
                d.hostName,
                d.hostPhone,
                d.guestName,
                d.guestPhone,
                d.reasonCode,
                d.description,
                d.status,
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
            hintText:
                'بحث ببصمة SHA-256، رقم المحضر EG-FORENSIC، النزاع، العقار، المالك أو النزيل...',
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
        if (filtered.isEmpty)
          const EmptyStateWidget(title: 'لا توجد نزاعات مطابقة للبحث')
        else
          ...filtered.map((d) {
        return Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: RahalLuxuryCard(
            padding: const EdgeInsets.all(14),
            borderColor: d.isOpen ? AppTheme.errorBorder : AppTheme.successBorder,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        d.propertyTitle,
                        style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    RahalTrustBadge(
                      variant: d.isOpen
                          ? RahalBadgeVariant.error
                          : RahalBadgeVariant.verified,
                      label: d.status,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  '${d.reasonCode} • المطالبة: ${d.claimedAmount.toStringAsFixed(0)} ج.م',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppTheme.textSecondary,
                  ),
                ),
                const SizedBox(height: 6),
                Text(d.description, maxLines: 2, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => AdminDisputeDetailScreen(dispute: d),
                          ),
                        );
                      },
                      icon: const Icon(LucideIcons.gavel, size: 17),
                      label: Text(d.isOpen ? 'التحكيم والفصل' : 'عرض الحكم'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => showPoliceReportKitDialog(
                        context,
                        bookingId: d.bookingId,
                      ),
                      icon: const Icon(LucideIcons.fileText, size: 17),
                      label: const Text('محضر الشرطة PDF'),
                    ),
                    if ((d.evidenceSealHash ?? d.contractHashSha256 ?? '')
                        .isNotEmpty)
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppTheme.successColor,
                        ),
                        onPressed: () {
                          final h = (d.evidenceSealHash ??
                                  d.contractHashSha256 ??
                                  '')
                              .trim();
                          Navigator.of(context).pushNamed(
                            '/admin/verification?hash=${Uri.encodeQueryComponent(h)}',
                            arguments: {'hash': h},
                          );
                        },
                        icon: const Icon(LucideIcons.shieldCheck, size: 17),
                        label: const Text('تحقق SHA-256'),
                      ),
                  ],
                ),
              ],
            ),
          ),
        );
      }),
        const SizedBox(height: 14),
        const AdminContractsSearchCard(),
      ],
    );
  }

}

class AdminTreasuryRequestsSection extends StatelessWidget {
  final List<AdminDepositRequestModel> deposits;
  final List<AdminPayoutModel> payouts;

  const AdminTreasuryRequestsSection({
    super.key,
    required this.deposits,
    required this.payouts,
  });

  Future<void> _showTreasuryDecisionDialog(BuildContext context, {
    required String title,
    required String subtitle,
    required bool approve,
    required Future<void> Function(String? ref, String? notes) onConfirm,
  }) async {
    final refCtrl = TextEditingController(
      text: approve ? 'TXN-${DateTime.now().millisecondsSinceEpoch}' : '',
    );
    final notesCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                subtitle,
                style: const TextStyle(
                  fontSize: 13,
                  color: AppTheme.textSecondary,
                ),
              ),
              const SizedBox(height: 12),
              if (approve) ...[
                TextField(
                  controller: refCtrl,
                  decoration: const InputDecoration(
                    labelText: 'رقم المرجع / الإيصال (اختياري)',
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
              ],
              TextField(
                controller: notesCtrl,
                maxLines: 2,
                decoration: InputDecoration(
                  labelText: approve ? 'ملاحظات التنفيذ (اختياري)' : 'سبب الرفض (اختياري)',
                  isDense: true,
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
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor:
                  approve ? AppTheme.successColor : AppTheme.errorColor,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(approve ? 'تأكيد القبول والتحويل' : 'تأكيد الرفض'),
          ),
        ],
      ),
    );
    if (confirmed == true && context.mounted) {
      await onConfirm(
        refCtrl.text.trim().isEmpty ? null : refCtrl.text.trim(),
        notesCtrl.text.trim().isEmpty ? null : notesCtrl.text.trim(),
      );
    }
    refCtrl.dispose();
    notesCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pendingDeposits = deposits.where((d) => d.isPending).length;
    final pendingPayouts = payouts.where((p) => p.isPending).length;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // -------------------- قسم طلبات الإيداع --------------------
        Row(
          children: [
            const Icon(LucideIcons.arrowDownLeft, color: AppTheme.successColor),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'طلبات الإيداع وشحن المحافظ (${deposits.length} • معلق: $pendingDeposits)',
                style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (deposits.isEmpty)
          const EmptyStateWidget(title: 'لا توجد طلبات إيداع مسجلة حتى الآن')
        else
          ...deposits.map((d) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(14),
                borderColor: d.isPending
                    ? AppTheme.warningColor.withValues(alpha: 0.45)
                    : null,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${d.userName} • +${d.amountEgp.toStringAsFixed(0)} ج.م',
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        RahalTrustBadge(
                          variant: d.isPending
                              ? RahalBadgeVariant.warning
                              : d.status == 'REJECTED'
                                  ? RahalBadgeVariant.error
                                  : RahalBadgeVariant.verified,
                          label: d.status == 'PENDING'
                              ? 'قيد المراجعة'
                              : d.status == 'REJECTED'
                                  ? 'مرفوض'
                                  : 'تم القبول والإضافة',
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${d.method} • المحوّل منه: ${d.senderIdentifier} • ${d.createdAt}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                    if (d.userPhone.isNotEmpty)
                      Text(
                        'هاتف المستخدم: ${d.userPhone}${d.processedByName != null ? ' • نفّذه: ${d.processedByName}' : ''}',
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    if ((d.transactionRef ?? '').isNotEmpty ||
                        (d.adminNotes ?? '').isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(
                          '${(d.transactionRef ?? '').isNotEmpty ? 'مرجع: ${d.transactionRef} ' : ''}${(d.adminNotes ?? '').isNotEmpty ? '• ملاحظة: ${d.adminNotes}' : ''}',
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: AppTheme.primaryDark,
                          ),
                        ),
                      ),
                    if ((d.receiptUrl ?? '').isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: OutlinedButton.icon(
                          onPressed: () {
                            showDialog<void>(
                              context: context,
                              builder: (ctx) => AlertDialog(
                                title: Text('إيصال تحويل ${d.userName}'),
                                content: SizedBox(
                                  width: 360,
                                  child: SafeNetworkImage(
                                    imagePath: d.receiptUrl!,
                                    height: 320,
                                    fit: BoxFit.contain,
                                  ),
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () => Navigator.of(ctx).pop(),
                                    child: const Text('إغلاق'),
                                  ),
                                ],
                              ),
                            );
                          },
                          icon: const Icon(LucideIcons.image, size: 15),
                          label: const Text('عرض صورة الإيصال المرفق'),
                        ),
                      ),
                    ],
                    if (d.isPending) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          ElevatedButton.icon(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppTheme.successColor,
                            ),
                            onPressed: () => _showTreasuryDecisionDialog(
      context,
                              title: 'قبول طلب الإيداع وتحويل الرصيد',
                              subtitle:
                                  'سيتم إضافة +${d.amountEgp.toStringAsFixed(0)} ج.م فعلياً إلى محفظة ${d.userName} (${d.senderIdentifier}) وتوثيق العملية في دفتر القيود وسجل العمليات المالية.',
                              approve: true,
                              onConfirm: (ref, notes) =>
                                  context.read<AdminCubit>().decideDeposit(
                                        depositId: d.id,
                                        approve: true,
                                        transactionRef: ref,
                                        adminNotes: notes ?? 'تم التحقق وإضافة الرصيد',
                                      ),
                            ),
                            icon: const Icon(LucideIcons.check, size: 17),
                            label: const Text('قبول وتحويل الرصيد'),
                          ),
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppTheme.errorColor,
                            ),
                            onPressed: () => _showTreasuryDecisionDialog(
      context,
                              title: 'رفض طلب الإيداع',
                              subtitle:
                                  'لن يتم تعديل رصيد ${d.userName} وسيتم توثيق قرار الرفض في سجل العمليات المالية.',
                              approve: false,
                              onConfirm: (_, notes) =>
                                  context.read<AdminCubit>().decideDeposit(
                                        depositId: d.id,
                                        approve: false,
                                        adminNotes:
                                            notes ?? 'تعذر التحقق من التحويل',
                                      ),
                            ),
                            icon: const Icon(LucideIcons.circleX, size: 17),
                            label: const Text('رفض الطلب'),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            );
          }),
        const SizedBox(height: 22),
        // -------------------- قسم طلبات السحب --------------------
        Row(
          children: [
            const Icon(LucideIcons.arrowUpRight, color: AppTheme.primaryColor),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'طلبات السحب وتحويل المستحقات (${payouts.length} • معلق: $pendingPayouts)',
                style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (payouts.isEmpty)
          const EmptyStateWidget(title: 'لا توجد طلبات سحب مالي')
        else
          ...payouts.map((p) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(14),
                borderColor: p.isPending
                    ? AppTheme.warningColor.withValues(alpha: 0.45)
                    : null,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${p.hostName} • ${p.amountEgp.toStringAsFixed(0)} ج.م',
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        RahalTrustBadge(
                          variant: p.isPending
                              ? RahalBadgeVariant.warning
                              : p.status == 'REJECTED'
                                  ? RahalBadgeVariant.error
                                  : RahalBadgeVariant.verified,
                          label: p.status == 'PENDING'
                              ? 'قيد المراجعة'
                              : p.status == 'REJECTED'
                                  ? 'مرفوض'
                                  : (p.status == 'PAID' || p.status == 'APPROVED')
                                      ? 'تم الصرف'
                                      : p.status,
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${p.method} • الحساب المستلم: ${p.accountIdentifier} • ${p.createdAt}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                    if ((p.transactionRef ?? '').isNotEmpty ||
                        (p.processedByName ?? '').isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 3),
                        child: Text(
                          '${(p.transactionRef ?? '').isNotEmpty ? 'مرجع: ${p.transactionRef} ' : ''}${(p.processedByName ?? '').isNotEmpty ? '• نفّذه: ${p.processedByName}' : ''}',
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: AppTheme.primaryDark,
                          ),
                        ),
                      ),
                    if (p.isPending) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          ElevatedButton.icon(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppTheme.successColor,
                            ),
                            onPressed: () => _showTreasuryDecisionDialog(
      context,
                              title: 'اعتماد طلب السحب وتأكيد التحويل',
                              subtitle:
                                  'تأكيد تحويل ${p.amountEgp.toStringAsFixed(0)} ج.م إلى (${p.accountIdentifier}) لحساب ${p.hostName}.',
                              approve: true,
                              onConfirm: (ref, notes) =>
                                  context.read<AdminCubit>().decidePayout(
                                        payoutId: p.id,
                                        approve: true,
                                        transactionRef: ref,
                                        adminNotes:
                                            notes ?? 'تم التحويل وتوثيق الحوالة',
                                      ),
                            ),
                            icon: const Icon(LucideIcons.check, size: 17),
                            label: const Text('اعتماد الصرف'),
                          ),
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppTheme.errorColor,
                            ),
                            onPressed: () => _showTreasuryDecisionDialog(
      context,
                              title: 'رفض طلب السحب وإرجاع الرصيد',
                              subtitle:
                                  'سيتم إعادة ${p.amountEgp.toStringAsFixed(0)} ج.م فوراً إلى الرصيد المتاح لحساب ${p.hostName}.',
                              approve: false,
                              onConfirm: (_, notes) =>
                                  context.read<AdminCubit>().decidePayout(
                                        payoutId: p.id,
                                        approve: false,
                                        adminNotes:
                                            notes ?? 'بيانات الحساب غير مطابقة',
                                      ),
                            ),
                            icon: const Icon(LucideIcons.circleX, size: 17),
                            label: const Text('رفض وإرجاع الرصيد'),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }
}

class AdminFinanceLogSection extends StatelessWidget {
  final AdminSuccess success;
  final String filter;
  final TextEditingController searchController;
  final ValueChanged<String> onFilterChanged;
  final VoidCallback onSearchChanged;

  const AdminFinanceLogSection({
    super.key,
    required this.success,
    required this.filter,
    required this.searchController,
    required this.onFilterChanged,
    required this.onSearchChanged,
  });

  @override
  Widget build(BuildContext context) {
    final s = success;
    final query = searchController.text.trim().toLowerCase();

    final approvedDepositsTotal = s.deposits
        .where((d) => d.status == 'PAID' || d.status == 'APPROVED')
        .fold<double>(0.0, (sum, d) => sum + d.amountEgp);
    final approvedPayoutsTotal = s.payouts
        .where((p) => p.status == 'PAID' || p.status == 'APPROVED')
        .fold<double>(0.0, (sum, p) => sum + p.amountEgp);
    final pendingTotalCount =
        s.deposits.where((d) => d.isPending).length +
            s.payouts.where((p) => p.isPending).length;

    final financeAudits = s.auditLogs.where((a) {
      final mod = a.moduleName.toLowerCase();
      final act = a.action.toUpperCase();
      return mod == 'finances' ||
          act.contains('DEPOSIT') ||
          act.contains('PAYOUT') ||
          act.contains('ESCROW') ||
          act.contains('WALLET');
    }).toList();

    final entries = <Map<String, dynamic>>[];

    if (filter == 'ALL' || filter == 'DEPOSITS') {
      for (final d in s.deposits) {
        entries.add({
          'kind': 'DEPOSIT',
          'badge': 'طلب إيداع',
          'title': '${d.userName} • +${d.amountEgp.toStringAsFixed(0)} ج.م',
          'subtitle':
              'الوسيلة: ${d.method} • من: ${d.senderIdentifier}${d.processedByName != null ? ' • المعتمد: ${d.processedByName}' : ''}',
          'meta':
              'الحالة: ${d.status == 'PENDING' ? 'قيد المراجعة' : d.status == 'REJECTED' ? 'مرفوض' : 'معتمد ومضاف'}${(d.transactionRef ?? '').isNotEmpty ? ' • مرجع: ${d.transactionRef}' : ''}${(d.adminNotes ?? '').isNotEmpty ? ' • ملاحظة: ${d.adminNotes}' : ''}',
          'date': d.processedAt ?? d.createdAt,
          'status': d.status,
          'isPositive': true,
        });
      }
    }

    if (filter == 'ALL' || filter == 'PAYOUTS') {
      for (final p in s.payouts) {
        entries.add({
          'kind': 'PAYOUT',
          'badge': 'طلب سحب',
          'title': '${p.hostName} • -${p.amountEgp.toStringAsFixed(0)} ج.م',
          'subtitle':
              'الوسيلة: ${p.method} • إلى: ${p.accountIdentifier}${p.processedByName != null ? ' • المعتمد: ${p.processedByName}' : ''}',
          'meta':
              'الحالة: ${p.status == 'PENDING' ? 'قيد المراجعة' : p.status == 'REJECTED' ? 'مرفوض (مرتجع)' : 'تم التحويل'}${(p.transactionRef ?? '').isNotEmpty ? ' • مرجع: ${p.transactionRef}' : ''}${(p.adminNotes ?? '').isNotEmpty ? ' • ملاحظة: ${p.adminNotes}' : ''}',
          'date': p.processedAt ?? p.createdAt,
          'status': p.status,
          'isPositive': false,
        });
      }
    }

    if (filter == 'ALL' || filter == 'LEDGER') {
      for (final l in s.ledgerEntries) {
        final isCredit = l.direction.toUpperCase() == 'CREDIT';
        entries.add({
          'kind': 'LEDGER',
          'badge': 'قيد محاسبي',
          'title':
              '${l.userName} • ${isCredit ? '+' : '-'}${l.amountEgp.toStringAsFixed(0)} ج.م',
          'subtitle': l.descriptionAr,
          'meta':
              'النوع: ${l.type} • الرصيد بعد القيد: ${l.balanceAfterEgp.toStringAsFixed(0)} ج.م',
          'date': l.createdAt,
          'status': isCredit ? 'PAID' : 'DEBIT',
          'isPositive': isCredit,
        });
      }
    }

    if (filter == 'ALL' || filter == 'AUDIT') {
      for (final a in financeAudits) {
        entries.add({
          'kind': 'AUDIT',
          'badge': 'تدقيق مالي',
          'title': '${a.action} • بواسطة: ${a.actorName}',
          'subtitle': a.details,
          'meta': 'الوحدة: ${a.moduleName} • المعرف: ${a.targetId}',
          'date': a.createdAt,
          'status': 'AUDIT',
          'isPositive': true,
        });
      }
    }

    final filtered = entries.where((e) {
      if (query.isEmpty) return true;
      final blob =
          '${e['title']} ${e['subtitle']} ${e['meta']} ${e['date']} ${e['badge']}'
              .toLowerCase();
      return blob.contains(query);
    }).toList()
      ..sort((a, b) => (b['date'] as String).compareTo(a['date'] as String));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            AdminMiniFinanceKpi(
              label: 'إجمالي الإيداعات المعتمدة',
              value: '+${approvedDepositsTotal.toStringAsFixed(0)} ج.م',
              color: AppTheme.successColor,
            ),
            AdminMiniFinanceKpi(
              label: 'إجمالي السحوبات المحولة',
              value: '${approvedPayoutsTotal.toStringAsFixed(0)} ج.م',
              color: AppTheme.primaryColor,
            ),
            AdminMiniFinanceKpi(
              label: 'طلبات قيد المراجعة',
              value: '$pendingTotalCount طلب',
              color: AppTheme.warningColor,
            ),
            AdminMiniFinanceKpi(
              label: 'قيود التدقيق والدفتر',
              value: '${s.ledgerEntries.length + financeAudits.length} سجل',
              color: AppTheme.textPrimary,
            ),
          ],
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            AdminFilterChipItem(
              label: 'الكل',
              selected: filter == 'ALL',
              onTap: () => onFilterChanged('ALL'),
            ),
            AdminFilterChipItem(
              label: 'طلبات الإيداع (${s.deposits.length})',
              selected: filter == 'DEPOSITS',
              onTap: () => onFilterChanged('DEPOSITS'),
            ),
            AdminFilterChipItem(
              label: 'طلبات السحب (${s.payouts.length})',
              selected: filter == 'PAYOUTS',
              onTap: () => onFilterChanged('PAYOUTS'),
            ),
            AdminFilterChipItem(
              label: 'دفتر القيود (${s.ledgerEntries.length})',
              selected: filter == 'LEDGER',
              onTap: () => onFilterChanged('LEDGER'),
            ),
            AdminFilterChipItem(
              label: 'قرارات التدقيق (${financeAudits.length})',
              selected: filter == 'AUDIT',
              onTap: () => onFilterChanged('AUDIT'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        TextField(
          controller: searchController,
          onChanged: (_) => onSearchChanged(),
          decoration: const InputDecoration(
            prefixIcon: Icon(LucideIcons.search, size: 18),
            hintText: 'ابحث باسم المستخدم، رقم الهاتف، رقم المرجع أو المبلغ...',
            isDense: true,
          ),
        ),
        const SizedBox(height: 12),
        if (filtered.isEmpty)
          const EmptyStateWidget(
            title: 'لا توجد سجلات مالية مطابقة لمعايير التصفية',
          )
        else
          ...filtered.map((item) {
            final status = item['status'] as String;
            final badgeVariant = status == 'PENDING'
                ? RahalBadgeVariant.warning
                : status == 'REJECTED' || status == 'DEBIT'
                    ? RahalBadgeVariant.error
                    : RahalBadgeVariant.verified;
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        RahalTrustBadge(
                          variant: badgeVariant,
                          label: item['badge'] as String,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            item['title'] as String,
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        Text(
                          item['date'] as String,
                          style: const TextStyle(
                            fontSize: 11,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      item['subtitle'] as String,
                      style: const TextStyle(fontSize: 12.5),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      item['meta'] as String,
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

}

class AdminCouponsSection extends StatelessWidget {
  final List<AdminCouponModel> coupons;
  final VoidCallback onCreateCoupon;

  const AdminCouponsSection({
    super.key,
    required this.coupons,
    required this.onCreateCoupon,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: ElevatedButton.icon(
            onPressed: onCreateCoupon,
            icon: const Icon(LucideIcons.plus, size: 18),
            label: const Text('إنشاء كود خصم جديد'),
          ),
        ),
        const SizedBox(height: 10),
        if (coupons.isEmpty)
          const EmptyStateWidget(title: 'لا توجد أكواد خصم مسجلة')
        else
          ...coupons.map((c) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${c.code} (${c.discountValue.toStringAsFixed(0)} ${c.discountType == 'PERCENTAGE' ? '%' : 'ج.م'})',
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.primaryDark,
                            ),
                          ),
                        ),
                        Switch(
                          value: c.isActive,
                          onChanged: (v) =>
                              context.read<AdminCubit>().toggleCouponStatus(
                                    couponId: c.id,
                                    isActive: v,
                                  ),
                        ),
                        IconButton(
                          tooltip: 'حذف',
                          color: AppTheme.errorColor,
                          onPressed: () =>
                              context.read<AdminCubit>().deleteCoupon(c.id),
                          icon: const Icon(LucideIcons.trash2),
                        ),
                      ],
                    ),
                    Text(
                      '${c.descriptionAr} • الاستخدام: ${c.usedCount}/${c.maxUses}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

}

class AdminDepositClaimsSection extends StatelessWidget {
  final List<AdminDepositClaimModel> claims;

  const AdminDepositClaimsSection({
    super.key,
    required this.claims,
  });

  @override
  Widget build(BuildContext context) {
    if (claims.isEmpty) {
      return const EmptyStateWidget(title: 'لا توجد مطالبات تلفيات على التأمين');
    }
    return Column(
      children: claims.map((c) {
        final isPending = c.status == 'PENDING_REVIEW';
        return Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: RahalLuxuryCard(
            padding: const EdgeInsets.all(14),
            borderColor:
                isPending ? AppTheme.warningBorder : AppTheme.borderSkyStrong,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${c.propertyTitle.isNotEmpty ? c.propertyTitle : c.bookingId} — ${c.claimedAmountEgp.toStringAsFixed(0)} ج.م',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    RahalTrustBadge(
                      variant: isPending
                          ? RahalBadgeVariant.warning
                          : c.status == 'REJECTED_REFUND_GUEST'
                              ? RahalBadgeVariant.error
                              : RahalBadgeVariant.verified,
                      label: isPending
                          ? 'بانتظار المراجعة'
                          : c.status == 'APPROVED_HOST_AWARD'
                              ? 'تم اعتماد التعويض'
                              : c.status == 'PARTIAL_SETTLEMENT'
                                  ? 'تسوية جزئية'
                                  : c.status == 'REJECTED_REFUND_GUEST'
                                      ? 'مرفوض ومسترد'
                                      : c.status,
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'المضيف: ${c.hostName} • الضيف: ${c.guestName} • التأمين المحتجز: ${c.securityDepositEgp.toStringAsFixed(0)} ج.م',
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                  ),
                ),
                if (c.description.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(c.description, style: const TextStyle(fontSize: 12.5)),
                ],
                if (isPending) ...[
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.successColor,
                        ),
                        onPressed: () async {
                          try {
                            await context.read<AdminCubit>().resolveDepositClaim(
                                  claimId: c.id,
                                  decision: 'APPROVED_HOST_AWARD',
                                  awardedAmountEgp: c.claimedAmountEgp,
                                  adminNotes:
                                      'تم اعتماد التعويض بعد فحص الأدلة المرفقة',
                                );
                          } catch (e) {
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(DioClient.extractErrorMessage(e)),
                                  backgroundColor: AppTheme.errorColor,
                                ),
                              );
                            }
                          }
                        },
                        icon: const Icon(LucideIcons.check, size: 17),
                        label: const Text('اعتماد التعويض'),
                      ),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppTheme.errorColor,
                        ),
                        onPressed: () async {
                          try {
                            await context.read<AdminCubit>().resolveDepositClaim(
                                  claimId: c.id,
                                  decision: 'REJECTED_REFUND_GUEST',
                                  awardedAmountEgp: 0,
                                  adminNotes:
                                      'تم رفض المطالبة ورد التأمين بالكامل للطالب',
                                );
                          } catch (e) {
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(DioClient.extractErrorMessage(e)),
                                  backgroundColor: AppTheme.errorColor,
                                ),
                              );
                            }
                          }
                        },
                        icon: const Icon(LucideIcons.circleX, size: 17),
                        label: const Text('رفض ورد التأمين'),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

}

class AdminLedgerSection extends StatelessWidget {
  final List<AdminLedgerEntryModel> entries;

  const AdminLedgerSection({
    super.key,
    required this.entries,
  });

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(LucideIcons.wallet, color: AppTheme.primaryColor),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'دفتر قيود الضمان والعمولات (${entries.length})',
                  style: const TextStyle(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          const Divider(height: 18),
          if (entries.isEmpty)
            const Text('لا توجد قيود مالية مسجلة حتى الآن.')
          else
            ...entries.take(25).map((e) {
              final isCredit = e.direction == 'CREDIT';
              final statusUpper = e.bookingStatus.toUpperCase();
              final rentUpper = e.rentEscrowStatus.toUpperCase();
              final depositUpper = e.depositStatus.toUpperCase();
              final isFrozenForDispute = statusUpper == 'DISPUTED' ||
                  rentUpper == 'FROZEN_FOR_DISPUTE' ||
                  depositUpper == 'FROZEN_FOR_DISPUTE';
              final canForceRelease = e.bookingId.isNotEmpty &&
                  !isFrozenForDispute &&
                  rentUpper != 'RELEASED_TO_HOST' &&
                  rentUpper != 'REFUNDED_TO_GUEST' &&
                  (statusUpper == 'COMPLETED' ||
                      statusUpper == 'CHECKOUT_PENDING_INSPECTION');
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      isFrozenForDispute
                          ? LucideIcons.shieldAlert
                          : isCredit
                              ? LucideIcons.arrowDownLeft
                              : LucideIcons.arrowUpRight,
                      size: 16,
                      color: isFrozenForDispute
                          ? AppTheme.errorColor
                          : isCredit
                              ? AppTheme.successColor
                              : AppTheme.errorColor,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            e.descriptionAr.isNotEmpty ? e.descriptionAr : e.type,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          Text(
                            '${e.userName} • ${e.createdAt}',
                            style: const TextStyle(
                              fontSize: 11,
                              color: AppTheme.textSecondary,
                            ),
                          ),
                          if (e.bookingStatus.isNotEmpty ||
                              e.rentEscrowStatus.isNotEmpty) ...[
                            const SizedBox(height: 3),
                            Text(
                              'حالة الحجز: ${e.bookingStatus.isNotEmpty ? e.bookingStatus : '-'} • الضمان: ${e.rentEscrowStatus.isNotEmpty ? e.rentEscrowStatus : '-'} • التأمين: ${e.depositStatus.isNotEmpty ? e.depositStatus : '-'}',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: isFrozenForDispute
                                    ? AppTheme.errorColor
                                    : AppTheme.primaryDark,
                              ),
                            ),
                          ],
                          if (canForceRelease) ...[
                            const SizedBox(height: 4),
                            Align(
                              alignment: Alignment.centerRight,
                              child: OutlinedButton.icon(
                                style: OutlinedButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 4,
                                  ),
                                  minimumSize: Size.zero,
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                  foregroundColor: AppTheme.successColor,
                                  side: const BorderSide(
                                    color: AppTheme.successColor,
                                  ),
                                ),
                                onPressed: () => context
                                    .read<AdminCubit>()
                                    .releaseSingleBookingEscrow(e.bookingId),
                                icon: const Icon(LucideIcons.unlock, size: 13),
                                label: const Text(
                                  'تحرير فوري',
                                  style: TextStyle(fontSize: 11),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    Text(
                      '${isCredit ? '+' : (e.direction == 'HOLD' ? '' : '-')}${e.amountEgp.toStringAsFixed(e.amountEgp == e.amountEgp.roundToDouble() ? 0 : 2)} ج.م',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: isFrozenForDispute
                            ? AppTheme.errorColor
                            : isCredit
                                ? AppTheme.successColor
                                : AppTheme.primaryDark,
                      ),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

}

class AdminFinancialConfigEditorCard extends StatefulWidget {
  final AdminFinancialConfigModel config;

  const AdminFinancialConfigEditorCard({super.key, required this.config});

  @override
  State<AdminFinancialConfigEditorCard> createState() =>
      _AdminFinancialConfigEditorCardState();
}

class _AdminFinancialConfigEditorCardState
    extends State<AdminFinancialConfigEditorCard> {
  late String _commissionType;
  late String _depositMode;
  late String _csrDiscountType;
  late bool _csrEnabled;
  late final TextEditingController _commissionValCtrl;
  late final TextEditingController _defaultDepositCtrl;
  late final TextEditingController _csrDiscountCtrl;
  late final TextEditingController _minPayoutCtrl;
  late final TextEditingController _maxPayoutCtrl;
  late final TextEditingController _instapayCtrl;
  late final TextEditingController _vodafoneCtrl;

  @override
  void initState() {
    super.initState();
    _commissionValCtrl = TextEditingController();
    _defaultDepositCtrl = TextEditingController();
    _csrDiscountCtrl = TextEditingController();
    _minPayoutCtrl = TextEditingController();
    _maxPayoutCtrl = TextEditingController();
    _instapayCtrl = TextEditingController();
    _vodafoneCtrl = TextEditingController();
    _syncFromWidget();
  }

  @override
  void didUpdateWidget(covariant AdminFinancialConfigEditorCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.config != widget.config) {
      _syncFromWidget();
    }
  }

  void _syncFromWidget() {
    final c = widget.config;
    const validComm = {
      'PERCENTAGE',
      'FIXED',
      'FIXED_PER_NIGHT',
      'DAILY_FIXED',
    };
    const validDep = {
      'HOST_DEFINED',
      'FIXED_GLOBAL',
      'PERCENTAGE_OF_RENT',
    };
    final rawComm = c.commissionType.trim().toUpperCase();
    final rawDep = c.securityDepositMode.trim().toUpperCase();
    final rawCsrType = c.csrCommissionDiscountType.trim().toUpperCase();
    _commissionType = validComm.contains(rawComm) ? rawComm : 'PERCENTAGE';
    _depositMode = validDep.contains(rawDep) ? rawDep : 'HOST_DEFINED';
    _csrDiscountType = rawCsrType == 'FIXED' ? 'FIXED' : 'PERCENTAGE';
    _csrEnabled = c.csrDiscountEnabled;
    _commissionValCtrl.text = c.commissionValue.toStringAsFixed(1);
    _defaultDepositCtrl.text = c.defaultSecurityDepositValue.toStringAsFixed(0);
    _csrDiscountCtrl.text = c.csrCommissionDiscountValue.toStringAsFixed(1);
    _minPayoutCtrl.text = c.minPayoutAmountEgp.toStringAsFixed(0);
    _maxPayoutCtrl.text = c.maxPayoutAmountEgp.toStringAsFixed(0);
    _instapayCtrl.text = c.defaultInstapayHandle;
    _vodafoneCtrl.text = c.defaultVodafoneCashPhone;
  }

  @override
  void dispose() {
    _commissionValCtrl.dispose();
    _defaultDepositCtrl.dispose();
    _csrDiscountCtrl.dispose();
    _minPayoutCtrl.dispose();
    _maxPayoutCtrl.dispose();
    _instapayCtrl.dispose();
    _vodafoneCtrl.dispose();
    super.dispose();
  }

  void _save() {
    final next = AdminFinancialConfigModel(
      commissionType: _commissionType,
      commissionValue:
          double.tryParse(_commissionValCtrl.text.trim()) ??
              widget.config.commissionValue,
      securityDepositMode: _depositMode,
      defaultSecurityDepositValue:
          double.tryParse(_defaultDepositCtrl.text.trim()) ??
              widget.config.defaultSecurityDepositValue,
      minSecurityDepositEgp: widget.config.minSecurityDepositEgp,
      maxSecurityDepositEgp: widget.config.maxSecurityDepositEgp,
      csrDiscountEnabled: _csrEnabled,
      csrCommissionDiscountType: _csrDiscountType,
      csrCommissionDiscountValue:
          double.tryParse(_csrDiscountCtrl.text.trim()) ??
              widget.config.csrCommissionDiscountValue,
      minPayoutAmountEgp:
          double.tryParse(_minPayoutCtrl.text.trim()) ??
              widget.config.minPayoutAmountEgp,
      maxPayoutAmountEgp:
          double.tryParse(_maxPayoutCtrl.text.trim()) ??
              widget.config.maxPayoutAmountEgp,
      defaultInstapayHandle: _instapayCtrl.text.trim(),
      defaultVodafoneCashPhone: _vodafoneCtrl.text.trim(),
    );
    context.read<AdminCubit>().updateFinancialConfig(next);
  }

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      borderColor: AppTheme.borderSkyStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Row(
            children: [
              Icon(LucideIcons.slidersHorizontal, color: AppTheme.primaryColor),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'المحرك المالي وسياسات العمولة والضمان',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          DropdownButtonFormField<String>(
            initialValue: _commissionType,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'نظام عمولة المنصة'),
            items: const [
              DropdownMenuItem(value: 'PERCENTAGE', child: Text('نسبة مئوية (%)')),
              DropdownMenuItem(value: 'FIXED', child: Text('مبلغ ثابت (ج.م)')),
              DropdownMenuItem(
                value: 'FIXED_PER_NIGHT',
                child: Text('مبلغ ثابت لكل ليلة'),
              ),
              DropdownMenuItem(
                value: 'DAILY_FIXED',
                child: Text('رسوم يومية ثابتة'),
              ),
            ],
            onChanged: (v) {
              if (v != null) setState(() => _commissionType = v);
            },
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _commissionValCtrl,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'قيمة العمولة'),
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            initialValue: _depositMode,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'سياسة مبلغ التأمين'),
            items: const [
              DropdownMenuItem(
                value: 'HOST_DEFINED',
                child: Text('يحدده المضيف لكل وحدة'),
              ),
              DropdownMenuItem(
                value: 'FIXED_GLOBAL',
                child: Text('قيمة ثابتة موحدة'),
              ),
              DropdownMenuItem(
                value: 'PERCENTAGE_OF_RENT',
                child: Text('نسبة مئوية من الإيجار'),
              ),
            ],
            onChanged: (v) {
              if (v != null) setState(() => _depositMode = v);
            },
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _defaultDepositCtrl,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'مبلغ التأمين الافتراضي (ج.م)'),
          ),
          const SizedBox(height: 10),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text(
              'تفعيل خصم التكافل المجتمعي (CSR)',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
            ),
            value: _csrEnabled,
            onChanged: (v) => setState(() => _csrEnabled = v),
          ),
          DropdownButtonFormField<String>(
            initialValue: _csrDiscountType,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'نوع خصم CSR'),
            items: const [
              DropdownMenuItem(value: 'PERCENTAGE', child: Text('نسبة مئوية (%) من العمولة')),
              DropdownMenuItem(value: 'FIXED', child: Text('مبلغ ثابت (ج.م) من العمولة')),
            ],
            onChanged: (v) {
              if (v != null) setState(() => _csrDiscountType = v);
            },
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _csrDiscountCtrl,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              labelText: _csrDiscountType == 'FIXED'
                  ? 'قيمة خصم CSR (ج.م)'
                  : 'نسبة خصم CSR (%)',
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _minPayoutCtrl,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'الحد الأدنى لسحب الأرباح (ج.م)'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _maxPayoutCtrl,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'الحد الأقصى لسحب الأرباح (ج.م)'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _instapayCtrl,
            decoration: const InputDecoration(labelText: 'حساب InstaPay الافتراضي'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _vodafoneCtrl,
            decoration: const InputDecoration(labelText: 'رقم فودافون كاش الافتراضي'),
          ),
          const SizedBox(height: 16),
          RahalGradientButton(
            label: 'حفظ وتطبيق إعدادات المحرك المالي',
            icon: LucideIcons.slidersHorizontal,
            gradient: AppTheme.brandAccentGradient,
            onPressed: _save,
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: () =>
                    context.read<AdminCubit>().releaseEligibleEscrows(),
                icon: const Icon(LucideIcons.wallet, size: 17),
                label: const Text('تحرير الضمانات المستحقة'),
              ),
              OutlinedButton.icon(
                onPressed: () =>
                    context.read<AdminCubit>().releaseExpiredSoftLocks(),
                icon: const Icon(LucideIcons.lockOpen, size: 17),
                label: const Text('فك الأقفال المؤقتة المنتهية'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}


class AdminMiniFinanceKpi extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const AdminMiniFinanceKpi({
    super.key,
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 210,
      child: RahalLuxuryCard(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 11.5,
                color: AppTheme.textSecondary,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              value,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// نافذة اختيار وترقية مستخدم مسجّل حالياً إلى مشرف/أدمن مع تحديد الرتبة والصلاحيات التفصيلية.
