import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../core/network/dio_client.dart';
import '../../member_1_auth_kyc_notifications/data/auth_kyc_notifications_data.dart';
import '../data/admin_governance_data.dart';

// --- Merged from admin_cubit.dart ---
// --- Merged from admin_state.dart ---
// حالات الواجهة (Sealed States) لميزة لوحة الإدارة والحوكمة (RBAC) (AdminState, AdminInitial, AdminLoading, AdminSuccess): Initial و Loading و Success و Empty و Error.

/// حالات لوحة تحكم مدير النظام وفق آلة الحالات الخماسية الإلزامية:
/// 1) Initial  2) Loading  3) Success  4) Empty  5) Error
/// Explicit 5-state Finite State Machine for AdminCubit.
sealed class AdminState {
  const AdminState();
}

/// الحالة 1: الحالة المبدئية قبل تحميل بيانات الإدارة.
class AdminInitial extends AdminState {
  const AdminInitial();
}

/// الحالة 2: حالة التحميل أثناء جلب الإحصائيات والبيانات الرقابية (تعرض LoadingWidget).
class AdminLoading extends AdminState {
  const AdminLoading();
}

/// الحالة 3: حالة النجاح مع المؤشرات والوحدات والمستخدمين والنزاعات والسحوبات والكوبونات وسجلات التدقيق.
class AdminSuccess extends AdminState {
  final AdminStatsModel stats;
  final List<AdminPropertyModel> properties;
  final List<AdminUserModel> users;
  final List<AdminDisputeModel> disputes;
  final List<AdminPayoutModel> payouts;
  final List<AdminDepositRequestModel> deposits;
  final List<AdminCouponModel> coupons;
  final List<AdminFlaggedInquiryModel> flaggedInquiries;
  final List<AdminAuditLogModel> auditLogs;
  final AdminFinancialConfigModel financialConfig;
  final List<AdminStaffModel> staff;
  final List<AdminDepositClaimModel> depositClaims;
  final List<AdminLedgerEntryModel> ledgerEntries;
  final List<ContractVersionModel> contractVersions;
  final String? actionMessage;
  final bool isActionError;

  const AdminSuccess({
    required this.stats,
    required this.properties,
    this.users = const [],
    this.disputes = const [],
    this.payouts = const [],
    this.deposits = const [],
    this.coupons = const [],
    this.flaggedInquiries = const [],
    this.auditLogs = const [],
    this.financialConfig = const AdminFinancialConfigModel(),
    this.staff = const [],
    this.depositClaims = const [],
    this.ledgerEntries = const [],
    this.contractVersions = const [],
    this.actionMessage,
    this.isActionError = false,
  });
}

/// الحالة 4: حالة الفراغ عندما لا توجد سجلات للمراجعة (تعرض EmptyStateWidget).
class AdminEmpty extends AdminState {
  final AdminStatsModel stats;

  const AdminEmpty({required this.stats});
}

/// الحالة 5: حالة الخطأ عند فشل الاتصال أو نقص الصلاحية (تعرض ErrorStateWidget + إعادة المحاولة).
class AdminError extends AdminState {
  final String message;

  const AdminError(this.message);
}

// --- Merged from admin_cubit.dart ---
// إدارة الحالة (Cubit) لميزة لوحة الإدارة والحوكمة (RBAC) (AdminCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// وحدة إدارة حالة لوحة تحكم المدير التنفيذية (AdminCubit).
/// Handles loading KPIs, properties moderation, users governance/KYC, disputes arbitration, payouts, coupons, flagged chats, audit logs & broadcasts.
class AdminCubit extends Cubit<AdminState> {
  final AdminRepository _adminRepository;

  AdminCubit(this._adminRepository) : super(const AdminInitial());

  @override
  void emit(AdminState state) {
    if (!isClosed) super.emit(state);
  }

  AdminRepository get repository => _adminRepository;

  UserModel? _lastViewer;

