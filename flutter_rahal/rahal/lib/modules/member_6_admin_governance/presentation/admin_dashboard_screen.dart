import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/guards/role_guard.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/data/auth_kyc_notifications_data.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_3_bookings_engine/presentation/booking_widgets.dart';
import '../data/admin_governance_data.dart';
import '../logic/admin_governance_cubit.dart';
import '../../member_5_wallet_disputes_verify/presentation/admin_dispute_detail_screen.dart';
import '../../member_5_wallet_disputes_verify/presentation/admin_finance_treasury_widgets.dart';
import '../../member_4_host_contracts_handover/presentation/admin_host_moderation_widgets.dart';
import '../../member_4_host_contracts_handover/presentation/admin_legal_contracts_section.dart';
import 'admin_user_dossier_screen.dart';

// --- Merged from admin_dashboard_screen.dart ---
// شاشة في ميزة لوحة الإدارة والحوكمة (RBAC) (AdminDashboardScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



/// لوحة تحكم مدير النظام الشاملة المطابقة لـ `frontend/src/app/admin/dashboard/page.tsx`.
/// Full Super Admin Control Center guarded by RoleGuardWidget(SUPER_ADMIN).
class AdminDashboardScreen extends StatefulWidget {
  final bool showAppBar;
  final String? initialSection;

  const AdminDashboardScreen({
    super.key,
    this.showAppBar = true,
    this.initialSection,
  });

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  String _section = 'PROPERTIES';
  String _propFilter = 'ALL';
  String _userFilter = 'ALL';
  String _flaggedFilter = 'ALL';
  String _financeLogFilter = 'ALL';
  Timer? _alertsRefreshTimer;
  final _lookupCtrl = TextEditingController();
  final _sectionSearchCtrl = TextEditingController();
  final _financeSearchCtrl = TextEditingController();
  bool _isLookingUp = false;
  AdminLookupResultModel? _lookupResult;

  UserModel? _readViewer({bool listen = false}) {
    final authState = listen
        ? context.watch<AuthCubit>().state
        : context.read<AuthCubit>().state;
    return authState is AuthAuthenticated ? authState.user : null;
  }

  void _triggerLoadDashboard({bool silent = false}) {
    context.read<AdminCubit>().loadDashboard(
          silent: silent,
          viewer: _readViewer(listen: false),
        );
  }

  List<String> _permittedSectionIds(UserModel? user) {
    bool can(String perm) => user != null && user.hasAdminPermission(perm);
    return <String>[
      if (can('manage_properties')) 'PROPERTIES',
      if (can('manage_users')) 'USERS',
      if (can('manage_disputes')) ...['DISPUTES', 'CLAIMS'],
      if (can('manage_finances')) ...['PAYOUTS', 'FINANCE_LOG', 'COUPONS'],
      if (can('view_audit_logs') && !can('manage_finances')) 'FINANCE_LOG',
      if (can('manage_financial_config')) ...['FINANCIAL', 'LEGAL_CONTRACTS'],
      if (user != null && (user.isRootSuperAdmin || can('manage_staff')))
        'STAFF',
      if (can('manage_notifications')) 'NOTIFICATIONS',
      if (can('view_audit_logs') ||
          can('manage_disputes') ||
          can('manage_users') ||
          can('manage_properties'))
        'SECURITY_ALERTS',
      if (can('view_audit_logs')) 'AUDIT',
    ];
  }

  @override
  void initState() {
    super.initState();
    if (widget.initialSection != null && widget.initialSection!.isNotEmpty) {
      _section = widget.initialSection!;
    }
    final cubit = context.read<AdminCubit>();
    if (cubit.state is AdminInitial) {
      _triggerLoadDashboard();
    }
    _alertsRefreshTimer = Timer.periodic(
      const Duration(seconds: 20),
      (_) {
        if (!mounted) return;
        _triggerLoadDashboard(silent: true);
      },
    );
  }

  @override
  void dispose() {
    _alertsRefreshTimer?.cancel();
    _lookupCtrl.dispose();
    _sectionSearchCtrl.dispose();
    _financeSearchCtrl.dispose();
    super.dispose();
  }

  Future<void> _runGlobalLookup() async {
    final q = _lookupCtrl.text.trim();
    if (q.isEmpty) {
      setState(() => _lookupResult = null);
      return;
    }
    setState(() => _isLookingUp = true);
    try {
      final res = await context.read<AdminCubit>().repository.lookup(q);
      if (!mounted) return;
      setState(() => _lookupResult = res);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    } finally {
      if (mounted) setState(() => _isLookingUp = false);
    }
  }

