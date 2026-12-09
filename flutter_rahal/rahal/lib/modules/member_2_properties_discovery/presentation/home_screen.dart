import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../../core/widgets/safe_zone_map_widget.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_1_auth_kyc_notifications/presentation/kyc_wizard_screen.dart';
import '../../member_1_auth_kyc_notifications/presentation/login_screen.dart';
import '../../member_1_auth_kyc_notifications/presentation/profile_screen.dart';
import '../../member_1_auth_kyc_notifications/presentation/public_user_profile_screen.dart';
import '../../member_3_bookings_engine/presentation/booking_request_screen.dart';
import '../../member_4_host_contracts_handover/presentation/live_qr_handover_screen.dart';
import '../../member_4_host_contracts_handover/presentation/add_property_screen.dart';
import '../../member_1_auth_kyc_notifications/presentation/notifications_screen.dart';
import '../../member_5_wallet_disputes_verify/presentation/wallet_hub_screen.dart';
import '../data/properties_discovery_data.dart';
import '../logic/properties_discovery_cubit.dart';
import 'landmark_discovery_search_screen.dart';
import 'property_details_screen.dart';
import 'property_widgets.dart';

// --- Merged from home_screen.dart ---
// شاشة في ميزة الشقق والوحدات السكنية (HomeScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



enum _HomeDiscoveryMode { split, grid, map }

/// شاشة استكشاف السكن المطابقة حرفياً لواجهة `frontend/src/app/page.tsx` و `search/page.tsx`.
/// Full verbatim clone of React landing + search discovery experience with API-driven metadata & landing content.
class HomeScreen extends StatefulWidget {
  final bool showAppBar;

  const HomeScreen({super.key, this.showAppBar = true});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _searchController = TextEditingController();
  final _scrollController = ScrollController();
  Timer? _searchDebounce;
  _HomeDiscoveryMode _viewMode = _HomeDiscoveryMode.grid;
  bool _showAdvancedFilters = false;

  void _scrollToResults() {
    if (!_scrollController.hasClients) return;
    _scrollController.animateTo(
      0,
      duration: const Duration(milliseconds: 320),
      curve: Curves.easeOutCubic,
    );
  }