  /// تحميل جميع مؤشرات وقوائم الرقابة الإدارية بالتوازي مع عزل أخطاء القوائم الفرعية
  /// وتخطي المسارات المحظورة على الأدوار الإدارية الفرعية لتجنب أخطاء 403.
  Future<void> loadDashboard({
    String? actionMessage,
    bool silent = false,
    UserModel? viewer,
  }) async {
    final effectiveViewer = viewer ?? _lastViewer;
    if (viewer != null) {
      _lastViewer = viewer;
    }
    if (!silent || state is! AdminSuccess) {
      emit(const AdminLoading());
    }
    bool canAccess(String perm) =>
        effectiveViewer == null || effectiveViewer.hasAdminPermission(perm);
    try {
      final results = await Future.wait<dynamic>([
        _adminRepository
            .getStats()
            .catchError((_) => const AdminStatsModel(
                  totalUsers: 0,
                  verifiedUsers: 0,
                  activeProperties: 0,
                  totalBookings: 0,
                )),
        if (canAccess('manage_properties'))
          _adminRepository
              .getAllProperties()
              .catchError((_) => const <AdminPropertyModel>[])
        else
          Future<List<AdminPropertyModel>>.value(const <AdminPropertyModel>[]),
        if (canAccess('manage_users') ||
            canAccess('manage_staff') ||
            effectiveViewer?.isRootSuperAdmin == true)
          _adminRepository
              .getUsers()
              .catchError((_) => const <AdminUserModel>[])
        else
          Future<List<AdminUserModel>>.value(const <AdminUserModel>[]),
        if (canAccess('manage_disputes'))
          _adminRepository
              .getDisputes()
              .catchError((_) => const <AdminDisputeModel>[])
        else
          Future<List<AdminDisputeModel>>.value(const <AdminDisputeModel>[]),
        if (canAccess('manage_finances'))
          _adminRepository
              .getPayouts()
              .catchError((_) => const <AdminPayoutModel>[])
        else
          Future<List<AdminPayoutModel>>.value(const <AdminPayoutModel>[]),
        if (canAccess('manage_finances') ||
            canAccess('manage_financial_config'))
          _adminRepository
              .getCoupons()
              .catchError((_) => const <AdminCouponModel>[])
        else
          Future<List<AdminCouponModel>>.value(const <AdminCouponModel>[]),
        if (canAccess('view_audit_logs') ||
            canAccess('manage_disputes') ||
            canAccess('manage_users') ||
            canAccess('manage_properties'))
          _adminRepository
              .getFlaggedInquiries()
              .catchError((_) => const <AdminFlaggedInquiryModel>[])
        else
          Future<List<AdminFlaggedInquiryModel>>.value(
              const <AdminFlaggedInquiryModel>[]),
        if (canAccess('view_audit_logs'))
          _adminRepository
              .getAuditLogs()
              .catchError((_) => const <AdminAuditLogModel>[])
        else
          Future<List<AdminAuditLogModel>>.value(const <AdminAuditLogModel>[]),
        if (canAccess('manage_financial_config'))
          _adminRepository
              .getFinancialConfig()
              .catchError((_) => const AdminFinancialConfigModel())
        else
          Future<AdminFinancialConfigModel>.value(
              const AdminFinancialConfigModel()),
        if (effectiveViewer?.isRootSuperAdmin == true ||
            canAccess('manage_staff'))
          _adminRepository
              .getStaff()
              .catchError((_) => const <AdminStaffModel>[])
        else
          Future<List<AdminStaffModel>>.value(const <AdminStaffModel>[]),
        if (canAccess('manage_disputes'))
          _adminRepository
              .getDepositClaims()
              .catchError((_) => const <AdminDepositClaimModel>[])
        else
          Future<List<AdminDepositClaimModel>>.value(
              const <AdminDepositClaimModel>[]),
        if (canAccess('manage_finances') ||
            canAccess('manage_financial_config'))
          _adminRepository
              .getFinancialLedger()
              .catchError((_) => const <AdminLedgerEntryModel>[])
        else
          Future<List<AdminLedgerEntryModel>>.value(
              const <AdminLedgerEntryModel>[]),
        if (canAccess('manage_financial_config'))
          _adminRepository
              .getContractVersions()
              .catchError((_) => const <ContractVersionModel>[])
        else
          Future<List<ContractVersionModel>>.value(
              const <ContractVersionModel>[]),
        if (canAccess('manage_finances'))
          _adminRepository
              .getDeposits()
              .catchError((_) => const <AdminDepositRequestModel>[])
        else
          Future<List<AdminDepositRequestModel>>.value(
              const <AdminDepositRequestModel>[]),
      ]);

      final stats = results[0] as AdminStatsModel;
      final properties = results[1] as List<AdminPropertyModel>;
      final users = results[2] as List<AdminUserModel>;
      final disputes = results[3] as List<AdminDisputeModel>;
      final payouts = results[4] as List<AdminPayoutModel>;
      final coupons = results[5] as List<AdminCouponModel>;
      final flagged = results[6] as List<AdminFlaggedInquiryModel>;
      final auditLogs = results[7] as List<AdminAuditLogModel>;
      final financialConfig = results[8] as AdminFinancialConfigModel;
      final staff = results[9] as List<AdminStaffModel>;
      final depositClaims = results[10] as List<AdminDepositClaimModel>;
      final ledgerEntries = results[11] as List<AdminLedgerEntryModel>;
      final contractVersions = results[12] as List<ContractVersionModel>;
      final deposits = results[13] as List<AdminDepositRequestModel>;

      final hasAnyPermittedTabs = effectiveViewer != null &&
          (canAccess('manage_notifications') ||
              canAccess('manage_financial_config') ||
              canAccess('manage_properties') ||
              canAccess('manage_users') ||
              canAccess('manage_disputes') ||
              canAccess('manage_finances') ||
              canAccess('view_audit_logs') ||
              canAccess('manage_staff'));

      if (!hasAnyPermittedTabs &&
          properties.isEmpty &&
          users.isEmpty &&
          disputes.isEmpty &&
          payouts.isEmpty) {
        emit(AdminEmpty(stats: stats));
      } else {
        emit(
          AdminSuccess(
            stats: stats,
            properties: properties,
            users: users,
            disputes: disputes,
            payouts: payouts,
            deposits: deposits,
            coupons: coupons,
            flaggedInquiries: flagged,
            auditLogs: auditLogs,
            financialConfig: financialConfig,
            staff: staff,
            depositClaims: depositClaims,
            ledgerEntries: ledgerEntries,
            contractVersions: contractVersions,
            actionMessage: actionMessage,
          ),
        );
      }
    } catch (e) {
      emit(AdminError(DioClient.extractErrorMessage(e)));
    }
  }

