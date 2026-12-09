import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../modules/member_1_auth_kyc_notifications/data/auth_kyc_notifications_data.dart';
import '../../modules/member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/login_screen.dart';
import '../../modules/member_3_bookings_engine/presentation/bookings_and_rentals_hub_screen.dart';
import '../../modules/member_2_properties_discovery/presentation/landmark_discovery_search_screen.dart';
import '../storage/cache_helper.dart';
import '../theme/app_theme.dart';
import '../widgets/rahal_ui_components.dart';

// --- Merged from role_guard.dart ---
// حماية الواجهات حسب الدور والصلاحيات (RoleGuardWidget): بتمنع فتح شاشات غير مصرح بها للمستخدم الحالي.


/// Client-side Role-Based Access Control (RBAC) guard widget.
/// Reads the authenticated user's role & admin permissions from [AuthCubit]
/// and blocks unauthorized roles from viewing Host or Admin screens.
class RoleGuardWidget extends StatelessWidget {
  final List<String> allowedRoles;
  final List<String> requiredAnyPermissions;
  final bool superAdminOnly;
  final Widget child;
  final String? screenNameAr;
  final VoidCallback? onGoHome;

  const RoleGuardWidget({
    super.key,
    required this.allowedRoles,
    required this.child,
    this.requiredAnyPermissions = const [],
    this.superAdminOnly = false,
    this.screenNameAr,
    this.onGoHome,
  });

