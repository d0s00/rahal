import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../modules/member_6_admin_governance/presentation/admin_dashboard_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/data/auth_kyc_notifications_data.dart';
import '../../modules/member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/profile_screen.dart';
import '../../modules/member_3_bookings_engine/presentation/bookings_and_rentals_hub_screen.dart';
import '../../modules/member_4_host_contracts_handover/presentation/live_qr_handover_screen.dart';
import '../../modules/member_4_host_contracts_handover/presentation/add_property_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/kyc_wizard_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/notifications_screen.dart';
import '../../modules/member_2_properties_discovery/presentation/home_screen.dart';
import '../../modules/member_2_properties_discovery/presentation/landmark_discovery_search_screen.dart';
import '../../modules/member_5_wallet_disputes_verify/presentation/wallet_hub_screen.dart';
import '../guards/role_guard.dart';
import '../storage/cache_helper.dart';
import '../theme/app_theme.dart';
import 'rahal_ui_components.dart';

// الهيكل الرئيسي للتطبيق بعد تسجيل الدخول: الهيدر الزجاجي، شريط التنقل المتجاوب،
// عداد الإشعارات، كبسولة رصيد المحفظة، وقائمة الحساب السريعة.



/// الهيكل الملاحي المتجاوب المطابق والمحسّن لشريط تنقل رحال (`RahalNavbar.tsx`):
/// - شريط ثقة علوي داكن (`#0F172A`) بنقطة خضراء متوهجة ومعلومات نطاق الأمان
/// - شريط ترويسة زجاجي موحد على الويب والموبايل يضم الشعار، الروابط (على الشاشات الواسعة)،
///   زر الإشعارات، زر QR، كبسولة رصيد المحفظة الخضراء المتدرجة، وكبسولة الحساب السريع
/// - شريط تنقل سفلي متجاوب (`NavigationBar`) على الشاشات الضيقة (`< 800px`)
class MainLayout extends StatefulWidget {
  const MainLayout({super.key});

  @override
  State<MainLayout> createState() => _MainLayoutState();
}

class _MainLayoutState extends State<MainLayout> {
  int _selectedIndex = 0;