  bool _isMutating = false;

  Future<void> _runMutation(
    Future<void> Function() action, {
    required String successMessage,
    bool rethrowOnError = false,
  }) async {
    if (_isMutating) return;
    _isMutating = true;
    final prev = state;
    emit(const AdminLoading());
    try {
      await action();
      if (isClosed) return;
      await loadDashboard(actionMessage: successMessage);
    } catch (e) {
      if (rethrowOnError && prev is AdminSuccess) {
        emit(prev);
        rethrow;
      }
      if (rethrowOnError) {
        emit(AdminError(DioClient.extractErrorMessage(e)));
        rethrow;
      }
      if (prev is AdminSuccess) {
        emit(
          AdminSuccess(
            stats: prev.stats,
            properties: prev.properties,
            users: prev.users,
            disputes: prev.disputes,
            payouts: prev.payouts,
            deposits: prev.deposits,
            coupons: prev.coupons,
            flaggedInquiries: prev.flaggedInquiries,
            auditLogs: prev.auditLogs,
            financialConfig: prev.financialConfig,
            staff: prev.staff,
            depositClaims: prev.depositClaims,
            ledgerEntries: prev.ledgerEntries,
            contractVersions: prev.contractVersions,
            actionMessage: DioClient.extractErrorMessage(e),
            isActionError: true,
          ),
        );
      } else {
        emit(AdminError(DioClient.extractErrorMessage(e)));
      }
    } finally {
      _isMutating = false;
    }
  }

  /// اعتماد أو رفض وحدة سكنية ثم إعادة تحميل لوحة الإدارة.
  Future<void> moderateProperty({
    required String propertyId,
    required bool approve,
    String? notes,
  }) async {
    await _runMutation(
      () => _adminRepository.moderateProperty(
        propertyId: propertyId,
        approve: approve,
        notes: notes,
      ),
      successMessage: approve
          ? 'تم اعتماد الوحدة السكنية ونشرها للطلاب.'
          : 'تم رفض الوحدة السكنية وإيقاف نشرها.',
    );
  }

  /// اعتماد/رفض توثيق KYC أو إيقاف/تفعيل حساب مستخدم.
  Future<void> moderateUserStatus({
    required String userId,
    bool? isActive,
    String? accountStatus,
    String? kycStatus,
    bool? isKycVerified,
    String? kycRejectionReason,
    String? suspensionReason,
    String successMessage = 'تم تحديث حالة المستخدم وحفظ سجل التدقيق.',
  }) async {
    await _runMutation(
      () => _adminRepository.moderateUserStatus(
        userId: userId,
        isActive: isActive,
        accountStatus: accountStatus,
        kycStatus: kycStatus,
        isKycVerified: isKycVerified,
        kycRejectionReason: kycRejectionReason,
        suspensionReason: suspensionReason,
      ),
      successMessage: successMessage,
    );
  }

