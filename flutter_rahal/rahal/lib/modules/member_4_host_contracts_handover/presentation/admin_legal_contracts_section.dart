import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_6_admin_governance/data/admin_governance_data.dart';
import '../../member_6_admin_governance/logic/admin_governance_cubit.dart';

// --- Merged from admin_legal_contracts_section.dart ---
// مكوّن واجهة مخصص لميزة لوحة الإدارة والحوكمة (RBAC) (AdminLegalContractsSection): جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// قسم إدارة العقود والإصدارات القانونية («العقود والقوانين») في لوحة الإدارة.
/// Supports creating drafts, editing drafts, scheduling effectiveFrom/effectiveTo,
/// immutable publish/archive with confirmation dialogs, and read-only clause viewing.
class AdminLegalContractsSection extends StatelessWidget {
  final List<ContractVersionModel> versions;

  const AdminLegalContractsSection({
    super.key,
    required this.versions,
  });

  @override
  Widget build(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final currentUser =
        authState is AuthAuthenticated ? authState.user : null;
    final canMutate = currentUser != null &&
        (currentUser.isRootSuperAdmin ||
            currentUser.hasAdminPermission('manage_staff'));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'العقود والإصدارات القانونية (${versions.length})',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
            ),
            if (canMutate)
              FilledButton.icon(
                onPressed: () => _showContractVersionDialog(context),
                icon: const Icon(LucideIcons.plus, size: 16),
                label: const Text('إصدار جديد'),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: AppTheme.primaryColor.withValues(alpha: 0.08),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: AppTheme.borderSkyStrong),
          ),
          child: const Text(
            'مبدأ عدم الرجعية: أي إصدار جديد أو مجدول يطبق فقط على الحجوزات الجديدة بعد تاريخ السريان. العقود السابقة تحتفظ بنسختها القانونية الأصلية الثابتة غير القابلة للتعديل.',
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
          ),
        ),
        const SizedBox(height: 12),
        // [خطوة 1] عرض بطاقات الإصدارات القانونية (DRAFT/SCHEDULED/ACTIVE/ARCHIVED) مع عداد العقود المرتبطة بكل إصدار.
        if (versions.isEmpty)
          const RahalLuxuryCard(
            child: Center(
              child: Text('لا توجد إصدارات قانونية مسجلة حالياً.'),
            ),
          )
        else
          ...versions.map(
            (v) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: _statusColor(v.status)
                                .withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            'V${v.versionNumber} • ${_statusLabelAr(v.status)}',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: _statusColor(v.status),
                            ),
                          ),
                        ),
                        const Spacer(),
                        Text(
                          'العقود المرتبطة: ${v.bookingsCount}',
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      v.title,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    if (v.lawReferenceAr.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        v.lawReferenceAr,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ],
                    const SizedBox(height: 6),
                    Text(
                      'تاريخ السريان: ${v.effectiveFrom}${v.effectiveTo != null && v.effectiveTo!.isNotEmpty ? ' • حتى ${v.effectiveTo}' : ''} • البنود: ${v.content.length}',
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        OutlinedButton.icon(
                          onPressed: () => _showReadOnlyViewer(context, v),
                          icon: const Icon(LucideIcons.eye, size: 15),
                          label: const Text('عرض البنود'),
                        ),
                        // [خطوة 2] فرض الثبات القانوني في الواجهة: إتاحة التعديل والنشر للمسودات (DRAFT) فقط ومنع تعديل العقود المنشورة.
                        if (canMutate && v.status == 'DRAFT') ...[
                          OutlinedButton.icon(
                            onPressed: () =>
                                _showContractVersionDialog(context, existing: v),
                            icon: const Icon(LucideIcons.pencil, size: 15),
                            label: const Text('تعديل المسودة'),
                          ),
                          FilledButton.icon(
                            onPressed: () => _confirmAndPublish(context, v),
                            icon: const Icon(LucideIcons.checkCircle2, size: 15),
                            label: const Text('نشر واعتماد'),
                          ),
                        ],
                        if (canMutate && v.status != 'ARCHIVED')
                          OutlinedButton.icon(
                            onPressed: () => _confirmAndArchive(context, v),
                            icon: const Icon(LucideIcons.archive, size: 15),
                            label: const Text('أرشفة'),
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

  static Color _statusColor(String status) {
    switch (status.toUpperCase()) {
      case 'ACTIVE':
        return AppTheme.successColor;
      case 'SCHEDULED':
        return AppTheme.primaryColor;
      case 'ARCHIVED':
        return AppTheme.textSecondary;
      default:
        return AppTheme.warningColor;
    }
  }

  static String _statusLabelAr(String status) {
    switch (status.toUpperCase()) {
      case 'ACTIVE':
        return 'سارٍ (معتمد)';
      case 'SCHEDULED':
        return 'مجدول';
      case 'ARCHIVED':
        return 'مؤرشف (للقراءة فقط)';
      case 'DRAFT':
      default:
        return 'مسودة';
    }
  }

  Future<void> _showReadOnlyViewer(
    BuildContext context,
    ContractVersionModel v,
  ) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('V${v.versionNumber} — ${v.title}'),
        content: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'الحالة: ${_statusLabelAr(v.status)} • سريان من: ${v.effectiveFrom}${v.effectiveTo != null && v.effectiveTo!.isNotEmpty ? ' إلى ${v.effectiveTo}' : ''}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppTheme.primaryDark,
                ),
              ),
              if (v.lawReferenceAr.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  v.lawReferenceAr,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                  ),
                ),
              ],
              const Divider(height: 20),
              if (v.content.isEmpty)
                const Text('لا توجد بنود مضافة لهذا الإصدار.')
              else
                ...v.content.map(
                  (c) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'البند ${c.clauseNumber}: ${c.titleAr}',
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          c.bodyAr,
                          style: const TextStyle(fontSize: 12.5, height: 1.5),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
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
  }

  Future<void> _confirmAndPublish(
    BuildContext context,
    ContractVersionModel v,
  ) async {
    // [خطوة 3] تأكيد النشر النهائي مع تنبيه المشرف بعدم الرجعية على الحجوزات السابقة.
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأكيد نشر واعتماد الإصدار القانوني'),
        content: Text(
          'بمجرد نشر الإصدار V${v.versionNumber} (${v.title}) يصبح غير قابل للتعديل نهائياً ويُطبق على الحجوزات الجديدة فقط اعتباراً من تاريخ السريان (${v.effectiveFrom}). هل تريد المتابعة؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('تأكيد النشر النهائي'),
          ),
        ],
      ),
    );
    if (ok == true && context.mounted) {
      await context.read<AdminCubit>().publishContractVersion(v.id);
    }
  }

  Future<void> _confirmAndArchive(
    BuildContext context,
    ContractVersionModel v,
  ) async {
    // [خطوة 4] أرشفة الإصدار للقراءة فقط مع صيانة كافة العقود التاريخية المبرمة بموجبه.
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأكيد أرشفة الإصدار القانوني'),
        content: Text(
          'سيتم نقل الإصدار V${v.versionNumber} (${v.title}) إلى الأرشيف للقراءة فقط مع الحفاظ الكامل على العقود المبرمة سابقاً بموجبه (${v.bookingsCount} عقد). هل تريد المتابعة؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppTheme.errorColor),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('تأكيد الأرشفة'),
          ),
        ],
      ),
    );
    if (ok == true && context.mounted) {
      await context.read<AdminCubit>().archiveContractVersion(v.id);
    }
  }

  Future<void> _showContractVersionDialog(
    BuildContext context, {
    ContractVersionModel? existing,
  }) async {
    final isEdit = existing != null;
    final firstClause = existing != null && existing.content.isNotEmpty
        ? existing.content.first
        : null;
    final titleCtrl = TextEditingController(text: existing?.title ?? '');
    final lawRefCtrl = TextEditingController(
      text: existing?.lawReferenceAr.isNotEmpty == true
          ? existing!.lawReferenceAr
          : 'قانون الإيجار المؤقت المصري رقم 4 لسنة 1996',
    );
    final clauseTitleCtrl = TextEditingController(
      text: firstClause?.titleAr ?? '',
    );
    final clauseBodyCtrl = TextEditingController(
      text: firstClause?.bodyAr ?? '',
    );
    final effectiveFromCtrl = TextEditingController(
      text: existing?.effectiveFrom.isNotEmpty == true
          ? existing!.effectiveFrom
          : DateTime.now().toUtc().toIso8601String(),
    );
    final effectiveToCtrl = TextEditingController(
      text: existing?.effectiveTo ?? '',
    );
    var publishNow = false;
    String? localError;

    await showDialog<void>(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(
            isEdit
                ? 'تعديل مسودة العقد (V${existing.versionNumber})'
                : 'إنشاء إصدار عقد قانوني جديد',
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (localError != null) ...[
                  Text(
                    localError!,
                    style: const TextStyle(
                      color: AppTheme.errorColor,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'عنوان الإصدار *',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: lawRefCtrl,
                  decoration: const InputDecoration(
                    labelText: 'المرجع القانوني',
                  ),
                ),
                const SizedBox(height: 8),
                Directionality(
                  textDirection: TextDirection.ltr,
                  child: TextField(
                    controller: effectiveFromCtrl,
                    decoration: const InputDecoration(
                      labelText: 'تاريخ السريان (ISO UTC) *',
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Directionality(
                  textDirection: TextDirection.ltr,
                  child: TextField(
                    controller: effectiveToCtrl,
                    decoration: const InputDecoration(
                      labelText: 'تاريخ الانتهاء (اختياري ISO UTC)',
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: clauseTitleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'عنوان البند الأول *',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: clauseBodyCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'نص البند القانوني *',
                  ),
                ),
                if (!isEdit)
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: publishNow,
                    onChanged: (v) => setLocal(() => publishNow = v ?? false),
                    title: const Text(
                      'نشر واعتماد فوري (يطبق على الحجوزات الجديدة فقط)',
                      style: TextStyle(fontSize: 12),
                    ),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogCtx).pop(),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () async {
                // [خطوة 5] التحقق من العنوان ونص البند وصيغة تواريخ السريان ISO UTC قبل الحفظ في AdminCubit.
                final title = titleCtrl.text.trim();
                final clauseTitle = clauseTitleCtrl.text.trim();
                final clauseBody = clauseBodyCtrl.text.trim();
                final effFrom = effectiveFromCtrl.text.trim();
                final effTo = effectiveToCtrl.text.trim();
                if (title.isEmpty ||
                    clauseTitle.isEmpty ||
                    clauseBody.isEmpty ||
                    DateTime.tryParse(effFrom) == null) {
                  setLocal(
                    () => localError =
                        'يرجى إدخال العنوان ونص البند وتاريخ سريان بصيغة ISO صحيحة.',
                  );
                  return;
                }
                if (effTo.isNotEmpty && DateTime.tryParse(effTo) == null) {
                  setLocal(
                    () => localError =
                        'تاريخ الانتهاء غير صالح؛ استخدم صيغة ISO أو اتركه فارغاً.',
                  );
                  return;
                }
                final cubit = context.read<AdminCubit>();
                final clauses = [
                  ContractClauseModel(
                    clauseNumber: firstClause?.clauseNumber.isNotEmpty == true
                        ? firstClause!.clauseNumber
                        : '1',
                    titleAr: clauseTitle,
                    bodyAr: clauseBody,
                  ),
                  if (existing != null && existing.content.length > 1)
                    ...existing.content.skip(1),
                ];
                Navigator.of(dialogCtx).pop();
                try {
                  if (isEdit) {
                    await cubit.updateContractVersion(
                      id: existing.id,
                      title: title,
                      lawReferenceAr: lawRefCtrl.text.trim(),
                      content: clauses,
                      effectiveFrom: effFrom,
                      effectiveTo: effTo,
                    );
                  } else {
                    await cubit.createContractVersion(
                      title: title,
                      lawReferenceAr: lawRefCtrl.text.trim(),
                      content: clauses,
                      effectiveFrom: effFrom,
                      effectiveTo: effTo.isEmpty ? null : effTo,
                      publishImmediately: publishNow,
                    );
                  }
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
              child: Text(isEdit ? 'حفظ التعديلات' : 'حفظ الإصدار'),
            ),
          ],
        ),
      ),
    );
    titleCtrl.dispose();
    lawRefCtrl.dispose();
    clauseTitleCtrl.dispose();
    clauseBodyCtrl.dispose();
    effectiveFromCtrl.dispose();
    effectiveToCtrl.dispose();
  }
}