  @override
  void initState() {
    super.initState();
    final propCubit = context.read<PropertyCubit>();
    if (propCubit.state is PropertyInitial) {
      propCubit.loadProperties();
    }
    final metaCubit = context.read<MetaCubit>();
    if (metaCubit.state is MetaInitial) {
      metaCubit.loadMetaOptions();
    }
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cubit = context.watch<PropertyCubit>();
    final authState = context.watch<AuthCubit>().state;
    final metaState = context.watch<MetaCubit>().state;
    final viewerId = authState is AuthAuthenticated ? authState.user.id : '';
    final isWideScreen = MediaQuery.sizeOf(context).width >= 800;

    return Scaffold(
      appBar: (!widget.showAppBar || isWideScreen)
          ? null
          : AppBar(
              title: const RahalBrandLogo(compact: false),
              actions: [
                IconButton(
                  tooltip: 'إعادة ضبط الفلاتر',
                  onPressed: () {
                    _searchController.clear();
                    cubit.resetFilters();
                  },
                  icon: const Icon(
                    LucideIcons.refreshCw,
                    size: 19,
                    color: AppTheme.primaryColor,
                  ),
                ),
                const SizedBox(width: 6),
              ],
            ),
      body: RefreshIndicator(
        color: AppTheme.primaryColor,
        onRefresh: () async {
          final metaCubit = context.read<MetaCubit>();
          if (metaCubit.state is! MetaSuccess) {
            await metaCubit.loadMetaOptions();
          }
          await cubit.refresh();
        },
        child: CustomScrollView(
          controller: _scrollController,
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverToBoxAdapter(
              child: Container(
                decoration: const BoxDecoration(
                  gradient: AppTheme.heroGradient,
                  border: Border(
                    bottom: BorderSide(color: AppTheme.borderColor),
                  ),
                ),
                padding: EdgeInsets.fromLTRB(14, isWideScreen ? 18 : 12, 14, 16),
                child: ResponsiveConstrainedBox(
                  maxWidth: 1200,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _buildHeroIntro(context, authState),
                      const SizedBox(height: 12),
                      _buildFiltersSection(context, cubit),
                    ],
                  ),
                ),
              ),
            ),
            BlocBuilder<PropertyCubit, PropertyState>(
              builder: (context, state) {
                if (state is PropertyInitial || state is PropertyLoading) {
                  return SliverToBoxAdapter(
                    child: ResponsiveConstrainedBox(
                      maxWidth: 1200,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 20, 16, 28),
                        child: LayoutBuilder(
                          builder: (context, constraints) {
                            final w = constraints.maxWidth;
                            final cols = w >= 980 ? 3 : (w >= 620 ? 2 : 1);
                            const gap = 16.0;
                            final itemW =
                                cols == 1 ? w : (w - gap * (cols - 1)) / cols;
                            return Wrap(
                              spacing: gap,
                              runSpacing: gap,
                              children: List.generate(
                                cols == 1 ? 2 : cols,
                                (_) => SizedBox(
                                  width: itemW,
                                  child: const PropertyCardSkeleton(),
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                  );
                }

                if (state is PropertyError) {
                  return SliverFillRemaining(
                    hasScrollBody: false,
                    child: ErrorStateWidget(
                      message: state.message,
                      onRetry: () => cubit.refresh(),
                    ),
                  );
                }

                if (state is PropertyEmpty) {
                  return SliverFillRemaining(
                    hasScrollBody: false,
                    child: EmptyStateWidget(
                      icon: LucideIcons.search,
                      title: 'لا توجد وحدات مطابقة لبحثك',
                      subtitle:
                          'جرّب تغيير المحافظة أو إزالة بعض الفلاتر لعرض جميع الوحدات المتاحة.',
                      actionLabel: 'عرض كل الوحدات',
                      onAction: () {
                        _searchController.clear();
                        cubit.resetFilters();
                      },
                    ),
                  );
                }

                final properties = (state as PropertySuccess).properties;
                final landingContent = metaState is MetaSuccess
                    ? metaState.landingContent
                    : null;

                return SliverToBoxAdapter(
                  child: ResponsiveConstrainedBox(
                    maxWidth: 1200,
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          LayoutBuilder(
                            builder: (context, constraints) {
                              final canSplit = constraints.maxWidth >= 960;
                              final effectiveMode = !canSplit &&
                                      _viewMode == _HomeDiscoveryMode.split
                                  ? _HomeDiscoveryMode.map
                                  : _viewMode;

                              return Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    alignment: WrapAlignment.spaceBetween,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    children: [
                                      Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'الوحدات المتاحة والموثقة (${properties.length})',
                                            style: const TextStyle(
                                              fontSize: 17,
                                              fontWeight: FontWeight.w800,
                                              color: AppTheme.textPrimary,
                                            ),
                                          ),
                                          const Text(
                                            'جميع الشقق تخضع لنطاق حماية ٥٠٠م قبل تأكيد الدفع',
                                            style: TextStyle(
                                              fontSize: 11.5,
                                              color: AppTheme.textSecondary,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ],
                                      ),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        crossAxisAlignment:
                                            WrapCrossAlignment.center,
                                        children: [
                                          Container(
                                            padding: const EdgeInsets.all(3),
                                            decoration: BoxDecoration(
                                              color: AppTheme.iceBackground,
                                              borderRadius: BorderRadius.circular(14),
                                              border: Border.all(
                                                color: AppTheme.borderSkyStrong,
                                              ),
                                            ),
                                            child: FittedBox(
                                              fit: BoxFit.scaleDown,
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  if (canSplit)
                                                    _HomeViewToggleButton(
                                                      icon: LucideIcons.columns2,
                                                      label: 'مزدوج',
                                                      selected: effectiveMode ==
                                                          _HomeDiscoveryMode.split,
                                                      onTap: () => setState(
                                                        () => _viewMode =
                                                            _HomeDiscoveryMode.split,
                                                      ),
                                                    ),
                                                  _HomeViewToggleButton(
                                                    icon: LucideIcons.layoutGrid,
                                                    label: 'البطاقات',
                                                    selected: effectiveMode ==
                                                        _HomeDiscoveryMode.grid,
                                                    onTap: () => setState(
                                                      () => _viewMode =
                                                          _HomeDiscoveryMode.grid,
                                                    ),
                                                  ),
                                                  _HomeViewToggleButton(
                                                    icon: LucideIcons.mapPin,
                                                    label: 'خريطة ٥٠٠م',
                                                    selected: effectiveMode ==
                                                        _HomeDiscoveryMode.map,
                                                    onTap: () => setState(
                                                      () => _viewMode =
                                                          _HomeDiscoveryMode.map,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                          ),
                                          OutlinedButton.icon(
                                            style: OutlinedButton.styleFrom(
                                              minimumSize: const Size(0, 38),
                                              padding: const EdgeInsets.symmetric(
                                                horizontal: 12,
                                                vertical: 8,
                                              ),
                                            ),
                                            onPressed: () {
                                              final propertyCubit = context
                                                  .read<PropertyCubit>();
                                              Navigator.of(context).push(
                                                MaterialPageRoute<void>(
                                                  builder: (_) =>
                                                      LandmarkDiscoverySearchScreen(
                                                    initialGovernorate:
                                                        propertyCubit
                                                            .selectedGovernorate,
                                                    initialLandmarkId:
                                                        propertyCubit
                                                            .selectedLandmarkId,
                                                    initialSearchQuery:
                                                        propertyCubit
                                                            .searchQuery,
                                                    initialCsrOnly:
                                                        propertyCubit.csrOnly,
                                                  ),
                                                ),
                                              );
                                            },
                                            icon: const Icon(
                                              LucideIcons.compass,
                                              size: 15,
                                            ),
                                            label: const Text(
                                              'بحث المعالم ٥٠٠م',
                                              style: TextStyle(fontSize: 12),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 16),
                                  if (effectiveMode == _HomeDiscoveryMode.split)
                                    Row(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Expanded(
                                          flex: 7,
                                          child: _buildCardsWrap(
                                            context,
                                            properties,
                                            viewerId,
                                          ),
                                        ),
                                        const SizedBox(width: 18),
                                        Expanded(
                                          flex: 5,
                                          child: _buildSafeZoneMap(
                                            context,
                                            properties,
                                            height: 460,
                                          ),
                                        ),
                                      ],
                                    )
                                  else ...[
                                    if (effectiveMode == _HomeDiscoveryMode.map)
                                      ...[
                                        _buildSafeZoneMap(
                                          context,
                                          properties,
                                          height: 320,
                                        ),
                                        const SizedBox(height: 18),
                                      ],
                                    _buildCardsWrap(
                                      context,
                                      properties,
                                      viewerId,
                                    ),
                                  ],
                                ],
                              );
                            },
                          ),
                          const SizedBox(height: 28),
                          _buildDualPathSection(context, authState),
                          if (landingContent != null &&
                              landingContent.liveStatsStrip.isNotEmpty) ...[
                            const SizedBox(height: 26),
                            _buildStatsStrip(landingContent.liveStatsStrip),
                          ],
                          if (landingContent != null &&
                              landingContent.csrPrograms.isNotEmpty) ...[
                            const SizedBox(height: 26),
                            _buildCsrSection(
                              context,
                              cubit,
                              landingContent.csrPrograms,
                            ),
                          ],
                          if (landingContent != null &&
                              landingContent.faqs.isNotEmpty) ...[
                            const SizedBox(height: 26),
                            _buildFaqSection(landingContent.faqs),
                          ],
                          RahalGlobalFooter(
                            onWalletTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const WalletHubScreen(),
                              ),
                            ),
                            onQrTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const LiveQrHandoverScreen(),
                              ),
                            ),
                            onKycTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const KycWizardScreen(),
                              ),
                            ),
                            onNotificationsTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const NotificationsScreen(),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSafeZoneMap(
    BuildContext context,
    List<PropertyModel> properties, {
    required double height,
  }) {
    return SafeZoneMapWidget(
      centerLat: properties.first.approxLatitude,
      centerLng: properties.first.approxLongitude,
      zoneTitle: 'نطاق البحث التفاعلي (${properties.length} وحدة موثقة)',
      height: height,
      pins: properties
          .map(
            (p) => SafeZoneMapPin(
              id: p.id,
              label: p.safeZoneName,
              subtitle: p.title,
              latitude: p.approxLatitude,
              longitude: p.approxLongitude,
              priceEgp: p.nightlyPrice,
            ),
          )
          .toList(),
      onPinTap: (pin) {
        final matched = properties.firstWhere(
          (p) => p.id == pin.id,
          orElse: () => properties.first,
        );
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => PropertyDetailsScreen(property: matched),
          ),
        );
      },
    );
  }

  Widget _buildCardsWrap(
    BuildContext context,
    List<PropertyModel> properties,
    String viewerId,
  ) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth;
        final cols = w >= 980 ? 3 : (w >= 600 ? 2 : 1);
        const gap = 16.0;
        final itemW = cols == 1 ? w : (w - gap * (cols - 1)) / cols;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: properties
              .map(
                (property) => SizedBox(
                  width: itemW,
                  child: _buildCard(context, property, viewerId),
                ),
              )
              .toList(),
        );
      },
    );
  }

  Widget _buildHeroIntro(BuildContext context, AuthState authState) {
    final user = authState is AuthAuthenticated ? authState.user : null;
    final isWide = MediaQuery.sizeOf(context).width >= 600;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (user != null) ...[
          RahalLuxuryCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
            backgroundColor: Colors.white.withValues(alpha: 0.96),
            borderColor: AppTheme.borderSkyStrong,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => user.isKycVerified
                    ? const ProfileScreen()
                    : const KycWizardScreen(),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    CircleAvatar(
                      radius: 19,
                      backgroundColor: AppTheme.primaryLight,
                      child: Text(
                        user.avatarInitials,
                        style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.primaryDark,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'أهلاً ${user.fullName}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            user.isKycVerified
                                ? 'حساب موثوق • ${user.roleLabelAr}'
                                : 'حساب غير موثوق • ${user.roleLabelAr}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: user.isKycVerified
                                  ? AppTheme.primaryColor
                                  : AppTheme.warningColor,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(
                        LucideIcons.plusCircle,
                        size: 14,
                        color: AppTheme.primaryColor,
                      ),
                      label: const Text(
                        'إضافة شقة',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const AddPropertyScreen(),
                        ),
                      ),
                    ),
                  ],
                ),
                if (!user.isKycVerified) ...[
                  const SizedBox(height: 8),
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: ActionChip(
                      avatar: const Icon(
                        LucideIcons.shieldCheck,
                        size: 14,
                        color: AppTheme.warningColor,
                      ),
                      label: const Text(
                        'استكمال توثيق الهوية (KYC)',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const KycWizardScreen(),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            RahalTrustBadge(
              variant: RahalBadgeVariant.verified,
              label: 'سكن موثق بالرقم القومي',
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const KycWizardScreen(),
                ),
              ),
            ),
            RahalTrustBadge(
              variant: RahalBadgeVariant.safeZone,
              label: 'حماية نطاق ٥٠٠م',
              onTap: () {
                setState(() => _viewMode = _HomeDiscoveryMode.map);
                _scrollToResults();
              },
            ),
            RahalTrustBadge(
              variant: RahalBadgeVariant.trustScore,
              label: 'ضمان Escrow ١٠٠٪',
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => const WalletHubScreen(),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Text(
          'مع رحال.. احجز شقتك أو اعرض عقارك',
          style: TextStyle(
            fontSize: isWide ? 24 : 20,
            fontWeight: FontWeight.w800,
            color: AppTheme.textPrimary,
            height: 1.25,
          ),
        ),
        ShaderMask(
          blendMode: BlendMode.srcIn,
          shaderCallback: (bounds) =>
              AppTheme.brandAccentGradient.createShader(bounds),
          child: Text(
            'في أمان تام وبعقد إلكتروني موثق',
            style: TextStyle(
              fontSize: isWide ? 23 : 19,
              fontWeight: FontWeight.w800,
              color: Colors.white,
              height: 1.3,
            ),
          ),
        ),
        const SizedBox(height: 5),
        const Text(
          'وحدات مفروشة وموثقة بالقرب من الجامعات والمستشفيات مع حماية مالية للعقد واستلام فوري عبر QR.',
          style: TextStyle(
            fontSize: 12,
            color: AppTheme.textSecondary,
            fontWeight: FontWeight.w600,
            height: 1.45,
          ),
        ),
      ],
    );
  }

  Widget _buildCard(
    BuildContext context,
    PropertyModel property,
    String viewerId,
  ) {
    return PropertyCard(
      property: property,
      isOwnedByViewer: viewerId.isNotEmpty && property.hostId == viewerId,
      onTap: () {
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => PropertyDetailsScreen(property: property),
          ),
        );
      },
      onInstantBook: () {
        Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => BookingRequestScreen(property: property),
          ),
        );
      },
      onHostTap: property.hostId.isNotEmpty
          ? () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) =>
                      PublicUserProfileScreen(userId: property.hostId),
                ),
              );
            }
          : null,
    );
  }

  Widget _buildDualPathSection(BuildContext context, AuthState authState) {
    final isAuthenticated = authState is AuthAuthenticated;
    final guestCard = RahalLuxuryCard(
      backgroundColor: Colors.white,
      borderColor: AppTheme.borderSkyStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const RahalTrustBadge(
            variant: RahalBadgeVariant.safeZone,
            icon: LucideIcons.user,
            label: 'مسار المستأجر / الطالب',
          ),
          const SizedBox(height: 10),
          const Text(
            'استئجار آمن بعقد إلكتروني وحفظ حقك المالي',
            style: TextStyle(
              fontSize: 15.5,
              fontWeight: FontWeight.w800,
              color: AppTheme.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'أموال الإيجار والتأمين محفوظة في حساب الضمان ولا تُفرج إلا بعد استلامك السكن ومطابقته.',
            style: TextStyle(
              fontSize: 12,
              color: AppTheme.textSecondary,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              RahalGradientButton(
                label: 'عرض كل الوحدات',
                icon: LucideIcons.search,
                onPressed: () {
                  _searchController.clear();
                  context.read<PropertyCubit>().resetFilters();
                },
              ),
              if (!isAuthenticated)
                OutlinedButton.icon(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const LoginScreen(),
                    ),
                  ),
                  icon: const Icon(LucideIcons.keyRound, size: 15),
                  label: const Text('دخول المستأجر'),
                ),
            ],
          ),
        ],
      ),
    );

    final hostCard = RahalLuxuryCard(
      backgroundColor: AppTheme.successTint,
      borderColor: AppTheme.successBorder,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const RahalTrustBadge(
            variant: RahalBadgeVariant.verified,
            icon: LucideIcons.building2,
            label: 'مسار المضيف / المالك',
          ),
          const SizedBox(height: 10),
          const Text(
            'اعرض شقتك لطلاب موثقين بعوائد مضمونة',
            style: TextStyle(
              fontSize: 15.5,
              fontWeight: FontWeight.w800,
              color: AppTheme.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'حماية خصوصية عنوان العقار حتى الدفع + إيداع مباشر في محفظتك وتحويلات فورية عبر إنستاباي.',
            style: TextStyle(
              fontSize: 12,
              color: AppTheme.textSecondary,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.successColor,
                  foregroundColor: Colors.white,
                ),
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => isAuthenticated
                        ? const AddPropertyScreen()
                        : const LoginScreen(),
                  ),
                ),
                icon: const Icon(LucideIcons.plusCircle, size: 16),
                label: const Text('أضف وحدتك السكنية'),
              ),
            ],
          ),
        ],
      ),
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth >= 760) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: guestCard),
              const SizedBox(width: 16),
              Expanded(child: hostCard),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            guestCard,
            const SizedBox(height: 14),
            hostCard,
          ],
        );
      },
    );
  }

  Widget _buildStatsStrip(List<LandingStatItem> stats) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'أرقام ومؤشرات الأمان في رحال',
          style: TextStyle(
            fontSize: 16.5,
            fontWeight: FontWeight.w800,
            color: AppTheme.textPrimary,
          ),
        ),
        const SizedBox(height: 10),
        LayoutBuilder(
          builder: (context, constraints) {
            final w = constraints.maxWidth;
            final cols = w >= 880 ? 4 : (w >= 460 ? 2 : 1);
            const gap = 12.0;
            final itemW = cols == 1 ? w : (w - gap * (cols - 1)) / cols;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: stats.map((item) {
                final isEmerald = item.color.toLowerCase().contains('emerald');
                final accent = isEmerald
                    ? AppTheme.successColor
                    : AppTheme.primaryColor;
                return SizedBox(
                  width: itemW,
                  child: RahalLuxuryCard(
                    padding: const EdgeInsets.all(14),
                    backgroundColor: isEmerald
                        ? AppTheme.successTint
                        : AppTheme.iceBackground,
                    borderColor: isEmerald
                        ? AppTheme.successBorder
                        : AppTheme.borderSkyStrong,
                    onTap: () {
                      final lbl = item.label;
                      if (lbl.contains('هوية') || lbl.contains('توثيق')) {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => const KycWizardScreen(),
                          ),
                        );
                      } else if (lbl.contains('ضمان') || lbl.contains('مالي')) {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => const WalletHubScreen(),
                          ),
                        );
                      } else {
                        _searchController.clear();
                        context.read<PropertyCubit>().resetFilters();
                        _scrollToResults();
                      }
                    },
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Text(
                                item.value,
                                style: TextStyle(
                                  fontSize: 21,
                                  fontWeight: FontWeight.w800,
                                  color: accent,
                                ),
                              ),
                            ),
                            Icon(
                              LucideIcons.arrowUpLeft,
                              size: 14,
                              color: accent.withValues(alpha: 0.7),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          item.label,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              }).toList(),
            );
          },
        ),
      ],
    );
  }

  Widget _buildCsrSection(
    BuildContext context,
    PropertyCubit cubit,
    List<LandingCsrProgram> programs,
  ) {
    return RahalLuxuryCard(
      backgroundColor: Colors.white,
      borderColor: AppTheme.borderSkyStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    LucideIcons.heartHandshake,
                    size: 20,
                    color: AppTheme.successColor,
                  ),
                  SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      'برامج التكافل والدعم الطلابي (CSR)',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ),
                ],
              ),
              TextButton(
                onPressed: () => cubit.loadProperties(csrOnly: true),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(LucideIcons.sparkles, size: 15),
                    SizedBox(width: 6),
                    Flexible(child: Text('تصفية الوحدات المدعومة')),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          LayoutBuilder(
            builder: (context, constraints) {
              final w = constraints.maxWidth;
              final cols = w >= 720 ? 2 : 1;
              const gap = 12.0;
              final itemW = cols == 1 ? w : (w - gap) / 2;
              return Wrap(
                spacing: gap,
                runSpacing: gap,
                children: programs.map((prog) {
                  return SizedBox(
                    width: itemW,
                    child: Material(
                      color: AppTheme.iceBackground,
                      borderRadius: BorderRadius.circular(16),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(16),
                        onTap: () {
                          final metaGovs =
                              context.read<MetaCubit>().state.maybeOptions?.governorates ??
                                  const [];
                          String? resolvedGov;
                          if (prog.governorateAr.isNotEmpty) {
                            resolvedGov = prog.governorateAr;
                            for (final g in metaGovs) {
                              if (g.nameAr == prog.governorateAr ||
                                  g.nameEn.toLowerCase() ==
                                      prog.governorateAr.toLowerCase()) {
                                resolvedGov = g.nameEn;
                                break;
                              }
                            }
                          }
                          cubit.loadProperties(
                            csrOnly: true,
                            governorate: resolvedGov,
                            clearGovernorate: resolvedGov == null,
                          );
                          _scrollToResults();
                          ScaffoldMessenger.of(context)
                            ..hideCurrentSnackBar()
                            ..showSnackBar(
                              SnackBar(
                                content: Text('تم تفعيل فلتر: ${prog.nameAr}'),
                                backgroundColor: AppTheme.successColor,
                              ),
                            );
                        },
                        child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: AppTheme.borderColor),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 9,
                                      vertical: 3,
                                    ),
                                    decoration: BoxDecoration(
                                      color: AppTheme.successTint,
                                      borderRadius: BorderRadius.circular(999),
                                      border: Border.all(
                                        color: AppTheme.successBorder,
                                      ),
                                    ),
                                    child: Text(
                                      'دعم ${prog.discountPercentage}%',
                                      style: const TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w800,
                                        color: AppTheme.successColor,
                                      ),
                                    ),
                                  ),
                                  if (prog.governorateAr.isNotEmpty)
                                    Text(
                                      prog.governorateAr,
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                        color: AppTheme.primaryDark,
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              Text(
                                prog.nameAr,
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.textPrimary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                prog.descriptionAr,
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: AppTheme.textSecondary,
                                  height: 1.45,
                                ),
                              ),
                              const SizedBox(height: 8),
                              const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Flexible(
                                    child: Text(
                                      'عرض الوحدات المشمولة',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        color: AppTheme.primaryColor,
                                      ),
                                    ),
                                  ),
                                  SizedBox(width: 4),
                                  Icon(
                                    LucideIcons.arrowLeft,
                                    size: 12,
                                    color: AppTheme.primaryColor,
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  );
                }).toList(),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildFaqSection(List<LandingFaqItem> faqs) {
    return RahalLuxuryCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(
                LucideIcons.shieldCheck,
                size: 19,
                color: AppTheme.primaryColor,
              ),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'الأسئلة الشائعة وضمانات رحال',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textPrimary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ...faqs.map(
            (faq) => Theme(
              data: ThemeData(dividerColor: Colors.transparent),
              child: ExpansionTile(
                tilePadding: EdgeInsets.zero,
                childrenPadding: const EdgeInsets.only(bottom: 10),
                title: Text(
                  faq.questionAr,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textPrimary,
                  ),
                ),
                children: [
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      faq.answerAr,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                        height: 1.55,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFiltersSection(BuildContext context, PropertyCubit cubit) {
    final currentGov = cubit.selectedGovernorate;
    final currentGender = cubit.selectedAllowedGender;

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      backgroundColor: Colors.white.withValues(alpha: 0.96),
      borderColor: AppTheme.borderSkyStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchController,
                  textInputAction: TextInputAction.search,
                  decoration: InputDecoration(
                    hintText: 'ابحث باسم الجامعة، المستشفى، أو الحي...',
                    prefixIcon: const Icon(
                      LucideIcons.search,
                      size: 18,
                      color: AppTheme.primaryColor,
                    ),
                    suffixIcon: _searchController.text.isNotEmpty
                        ? IconButton(
                            onPressed: () {
                              _searchDebounce?.cancel();
                              _searchController.clear();
                              cubit.loadProperties(searchQuery: '');
                              setState(() {});
                            },
                            icon: const Icon(LucideIcons.x, size: 17),
                          )
                        : null,
                  ),
                  onChanged: (value) {
                    setState(() {});
                    _searchDebounce?.cancel();
                    _searchDebounce = Timer(
                      const Duration(milliseconds: 300),
                      () {
                        if (mounted) {
                          cubit.loadProperties(searchQuery: value);
                        }
                      },
                    );
                  },
                  onSubmitted: (value) {
                    _searchDebounce?.cancel();
                    cubit.loadProperties(searchQuery: value);
                  },
                ),
              ),
              const SizedBox(width: 8),
              RahalGradientButton(
                compact: true,
                label: 'بحث',
                icon: LucideIcons.search,
                onPressed: () {
                  _searchDebounce?.cancel();
                  cubit.loadProperties(searchQuery: _searchController.text);
                },
              ),
              const SizedBox(width: 6),
              Tooltip(
                message: 'خيارات التصفية المتقدمة',
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () => setState(
                    () => _showAdvancedFilters = !_showAdvancedFilters,
                  ),
                  child: Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(
                      color: _showAdvancedFilters
                          ? AppTheme.primaryColor
                          : AppTheme.iceBackground,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: _showAdvancedFilters
                            ? AppTheme.primaryColor
                            : AppTheme.borderSkyStrong,
                      ),
                    ),
                    child: Icon(
                      LucideIcons.slidersHorizontal,
                      size: 18,
                      color: _showAdvancedFilters
                          ? Colors.white
                          : AppTheme.primaryColor,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: <(String, String)>[
                ('relevance', 'الأكثر صلة'),
                ('price_asc', 'الأقل سعراً'),
                ('price_desc', 'الأعلى سعراً'),
                ('rating', 'الأعلى تقييماً'),
                ('newest', 'الأحدث'),
              ].map((item) {
                final active = (cubit.sortBy ?? 'relevance') == item.$1;
                return Padding(
                  padding: const EdgeInsets.only(left: 6),
                  child: ChoiceChip(
                    label: Text(
                      item.$2,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: active ? Colors.white : AppTheme.textPrimary,
                      ),
                    ),
                    selected: active,
                    selectedColor: AppTheme.primaryColor,
                    backgroundColor: AppTheme.iceBackground,
                    showCheckmark: false,
                    onSelected: (_) => cubit.loadProperties(sortBy: item.$1),
                  ),
                );
              }).toList(),
            ),
          ),
          if (_searchController.text.trim().isNotEmpty)
            BlocBuilder<MetaCubit, MetaState>(
              builder: (context, metaState) {
                if (metaState is! MetaSuccess) return const SizedBox.shrink();
                final q = _searchController.text.trim();
                final govHits = metaState.options.governorates
                    .where((g) => ArabicSearchHelper.matches(
                        [g.nameAr, g.nameEn, g.centersAr], q))
                    .take(4)
                    .toList();
                final lmHits = metaState.options.landmarks
                    .where((l) => ArabicSearchHelper.matches(
                        [l.nameAr, l.shortNameAr, l.governorateAr], q))
                    .take(4)
                    .toList();
                if (govHits.isEmpty && lmHits.isEmpty) {
                  return const SizedBox.shrink();
                }
                return Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      ...govHits.map(
                        (g) => ActionChip(
                          avatar: const Icon(LucideIcons.mapPin, size: 13),
                          label: Text(
                            'محافظة ${g.nameAr}',
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          onPressed: () {
                            _searchDebounce?.cancel();
                            _searchController.clear();
                            cubit.loadProperties(
                              searchQuery: '',
                              governorate: g.nameEn,
                              clearLandmark: true,
                            );
                            setState(() {});
                          },
                        ),
                      ),
                      ...lmHits.map(
                        (l) => ActionChip(
                          avatar: const Icon(LucideIcons.compass, size: 13),
                          label: Text(
                            l.shortNameAr,
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          onPressed: () {
                            _searchDebounce?.cancel();
                            _searchController.clear();
                            cubit.applyLandmarkFilter(l);
                            setState(() {});
                          },
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          if (_showAdvancedFilters) ...[
            const SizedBox(height: 12),
            BlocBuilder<MetaCubit, MetaState>(
              builder: (context, metaState) {
                if (metaState is MetaInitial || metaState is MetaLoading) {
                  return const Padding(
                    padding: EdgeInsets.symmetric(vertical: 8),
                    child: Row(
                      children: [
                        SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                        SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            'جاري جلب المحافظات والمعالم والفلاتر من الخادم...',
                            style: TextStyle(
                              fontSize: 12.5,
                              color: AppTheme.textSecondary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                }

                if (metaState is MetaError) {
                  return Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppTheme.errorTint,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppTheme.errorBorder),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            metaState.message,
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppTheme.errorColor,
                            ),
                          ),
                        ),
                        TextButton.icon(
                          onPressed: () =>
                              context.read<MetaCubit>().loadMetaOptions(),
                          icon: const Icon(LucideIcons.refreshCw, size: 15),
                          label: const Text('إعادة المحاولة'),
                        ),
                      ],
                    ),
                  );
                }

                if (metaState is MetaEmpty) {
                  return const Text(
                    'لا توجد خيارات تصفية متاحة من الخادم.',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: AppTheme.textSecondary,
                    ),
                  );
                }

                final meta = (metaState as MetaSuccess).options;
                return _buildDynamicMetaFilters(
                  cubit: cubit,
                  meta: meta,
                  currentGov: currentGov,
                  currentGender: currentGender,
                );
              },
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildDynamicMetaFilters({
    required PropertyCubit cubit,
    required MetaOptionsModel meta,
    required String? currentGov,
    required String? currentGender,
  }) {
    final validGov = meta.governorates.any((g) => g.nameEn == currentGov)
        ? currentGov
        : null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (meta.governorates.isNotEmpty) ...[
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              ChoiceChip(
                label: Text(
                  'كل المحافظات',
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w700,
                    color: validGov == null ? Colors.white : AppTheme.textPrimary,
                  ),
                ),
                selected: validGov == null,
                checkmarkColor: Colors.white,
                onSelected: (_) => cubit.loadProperties(
                  clearGovernorate: true,
                  clearLandmark: true,
                ),
              ),
              ...meta.governorates.take(4).map((gov) {
                final selected = validGov == gov.nameEn;
                return ChoiceChip(
                  label: Text(
                    gov.activeListingsCount > 0
                        ? '${gov.nameAr} (${gov.activeListingsCount})'
                        : gov.nameAr,
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                      color: selected ? Colors.white : AppTheme.textPrimary,
                    ),
                  ),
                  selected: selected,
                  checkmarkColor: Colors.white,
                  onSelected: (_) => cubit.loadProperties(
                    governorate: gov.nameEn,
                    clearLandmark: true,
                  ),
                );
              }),
            ],
          ),
          const SizedBox(height: 10),
        ],
        DropdownButtonFormField<String?>(
          key: ValueKey<String?>(validGov),
          initialValue: validGov,
          isExpanded: true,
          decoration: const InputDecoration(
            labelText: 'المحافظة / المدينة',
            prefixIcon: Icon(
              LucideIcons.map,
              size: 18,
              color: AppTheme.primaryColor,
            ),
            isDense: true,
          ),
          items: [
            const DropdownMenuItem<String?>(
              value: null,
              child: Text('جميع المحافظات'),
            ),
            ...meta.governorates.map(
              (gov) => DropdownMenuItem<String?>(
                value: gov.nameEn,
                child: Text(gov.nameAr),
              ),
            ),
          ],
          onChanged: (value) {
            if (value == null) {
              cubit.loadProperties(clearGovernorate: true, clearLandmark: true);
            } else {
              cubit.loadProperties(governorate: value, clearLandmark: true);
            }
          },
        ),
        if (meta.landmarks.isNotEmpty) ...[
          const SizedBox(height: 12),
          const Text(
            'المعالم والجامعات القريبة:',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w800,
              color: AppTheme.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          SizedBox(
            height: 36,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: meta.landmarks.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (context, index) {
                final landmark = meta.landmarks[index];
                final isSelected = cubit.selectedLandmarkId == landmark.id;
                return FilterChip(
                  selected: isSelected,
                  checkmarkColor: Colors.white,
                  label: Text(
                    landmark.shortNameAr,
                    style: TextStyle(
                      color: isSelected ? Colors.white : AppTheme.textPrimary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  onSelected: (selected) {
                    if (selected) {
                      cubit.applyLandmarkFilter(landmark);
                    } else {
                      cubit.loadProperties(clearLandmark: true);
                    }
                  },
                );
              },
            ),
          ),
        ],
        if (meta.unitTypes.isNotEmpty)
          ..._buildLabelFilterChips(
            title: 'نوع الوحدة السكنية:',
            options: meta.unitTypes,
            currentValue: cubit.selectedUnitType,
            onClear: () => cubit.loadProperties(clearUnitType: true),
            onSelect: (val) => cubit.loadProperties(unitType: val),
          ),
        if (meta.allowedGenders.isNotEmpty)
          ..._buildLabelFilterChips(
            title: 'الفئة المسموح لها بالسكن:',
            options: meta.allowedGenders,
            currentValue: currentGender,
            onClear: () => cubit.loadProperties(clearAllowedGender: true),
            onSelect: (val) => cubit.loadProperties(allowedGender: val),
          ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            FilterChip(
              selected: cubit.hasElevatorOnly,
              checkmarkColor: Colors.white,
              label: Text(
                'مصعد كهربائي فقط',
                style: TextStyle(
                  color: cubit.hasElevatorOnly
                      ? Colors.white
                      : AppTheme.textPrimary,
                ),
              ),
              onSelected: (v) => cubit.loadProperties(hasElevatorOnly: v),
            ),
            FilterChip(
              selected: cubit.csrOnly,
              checkmarkColor: Colors.white,
              label: Text(
                'وحدات التكافل الخيري CSR',
                style: TextStyle(
                  color: cubit.csrOnly ? Colors.white : AppTheme.textPrimary,
                ),
              ),
              onSelected: (v) => cubit.loadProperties(csrOnly: v),
            ),
            ActionChip(
              avatar: const Icon(LucideIcons.wallet, size: 15),
              label: Text(
                cubit.maxPrice != null
                    ? 'حتى ${cubit.maxPrice!.toStringAsFixed(0)} ج.م/ليلة ×'
                    : 'تحديد سقف السعر',
              ),
              onPressed: () {
                if (cubit.maxPrice != null) {
                  cubit.loadProperties(clearMaxPrice: true);
                } else {
                  cubit.loadProperties(maxPrice: 300);
                }
              },
            ),
          ],
        ),
      ],
    );
  }

  List<Widget> _buildLabelFilterChips({
    required String title,
    required List<LabelOption> options,
    required String? currentValue,
    required VoidCallback onClear,
    required ValueChanged<String> onSelect,
  }) {
    return [
      const SizedBox(height: 12),
      Text(
        title,
        style: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w800,
          color: AppTheme.textPrimary,
        ),
      ),
      const SizedBox(height: 6),
      Wrap(
        spacing: 8,
        runSpacing: 6,
        children: [
          ChoiceChip(
            label: Text(
              'الكل',
              style: TextStyle(
                color: currentValue == null
                    ? Colors.white
                    : AppTheme.textPrimary,
              ),
            ),
            selected: currentValue == null,
            checkmarkColor: Colors.white,
            onSelected: (_) => onClear(),
          ),
          ...options.map((opt) {
            final selected = currentValue == opt.value;
            return ChoiceChip(
              label: Text(
                opt.labelAr,
                style: TextStyle(
                  color: selected ? Colors.white : AppTheme.textPrimary,
                ),
              ),
              selected: selected,
              checkmarkColor: Colors.white,
              onSelected: (_) => onSelect(opt.value),
            );
          }),
        ],
      ),
    ];
  }
}

class _HomeViewToggleButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _HomeViewToggleButton({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? AppTheme.primaryColor : Colors.transparent,
      borderRadius: BorderRadius.circular(11),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(11),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                icon,
                size: 14,
                color: selected ? Colors.white : AppTheme.primaryColor,
              ),
              const SizedBox(width: 5),
              Text(
                label,
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                  color: selected ? Colors.white : AppTheme.textPrimary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