  /// التحكيم في نزاع وتوزيع أموال الضمان.
  Future<void> resolveDispute({
    required String disputeId,
    required String resolutionAction,
    double? hostAwardAmountEgp,
    double? guestRefundAmountEgp,
    String? adminNotes,
  }) async {
    await _runMutation(
      () => _adminRepository.resolveDispute(
        disputeId: disputeId,
        resolutionAction: resolutionAction,
        hostAwardAmountEgp: hostAwardAmountEgp,
        guestRefundAmountEgp: guestRefundAmountEgp,
        adminNotes: adminNotes,
      ),
      successMessage: 'تم إصدار الحكم التحكيمي وتسوية الضمان بنجاح.',
      rethrowOnError: true,
    );
  }

  /// اعتماد أو رفض طلب سحب مالي للمضيف.
  Future<void> decidePayout({
    required String payoutId,
    required bool approve,
    String? transactionRef,
    String? adminNotes,
  }) async {
    await _runMutation(
      () => _adminRepository.decidePayout(
        payoutId: payoutId,
        approve: approve,
        transactionRef: transactionRef,
        adminNotes: adminNotes,
      ),
      successMessage: approve
          ? 'تم اعتماد طلب السحب وتوثيق الحوالة.'
          : 'تم رفض طلب السحب وإعادة المبلغ للمحفظة.',
    );
  }

  /// اعتماد أو رفض طلب إيداع رصيد في المحفظة.
  Future<void> decideDeposit({
    required String depositId,
    required bool approve,
    String? transactionRef,
    String? adminNotes,
  }) async {
    await _runMutation(
      () => _adminRepository.decideDeposit(
        depositId: depositId,
        approve: approve,
        transactionRef: transactionRef,
        adminNotes: adminNotes,
      ),
      successMessage: approve
          ? 'تم قبول طلب الإيداع وتحويل الرصيد لحساب المستخدم بنجاح.'
          : 'تم رفض طلب الإيداع وتحديث السجل المالي.',
    );
  }

  /// إنشاء كود خصم جديد.
  Future<void> createCoupon({
    required String code,
    required String descriptionAr,
    required String discountType,
    required double discountValue,
    int maxUses = 500,
  }) async {
    await _runMutation(
      () => _adminRepository.createCoupon(
        code: code,
        descriptionAr: descriptionAr,
        discountType: discountType,
        discountValue: discountValue,
        maxUses: maxUses,
      ),
      successMessage: 'تم إنشاء كود الخصم $code بنجاح.',
    );
  }

  /// تفعيل/تعطيل كود خصم.
  Future<void> toggleCouponStatus({
    required String couponId,
    required bool isActive,
  }) async {
    await _runMutation(
      () => _adminRepository.toggleCouponStatus(
        couponId: couponId,
        isActive: isActive,
      ),
      successMessage: 'تم تحديث حالة الكوبون بنجاح.',
    );
  }

  /// حذف كود خصم.
  Future<void> deleteCoupon(String couponId) async {
    await _runMutation(
      () => _adminRepository.deleteCoupon(couponId),
      successMessage: 'تم حذف كود الخصم.',
    );
  }

  /// تنفيذ إجراء رقابي على تنبيه محادثة/تعليق محظور.
  Future<void> takeFlaggedInquiryAction({
    required String inquiryId,
    required String action,
    String? notes,
  }) async {
    final labelMap = {
      'REVIEWED': 'تم توثيق مراجعة التنبيه الأمني ✓',
      'DISMISSED': 'تم تجاهل البلاغ وتحديث حالته.',
      'WARN_USER': 'تم إرسال تحذير أمني للمستخدم وتوثيقه بسجل المخاطر ✓',
      'SUSPEND_USER': 'تم تجميد حساب المخالف وإخطاره ✓',
      'SUSPEND_LISTING': 'تم تعليق الإعلان المخالف مؤقتاً ✓',
    };
    await _runMutation(
      () => _adminRepository.takeFlaggedInquiryAction(
        inquiryId: inquiryId,
        action: action,
        notes: notes,
      ),
      successMessage:
          labelMap[action] ?? 'تم تنفيذ الإجراء على التنبيه الأمني ✓',
    );
  }