  Future<void> _openBroadcastDialog() async {
    final titleCtrl = TextEditingController();
    final bodyCtrl = TextEditingController();
    final actionCtrl = TextEditingController(text: '/');
    String audience = 'ALL';
    bool isPinned = true;
    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlgState) => AlertDialog(
            title: const Text('بث إشعار جماعي للمنصة'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: audience,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'الجمهور / الشريحة المستهدفة'),
                    items: const [
                      DropdownMenuItem(value: 'ALL', child: Text('الجميع (ALL)')),
                      DropdownMenuItem(value: 'GUEST', child: Text('المستأجرون / الطلاب (GUEST)')),
                      DropdownMenuItem(value: 'HOST', child: Text('الملاك / المضيفون (HOST)')),
                      DropdownMenuItem(value: 'VERIFIED_USERS', child: Text('الموثقون فقط')),
                      DropdownMenuItem(value: 'UNVERIFIED_USERS', child: Text('غير الموثقين فقط')),
                      DropdownMenuItem(value: 'SPECIAL_CASE_USERS', child: Text('الحالات الخاصة والطلاب')),
                      DropdownMenuItem(value: 'STAFF', child: Text('طاقم الإدارة فقط')),
                    ],
                    onChanged: (v) {
                      if (v != null) setDlgState(() => audience = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: titleCtrl,
                    decoration: const InputDecoration(labelText: 'عنوان الإشعار'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: bodyCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(labelText: 'نص الرسالة'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: actionCtrl,
                    decoration: const InputDecoration(labelText: 'رابط الإجراء (اختياري)'),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('تثبيت الإشعار أعلى القائمة'),
                    value: isPinned,
                    onChanged: (v) => setDlgState(() => isPinned = v),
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
                child: const Text('إرسال البث'),
              ),
            ],
          ),
        ),
      );
      if (ok == true &&
          titleCtrl.text.trim().isNotEmpty &&
          bodyCtrl.text.trim().isNotEmpty &&
          mounted) {
        final result = await context.read<AdminCubit>().broadcastNotification(
              targetAudience: audience,
              titleAr: titleCtrl.text.trim(),
              bodyAr: bodyCtrl.text.trim(),
              actionUrl: actionCtrl.text.trim().isEmpty
                  ? '/'
                  : actionCtrl.text.trim(),
              isPinned: isPinned,
            );
        if (!mounted) return;
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(
                result.error ??
                    'تم بث الإشعار بنجاح إلى (${result.deliveredCount}) مستلم.',
              ),
              backgroundColor: result.error != null
                  ? AppTheme.errorColor
                  : AppTheme.successColor,
            ),
          );
      }
    } finally {
      titleCtrl.dispose();
      bodyCtrl.dispose();
      actionCtrl.dispose();
    }
  }

  Future<void> _openCreateCouponDialog() async {
    final codeCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final valCtrl = TextEditingController(text: '25');
    String discountType = 'PERCENTAGE';

    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlgState) => AlertDialog(
            title: const Text('إنشاء كود خصم ترويجي'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: codeCtrl,
                    decoration: const InputDecoration(
                      labelText: 'الكود (مثال: BATU25)',
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: descCtrl,
                    decoration: const InputDecoration(labelText: 'الوصف بالعربية'),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: discountType,
                    isExpanded: true,
                    items: const [
                      DropdownMenuItem(
                        value: 'PERCENTAGE',
                        child: Text('نسبة مئوية %'),
                      ),
                      DropdownMenuItem(value: 'FIXED', child: Text('مبلغ ثابت ج.م')),
                    ],
                    onChanged: (v) {
                      if (v != null) setDlgState(() => discountType = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: valCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'قيمة الخصم'),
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
                child: const Text('إنشاء'),
              ),
            ],
          ),
        ),
      );
      if (ok == true && codeCtrl.text.trim().isNotEmpty && mounted) {
        await context.read<AdminCubit>().createCoupon(
              code: codeCtrl.text.trim(),
              descriptionAr: descCtrl.text.trim().isNotEmpty
                  ? descCtrl.text.trim()
                  : 'خصم ترويجي للطلاب',
              discountType: discountType,
              discountValue: double.tryParse(valCtrl.text.trim()) ?? 25,
            );
      }
    } finally {
      codeCtrl.dispose();
      descCtrl.dispose();
      valCtrl.dispose();
    }
  }

  Future<void> _openDirectMessageDialog({
    required String userId,
    required String userName,
  }) async {
    final titleCtrl = TextEditingController();
    final bodyCtrl = TextEditingController();
    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('رسالة إدارية مباشرة إلى $userName'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(labelText: 'عنوان الإشعار'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: bodyCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'نص الرسالة'),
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
        await context.read<AdminCubit>().sendDirectNotification(
              targetUserId: userId,
              titleAr: titleCtrl.text.trim(),
              bodyAr: bodyCtrl.text.trim(),
            );
      }
    } finally {
      titleCtrl.dispose();
      bodyCtrl.dispose();
    }
  }

  Future<void> _openCreateStaffDialog() async {
    final nameCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final passwordCtrl = TextEditingController();
    String tier = 'ops_moderator';
    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlgState) => AlertDialog(
            title: const Text('إنشاء حساب مشرف إداري جديد'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(labelText: 'الاسم الكامل *'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: emailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'البريد الإلكتروني *'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: phoneCtrl,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'رقم الموبايل المصري *',
                      hintText: '01012345678',
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: passwordCtrl,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'كلمة المرور *',
                      hintText: '8 أحرف على الأقل (حروف وأرقام)',
                    ),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: tier,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'الرتبة الإدارية'),
                    items: const [
                      DropdownMenuItem(
                        value: 'ops_moderator',
                        child: Text('مشرف عمليات وعقارات (ops_moderator)'),
                      ),
                      DropdownMenuItem(
                        value: 'finance_admin',
                        child: Text('مدير مالي وسحوبات (finance_admin)'),
                      ),
                      DropdownMenuItem(
                        value: 'trust_safety_admin',
                        child: Text('مسؤول أمان ونزاعات (trust_safety_admin)'),
                      ),
                      DropdownMenuItem(
                        value: 'super_admin',
                        child: Text('مدير عام للنظام (super_admin)'),
                      ),
                    ],
                    onChanged: (v) {
                      if (v != null) setDlgState(() => tier = v);
                    },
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
                child: const Text('إضافة المشرف'),
              ),
            ],
          ),
        ),
      );
      if (ok == true &&
          nameCtrl.text.trim().isNotEmpty &&
          emailCtrl.text.trim().isNotEmpty &&
          phoneCtrl.text.trim().isNotEmpty &&
          passwordCtrl.text.trim().length >= 8 &&
          mounted) {
        await context.read<AdminCubit>().createStaff(
              fullName: nameCtrl.text.trim(),
              email: emailCtrl.text.trim(),
              phoneNumber: phoneCtrl.text.trim(),
              adminRoleTier: tier,
              password: passwordCtrl.text.trim(),
            );
      } else if (ok == true && passwordCtrl.text.trim().length < 8 && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('يجب إدخال كلمة مرور قوية للمشرف (8 أحرف على الأقل بحروف وأرقام).'),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      }
    } finally {
      nameCtrl.dispose();
      emailCtrl.dispose();
      phoneCtrl.dispose();
      passwordCtrl.dispose();
    }
  }

  Future<void> _openPromoteExistingUserDialog(
    List<AdminUserModel> initialUsers,
    List<AdminStaffModel> currentStaff,
  ) async {
    final viewer = _readViewer(listen: false);
    final canAssignSuperAdmin = viewer != null &&
        (viewer.isRootSuperAdmin ||
            viewer.adminRoleTier.trim().toLowerCase() == 'super_admin');

    final result = await showDialog<
        ({
          AdminUserModel user,
          String tier,
          List<String> permissions,
          String reason,
        })>(
      context: context,
      builder: (_) => _PromoteExistingUserDialog(
        initialUsers: initialUsers,
        currentStaff: currentStaff,
        canAssignSuperAdmin: canAssignSuperAdmin,
        repository: context.read<AdminCubit>().repository,
      ),
    );

    if (result != null && mounted) {
      await context.read<AdminCubit>().promoteExistingUserToStaff(
            userId: result.user.id,
            fullName: result.user.fullName,
            adminRoleTier: result.tier,
            adminPermissions: result.permissions,
            reason: result.reason.isNotEmpty
                ? result.reason
                : 'ترقية مستخدم مسجّل إلى فريق الإدارة (${result.tier})',
          );
    }
  }

  bool _canAccess(String perm) {
    final authState = context.read<AuthCubit>().state;
    final user = authState is AuthAuthenticated ? authState.user : null;
    return user != null && user.hasAdminPermission(perm);
  }

  Widget _buildAdminBannerActions() {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        if (_canAccess('manage_notifications'))
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppTheme.textPrimary,
            ),
            onPressed: () => setState(() => _section = 'NOTIFICATIONS'),
            icon: const Icon(LucideIcons.megaphone, size: 15),
            label: const Text('الإشعارات والبث'),
          ),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            foregroundColor: Colors.white,
            backgroundColor: Colors.white.withValues(alpha: 0.14),
            side: BorderSide(color: Colors.white.withValues(alpha: 0.45)),
          ),
          onPressed: () => _triggerLoadDashboard(),
          icon: const Icon(LucideIcons.refreshCw, size: 15),
          label: const Text('تحديث'),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final currentUser = _readViewer(listen: true);
    bool can(String perm) =>
        currentUser != null && currentUser.hasAdminPermission(perm);
    final allowedSections = _permittedSectionIds(currentUser);
    final effectiveSection = allowedSections.contains(_section)
        ? _section
        : (allowedSections.isNotEmpty ? allowedSections.first : '');

    return RoleGuardWidget(
      allowedRoles: const ['SUPER_ADMIN'],
      screenNameAr: 'لوحة تحكم مدير النظام',
      child: Scaffold(
        appBar: widget.showAppBar
            ? AppBar(
                title: const Text('لوحة الإدارة والرقابة'),
                actions: [
                  if (_canAccess('manage_notifications'))
                    IconButton(
                      tooltip: 'مركز الإشعارات والبث',
                      onPressed: _openBroadcastDialog,
                      icon: const Icon(
                        LucideIcons.megaphone,
                        size: 19,
                        color: AppTheme.primaryDark,
                      ),
                    ),
                  IconButton(
                    tooltip: 'تحديث',
                    onPressed: () => _triggerLoadDashboard(),
                    icon: const Icon(
                      LucideIcons.refreshCw,
                      size: 19,
                      color: AppTheme.primaryColor,
                    ),
                  ),
                ],
              )
            : null,
        body: ResponsiveConstrainedBox(
          maxWidth: 1120,
          child: BlocConsumer<AdminCubit, AdminState>(
            listener: (context, state) {
              if (state is AdminSuccess && state.actionMessage != null) {
                ScaffoldMessenger.of(context)
                  ..hideCurrentSnackBar()
                  ..showSnackBar(
                    SnackBar(
                      content: Text(state.actionMessage!),
                      backgroundColor: state.isActionError
                          ? AppTheme.errorColor
                          : AppTheme.successColor,
                    ),
                  );
              }
            },
            builder: (context, state) {
              if (state is AdminInitial || state is AdminLoading) {
                return const LoadingWidget(
                  message: 'جاري تحميل مركز الرقابة والإحصائيات...',
                );
              }

              if (state is AdminError) {
                return ErrorStateWidget(
                  message: state.message,
                  onRetry: () => _triggerLoadDashboard(),
                );
              }

              if (state is AdminEmpty) {
                return RefreshIndicator(
                  color: AppTheme.primaryColor,
                  onRefresh: () async => _triggerLoadDashboard(),
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      RahalHeaderBanner(
                        badgeText: 'الرقابة التنفيذية للمنصة',
                        badgeIcon: LucideIcons.shieldAlert,
                        badgeAccentColor: const Color(0xFFFCD34D),
                        title: 'مركز الإدارة والاعتماد',
                        subtitle:
                            'متابعة مؤشرات الأداء ومراجعة الوحدات والنزاعات والسحوبات المالية.',
                        trailing: _buildAdminBannerActions(),
                      ),
                      const SizedBox(height: 16),
                      _buildStatsGrid(state.stats, 0),
                      const SizedBox(height: 32),
                      EmptyStateWidget(
                        icon: LucideIcons.fileCheck,
                        title: 'لا توجد سجلات للمراجعة حالياً',
                        actionLabel: 'تحديث',
                        onAction: () => _triggerLoadDashboard(),
                      ),
                      const RahalGlobalFooter(),
                    ],
                  ),
                );
              }

              final success = state as AdminSuccess;
              final pendingProps =
                  success.properties.where((p) => p.isPending).length;

              return RefreshIndicator(
                color: AppTheme.primaryColor,
                onRefresh: () async => _triggerLoadDashboard(),
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    RahalHeaderBanner(
                      badgeText: 'الرقابة التنفيذية للمنصة',
                      badgeIcon: LucideIcons.shieldAlert,
                      badgeAccentColor: const Color(0xFFFCD34D),
                      title: 'مركز الإدارة والتحكيم الشامل',
                      subtitle:
                          'الضمان المحتجز: ${success.stats.totalEscrowHeldEgp.toStringAsFixed(0)} ج.م • النزاعات: ${success.disputes.length} • طلبات السحب: ${success.payouts.length}',
                      trailing: _buildAdminBannerActions(),
                    ),
                    const SizedBox(height: 14),
                    _buildStatsGrid(success.stats, pendingProps),
                    if (can('manage_users') || can('manage_disputes')) ...[
                      const SizedBox(height: 14),
                      _buildLookupBar(),
                    ],
                    const SizedBox(height: 14),
                    _buildSectionTabs(success, effectiveSection),
                    const SizedBox(height: 14),
                    if (effectiveSection == 'PROPERTIES' &&
                        can('manage_properties'))
                      AdminPropertiesModerationSection(
                        success: success,
                        pendingCount: pendingProps,
                        propFilter: _propFilter,
                        searchController: _sectionSearchCtrl,
                        onFilterChanged: (v) => setState(() => _propFilter = v),
                        onSearchChanged: () => setState(() {}),
                      )
                    else if (effectiveSection == 'USERS' && can('manage_users'))
                      _buildUsersSection(success.users)
                    else if (effectiveSection == 'DISPUTES' &&
                        can('manage_disputes'))
                      AdminDisputesSection(
                        disputes: success.disputes,
                        searchController: _sectionSearchCtrl,
                        onSearchChanged: () => setState(() {}),
                      )
                    else if (effectiveSection == 'CLAIMS' &&
                        can('manage_disputes'))
                      AdminDepositClaimsSection(claims: success.depositClaims)
                    else if (effectiveSection == 'PAYOUTS' &&
                        can('manage_finances'))
                      AdminTreasuryRequestsSection(
                        deposits: success.deposits,
                        payouts: success.payouts,
                      )
                    else if (effectiveSection == 'FINANCE_LOG' &&
                        (can('manage_finances') || can('view_audit_logs')))
                      AdminFinanceLogSection(
                        success: success,
                        filter: _financeLogFilter,
                        searchController: _financeSearchCtrl,
                        onFilterChanged: (v) =>
                            setState(() => _financeLogFilter = v),
                        onSearchChanged: () => setState(() {}),
                      )
                    else if (effectiveSection == 'COUPONS' &&
                        can('manage_finances'))
                      AdminCouponsSection(
                        coupons: success.coupons,
                        onCreateCoupon: _openCreateCouponDialog,
                      )
                    else if (effectiveSection == 'FINANCIAL' &&
                        can('manage_financial_config')) ...[
                      AdminFinancialConfigEditorCard(config: success.financialConfig),
                      const SizedBox(height: 16),
                      AdminLedgerSection(entries: success.ledgerEntries),
                    ]
                    else if (effectiveSection == 'STAFF' &&
                        (currentUser?.isRootSuperAdmin == true ||
                            can('manage_staff')))
                      _buildStaffSection(success.staff, success.users)
                    else if (effectiveSection == 'LEGAL_CONTRACTS' &&
                        can('manage_financial_config'))
                      _buildContractsSection(success.contractVersions)
                    else if (effectiveSection == 'SECURITY_ALERTS' &&
                        (can('view_audit_logs') ||
                            can('manage_disputes') ||
                            can('manage_users') ||
                            can('manage_properties')))
                      AdminSecurityAlertsSection(
                        flagged: success.flaggedInquiries,
                        flaggedFilter: _flaggedFilter,
                        onFilterChanged: (v) =>
                            setState(() => _flaggedFilter = v),
                      )
                    else if (effectiveSection == 'NOTIFICATIONS' &&
                        can('manage_notifications'))
                      _AdminNotificationsSenderCard(success: success)
                    else if (effectiveSection == 'AUDIT' &&
                        can('view_audit_logs'))
                      _buildAuditLogsSection(success.auditLogs)
                    else
                      const EmptyStateWidget(
                        icon: LucideIcons.shieldAlert,
                        title: 'لا توجد أقسام متاحة ضمن صلاحيات دورك الإداري',
                      ),
                    const RahalGlobalFooter(),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _buildLookupBar() {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _lookupCtrl,
                  onSubmitted: (_) => _runGlobalLookup(),
                  decoration: const InputDecoration(
                    labelText: 'بحث جنائي ومرجعي (بريد / مرجع محضر / SHA-256)',
                    hintText: 'مثال: EG-FORENSIC-20000006',
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton.icon(
                onPressed: _isLookingUp ? null : _runGlobalLookup,
                icon: _isLookingUp
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(LucideIcons.search, size: 18),
                label: const Text('فحص'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: AppTheme.successColor,
                side: const BorderSide(color: AppTheme.successColor),
              ),
              onPressed: () =>
                  Navigator.of(context).pushNamed('/admin/verification'),
              icon: const Icon(LucideIcons.shieldCheck, size: 17),
              label: const Text('فتح مركز التحقق التشفيري وفحص الملفات (SHA-256)'),
            ),
          ),
          if (_lookupResult != null) ...[
            const Divider(height: 18),
            Text(
              'نتائج "${_lookupResult!.query}": مستخدمون (${_lookupResult!.users.length}) • عقارات (${_lookupResult!.properties.length}) • نزاعات (${_lookupResult!.disputes.length}) • حجوزات (${_lookupResult!.bookingsCount})',
              style: const TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w800,
                color: AppTheme.primaryDark,
              ),
            ),
            if (_lookupResult!.users.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _lookupResult!.users.take(6).map((u) {
                  return ActionChip(
                    avatar: const Icon(LucideIcons.userCheck, size: 14),
                    label: Text(
                      '${u.fullName} (${u.phoneNumber})',
                      style: const TextStyle(fontSize: 11.5),
                    ),
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => AdminUserDossierScreen(userId: u.id),
                        ),
                      );
                    },
                  );
                }).toList(),
              ),
            ],
            if (_lookupResult!.properties.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _lookupResult!.properties.take(6).map((p) {
                  return ActionChip(
                    avatar: const Icon(LucideIcons.building2, size: 14),
                    label: Text(
                      '${p.titleAr} • ${p.governorateAr}',
                      style: const TextStyle(fontSize: 11.5),
                    ),
                    onPressed: () {
                      setState(() {
                        _section = 'PROPERTIES';
                        _sectionSearchCtrl.text = p.titleAr;
                      });
                    },
                  );
                }).toList(),
              ),
            ],
            if (_lookupResult!.hashVerified)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: RahalTrustBadge(
                  variant: RahalBadgeVariant.verified,
                  label:
                      'بصمة موثقة: ${_lookupResult!.hashDocumentTypeAr} (${_lookupResult!.hashReferenceNumber})',
                ),
              ),
            if (_lookupResult!.disputes.isNotEmpty ||
                _lookupResult!.hashBookingId.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  OutlinedButton.icon(
                    onPressed: () {
                      final targetBookingId = _lookupResult!.disputes.isNotEmpty
                          ? _lookupResult!.disputes.first.bookingId
                          : _lookupResult!.hashBookingId;
                      showPoliceReportKitDialog(
                        context,
                        bookingId: targetBookingId,
                      );
                    },
                    icon: const Icon(LucideIcons.fileText, size: 15),
                    label: const Text('معاينة وتحميل المحضر PDF'),
                  ),
                  if (_lookupResult!.disputes.isNotEmpty)
                    ElevatedButton.icon(
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => AdminDisputeDetailScreen(
                              dispute: _lookupResult!.disputes.first,
                            ),
                          ),
                        );
                      },
                      icon: const Icon(LucideIcons.gavel, size: 15),
                      label: const Text('فتح ملف التحكيم'),
                    ),
                ],
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _buildSectionTabs(AdminSuccess s, String effectiveSection) {
    final user = _readViewer(listen: true);
    bool can(String perm) => user != null && user.hasAdminPermission(perm);

    final tabs = <(String, String)>[
      if (can('manage_properties'))
        ('PROPERTIES', 'العقارات (${s.properties.length})'),
      if (can('manage_users')) ('USERS', 'المستخدمون (${s.users.length})'),
      if (can('manage_disputes')) ...[
        ('DISPUTES', 'النزاعات (${s.disputes.length})'),
        ('CLAIMS', 'مطالبات التأمين (${s.depositClaims.length})'),
      ],
      if (can('manage_finances')) ...[
        (
          'PAYOUTS',
          'الإيداعات والسحوبات (${s.deposits.where((d) => d.isPending).length + s.payouts.where((p) => p.isPending).length})',
        ),
        ('FINANCE_LOG', 'سجل العمليات المالية'),
        ('COUPONS', 'الكوبونات (${s.coupons.length})'),
      ],
      if (can('view_audit_logs') && !can('manage_finances'))
        ('FINANCE_LOG', 'سجل العمليات المالية'),
      if (can('manage_financial_config')) ...[
        ('FINANCIAL', 'المحرك المالي'),
        ('LEGAL_CONTRACTS', 'العقود والقوانين (${s.contractVersions.length})'),
      ],
      if (user != null && (user.isRootSuperAdmin || can('manage_staff')))
        ('STAFF', 'فريق الإدارة (${s.staff.length})'),
      if (can('manage_notifications'))
        ('NOTIFICATIONS', 'الإشعارات والبث'),
      if (can('view_audit_logs') ||
          can('manage_disputes') ||
          can('manage_users') ||
          can('manage_properties'))
        ('SECURITY_ALERTS', 'تنبيهات الشات (${s.flaggedInquiries.length})'),
      if (can('view_audit_logs'))
        ('AUDIT', 'سجل التدقيق (${s.auditLogs.length})'),
    ];

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: tabs.map((t) {
        return AdminFilterChipItem(
          label: t.$2,
          selected: effectiveSection == t.$1,
          onTap: () => setState(() => _section = t.$1),
        );
      }).toList(),
    );
  }


  Widget _buildUsersSection(List<AdminUserModel> users) {
    final q = _sectionSearchCtrl.text.trim();
    final filtered = users.where((u) {
      if (_userFilter == 'PENDING_KYC') {
        if (u.isKycVerified || u.kycStatus.toLowerCase() != 'pending') {
          return false;
        }
      } else if (_userFilter == 'VERIFIED') {
        if (!u.isKycVerified) return false;
      } else if (_userFilter == 'SUSPENDED') {
        if (u.isActive) return false;
      }
      if (q.isEmpty) return true;
      return ArabicSearchHelper.matches([
        u.id,
        u.fullName,
        u.email,
        u.phoneNumber,
        u.nationalIdMasked,
        u.governorateAr,
        u.role,
      ], q);
    }).toList();
    final pendingKycCount = users
        .where((u) => !u.isKycVerified && u.kycStatus.toLowerCase() == 'pending')
        .length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            AdminFilterChipItem(
              label: 'الكل (${users.length})',
              selected: _userFilter == 'ALL',
              onTap: () => setState(() => _userFilter = 'ALL'),
            ),
            AdminFilterChipItem(
              label: 'بانتظار مراجعة الهوية KYC ($pendingKycCount)',
              selected: _userFilter == 'PENDING_KYC',
              onTap: () => setState(() => _userFilter = 'PENDING_KYC'),
            ),
            AdminFilterChipItem(
              label: 'موثقون',
              selected: _userFilter == 'VERIFIED',
              onTap: () => setState(() => _userFilter = 'VERIFIED'),
            ),
            AdminFilterChipItem(
              label: 'موقوفون',
              selected: _userFilter == 'SUSPENDED',
              onTap: () => setState(() => _userFilter = 'SUSPENDED'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _sectionSearchCtrl,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            hintText: 'بحث في المستخدمين (الاسم، الهاتف، البريد، المحافظة)...',
            prefixIcon: const Icon(LucideIcons.search, size: 18),
            isDense: true,
            suffixIcon: _sectionSearchCtrl.text.isNotEmpty
                ? IconButton(
                    onPressed: () {
                      _sectionSearchCtrl.clear();
                      setState(() {});
                    },
                    icon: const Icon(LucideIcons.x, size: 16),
                  )
                : null,
          ),
        ),
        const SizedBox(height: 10),
        if (filtered.isEmpty)
          const EmptyStateWidget(title: 'لا توجد حسابات مطابقة للبحث')
        else
          ...filtered.map((u) {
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
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            u.fullName,
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          Text(
                            '${u.email} • ${u.role} • ${u.governorateAr}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    RahalTrustBadge(
                      variant: u.isKycVerified
                          ? RahalBadgeVariant.verified
                          : RahalBadgeVariant.warning,
                      label: u.isKycVerified ? 'موثق KYC' : u.kycStatus,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) =>
                                AdminUserDossierScreen(userId: u.id),
                          ),
                        );
                      },
                      icon: const Icon(LucideIcons.fileBadge, size: 17),
                      label: const Text('ملف الرقابة'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => _openDirectMessageDialog(
                        userId: u.id,
                        userName: u.fullName,
                      ),
                      icon: const Icon(LucideIcons.send, size: 17),
                      label: const Text('رسالة مباشرة'),
                    ),
                    if (!u.isKycVerified)
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.successColor,
                        ),
                        onPressed: () =>
                            context.read<AdminCubit>().moderateUserStatus(
                                  userId: u.id,
                                  isKycVerified: true,
                                  kycStatus: 'verified',
                                  successMessage: 'تم توثيق هوية ${u.fullName}',
                                ),
                        icon: const Icon(LucideIcons.shieldCheck, size: 17),
                        label: const Text('اعتماد KYC'),
                      ),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: u.isActive
                            ? AppTheme.errorColor
                            : AppTheme.successColor,
                      ),
                      onPressed: () =>
                          context.read<AdminCubit>().moderateUserStatus(
                                userId: u.id,
                                isActive: !u.isActive,
                                accountStatus: u.isActive ? 'SUSPENDED' : 'ACTIVE',
                                successMessage: u.isActive
                                    ? 'تم إيقاف الحساب'
                                    : 'تم تفعيل الحساب',
                              ),
                      icon: Icon(
                        u.isActive
                            ? LucideIcons.ban
                            : LucideIcons.circleCheck,
                        size: 17,
                      ),
                      label: Text(u.isActive ? 'إيقاف' : 'تفعيل'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      }),
      ],
    );
  }

  Widget _buildAuditLogsSection(List<AdminAuditLogModel> logs) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'سجل التدقيق الرقابي غير القابل للتعديل (${logs.length})',
          style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        if (logs.isEmpty)
          const EmptyStateWidget(
            icon: LucideIcons.fileCheck,
            title: 'لا توجد سجلات تدقيق مسجلة بعد',
          )
        else
          ...logs.take(30).map(
                (a) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: RahalLuxuryCard(
                    padding: const EdgeInsets.all(12),
                    child: Text(
                      '[${a.createdAt}] ${a.action} (${a.moduleName}) — بواسطة ${a.actorName}',
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
              ),
      ],
    );
  }

  Widget _buildStaffSection(
    List<AdminStaffModel> staff,
    List<AdminUserModel> users,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            ElevatedButton.icon(
              onPressed: () => _openPromoteExistingUserDialog(users, staff),
              icon: const Icon(LucideIcons.userCheck, size: 18),
              label: const Text('اختيار وترقية مستخدم حالي'),
            ),
            OutlinedButton.icon(
              onPressed: _openCreateStaffDialog,
              icon: const Icon(LucideIcons.userPlus, size: 18),
              label: const Text('إنشاء حساب مشرف جديد'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (staff.isEmpty)
          const EmptyStateWidget(
            icon: LucideIcons.userCog,
            title: 'لا توجد حسابات مشرفين إضافية مسجلة',
          )
        else
          ...staff.map(
            (m) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _AdminStaffGovernanceCard(staff: m),
            ),
          ),
      ],
    );
  }

  Widget _buildContractsSection(List<ContractVersionModel> versions) {
    return AdminLegalContractsSection(versions: versions);
  }

  Widget _buildStatsGrid(AdminStatsModel stats, int pendingCount) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final crossCount = constraints.maxWidth >= 720 ? 4 : 2;
        final aspectRatio = crossCount == 4
            ? 1.5
            : (constraints.maxWidth < 340 ? 1.25 : 1.55);
        return GridView.count(
          crossAxisCount: crossCount,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 12,
          crossAxisSpacing: 12,
          childAspectRatio: aspectRatio,
          children: [
            _StatCard(
              title: 'إجمالي المستخدمين',
              value: '${stats.totalUsers}',
              icon: LucideIcons.users,
              color: AppTheme.primaryColor,
              bgTint: AppTheme.iceBackground,
            ),
            _StatCard(
              title: 'الوحدات النشطة',
              value: '${stats.activeProperties}',
              icon: LucideIcons.building2,
              color: AppTheme.successColor,
              bgTint: AppTheme.successTint,
            ),
            _StatCard(
              title: 'إجمالي الحجوزات',
              value: '${stats.totalBookings}',
              icon: LucideIcons.calendarDays,
              color: AppTheme.primaryDark,
              bgTint: AppTheme.primaryLight,
            ),
            _StatCard(
              title: 'بانتظار المراجعة',
              value: '$pendingCount',
              icon: LucideIcons.clock,
              color: AppTheme.warningColor,
              bgTint: AppTheme.warningTint,
            ),
          ],
        );
      },
    );
  }
}