  void _openQuickAccountSheet(
    BuildContext context,
    UserModel? user,
    String role,
    int profileIdx,
    int adminIdx,
  ) {
    final isAdmin = RoleGuardWidget.normalizeRole(role) == 'SUPER_ADMIN';
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.white,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(ctx).height * 0.85,
            ),
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 42,
                      height: 4,
                      decoration: BoxDecoration(
                        color: AppTheme.borderSkyStrong,
                        borderRadius: BorderRadius.circular(999),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: AppTheme.iceBackground,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: AppTheme.borderSkyStrong),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text(
                              'الحساب الموحد النشط',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                color: AppTheme.primaryColor,
                              ),
                            ),
                            RahalTrustBadge(
                              variant: (user?.isKycVerified ?? false)
                                  ? RahalBadgeVariant.verified
                                  : RahalBadgeVariant.warning,
                              label: (user?.isKycVerified ?? false)
                                  ? 'هوية موثقة'
                                  : 'قيد التوثيق',
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          user?.fullName ?? 'حسابي',
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                        if (user != null)
                          Text(
                            user.email.isNotEmpty
                                ? user.email
                                : user.phoneNumber,
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppTheme.textSecondary,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ActionChip(
                        avatar: const Icon(LucideIcons.compass, size: 15, color: AppTheme.primaryColor),
                        label: const Text('استكشاف الخريطة والـ GPS'),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) =>
                                  const LandmarkDiscoverySearchScreen(),
                            ),
                          );
                        },
                      ),
                      ActionChip(
                        avatar: const Icon(LucideIcons.wallet, size: 15, color: AppTheme.successColor),
                        label: const Text('المحفظة والضمان'),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(builder: (_) => const WalletHubScreen()),
                          );
                        },
                      ),
                      ActionChip(
                        avatar: const Icon(LucideIcons.qrCode, size: 15, color: AppTheme.primaryColor),
                        label: const Text('بوابة QR / OTP'),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(builder: (_) => const LiveQrHandoverScreen()),
                          );
                        },
                      ),
                      ActionChip(
                        avatar: const Icon(LucideIcons.shieldCheck, size: 15, color: AppTheme.successColor),
                        label: const Text('توثيق الهوية KYC'),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(builder: (_) => const KycWizardScreen()),
                          );
                        },
                      ),
                      ActionChip(
                        avatar: const Icon(LucideIcons.bell, size: 15, color: AppTheme.primaryColor),
                        label: const Text('الإشعارات'),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(builder: (_) => const NotificationsScreen()),
                          );
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  if (isAdmin && adminIdx >= 0) ...[
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: AppTheme.textPrimary,
                        foregroundColor: const Color(0xFFFCD34D),
                      ),
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        setState(() => _selectedIndex = adminIdx);
                      },
                      icon: const Icon(LucideIcons.shieldAlert, size: 17),
                      label: const Text('مركز القيادة والإدارة (Admin)'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  FilledButton.tonalIcon(
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const AddPropertyScreen(),
                        ),
                      );
                    },
                    icon: const Icon(LucideIcons.circlePlus, size: 17),
                    label: const Text('اعرض شقتك للإيجار'),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      setState(() => _selectedIndex = profileIdx);
                    },
                    icon: const Icon(LucideIcons.settings, size: 17),
                    label: const Text('الملف الشخصي وإعدادات الحساب'),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppTheme.errorColor,
                      side: const BorderSide(color: AppTheme.errorBorder),
                      backgroundColor: AppTheme.errorTint,
                    ),
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      context.read<AuthCubit>().logout();
                    },
                    icon: const Icon(LucideIcons.logOut, size: 17),
                    label: const Text('تسجيل الخروج / تبديل الحساب'),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<AuthCubit, AuthState>(
      builder: (context, state) {
        final user = state is AuthAuthenticated ? state.user : null;
        final role = RoleGuardWidget.normalizeRole(
          user?.role ?? CacheHelper.role,
        );

        final destinations = _buildDestinationsForRole(role);
        final safeIndex = _selectedIndex.clamp(0, destinations.length - 1);
        final profileIdx = destinations.length - 1;
        final adminIdx = destinations.indexWhere((d) => d.isAdminBadge);

        return LayoutBuilder(
          builder: (context, constraints) {
            final isWide = constraints.maxWidth >= 800;

            return AnnotatedRegion<SystemUiOverlayStyle>(
              value: SystemUiOverlayStyle.light,
              child: Scaffold(
              body: Column(
                children: [
                  _TopTrustIndicatorStrip(showFullText: constraints.maxWidth >= 700),
                  _RahalAppHeader(
                    width: constraints.maxWidth,
                    isWide: isWide,
                    destinations: destinations,
                    selectedIndex: safeIndex,
                    user: user,
                    onSelect: (idx) => setState(() => _selectedIndex = idx),
                    onProfilePillTap: () => _openQuickAccountSheet(
                      context,
                      user,
                      role,
                      profileIdx,
                      adminIdx,
                    ),
                  ),
                  Expanded(
                    child: IndexedStack(
                      index: safeIndex,
                      children: destinations.map((d) => d.screen).toList(),
                    ),
                  ),
                ],
              ),
              bottomNavigationBar: isWide
                  ? null
                  : Container(
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.96),
                        border: const Border(
                          top: BorderSide(color: AppTheme.slateBorder, width: 1),
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: AppTheme.textPrimary.withValues(alpha: 0.04),
                            blurRadius: 16,
                            offset: const Offset(0, -4),
                          ),
                        ],
                      ),
                      child: NavigationBar(
                        height: 66,
                        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
                        backgroundColor: Colors.transparent,
                        indicatorColor: AppTheme.primaryLight,
                        selectedIndex: safeIndex,
                        onDestinationSelected: (idx) =>
                            setState(() => _selectedIndex = idx),
                        destinations: destinations
                            .map(
                              (d) => NavigationDestination(
                                icon: Icon(d.icon, size: 20),
                                selectedIcon: Icon(
                                  d.selectedIcon,
                                  size: 20,
                                  color: AppTheme.primaryColor,
                                ),
                                label: d.label,
                              ),
                            )
                            .toList(),
                      ),
                    ),
              ),
            );
          },
        );
      },
    );
  }

  List<_NavItem> _buildDestinationsForRole(String role) {
    final normalizedRole = RoleGuardWidget.normalizeRole(role);
    return [
      const _NavItem(
        label: 'استكشاف الشقق',
        shortLabel: 'استكشف',
        icon: LucideIcons.search,
        selectedIcon: LucideIcons.search,
        screen: HomeScreen(showAppBar: false),
      ),
      const _NavItem(
        label: 'الحجوزات والإيجارات',
        shortLabel: 'الحجوزات',
        icon: LucideIcons.calendarCheck,
        selectedIcon: LucideIcons.building2,
        screen: BookingsAndRentalsHubScreen(showAppBar: false),
      ),
      const _NavItem(
        label: 'المحفظة',
        shortLabel: 'المحفظة',
        icon: LucideIcons.wallet,
        selectedIcon: LucideIcons.wallet,
        screen: WalletHubScreen(showAppBar: false),
      ),
      if (normalizedRole == 'SUPER_ADMIN')
        const _NavItem(
          label: 'لوحة الإدارة',
          shortLabel: 'الإدارة',
          icon: LucideIcons.shieldAlert,
          selectedIcon: LucideIcons.shieldAlert,
          screen: AdminDashboardScreen(showAppBar: false),
          isAdminBadge: true,
        ),
      const _NavItem(
        label: 'حسابي',
        shortLabel: 'حسابي',
        icon: LucideIcons.user,
        selectedIcon: LucideIcons.user,
        screen: ProfileScreen(showAppBar: false),
      ),
    ];
  }
}