  /// بث إشعار جماعي لجميع المستخدمين أو فئة/مجموعة محددة.
  Future<({int deliveredCount, String? error})> broadcastNotification({
    required String targetAudience,
    required String titleAr,
    required String bodyAr,
    List<String>? targetUserIds,
    String? governorate,
    String? actionUrl,
    String? type,
    bool isPinned = true,
  }) async {
    var count = 0;
    try {
      await _runMutation(
        () async {
          count = await _adminRepository.broadcastNotification(
            targetAudience: targetAudience,
            titleAr: titleAr,
            bodyAr: bodyAr,
            targetUserIds: targetUserIds,
            governorate: governorate,
            actionUrl: actionUrl,
            type: type,
            isPinned: isPinned,
          );
        },
        successMessage: 'تم إرسال الإشعار بنجاح إلى المستلمين.',
        rethrowOnError: true,
      );
      return (deliveredCount: count, error: null);
    } catch (e) {
      return (deliveredCount: 0, error: DioClient.extractErrorMessage(e));
    }
  }

  /// إرسال إشعار مباشر لمستخدم محدد.
  Future<String?> sendDirectNotification({
    required String targetUserId,
    required String titleAr,
    required String bodyAr,
    String? actionUrl,
    String? type,
    bool isPinned = true,
  }) async {
    try {
      await _runMutation(
        () => _adminRepository.sendDirectNotification(
          targetUserId: targetUserId,
          titleAr: titleAr,
          bodyAr: bodyAr,
          actionUrl: actionUrl,
          type: type,
          isPinned: isPinned,
        ),
        successMessage: 'تم إرسال الرسالة الإدارية المباشرة للمستخدم.',
        rethrowOnError: true,
      );
      return null;
    } catch (e) {
      return DioClient.extractErrorMessage(e);
    }
  }

  /// تحديث سياسات المحرك المالي والعمولات والتأمين.
  Future<void> updateFinancialConfig(AdminFinancialConfigModel config) async {
    await _runMutation(
      () => _adminRepository.updateFinancialConfig(config),
      successMessage: 'تم حفظ إعدادات المحرك المالي وتطبيقها بنجاح.',
    );
  }

  /// إنشاء أو ترقية مشرف إداري جديد.
  Future<void> createStaff({
    required String fullName,
    required String email,
    required String phoneNumber,
    required String adminRoleTier,
    List<String>? adminPermissions,
    String? password,
  }) async {
    await _runMutation(
      () => _adminRepository.createStaff(
        fullName: fullName,
        email: email,
        phoneNumber: phoneNumber,
        adminRoleTier: adminRoleTier,
        adminPermissions: adminPermissions,
        password: password,
      ),
      successMessage: 'تم إضافة/ترقية المشرف الإداري $fullName بنجاح.',
    );
  }

  /// ترقية مستخدم مسجّل حالياً إلى عضو في فريق الإدارة بصلاحيات ورتبة محددة.
  Future<void> promoteExistingUserToStaff({
    required String userId,
    required String fullName,
    required String adminRoleTier,
    List<String>? adminPermissions,
    String? reason,
  }) async {
    await _runMutation(
      () => _adminRepository.promoteExistingUserToStaff(
        userId: userId,
        adminRoleTier: adminRoleTier,
        adminPermissions: adminPermissions,
        reason: reason,
      ),
      successMessage: 'تمت ترقية "$fullName" إلى فريق الإدارة بنجاح ✓',
    );
  }

  /// تعديل رتبة المشرف أو صلاحياته التفصيلية أو إعادته لمستخدم عادي.
  Future<void> updateStaffGovernance({
    required String userId,
    String? role,
    String? adminRoleTier,
    bool clearAdminRoleTier = false,
    List<String>? adminPermissions,
    bool? isActive,
    String? reason,
    String? successMessage,
  }) async {
    await _runMutation(
      () => _adminRepository.updateStaffGovernance(
        userId: userId,
        role: role,
        adminRoleTier: adminRoleTier,
        clearAdminRoleTier: clearAdminRoleTier,
        adminPermissions: adminPermissions,
        isActive: isActive,
        reason: reason,
      ),
      successMessage:
          successMessage ?? 'تم تحديث صلاحيات ورتبة المشرف الإداري بنجاح.',
    );
  }

