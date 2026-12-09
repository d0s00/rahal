import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/guards/role_guard.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';
import '../../member_3_bookings_engine/logic/bookings_engine_cubit.dart';
import '../../member_4_host_contracts_handover/presentation/active_stay_hub_screen.dart';
import '../logic/host_contracts_handover_cubit.dart';

// --- Merged from host_bookings_screen.dart ---
// شاشة في ميزة لوحة المالك وإدارة عقاراته (HostBookingsScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة طلبات الحجز الواردة للمضيف المطابقة لـ `frontend/src/app/host/dashboard/page.tsx`.
/// Host Bookings Screen guarded by RoleGuardWidget(HOST/SUPER_ADMIN).
class HostBookingsScreen extends StatefulWidget {
  final bool showAppBar;

  const HostBookingsScreen({super.key, this.showAppBar = true});

  @override
  State<HostBookingsScreen> createState() => _HostBookingsScreenState();
}

class _HostBookingsScreenState extends State<HostBookingsScreen> {
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    final cubit = context.read<HostCubit>();
    if (cubit.state is HostInitial) {
      cubit.loadDashboard();
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return RoleGuardWidget(
      allowedRoles: const ['GUEST', 'HOST', 'SUPER_ADMIN'],
      screenNameAr: 'طلبات الحجز الواردة',
      child: Scaffold(
        appBar: widget.showAppBar
            ? AppBar(
                title: const Text('طلبات الحجز الواردة'),
                actions: [
                  IconButton(
                    tooltip: 'تحديث',
                    onPressed: () => context.read<HostCubit>().loadDashboard(),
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
          maxWidth: 980,
          child: BlocConsumer<HostCubit, HostState>(
            listener: (context, state) {
              if (state is HostSuccess && state.actionMessage != null) {
                if (!state.isActionError) {
                  context.read<PropertyCubit>().refresh();
                  context.read<AuthCubit>().refreshProfileSilently();
                  final bookingCubit = context.read<BookingCubit>();
                  if (bookingCubit.state is! BookingInitial) {
                    bookingCubit.loadMyBookings();
                  }
                }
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
              if (state is HostInitial || state is HostLoading) {
                return const LoadingWidget(message: 'جاري تحميل طلبات الحجز...');
              }

              if (state is HostError) {
                return ErrorStateWidget(
                  message: state.message,
                  onRetry: () => context.read<HostCubit>().loadDashboard(),
                );
              }

              final bookings = state is HostSuccess
                  ? state.bookings
                  : const <BookingModel>[];

              if (state is HostEmpty || bookings.isEmpty) {
                return RefreshIndicator(
                  color: AppTheme.primaryColor,
                  onRefresh: () => context.read<HostCubit>().loadDashboard(),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    children: [
                      RahalHeaderBanner(
                        badgeText: 'إدارة طلبات الإيجار',
                        badgeIcon: LucideIcons.fileCheck,
                        title: 'طلبات الإيجار الواردة (0)',
                        subtitle:
                            'راجع طلبات الطلاب الواردة على وحداتك واتخذ قرار الموافقة أو الرفض.',
                        trailing: OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.white,
                            backgroundColor:
                                Colors.white.withValues(alpha: 0.14),
                            side: BorderSide(
                              color: Colors.white.withValues(alpha: 0.45),
                            ),
                          ),
                          onPressed: () =>
                              context.read<HostCubit>().loadDashboard(),
                          icon: const Icon(LucideIcons.refreshCw, size: 15),
                          label: const Text('تحديث'),
                        ),
                      ),
                      const SizedBox(height: 36),
                      EmptyStateWidget(
                        icon: LucideIcons.bell,
                        title: 'لا توجد طلبات حجز واردة حالياً',
                        subtitle:
                            'ستظهر هنا جميع طلبات الحجز المرسلة من الطلاب على وحداتك.',
                        actionLabel: 'تحديث القائمة',
                        onAction: () =>
                            context.read<HostCubit>().loadDashboard(),
                      ),
                      const RahalGlobalFooter(),
                    ],
                  ),
                );
              }

              return RefreshIndicator(
                color: AppTheme.primaryColor,
                onRefresh: () => context.read<HostCubit>().loadDashboard(),
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    RahalHeaderBanner(
                      badgeText: 'إدارة طلبات الإيجار',
                      badgeIcon: LucideIcons.fileCheck,
                      title: 'طلبات الإيجار الواردة (${bookings.length})',
                      subtitle:
                          'وافق على طلبات الطلاب المؤهلين أو ارفضها في حالة عدم توفر الوحدة.',
                      trailing: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.white,
                          backgroundColor:
                              Colors.white.withValues(alpha: 0.14),
                          side: BorderSide(
                            color: Colors.white.withValues(alpha: 0.45),
                          ),
                        ),
                        onPressed: () =>
                            context.read<HostCubit>().loadDashboard(),
                        icon: const Icon(LucideIcons.refreshCw, size: 15),
                        label: const Text('تحديث'),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _searchCtrl,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        hintText:
                            'ابحث باسم النزيل، اسم الشقة، رقم الهاتف، أو كود الحجز...',
                        prefixIcon: const Icon(LucideIcons.search, size: 18),
                        isDense: true,
                        suffixIcon: _searchCtrl.text.isNotEmpty
                            ? IconButton(
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() {});
                                },
                                icon: const Icon(LucideIcons.x, size: 16),
                              )
                            : null,
                      ),
                    ),
                    const SizedBox(height: 16),
                    ...bookings
                        .where((b) => ArabicSearchHelper.matches([
                              b.id,
                              b.propertyTitle,
                              b.governorate,
                              b.safeZoneName,
                              b.guestName,
                              b.guestPurpose,
                              b.checkInDate,
                              b.checkOutDate,
                              b.status,
                            ], _searchCtrl.text))
                        .map(
                      (b) => Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _HostBookingCard(booking: b),
                      ),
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
}

class _HostBookingCard extends StatelessWidget {
  final BookingModel booking;

  const _HostBookingCard({required this.booking});

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final titleWidget = Text(
                booking.propertyTitle,
                style: const TextStyle(
                  fontSize: 15.5,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.textPrimary,
                ),
              );
              final statusPill = Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 11,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: booking.statusColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: booking.statusColor.withValues(alpha: 0.35),
                  ),
                ),
                child: Text(
                  booking.statusLabelAr,
                  style: TextStyle(
                    color: booking.statusColor,
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              );

              if (constraints.maxWidth < 310) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    titleWidget,
                    const SizedBox(height: 6),
                    statusPill,
                  ],
                );
              }

              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: titleWidget),
                  const SizedBox(width: 8),
                  statusPill,
                ],
              );
            },
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              const Icon(
                LucideIcons.user,
                size: 16,
                color: AppTheme.primaryColor,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'الطالب / المستأجر: ${booking.guestName}',
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            'من ${booking.checkInDate} إلى ${booking.checkOutDate} (${booking.nightsCount} ليالٍ) • ${booking.companionsCount} أفراد${booking.roomsBooked > 1 ? ' • ${booking.roomsBooked} غرف' : ''}',
            style: const TextStyle(
              fontSize: 12.5,
              color: AppTheme.textSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
          if (booking.occupantRelation.isNotEmpty ||
              booking.acceptedLegalLiability) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                if (booking.occupantRelation.isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.iceBackground,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: AppTheme.borderSkyStrong),
                    ),
                    child: Text(
                      'صفة الإشغال: ${booking.occupantRelation}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: AppTheme.primaryDark,
                      ),
                    ),
                  ),
                if (booking.acceptedLegalLiability)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.successColor.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: AppTheme.successColor.withValues(alpha: 0.35),
                      ),
                    ),
                    child: const Text(
                      '✓ أقرّ بالمسؤولية القانونية',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: AppTheme.successColor,
                      ),
                    ),
                  ),
              ],
            ),
          ],
          if (booking.guestPurpose.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              'الغرض: ${booking.guestPurpose}',
              style: const TextStyle(
                fontSize: 12,
                color: AppTheme.textSecondary,
              ),
            ),
          ],
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            decoration: BoxDecoration(
              color: AppTheme.iceBackground,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.borderSkyStrong),
            ),
            child: Text(
              'إجمالي الإيجار: ${booking.grossRent.toStringAsFixed(0)} ج.م',
              style: const TextStyle(
                fontWeight: FontWeight.w800,
                color: AppTheme.primaryDark,
                fontSize: 13,
              ),
            ),
          ),
          if (booking.canHostRespond) ...[
            const Divider(height: 22),
            LayoutBuilder(
              builder: (context, constraints) {
                final approveBtn = RahalGradientButton(
                  label: 'موافقة على الطلب',
                  icon: LucideIcons.check,
                  gradient: AppTheme.brandAccentGradient,
                  onPressed: () =>
                      context.read<HostCubit>().approveBooking(booking.id),
                );
                final rejectBtn = OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.errorColor,
                    backgroundColor: AppTheme.errorTint,
                    side: const BorderSide(color: AppTheme.errorBorder),
                    padding: const EdgeInsets.symmetric(vertical: 13),
                  ),
                  onPressed: () =>
                      context.read<HostCubit>().rejectBooking(booking.id),
                  icon: const Icon(LucideIcons.circleX, size: 18),
                  label: const Text('رفض الطلب'),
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
          if (booking.canCheckIn ||
              booking.canCheckOut ||
              booking.status == 'CONFIRMED' ||
              booking.status == 'CHECKED_IN') ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => ActiveStayHubScreen(
                    initialBooking: booking,
                    isHostView: true,
                  ),
                ),
              ),
              icon: const Icon(LucideIcons.qrCode, size: 16),
              label: const Text('إدارة الإقامة ورمز QR / التسليم'),
            ),
          ],
        ],
      ),
    );
  }
}
