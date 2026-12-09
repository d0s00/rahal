import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_4_host_contracts_handover/logic/host_contracts_handover_cubit.dart';
import '../../member_4_host_contracts_handover/presentation/add_property_screen.dart';
import '../../member_4_host_contracts_handover/presentation/host_properties_screen.dart';
import '../logic/bookings_engine_cubit.dart';
import 'my_bookings_screen.dart';

// --- Merged from bookings_and_rentals_hub_screen.dart ---
// شاشة في ميزة الحجوزات والضمان والتسليم (BookingsAndRentalsHubScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// المركز الموحد للحجوزات والإيجارات: يجمع حجوزات المستخدم كمستأجر وإدارة شققه وطلبات الإيجار كمالك.
/// Unified Bookings & Rentals Hub accessible to every authenticated user regardless of primary role.
class BookingsAndRentalsHubScreen extends StatefulWidget {
  final bool showAppBar;
  final int? initialTab;

  const BookingsAndRentalsHubScreen({
    super.key,
    this.showAppBar = false,
    this.initialTab,
  });

  @override
  State<BookingsAndRentalsHubScreen> createState() =>
      _BookingsAndRentalsHubScreenState();
}

class _BookingsAndRentalsHubScreenState
    extends State<BookingsAndRentalsHubScreen> {
  late int _activeSegment;
  String? _lastUserId;

  @override
  void initState() {
    super.initState();
    final authState = context.read<AuthCubit>().state;
    if (authState is AuthAuthenticated) {
      _lastUserId = authState.user.id;
      _activeSegment = widget.initialTab ??
          (authState.user.role.toUpperCase() == 'HOST' ? 1 : 0);
    } else {
      _activeSegment = widget.initialTab ?? 0;
    }
  }

  void _selectSegment(int index) {
    if (_activeSegment == index) return;
    setState(() => _activeSegment = index);
    if (index == 0) {
      final bookingCubit = context.read<BookingCubit>();
      if (bookingCubit.state is! BookingLoading) {
        bookingCubit.loadMyBookings();
      }
    } else {
      final hostCubit = context.read<HostCubit>();
      if (hostCubit.state is! HostLoading) {
        hostCubit.loadDashboard();
      }
    }
  }

  Future<void> _openAddProperty() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const AddPropertyScreen()),
    );
    if (!mounted) return;
    setState(() => _activeSegment = 1);
    context.read<HostCubit>().loadDashboard();
  }

  @override
  Widget build(BuildContext context) {
    final switchBar = Material(
      color: Colors.white,
      child: Container(
        decoration: const BoxDecoration(
          border: Border(
            bottom: BorderSide(color: AppTheme.borderSkyStrong),
          ),
        ),
        child: ResponsiveConstrainedBox(
            maxWidth: 1020,
            shrinkWrapHeight: true,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final compact = constraints.maxWidth < 360;
                  final segmentedSwitch = Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(
                      color: AppTheme.iceBackground,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppTheme.borderSkyStrong),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: _HubSegmentButton(
                            icon: LucideIcons.calendarCheck,
                            label: 'حجوزاتي كمستأجر',
                            selected: _activeSegment == 0,
                            onTap: () => _selectSegment(0),
                          ),
                        ),
                        const SizedBox(width: 4),
                        Expanded(
                          child: _HubSegmentButton(
                            icon: LucideIcons.building2,
                            label: 'شققي وإيجاراتي',
                            selected: _activeSegment == 1,
                            onTap: () => _selectSegment(1),
                          ),
                        ),
                      ],
                    ),
                  );

                  final listApartmentButton = FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: AppTheme.primaryColor,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 11,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: _openAddProperty,
                    icon: const Icon(LucideIcons.circlePlus, size: 17),
                    label: const Text(
                      'اعرض شقتك',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  );

                  if (compact) {
                    return Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        segmentedSwitch,
                        const SizedBox(height: 8),
                        listApartmentButton,
                      ],
                    );
                  }

                  return Row(
                    children: [
                      Expanded(child: segmentedSwitch),
                      const SizedBox(width: 10),
                      listApartmentButton,
                    ],
                  );
                },
              ),
            ),
          ),
      ),
    );

    return BlocListener<AuthCubit, AuthState>(
      listener: (context, state) {
        if (state is AuthAuthenticated && state.user.id != _lastUserId) {
          _lastUserId = state.user.id;
          context.read<BookingCubit>().loadMyBookings();
          context.read<HostCubit>().loadDashboard();
        }
      },
      child: Scaffold(
        appBar: widget.showAppBar
            ? AppBar(title: const Text('الحجوزات والإيجارات'))
            : null,
        body: Column(
          children: [
            switchBar,
            Expanded(
              child: IndexedStack(
                index: _activeSegment,
                children: const [
                  MyBookingsScreen(showAppBar: false),
                  HostPropertiesScreen(showAppBar: false),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HubSegmentButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _HubSegmentButton({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final fg = selected ? Colors.white : AppTheme.textPrimary;
    return Material(
      color: selected ? AppTheme.primaryColor : Colors.transparent,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 16,
                color: selected ? Colors.white : AppTheme.primaryColor,
              ),
              const SizedBox(width: 6),
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    label,
                    maxLines: 1,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: fg,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