  /// الفصل في مطالبة تلفيات على مبلغ التأمين وإعادة تحميل لوحة الإدارة.
  Future<void> resolveDepositClaim({
    required String claimId,
    required String decision,
    double? awardedAmountEgp,
    String? adminNotes,
  }) async {
    await _runMutation(
      () => _adminRepository.resolveDepositClaim(
        claimId: claimId,
        decision: decision,
        awardedAmountEgp: awardedAmountEgp,
        adminNotes: adminNotes,
      ),
      successMessage: decision == 'REJECTED_REFUND_GUEST'
          ? 'تم رفض المطالبة ورد التأمين بالكامل للضيف.'
          : 'تم اعتماد التسوية المالية لمطالبة التأمين.',
      rethrowOnError: true,
    );
  }

  /// حذف/تعطيل حساب مستخدم نهائياً من النظام وإعادة تحميل لوحة الإدارة.
  Future<void> deleteUser(String userId) async {
    await _runMutation(
      () => _adminRepository.deleteUser(userId),
      successMessage: 'تم حذف/تعطيل حساب المستخدم بنجاح.',
    );
  }

  /// تحرير جميع دفعات الضمان المستحقة للمضيفين دفعة واحدة.
  Future<void> releaseEligibleEscrows() async {
    await _runMutation(
      () => _adminRepository.releaseEligibleEscrows(),
      successMessage: 'تم فحص وتحرير كافة أموال الضمان المستحقة بنجاح.',
    );
  }

  /// تحرير ضمان حجز فردي يدوياً للمضيف.
  Future<void> releaseSingleBookingEscrow(String bookingId) async {
    await _runMutation(
      () => _adminRepository.releaseSingleBookingEscrow(bookingId),
      successMessage: 'تم تحرير ضمان الحجز #$bookingId بنجاح.',
    );
  }

  /// تحرير أقفال التواريخ المؤقتة المنتهية الصلاحية (صيانة إدارية).
  Future<void> releaseExpiredSoftLocks() async {
    await _runMutation(
      () => _adminRepository.releaseExpiredSoftLocks(),
      successMessage: 'تم فحص وتحرير الأقفال المؤقتة المنتهية الصلاحية بنجاح.',
    );
  }

  Future<void> createContractVersion({
    required String title,
    String? lawReferenceAr,
    String? preambleAr,
    required List<ContractClauseModel> content,
    required String effectiveFrom,
    String? effectiveTo,
    bool publishImmediately = false,
  }) async {
    await _runMutation(
      () => _adminRepository.createContractVersion(
        title: title,
        lawReferenceAr: lawReferenceAr,
        preambleAr: preambleAr,
        content: content,
        effectiveFrom: effectiveFrom,
        effectiveTo: effectiveTo,
        publishImmediately: publishImmediately,
      ),
      successMessage: 'تم إنشاء إصدار العقد القانوني بنجاح (غير رجعي).',
      rethrowOnError: true,
    );
  }

  Future<void> updateContractVersion({
    required String id,
    String? title,
    String? lawReferenceAr,
    String? preambleAr,
    List<ContractClauseModel>? content,
    String? effectiveFrom,
    String? effectiveTo,
  }) async {
    await _runMutation(
      () => _adminRepository.updateContractVersion(
        id: id,
        title: title,
        lawReferenceAr: lawReferenceAr,
        preambleAr: preambleAr,
        content: content,
        effectiveFrom: effectiveFrom,
        effectiveTo: effectiveTo,
      ),
      successMessage: 'تم تحديث مسودة العقد القانوني بنجاح.',
      rethrowOnError: true,
    );
  }

  Future<void> publishContractVersion(String id) async {
    await _runMutation(
      () => _adminRepository.publishContractVersion(id),
      successMessage: 'تم نشر / جدولة إصدار العقد القانوني بنجاح.',
    );
  }

  Future<void> archiveContractVersion(String id) async {
    await _runMutation(
      () => _adminRepository.archiveContractVersion(id),
      successMessage: 'تم أرشفة إصدار العقد القانوني مع بقاء العقود السابقة محفوظة.',
    );
  }

  /// إعادة ضبط حالة لوحة الإدارة عند تسجيل الخروج أو تبديل الحساب.
  void reset() {
    emit(const AdminInitial());
  }
}