class _StatCard extends StatelessWidget {
  final String title;
  final String value;
  final IconData icon;
  final Color color;
  final Color bgTint;

  const _StatCard({
    required this.title,
    required this.value,
    required this.icon,
    required this.color,
    required this.bgTint,
  });

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: bgTint,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 17, color: color),
              ),
            ],
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w800,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _AdminStaffGovernanceCard extends StatelessWidget {
  final AdminStaffModel staff;

  const _AdminStaffGovernanceCard({required this.staff});

  static const Map<String, String> _permissionLabelsAr = {
    'manage_users': 'إدارة المستخدمين والـ KYC',
    'manage_properties': 'فحص واعتماد العقارات',
    'manage_disputes': 'القضاء والنزاعات والتأمين',
    'manage_finances': 'الخزينة والسحوبات',
    'manage_financial_config': 'العمولات والكوبونات',
    'manage_staff': 'إدارة الموظفين والصلاحيات',
    'manage_notifications': 'بث الإشعارات والإنذارات',
    'view_audit_logs': 'سجل الرقابة الجنائي',
  };

  static const Map<String, String> _tierLabelsAr = {
    'super_admin': 'مدير تنفيذي (Super Admin)',
    'finance_admin': 'مشرف مالي (Finance Admin)',
    'trust_safety_admin': 'مشرف ثقة وأمان (Trust & Safety)',
    'ops_moderator': 'مراقب عمليات (Ops Moderator)',
  };

  bool get _isRootFounder =>
      staff.id == '00000000-0000-4000-8000-000000000003';

  @override
  Widget build(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final currentViewer =
        authState is AuthAuthenticated ? authState.user : null;
    final isSelf = currentViewer != null && currentViewer.id == staff.id;
    final normalizedTier = _tierLabelsAr.containsKey(staff.adminRoleTier)
        ? staff.adminRoleTier
        : 'ops_moderator';
    final activePerms = staff.adminPermissions.toSet();

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: AppTheme.primaryLight,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(
                  LucideIcons.userCog,
                  size: 18,
                  color: AppTheme.primaryDark,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      staff.fullName,
                      style: const TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    Text(
                      '${staff.email} • ${staff.phoneNumber}',
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                    if (staff.staffHashId.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 3),
                        child: Directionality(
                          textDirection: TextDirection.ltr,
                          child: Text(
                            'ID: ${staff.staffHashId}',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: AppTheme.primaryDark,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              RahalTrustBadge(
                variant: staff.isActive
                    ? RahalBadgeVariant.verified
                    : RahalBadgeVariant.warning,
                label: _isRootFounder
                    ? 'المؤسس (Root)'
                    : isSelf
                        ? 'حسابك الحالي ($normalizedTier)'
                        : normalizedTier,
              ),
            ],
          ),
          if (!_isRootFounder && !isSelf) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              key: ValueKey(normalizedTier),
              initialValue: normalizedTier,
              decoration: const InputDecoration(
                labelText: 'الرتبة الإدارية للمشرف',
                isDense: true,
                contentPadding:
                    EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              ),
              items: _tierLabelsAr.entries
                  .map(
                    (e) => DropdownMenuItem<String>(
                      value: e.key,
                      child: Text(
                        e.value,
                        style: const TextStyle(fontSize: 12.5),
                      ),
                    ),
                  )
                  .toList(),
              onChanged: (nextTier) {
                if (nextTier == null || nextTier == normalizedTier) return;
                context.read<AdminCubit>().updateStaffGovernance(
                      userId: staff.id,
                      role: 'SUPER_ADMIN',
                      adminRoleTier: nextTier,
                      adminPermissions:
                          AdminStaffModel.defaultPermissionsForTier(nextTier),
                      reason:
                          'تغيير الرتبة الإدارية إلى $nextTier بقرار المدير التنفيذي',
                      successMessage:
                          'تم تحديث رتبة ${staff.fullName} إلى ${_tierLabelsAr[nextTier]} بنجاح.',
                    );
              },
            ),
            const SizedBox(height: 10),
            const Text(
              'الصلاحيات التفصيلية (اضغط لتفعيل أو سحب الصلاحية فوراً):',
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w700,
                color: AppTheme.textSecondary,
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: _permissionLabelsAr.entries.map((entry) {
                final permKey = entry.key;
                final isEnabled = activePerms.contains(permKey);
                return FilterChip(
                  selected: isEnabled,
                  label: Text(
                    entry.value,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: isEnabled ? Colors.white : AppTheme.textPrimary,
                    ),
                  ),
                  selectedColor: AppTheme.primaryColor,
                  checkmarkColor: Colors.white,
                  onSelected: (selected) {
                    final updatedPerms = List<String>.from(activePerms);
                    if (selected) {
                      if (!updatedPerms.contains(permKey)) {
                        updatedPerms.add(permKey);
                      }
                    } else {
                      updatedPerms.remove(permKey);
                    }
                    context.read<AdminCubit>().updateStaffGovernance(
                          userId: staff.id,
                          adminPermissions: updatedPerms,
                          reason:
                              'تعديل الصلاحيات التفصيلية للمشرف (${entry.value})',
                          successMessage: selected
                              ? 'تم منح صلاحية "${entry.value}" للمشرف ${staff.fullName}.'
                              : 'تم سحب صلاحية "${entry.value}" من المشرف ${staff.fullName}.',
                        );
                  },
                );
              }).toList(),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: () {
                    context.read<AdminCubit>().updateStaffGovernance(
                          userId: staff.id,
                          role: 'SUPER_ADMIN',
                          adminRoleTier: 'super_admin',
                          adminPermissions: List<String>.from(
                            AdminStaffModel.allPermissionKeys,
                          ),
                          reason: 'منح كافة الصلاحيات الإدارية الكاملة',
                          successMessage:
                              'تم منح كافة الصلاحيات الإدارية للمشرف ${staff.fullName}.',
                        );
                  },
                  icon: const Icon(LucideIcons.shieldCheck, size: 15),
                  label: const Text(
                    'فتح الكل',
                    style: TextStyle(fontSize: 11.5),
                  ),
                ),
                OutlinedButton.icon(
                  onPressed: () {
                    context.read<AdminCubit>().updateStaffGovernance(
                          userId: staff.id,
                          isActive: !staff.isActive,
                          reason: staff.isActive
                              ? 'تجميد حساب المشرف مؤقتاً'
                              : 'إعادة تفعيل حساب المشرف',
                          successMessage: staff.isActive
                              ? 'تم تجميد حساب المشرف ${staff.fullName} مؤقتاً.'
                              : 'تم إعادة تفعيل حساب المشرف ${staff.fullName}.',
                        );
                  },
                  icon: Icon(
                    staff.isActive ? LucideIcons.pauseCircle : LucideIcons.play,
                    size: 15,
                  ),
                  label: Text(
                    staff.isActive ? 'تجميد مؤقت' : 'إعادة تفعيل',
                    style: const TextStyle(fontSize: 11.5),
                  ),
                ),
                OutlinedButton.icon(
                  onPressed: () async {
                    final confirmed = await showDialog<bool>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        title: const Text('تأكيد سحب الصلاحيات الإدارية'),
                        content: Text(
                          'هل تريد سحب الصلاحيات الإدارية من "${staff.fullName}" وإعادته إلى حسابه الأساسي (ضيف أو مضيف)؟',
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
                            child: const Text('تأكيد السحب'),
                          ),
                        ],
                      ),
                    );
                    if (confirmed != true || !context.mounted) return;
                    context.read<AdminCubit>().updateStaffGovernance(
                          userId: staff.id,
                          role: 'GUEST',
                          clearAdminRoleTier: true,
                          adminPermissions: const [],
                          reason:
                              'سحب الصلاحيات الإدارية وإعادة الحساب لوضعه الأساسي',
                          successMessage:
                              'تم سحب الصلاحيات الإدارية من ${staff.fullName} وإعادته لحسابه الأساسي بنجاح.',
                        );
                  },
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.errorColor,
                    side: const BorderSide(color: AppTheme.errorColor),
                  ),
                  icon: const Icon(LucideIcons.userMinus, size: 15),
                  label: const Text(
                    'سحب الصلاحيات',
                    style: TextStyle(fontSize: 11.5),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _AdminNotificationsSenderCard extends StatefulWidget {
  final AdminSuccess success;

  const _AdminNotificationsSenderCard({required this.success});

  @override
  State<_AdminNotificationsSenderCard> createState() =>
      _AdminNotificationsSenderCardState();
}

class _AdminNotificationsSenderCardState
    extends State<_AdminNotificationsSenderCard> {
  /// 'SINGLE_USER' | 'SEGMENT_OR_GROUP' | 'BROADCAST_ALL'
  String _mode = 'BROADCAST_ALL';
  String _segment = 'GUEST';
  String? _selectedUserId;
  final Set<String> _customUserIds = <String>{};
  final _userSearchCtrl = TextEditingController();
  final _titleCtrl = TextEditingController();
  final _bodyCtrl = TextEditingController();
  final _actionUrlCtrl = TextEditingController(text: '/');
  bool _isPinned = true;
  bool _isSending = false;

  @override
  void dispose() {
    _userSearchCtrl.dispose();
    _titleCtrl.dispose();
    _bodyCtrl.dispose();
    _actionUrlCtrl.dispose();
    super.dispose();
  }

  List<AdminUserModel> get _activeUsers => widget.success.users
      .where(
        (u) =>
            u.isActive &&
            u.accountStatus != 'SUSPENDED' &&
            u.accountStatus != 'BANNED' &&
            u.accountStatus != 'DELETED' &&
            u.accountStatus != 'CLOSED_BY_USER',
      )
      .toList();

  int _segmentCount(String seg) {
    final active = _activeUsers;
    switch (seg) {
      case 'ALL':
        return active.length;
      case 'GUEST':
        return active.where((u) => u.role == 'GUEST').length;
      case 'HOST':
        return active.where((u) => u.role == 'HOST').length;
      case 'VERIFIED_USERS':
        return active.where((u) => u.isKycVerified).length;
      case 'UNVERIFIED_USERS':
        return active.where((u) => !u.isKycVerified).length;
      case 'STAFF':
        return widget.success.staff.where((s) => s.isActive).length;
      case 'CUSTOM_GROUP':
        return _customUserIds.length;
      default:
        return active.length;
    }
  }

  Future<void> _submit() async {
    final title = _titleCtrl.text.trim();
    final body = _bodyCtrl.text.trim();
    final actionUrl = _actionUrlCtrl.text.trim().isEmpty
        ? (_mode == 'SINGLE_USER' ? '/profile' : '/')
        : _actionUrlCtrl.text.trim();

    if (title.length < 2 || body.length < 2) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('يرجى كتابة عنوان ونص الإشعار قبل الإرسال.'),
          backgroundColor: AppTheme.warningColor,
        ),
      );
      return;
    }

    if (_mode == 'SINGLE_USER' &&
        (_selectedUserId == null || _selectedUserId!.isEmpty)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('اختر مستخدماً مستهدفاً أولاً.'),
          backgroundColor: AppTheme.warningColor,
        ),
      );
      return;
    }

    if (_mode == 'SEGMENT_OR_GROUP' &&
        _segment == 'CUSTOM_GROUP' &&
        _customUserIds.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('اختر مستخدماً واحداً على الأقل ضمن المجموعة المخصصة.'),
          backgroundColor: AppTheme.warningColor,
        ),
      );
      return;
    }

    setState(() => _isSending = true);
    try {
      final cubit = context.read<AdminCubit>();
      if (_mode == 'SINGLE_USER') {
        final err = await cubit.sendDirectNotification(
          targetUserId: _selectedUserId!,
          titleAr: title,
          bodyAr: body,
          actionUrl: actionUrl,
          type: 'ADMIN_DIRECT_MESSAGE',
          isPinned: _isPinned,
        );
        if (!mounted) return;
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(
                err ?? 'تم تسليم الرسالة المباشرة إلى المستخدم المحدد بنجاح.',
              ),
              backgroundColor:
                  err != null ? AppTheme.errorColor : AppTheme.successColor,
            ),
          );
        if (err == null) {
          _titleCtrl.clear();
          _bodyCtrl.clear();
        }
      } else {
        final targetAudience =
            _mode == 'BROADCAST_ALL' ? 'ALL' : _segment;
        final res = await cubit.broadcastNotification(
          targetAudience: targetAudience,
          targetUserIds:
              targetAudience == 'CUSTOM_GROUP' ? _customUserIds.toList() : null,
          titleAr: title,
          bodyAr: body,
          actionUrl: actionUrl,
          type: 'ADMIN_BROADCAST',
          isPinned: _isPinned,
        );
        if (!mounted) return;
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(
                res.error ??
                    'تم إرسال الإشعار بنجاح إلى (${res.deliveredCount}) مستلم.',
              ),
              backgroundColor:
                  res.error != null ? AppTheme.errorColor : AppTheme.successColor,
            ),
          );
        if (res.error == null) {
          _titleCtrl.clear();
          _bodyCtrl.clear();
          if (targetAudience == 'CUSTOM_GROUP') {
            setState(() => _customUserIds.clear());
          }
        }
      }
    } finally {
      if (mounted) setState(() => _isSending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = _activeUsers;
    final query = _userSearchCtrl.text.trim();
    final filteredUsers = active.where((u) {
      if (query.isEmpty) return true;
      return ArabicSearchHelper.matches([
        u.fullName,
        u.email,
        u.phoneNumber,
        u.nationalIdMasked,
      ], query);
    }).toList();

    final selectedSingleUser = _selectedUserId == null
        ? null
        : active.cast<AdminUserModel?>().firstWhere(
              (u) => u?.id == _selectedUserId,
              orElse: () => null,
            );

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Row(
            children: [
              Icon(LucideIcons.megaphone, color: AppTheme.primaryColor),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'مركز إرسال الإشعارات والتنبيهات المباشرة',
                  style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          const Text(
            'أرسل إشعاراً فورياً إلى مستخدم بعينه، أو فئة محددة / مجموعة مخصصة، أو تعميماً عاماً لكل الحسابات النشطة.',
            style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ChoiceChip(
                label: const Text('رسالة لمستخدم واحد'),
                selected: _mode == 'SINGLE_USER',
                onSelected: (_) => setState(() => _mode = 'SINGLE_USER'),
              ),
              ChoiceChip(
                label: const Text('فئة أو مجموعة مخصصة'),
                selected: _mode == 'SEGMENT_OR_GROUP',
                onSelected: (_) => setState(() => _mode = 'SEGMENT_OR_GROUP'),
              ),
              ChoiceChip(
                label: Text('بث عام للجميع (${active.length})'),
                selected: _mode == 'BROADCAST_ALL',
                onSelected: (_) => setState(() => _mode = 'BROADCAST_ALL'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (_mode == 'SINGLE_USER') ...[
            TextField(
              controller: _userSearchCtrl,
              onChanged: (_) => setState(() {}),
              decoration: const InputDecoration(
                labelText: 'بحث عن المستخدم (الاسم، الهاتف، البريد)',
                prefixIcon: Icon(LucideIcons.search, size: 17),
                isDense: true,
              ),
            ),
            const SizedBox(height: 8),
            if (selectedSingleUser != null)
              Card(
                color: AppTheme.iceBackground,
                child: ListTile(
                  dense: true,
                  leading: const Icon(LucideIcons.userCheck, color: AppTheme.primaryColor),
                  title: Text(
                    selectedSingleUser.fullName,
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  subtitle: Text(
                    '${selectedSingleUser.phoneNumber} • ${selectedSingleUser.email}',
                  ),
                  trailing: IconButton(
                    icon: const Icon(LucideIcons.x, size: 16),
                    onPressed: () => setState(() => _selectedUserId = null),
                  ),
                ),
              )
            else
              Container(
                constraints: const BoxConstraints(maxHeight: 200),
                decoration: BoxDecoration(
                  border: Border.all(color: AppTheme.borderColor),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: filteredUsers.take(15).length,
                  separatorBuilder: (_, idx) => const Divider(height: 1),
                  itemBuilder: (_, idx) {
                    final u = filteredUsers[idx];
                    return ListTile(
                      dense: true,
                      title: Text(u.fullName),
                      subtitle: Text('${u.phoneNumber} • ${u.role}'),
                      onTap: () => setState(() => _selectedUserId = u.id),
                    );
                  },
                ),
              ),
            const SizedBox(height: 12),
          ],
          if (_mode == 'SEGMENT_OR_GROUP') ...[
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ('GUEST', 'المستأجرون (${_segmentCount('GUEST')})'),
                ('HOST', 'الملاك (${_segmentCount('HOST')})'),
                ('VERIFIED_USERS', 'الموثقون (${_segmentCount('VERIFIED_USERS')})'),
                ('UNVERIFIED_USERS', 'غير الموثقين (${_segmentCount('UNVERIFIED_USERS')})'),
                ('SPECIAL_CASE_USERS', 'الحالات الخاصة'),
                ('STAFF', 'الطاقم الإداري (${_segmentCount('STAFF')})'),
                ('CUSTOM_GROUP', 'مجموعة مخصصة (${_customUserIds.length})'),
              ].map((s) {
                return ChoiceChip(
                  label: Text(s.$2),
                  selected: _segment == s.$1,
                  onSelected: (_) => setState(() => _segment = s.$1),
                );
              }).toList(),
            ),
            if (_segment == 'CUSTOM_GROUP') ...[
              const SizedBox(height: 10),
              TextField(
                controller: _userSearchCtrl,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                  labelText: 'تصفية الأعضاء للإضافة للمجموعة',
                  prefixIcon: Icon(LucideIcons.search, size: 17),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 8),
              Container(
                constraints: const BoxConstraints(maxHeight: 210),
                decoration: BoxDecoration(
                  border: Border.all(color: AppTheme.borderColor),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: filteredUsers.take(25).length,
                  itemBuilder: (_, idx) {
                    final u = filteredUsers[idx];
                    final checked = _customUserIds.contains(u.id);
                    return CheckboxListTile(
                      dense: true,
                      value: checked,
                      onChanged: (val) {
                        setState(() {
                          if (val == true) {
                            _customUserIds.add(u.id);
                          } else {
                            _customUserIds.remove(u.id);
                          }
                        });
                      },
                      title: Text(u.fullName),
                      subtitle: Text('${u.phoneNumber} • ${u.role}'),
                    );
                  },
                ),
              ),
            ],
            const SizedBox(height: 12),
          ],
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              ActionChip(
                label: const Text('🛡️ تحديث الضمان'),
                onPressed: () {
                  _titleCtrl.text = 'تحديث هام بشأن نظام الضمان والمستحقات';
                  _bodyCtrl.text =
                      'تحمي منصة رحال جميع مبالغ الإيجار والتأمين داخل نظام الضمان لحين إتمام الإقامة والمغادرة بأمان.';
                  _actionUrlCtrl.text = '/wallet';
                },
              ),
              ActionChip(
                label: const Text('⚠️ تنبيه الأمان'),
                onPressed: () {
                  _titleCtrl.text = 'تنويه أمني: التواصل والدفع داخل المنصة فقط';
                  _bodyCtrl.text =
                      'يرجى عدم مشاركة أرقام الهواتف أو التحويل خارج الضمان المالي لضمان كافة حقوقكم القانونية.';
                  _actionUrlCtrl.text = '/';
                },
              ),
              ActionChip(
                label: const Text('🪪 استكمال التوثيق'),
                onPressed: () {
                  _titleCtrl.text = 'يرجى استكمال توثيق الهوية KYC';
                  _bodyCtrl.text =
                      'وثّق حسابك برفع بطاقة الرقم القومي والصورة الحية لتفعيل شارة الحساب الموثوق على رحال.';
                  _actionUrlCtrl.text = '/kyc';
                },
              ),
            ],
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _titleCtrl,
            decoration: const InputDecoration(
              labelText: 'عنوان الإشعار',
              isDense: true,
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _bodyCtrl,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'نص الرسالة / الإشعار',
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _actionUrlCtrl,
            decoration: const InputDecoration(
              labelText: 'رابط الإجراء عند الضغط (اختياري)',
              hintText: 'مثال: /wallet أو /kyc أو /bookings',
              isDense: true,
            ),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('تثبيت الإشعار أعلى صندوق الإشعارات'),
            value: _isPinned,
            onChanged: (v) => setState(() => _isPinned = v),
          ),
          const SizedBox(height: 8),
          ElevatedButton.icon(
            onPressed: _isSending ? null : _submit,
            icon: _isSending
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(LucideIcons.send, size: 17),
            label: Text(
              _isSending
                  ? 'جارٍ الإرسال للمستلمين...'
                  : _mode == 'SINGLE_USER'
                      ? 'إرسال الرسالة المباشرة'
                      : _mode == 'BROADCAST_ALL'
                          ? 'بث الإشعار لجميع المستخدمين (${active.length})'
                          : 'إرسال الإشعار للشريحة (${_segmentCount(_segment)})',
            ),
          ),
        ],
      ),
    );
  }
}