  static String normalizeRole(String? rawRole) {
    final upper = (rawRole ?? '').trim().toUpperCase();
    if (upper == 'ADMIN' || upper == 'SUPER_ADMIN') {
      return 'SUPER_ADMIN';
    }
    if (upper == 'HOST') {
      return 'HOST';
    }
    if (upper == 'GUEST') {
      return 'GUEST';
    }
    return upper;
  }

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<AuthCubit, AuthState>(
      builder: (context, state) {
        final authedUser = state is AuthAuthenticated ? state.user : null;
        final rawRole = authedUser?.role ?? CacheHelper.role;
        final currentRole = normalizeRole(rawRole);
        final normalizedAllowed = allowedRoles.map(normalizeRole).toSet();

        var allowed = normalizedAllowed.contains(currentRole);
        if (allowed && (superAdminOnly || requiredAnyPermissions.isNotEmpty)) {
          final tier = (authedUser?.adminRoleTier ?? CacheHelper.adminRoleTier)
              .trim()
              .toLowerCase();
          final cachedPerms =
              authedUser?.adminPermissions ?? CacheHelper.adminPermissions;
          final effectivePerms = authedUser != null
              ? authedUser.effectiveAdminPermissions
              : (cachedPerms.isNotEmpty
                  ? cachedPerms
                  : UserModel.defaultPermissionsForTier(
                      tier.isEmpty ? 'super_admin' : tier,
                    ));
          final isRoot = authedUser != null
              ? authedUser.isRootSuperAdmin
              : (currentRole == 'SUPER_ADMIN' &&
                  (tier.isEmpty || tier == 'super_admin') &&
                  (cachedPerms.isEmpty || cachedPerms.contains('manage_staff')));

          if (superAdminOnly && !isRoot) {
            allowed = false;
          }
          if (allowed &&
              requiredAnyPermissions.isNotEmpty &&
              !requiredAnyPermissions.any(effectivePerms.contains)) {
            allowed = false;
          }
        }

        if (allowed) {
          return child;
        }

        return Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: RahalLuxuryCard(
                borderColor: AppTheme.errorBorder,
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 72,
                      height: 72,
                      decoration: BoxDecoration(
                        color: AppTheme.errorTint,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: AppTheme.errorBorder),
                      ),
                      child: const Icon(
                        LucideIcons.lock,
                        size: 36,
                        color: AppTheme.errorColor,
                      ),
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'غير مصرح لك بالوصول',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 10),
                    Text(
                      screenNameAr != null
                          ? 'لا يمتلك حسابك الحالي صلاحية الدخول إلى "$screenNameAr".'
                          : 'لا يمتلك حسابك الحالي صلاحية الوصول إلى هذه الصفحة.',
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppTheme.textSecondary,
                        height: 1.6,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: AppTheme.iceBackground,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: Text(
                        'الصلاحية المطلوبة: ${normalizedAllowed.join(' / ')}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppTheme.primaryDark,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    if (onGoHome != null) ...[
                      const SizedBox(height: 20),
                      RahalGradientButton(
                        label: 'العودة إلى الرئيسية',
                        icon: LucideIcons.home,
                        onPressed: onGoHome,
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

// --- Merged from unauthorized_screen.dart ---
// حماية الواجهات حسب الدور والصلاحيات (UnauthorizedScreen): بتمنع فتح شاشات غير مصرح بها للمستخدم الحالي.



/// صفحة الوصول غير المصرح به المطابقة لـ `frontend/src/app/unauthorized/page.tsx` و `AdminAccessDeniedView.tsx`.
/// Access Denied page with smart role-aware redirect target and live countdown.
class UnauthorizedScreen extends StatefulWidget {
  final String? titleAr;
  final String? subtitleAr;
  final bool enableAutoRedirect;

  const UnauthorizedScreen({
    super.key,
    this.titleAr,
    this.subtitleAr,
    this.enableAutoRedirect = true,
  });

  @override
  State<UnauthorizedScreen> createState() => _UnauthorizedScreenState();
}

class _UnauthorizedScreenState extends State<UnauthorizedScreen> {
  int _secondsLeft = 4;
  Timer? _countdownTimer;

  @override
  void initState() {
    super.initState();
    if (widget.enableAutoRedirect) {
      _countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!mounted) {
          timer.cancel();
          return;
        }
        if (_secondsLeft <= 1) {
          timer.cancel();
          setState(() => _secondsLeft = 0);
          _navigateToDestination();
        } else {
          setState(() => _secondsLeft--);
        }
      });
    }
  }

  @override
  void dispose() {
    _countdownTimer?.cancel();
    super.dispose();
  }

  void _navigateToDestination() {
    _countdownTimer?.cancel();
    if (!mounted) return;
    final authState = context.read<AuthCubit>().state;
    final isAuthenticated = authState is AuthAuthenticated;
    final normalizedRole = authState is AuthAuthenticated
        ? RoleGuardWidget.normalizeRole(authState.user.role)
        : '';

    final Widget targetScreen;
    if (!isAuthenticated) {
      targetScreen = const LoginScreen();
    } else if (normalizedRole == 'HOST') {
      targetScreen = const BookingsAndRentalsHubScreen();
    } else {
      targetScreen = const LandmarkDiscoverySearchScreen();
    }

    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(builder: (_) => targetScreen),
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final isAuthenticated = authState is AuthAuthenticated;
    final normalizedRole = authState is AuthAuthenticated
        ? RoleGuardWidget.normalizeRole(authState.user.role)
        : '';

    final destinationLabelAr = !isAuthenticated
        ? 'صفحة تسجيل الدخول'
        : normalizedRole == 'HOST'
            ? 'لوحة تحكم المالك والحجوزات'
            : 'صفحة استكشاف الشقق';

    return Scaffold(
      appBar: AppBar(title: const Text('صلاحية الوصول')),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: RahalLuxuryCard(
              borderColor: AppTheme.errorBorder,
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 68,
                    height: 68,
                    decoration: BoxDecoration(
                      color: AppTheme.errorTint,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: AppTheme.errorBorder),
                    ),
                    child: const Icon(
                      LucideIcons.lock,
                      size: 32,
                      color: AppTheme.errorColor,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    widget.titleAr ?? 'وصول غير مصرح به لهذه الصفحة',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    widget.subtitleAr ??
                        'عذراً، لا تملك الصلاحية اللازمة للوصول إلى هذا القسم. جاري توجيهك تلقائياً إلى $destinationLabelAr خلال $_secondsLeft ثوانٍ.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppTheme.textSecondary,
                      height: 1.6,
                    ),
                  ),
                  const SizedBox(height: 20),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    alignment: WrapAlignment.center,
                    children: [
                      ElevatedButton.icon(
                        onPressed: _navigateToDestination,
                        icon: const Icon(LucideIcons.arrowLeft, size: 16),
                        label: Text('الانتقال إلى $destinationLabelAr'),
                      ),
                      if (!isAuthenticated)
                        OutlinedButton.icon(
                          onPressed: () {
                            _countdownTimer?.cancel();
                            Navigator.of(context).pushReplacement(
                              MaterialPageRoute<void>(
                                builder: (_) => const LoginScreen(),
                              ),
                            );
                          },
                          icon: const Icon(LucideIcons.logIn, size: 16),
                          label: const Text('تسجيل الدخول'),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