class _RahalAppHeader extends StatelessWidget {
  final double width;
  final bool isWide;
  final List<_NavItem> destinations;
  final int selectedIndex;
  final UserModel? user;
  final ValueChanged<int> onSelect;
  final VoidCallback onProfilePillTap;

  const _RahalAppHeader({
    required this.width,
    required this.isWide,
    required this.destinations,
    required this.selectedIndex,
    required this.user,
    required this.onSelect,
    required this.onProfilePillTap,
  });

  @override
  Widget build(BuildContext context) {
    final notifState = context.watch<NotificationCubit>().state;
    final unreadCount = notifState is NotificationSuccess
        ? (notifState.unreadCount > notifState.pinnedPendingCount
            ? notifState.unreadCount
            : notifState.pinnedPendingCount)
        : notifState is NotificationEmpty
            ? notifState.pinnedPendingCount
            : 0;

    final nameParts = (user?.fullName ?? '')
        .trim()
        .split(RegExp(r'\s+'))
        .where((p) => p.isNotEmpty)
        .toList();
    final firstName = nameParts.isEmpty
        ? ''
        : (nameParts.length > 1 &&
                (nameParts.first.endsWith('.') || nameParts.first.length <= 2)
            ? '${nameParts[0]} ${nameParts[1]}'
            : nameParts.first);
    final displayFirstName = firstName.isNotEmpty ? firstName : 'حسابي';
    final balanceText =
        '${(user?.availableWalletBalance ?? 0).toStringAsFixed(0)} ج.م';

    final navPillBar = Container(
      padding: const EdgeInsets.all(5),
      decoration: BoxDecoration(
        color: AppTheme.iceBackground,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppTheme.borderColor),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: List.generate(destinations.length, (i) {
            final item = destinations[i];
            final active = i == selectedIndex;
            final bg = item.isAdminBadge
                ? AppTheme.textPrimary
                : active
                    ? AppTheme.primaryColor
                    : Colors.transparent;
            final fg = item.isAdminBadge
                ? const Color(0xFFFCD34D)
                : active
                    ? Colors.white
                    : AppTheme.textPrimary;

            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                curve: Curves.easeOutCubic,
                decoration: BoxDecoration(
                  color: bg,
                  borderRadius: BorderRadius.circular(13),
                  boxShadow: active && !item.isAdminBadge
                      ? [
                          BoxShadow(
                            color: AppTheme.primaryColor.withValues(alpha: 0.24),
                            blurRadius: 10,
                            offset: const Offset(0, 3),
                          ),
                        ]
                      : const [],
                ),
                child: Material(
                  color: Colors.transparent,
                  borderRadius: BorderRadius.circular(13),
                  child: InkWell(
                    onTap: () => onSelect(i),
                    borderRadius: BorderRadius.circular(13),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 13,
                        vertical: 8,
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(item.icon, size: 15, color: fg),
                          const SizedBox(width: 6),
                          Text(
                            item.label,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: fg,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            );
          }),
        ),
      ),
    );

    final endActions = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Stack(
          clipBehavior: Clip.none,
          children: [
            _NavSquareIconButton(
              icon: LucideIcons.bell,
              tooltip: 'الإشعارات اللحظية',
              compact: !isWide,
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const NotificationsScreen(),
                ),
              ),
            ),
            if (unreadCount > 0)
              PositionedDirectional(
                top: -3,
                end: -3,
                child: IgnorePointer(
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 5,
                      vertical: 1.5,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.errorColor,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: Colors.white, width: 1.5),
                    ),
                    child: Text(
                      '$unreadCount',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 9.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
        if (width >= 430) ...[
          SizedBox(width: isWide ? 8 : 6),
          _NavSquareIconButton(
            icon: LucideIcons.qrCode,
            tooltip: 'بوابة QR / OTP',
            compact: !isWide,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => const LiveQrHandoverScreen(),
              ),
            ),
          ),
        ],
        SizedBox(width: isWide ? 8 : 6),
        // Emerald Active Profile Pill matching RahalNavbar.tsx
        InkWell(
          onTap: onProfilePillTap,
          borderRadius: BorderRadius.circular(14),
          child: Container(
            padding: EdgeInsets.symmetric(
              horizontal: isWide ? 11 : 8,
              vertical: isWide ? 8 : 6,
            ),
            decoration: BoxDecoration(
              color: AppTheme.successTint,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppTheme.successBorder),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 7,
                  height: 7,
                  decoration: const BoxDecoration(
                    color: AppTheme.successColor,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 6),
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: isWide ? 96 : 64),
                  child: Text(
                    displayFirstName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      color: AppTheme.successColor,
                    ),
                  ),
                ),
                const SizedBox(width: 3),
                const Icon(
                  LucideIcons.chevronDown,
                  size: 13,
                  color: AppTheme.successColor,
                ),
              ],
            ),
          ),
        ),
        SizedBox(width: isWide ? 8 : 6),
        // Emerald Gradient Wallet Balance Pill matching RahalNavbar.tsx
        InkWell(
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => const WalletHubScreen(),
            ),
          ),
          borderRadius: BorderRadius.circular(14),
          child: Container(
            padding: EdgeInsets.symmetric(
              horizontal: isWide ? 12 : 9,
              vertical: isWide ? 8 : 6,
            ),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [
                  Color(0xFF059669),
                  Color(0xFF047857),
                  Color(0xFF065F46),
                ],
                begin: Alignment.centerRight,
                end: Alignment.centerLeft,
              ),
              borderRadius: BorderRadius.circular(14),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF047857).withValues(alpha: 0.25),
                  blurRadius: 10,
                  offset: const Offset(0, 3),
                ),
              ],
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  LucideIcons.wallet,
                  size: 14,
                  color: Color(0xFFA7F3D0),
                ),
                const SizedBox(width: 5),
                if (width >= 980) ...[
                  const Text(
                    'المحفظة:',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFFD1FAE5),
                    ),
                  ),
                  const SizedBox(width: 4),
                ],
                Text(
                  balanceText,
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
                if (width >= 640) ...[
                  const SizedBox(width: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.2),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Text(
                      '+ شحن',
                      style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );

    return ClipRect(
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
        child: Container(
          width: double.infinity,
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.86),
            border: const Border(
              bottom: BorderSide(color: AppTheme.slateBorder, width: 0.9),
            ),
            boxShadow: [
              BoxShadow(
                color: AppTheme.textPrimary.withValues(alpha: 0.035),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          padding: EdgeInsets.symmetric(
            horizontal: isWide ? 20 : 12,
            vertical: isWide ? 9 : 7,
          ),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1440),
              child: Row(
                children: [
                  InkWell(
                    onTap: () => onSelect(0),
                    borderRadius: BorderRadius.circular(14),
                    child: RahalBrandLogo(
                      compact: width < 360,
                      showBadge: width >= 440,
                      showSubtitle: width >= 1180,
                    ),
                  ),
                  if (isWide) ...[
                    const SizedBox(width: 12),
                    Expanded(child: Center(child: navPillBar)),
                    const SizedBox(width: 12),
                    endActions,
                  ] else ...[
                    const SizedBox(width: 8),
                    Expanded(
                      child: Align(
                        alignment: AlignmentDirectional.centerEnd,
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: AlignmentDirectional.centerEnd,
                          child: endActions,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _NavSquareIconButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final bool compact;
  final VoidCallback onTap;

  const _NavSquareIconButton({
    required this.icon,
    required this.tooltip,
    this.compact = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final dim = compact ? 34.0 : 38.0;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(compact ? 11 : 14),
        child: Container(
          width: dim,
          height: dim,
          decoration: BoxDecoration(
            color: AppTheme.iceBackground,
            borderRadius: BorderRadius.circular(compact ? 11 : 14),
            border: Border.all(color: AppTheme.borderSkyStrong),
          ),
          child: Icon(
            icon,
            size: compact ? 15.5 : 17,
            color: AppTheme.primaryColor,
          ),
        ),
      ),
    );
  }
}

class _TopTrustIndicatorStrip extends StatelessWidget {
  final bool showFullText;

  const _TopTrustIndicatorStrip({required this.showFullText});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      color: AppTheme.textPrimary,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      child: SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1440),
            child: Row(
              children: [
                Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: const Color(0xFF34D399),
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: const Color(0xFF34D399).withValues(alpha: 0.6),
                        blurRadius: 6,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    showFullText
                        ? 'رحال • منصة حجز الشقق المفروشة الموثقة  |  نطاق أمان ٥٠٠ متر لحماية الخصوصية • يظهر العنوان الدقيق ورقم المالك فور قبول الحجز'
                        : 'رحال • منصة حجز الشقق المفروشة الموثقة',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _NavItem {
  final String label;
  final String shortLabel;
  final IconData icon;
  final IconData selectedIcon;
  final Widget screen;
  final bool isAdminBadge;

  const _NavItem({
    required this.label,
    required this.shortLabel,
    required this.icon,
    required this.selectedIcon,
    required this.screen,
    this.isAdminBadge = false,
  });
}