class _PromoteExistingUserDialog extends StatefulWidget {
  final List<AdminUserModel> initialUsers;
  final List<AdminStaffModel> currentStaff;
  final bool canAssignSuperAdmin;
  final dynamic repository;

  const _PromoteExistingUserDialog({
    required this.initialUsers,
    required this.currentStaff,
    required this.canAssignSuperAdmin,
    required this.repository,
  });

  @override
  State<_PromoteExistingUserDialog> createState() =>
      _PromoteExistingUserDialogState();
}

class _PromoteExistingUserDialogState
    extends State<_PromoteExistingUserDialog> {
  static const Map<String, String> _permissionLabelsAr = {
    'manage_users': 'إدارة المستخدمين وKYC',
    'manage_properties': 'مراجعة العقارات',
    'manage_disputes': 'التحكيم والنزاعات',
    'manage_finances': 'الخزينة والسحوبات',
    'manage_financial_config': 'السياسات المالية والعقود',
    'manage_notifications': 'مركز الإشعارات',
    'view_audit_logs': 'سجل الرقابة والأمان',
    'manage_staff': 'إدارة الموظفين والصلاحيات',
  };

  final TextEditingController _searchCtrl = TextEditingController();
  final TextEditingController _reasonCtrl = TextEditingController();

  List<AdminUserModel> _allUsers = const [];
  bool _loadingUsers = false;
  String? _loadError;
  AdminUserModel? _selectedUser;
  String _selectedTier = 'ops_moderator';
  late Set<String> _selectedPerms;

  @override
  void initState() {
    super.initState();
    _allUsers = widget.initialUsers;
    _selectedPerms =
        AdminStaffModel.defaultPermissionsForTier(_selectedTier).toSet();
    if (_allUsers.isEmpty) {
      _refreshUsers();
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _reasonCtrl.dispose();
    super.dispose();
  }

  Future<void> _refreshUsers() async {
    setState(() {
      _loadingUsers = true;
      _loadError = null;
    });
    try {
      final fetched = await widget.repository.getUsers() as List<AdminUserModel>;
      if (!mounted) return;
      setState(() {
        _allUsers = fetched;
        _loadingUsers = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadError = DioClient.extractErrorMessage(e);
        _loadingUsers = false;
      });
    }
  }

  List<AdminUserModel> get _eligibleCandidates {
    final staffIds = widget.currentStaff.map((s) => s.id).toSet();
    final q = ArabicSearchHelper.normalize(_searchCtrl.text);

    return _allUsers.where((u) {
      if (staffIds.contains(u.id)) return false;
      if (u.role.toUpperCase() == 'SUPER_ADMIN') return false;
      if (u.adminRoleTier.trim().isNotEmpty) return false;
      if (!u.isActive ||
          u.accountStatus == 'SUSPENDED' ||
          u.accountStatus == 'BANNED') {
        return false;
      }
      if (q.isEmpty) return true;
      final haystack = ArabicSearchHelper.normalize(
        '${u.fullName} ${u.email} ${u.phoneNumber} ${u.role} ${u.governorateAr}',
      );
      return haystack.contains(q);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final candidates = _eligibleCandidates;
    final availableTiers = <MapEntry<String, String>>[
      if (widget.canAssignSuperAdmin)
        const MapEntry('super_admin', 'مدير عام للنظام — صلاحيات كاملة (super_admin)'),
      const MapEntry('trust_safety_admin', 'مسؤول ثقة وأمان ونزاعات (trust_safety_admin)'),
      const MapEntry('finance_admin', 'مدير مالي وسحوبات (finance_admin)'),
      const MapEntry('ops_moderator', 'مشرف عمليات وعقارات (ops_moderator)'),
    ];

    final availablePerms = _permissionLabelsAr.entries
        .where((e) => widget.canAssignSuperAdmin || e.key != 'manage_staff')
        .toList();

    return AlertDialog(
      title: Row(
        children: [
          const Icon(
            LucideIcons.userCheck,
            size: 20,
            color: AppTheme.primaryColor,
          ),
          const SizedBox(width: 8),
          const Expanded(
            child: Text(
              'اختيار وترقية مستخدم حالي',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
          ),
          IconButton(
            tooltip: 'تحديث قائمة المستخدمين',
            onPressed: _loadingUsers ? null : _refreshUsers,
            icon: const Icon(LucideIcons.refreshCw, size: 17),
          ),
        ],
      ),
      content: SizedBox(
        width: 520,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: _searchCtrl,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                  labelText: 'ابحث عن مستخدم بالاسم أو البريد أو الهاتف',
                  prefixIcon: Icon(LucideIcons.search, size: 18),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 10),
              if (_loadingUsers)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (_loadError != null)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    _loadError!,
                    style: const TextStyle(
                      color: AppTheme.errorColor,
                      fontSize: 12.5,
                    ),
                  ),
                )
              else if (candidates.isEmpty)
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppTheme.borderColor),
                  ),
                  child: const Text(
                    'لا يوجد مستخدمون نشطون متاحون للترقية حالياً (أو جميعهم ضمن فريق الإدارة بالفعل).',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: AppTheme.textSecondary,
                    ),
                  ),
                )
              else
                Container(
                  constraints: const BoxConstraints(maxHeight: 220),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppTheme.borderColor),
                  ),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: candidates.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (ctx, idx) {
                      final u = candidates[idx];
                      final isSelected = _selectedUser?.id == u.id;
                      final roleLabel =
                          u.role.toUpperCase() == 'HOST' ? 'مُضيف' : 'ضيف';
                      return ListTile(
                        dense: true,
                        selected: isSelected,
                        selectedTileColor:
                            AppTheme.primaryColor.withValues(alpha: 0.08),
                        leading: CircleAvatar(
                          radius: 17,
                          backgroundColor: isSelected
                              ? AppTheme.primaryColor
                              : AppTheme.primaryLight,
                          child: Icon(
                            isSelected
                                ? LucideIcons.check
                                : (u.role.toUpperCase() == 'HOST'
                                    ? LucideIcons.building2
                                    : LucideIcons.user),
                            size: 16,
                            color: isSelected
                                ? Colors.white
                                : AppTheme.primaryDark,
                          ),
                        ),
                        title: Text(
                          u.fullName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        subtitle: Text(
                          '$roleLabel${u.isKycVerified ? ' • موثق ✓' : ''} • ${u.email.isNotEmpty ? u.email : u.phoneNumber}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 11.5),
                        ),
                        trailing: isSelected
                            ? const Icon(
                                LucideIcons.circleCheck,
                                color: AppTheme.primaryColor,
                                size: 18,
                              )
                            : null,
                        onTap: () => setState(() => _selectedUser = u),
                      );
                    },
                  ),
                ),
              const SizedBox(height: 14),
              DropdownButtonFormField<String>(
                initialValue: _selectedTier,
                isExpanded: true,
                decoration: const InputDecoration(
                  labelText: 'الرتبة الإدارية الجديدة',
                  isDense: true,
                ),
                items: availableTiers
                    .map(
                      (e) => DropdownMenuItem<String>(
                        value: e.key,
                        child: Text(e.value, style: const TextStyle(fontSize: 12.5)),
                      ),
                    )
                    .toList(),
                onChanged: (nextTier) {
                  if (nextTier == null) return;
                  setState(() {
                    _selectedTier = nextTier;
                    _selectedPerms =
                        AdminStaffModel.defaultPermissionsForTier(nextTier)
                            .where(
                              (p) =>
                                  widget.canAssignSuperAdmin ||
                                  p != 'manage_staff',
                            )
                            .toSet();
                  });
                },
              ),
              const SizedBox(height: 10),
              const Text(
                'الصلاحيات الممنوحة (يمكنك التعديل قبل التأكيد):',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: AppTheme.textSecondary,
                ),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: availablePerms.map((entry) {
                  final selected = _selectedPerms.contains(entry.key);
                  return FilterChip(
                    selected: selected,
                    label: Text(
                      entry.value,
                      style: const TextStyle(fontSize: 11),
                    ),
                    onSelected: (val) {
                      setState(() {
                        if (val) {
                          _selectedPerms.add(entry.key);
                        } else {
                          _selectedPerms.remove(entry.key);
                        }
                      });
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _reasonCtrl,
                decoration: const InputDecoration(
                  labelText: 'سبب الترقية (اختياري — يُحفظ في سجل التدقيق)',
                  isDense: true,
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('إلغاء'),
        ),
        FilledButton.icon(
          onPressed: _selectedUser == null || _selectedPerms.isEmpty
              ? null
              : () {
                  Navigator.of(context).pop((
                    user: _selectedUser!,
                    tier: _selectedTier,
                    permissions: _selectedPerms.toList(),
                    reason: _reasonCtrl.text.trim(),
                  ));
                },
          icon: const Icon(LucideIcons.shieldCheck, size: 16),
          label: const Text('ترقية وتفعيل الصلاحيات'),
        ),
      ],
    );
  }
}
