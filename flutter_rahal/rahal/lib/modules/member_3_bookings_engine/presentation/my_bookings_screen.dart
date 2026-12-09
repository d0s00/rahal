import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/qr_camera_scanner_screen.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../data/bookings_engine_data.dart';
import '../logic/bookings_engine_cubit.dart';
import '../../member_4_host_contracts_handover/presentation/active_stay_hub_screen.dart';
import '../../member_4_host_contracts_handover/presentation/live_qr_handover_screen.dart';

// --- Merged from my_bookings_screen.dart ---
// شاشة في ميزة الحجوزات والضمان والتسليم (MyBookingsScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة حجوزاتي المطابقة لتصميم `frontend/src/app/bookings/page.tsx`.
/// My Bookings Screen featuring React header banner, status pills, Active Stay Hub & QR handover links.
class MyBookingsScreen extends StatefulWidget {
  final bool showAppBar;

  const MyBookingsScreen({super.key, this.showAppBar = true});

  @override
  State<MyBookingsScreen> createState() => _MyBookingsScreenState();
}

class _MyBookingsScreenState extends State<MyBookingsScreen> {
  String _statusFilter = 'ALL';
  final _bookingSearchCtrl = TextEditingController();
  final _forensicSearchController = TextEditingController();
  bool _isForensicLoading = false;
  String? _forensicError;
  HashVerificationModel? _hashResult;
  Map<String, dynamic>? _disputeResult;

  @override
  void initState() {
    super.initState();
    final cubit = context.read<BookingCubit>();
    if (cubit.state is BookingInitial) {
      cubit.loadMyBookings();
    }
  }

  @override
  void dispose() {
    _bookingSearchCtrl.dispose();
    _forensicSearchController.dispose();
    super.dispose();
  }

  bool _matchesFilter(BookingModel booking) {
    final bool statusOk;
    switch (_statusFilter) {
      case 'PENDING':
        statusOk = booking.status == 'AWAITING_HOST_APPROVAL' ||
            booking.status == 'PENDING_PAYMENT';
      case 'ACTIVE':
        statusOk = booking.status == 'CONFIRMED' ||
            booking.status == 'CHECKED_IN' ||
            booking.status == 'CHECKOUT_PENDING_INSPECTION';
      case 'COMPLETED':
        statusOk = booking.status == 'COMPLETED';
      case 'ISSUES':
        statusOk = booking.status == 'CANCELLED' ||
            booking.status == 'CANCELLED_BY_GUEST' ||
            booking.status == 'CANCELLED_BY_HOST' ||
            booking.status == 'DISPUTED' ||
            booking.status == 'REJECTED';
      default:
        statusOk = true;
    }
    if (!statusOk) return false;
    final q = _bookingSearchCtrl.text.trim();
    if (q.isEmpty) return true;
    return ArabicSearchHelper.matches([
      booking.id,
      booking.propertyTitle,
      booking.governorate,
      booking.safeZoneName,
      booking.hostName,
      booking.guestName,
      booking.checkInDate,
      booking.checkOutDate,
      booking.status,
    ], q);
  }

  Future<void> _runForensicLookup() async {
    final query = _forensicSearchController.text.trim();
    if (query.isEmpty) {
      setState(() {
        _forensicError = 'أدخل بصمة SHA-256 أو رقم المحضر الجنائي أولاً.';
        _hashResult = null;
        _disputeResult = null;
      });
      return;
    }

    setState(() {
      _isForensicLoading = true;
      _forensicError = null;
      _hashResult = null;
      _disputeResult = null;
    });

    final bookingRepo = context.read<BookingRepository>();
    try {
      final looksLikeRef = query.toUpperCase().startsWith('EG-');
      if (looksLikeRef) {
        final disputeData = await bookingRepo.lookupDisputeByReference(query);
        if (!mounted) return;
        setState(() {
          _disputeResult = disputeData;
          _isForensicLoading = false;
        });
      } else {
        final hashRes = await bookingRepo.verifyDocumentHash(query);
        if (!mounted) return;
        setState(() {
          _hashResult = hashRes;
          _isForensicLoading = false;
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _forensicError = DioClient.extractErrorMessage(e);
        _isForensicLoading = false;
      });
    }
  }

  Widget _buildStatusFilters() {
    const filters = <(String, String)>[
      ('ALL', 'الكل'),
      ('PENDING', 'بانتظار الموافقة'),
      ('ACTIVE', 'نشطة ومؤكدة'),
      ('COMPLETED', 'مكتملة'),
      ('ISSUES', 'ملغاة / نزاعات'),
    ];
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: filters.map((item) {
          final selected = _statusFilter == item.$1;
          return Padding(
            padding: const EdgeInsets.only(left: 8),
            child: ChoiceChip(
              label: Text(item.$2),
              selected: selected,
              onSelected: (_) => setState(() => _statusFilter = item.$1),
              selectedColor: AppTheme.primaryColor.withValues(alpha: 0.14),
              labelStyle: TextStyle(
                fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                color: selected ? AppTheme.primaryDark : AppTheme.textSecondary,
                fontSize: 12.5,
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildForensicLookupCard() {
    return RahalLuxuryCard(
      backgroundColor: AppTheme.iceBackground,
      borderColor: AppTheme.borderSkyStrong,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Row(
            children: [
              Icon(LucideIcons.shieldCheck, size: 17, color: AppTheme.primaryDark),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'التحقق الجنائي الرقمي (SHA-256 أو رقم المحضر EG-...)',
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 13.5,
                    color: AppTheme.primaryDark,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _forensicSearchController,
                  textDirection: TextDirection.ltr,
                  decoration: InputDecoration(
                    isDense: true,
                    hintText: 'EG-FORENSIC-... أو SHA-256',
                    suffixIcon: IconButton(
                      tooltip: 'لصق',
                      icon: const Icon(LucideIcons.clipboardPaste, size: 17),
                      onPressed: () async {
                        final data = await Clipboard.getData(Clipboard.kTextPlain);
                        final txt = data?.text?.trim() ?? '';
                        if (txt.isNotEmpty) {
                          _forensicSearchController.text = txt;
                        }
                      },
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton.icon(
                onPressed: _isForensicLoading ? null : _runForensicLookup,
                icon: _isForensicLoading
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(LucideIcons.search, size: 16),
                label: const Text('تحقق'),
              ),
            ],
          ),
          if (_forensicError != null) ...[
            const SizedBox(height: 10),
            Text(
              _forensicError!,
              style: const TextStyle(
                color: AppTheme.errorColor,
                fontSize: 12,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
          if (_hashResult != null) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: _hashResult!.verified
                    ? AppTheme.successTint
                    : AppTheme.errorTint,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: _hashResult!.verified
                      ? AppTheme.successBorder
                      : AppTheme.errorBorder,
                ),
              ),
              child: Text(
                _hashResult!.verified
                    ? 'وثيقة موثقة: ${_hashResult!.documentTypeLabelAr} • مرجع ${_hashResult!.referenceNumber}'
                    : 'لم يتم العثور على سجل مطابق لهذه البصمة.',
                style: TextStyle(
                  color: _hashResult!.verified
                      ? AppTheme.successColor
                      : AppTheme.errorColor,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
          if (_disputeResult != null) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppTheme.successTint,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppTheme.successBorder),
              ),
              child: Text(
                'تم العثور على المحضر: ${_disputeResult!['referenceNumber'] ?? _disputeResult!['status'] ?? 'موثق'}',
                style: const TextStyle(
                  color: AppTheme.successColor,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildBannerActions(BuildContext context) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        ElevatedButton.icon(
          style: ElevatedButton.styleFrom(
            backgroundColor: Colors.white,
            foregroundColor: AppTheme.primaryDark,
          ),
          onPressed: () {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => const LiveQrHandoverScreen(),
              ),
            );
          },
          icon: const Icon(LucideIcons.qrCode, size: 16),
          label: const Text('بوابة QR / OTP'),
        ),
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(
            foregroundColor: Colors.white,
            backgroundColor: Colors.white.withValues(alpha: 0.14),
            side: BorderSide(color: Colors.white.withValues(alpha: 0.45)),
          ),
          onPressed: () => context.read<BookingCubit>().loadMyBookings(),
          icon: const Icon(LucideIcons.refreshCw, size: 15),
          label: const Text('تحديث'),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: widget.showAppBar
          ? AppBar(
              title: const Text('حجوزاتي'),
              actions: [
                IconButton(
                  tooltip: 'بوابة QR / OTP الحية',
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const LiveQrHandoverScreen(),
                      ),
                    );
                  },
                  icon: const Icon(
                    LucideIcons.qrCode,
                    size: 19,
                    color: AppTheme.primaryDark,
                  ),
                ),
                IconButton(
                  tooltip: 'تحديث الحجوزات',
                  onPressed: () => context.read<BookingCubit>().loadMyBookings(),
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
        maxWidth: 960,
        child: BlocConsumer<BookingCubit, BookingState>(
          listener: (context, state) {
            if (state is BookingSuccess && state.actionMessage != null) {
              context.read<AuthCubit>().refreshProfileSilently();
              ScaffoldMessenger.of(context)
                ..hideCurrentSnackBar()
                ..showSnackBar(
                  SnackBar(
                    content: Text(state.actionMessage!),
                    backgroundColor: AppTheme.successColor,
                  ),
                );
            }
          },
          builder: (context, state) {
            if (state is BookingInitial || state is BookingLoading) {
              return const LoadingWidget(message: 'جاري تحميل حجوزاتك...');
            }

            if (state is BookingError) {
              return ErrorStateWidget(
                message: state.message,
                onRetry: () => context.read<BookingCubit>().loadMyBookings(),
              );
            }

            if (state is BookingEmpty) {
              return RefreshIndicator(
                color: AppTheme.primaryColor,
                onRefresh: () => context.read<BookingCubit>().loadMyBookings(),
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.all(16),
                  children: [
                    RahalHeaderBanner(
                      badgeText: 'مركز متابعة الحجوزات',
                      badgeIcon: LucideIcons.calendarDays,
                      title: 'حجوزاتي وإقاماتي (0)',
                      subtitle:
                          'تابع حالة طلبات الحجز، العنوان الدقيق بعد الموافقة، وتأكيد استلام السكن.',
                      trailing: _buildBannerActions(context),
                    ),
                    const SizedBox(height: 12),
                    _buildForensicLookupCard(),
                    const SizedBox(height: 20),
                    EmptyStateWidget(
                      icon: LucideIcons.luggage,
                      title: 'لا توجد لديك حجوزات حتى الآن',
                      subtitle:
                          'استكشف الوحدات السكنية القريبة من جامعتك وأرسل أول طلب حجز.',
                      actionLabel: 'تحديث القائمة',
                      onAction: () =>
                          context.read<BookingCubit>().loadMyBookings(),
                    ),
                    RahalGlobalFooter(
                      onQrTap: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const LiveQrHandoverScreen(),
                        ),
                      ),
                    ),
                  ],
                ),
              );
            }

            final bookings = (state as BookingSuccess).bookings;
            final filteredBookings = bookings.where(_matchesFilter).toList();
            return RefreshIndicator(
              color: AppTheme.primaryColor,
              onRefresh: () => context.read<BookingCubit>().loadMyBookings(),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  RahalHeaderBanner(
                    badgeText: 'مركز متابعة الحجوزات',
                    badgeIcon: LucideIcons.calendarDays,
                    title: 'حجوزاتي وإقاماتي (${bookings.length})',
                    subtitle:
                        'تابع حالة طلبات الحجز، اكشف العنوان التفصيلي بعد الموافقة، وأكد استلام ومغادرة السكن برمز المالك.',
                    trailing: _buildBannerActions(context),
                  ),
                  const SizedBox(height: 14),
                  _buildStatusFilters(),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _bookingSearchCtrl,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                      hintText:
                          'بحث سريع في الحجوزات (اسم الوحدة، المالك، التاريخ، كود الحجز)...',
                      prefixIcon: const Icon(LucideIcons.search, size: 18),
                      isDense: true,
                      suffixIcon: _bookingSearchCtrl.text.isNotEmpty
                          ? IconButton(
                              onPressed: () {
                                _bookingSearchCtrl.clear();
                                setState(() {});
                              },
                              icon: const Icon(LucideIcons.x, size: 16),
                            )
                          : null,
                    ),
                  ),
                  const SizedBox(height: 12),
                  _buildForensicLookupCard(),
                  const SizedBox(height: 16),
                  if (filteredBookings.isEmpty)
                    RahalLuxuryCard(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        children: [
                          const Text(
                            'لا توجد حجوزات ضمن هذا التصنيف حالياً.',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton(
                            onPressed: () {
                              _bookingSearchCtrl.clear();
                              setState(() => _statusFilter = 'ALL');
                            },
                            child: const Text('عرض كل الحجوزات'),
                          ),
                        ],
                      ),
                    )
                  else
                    ...filteredBookings.map(
                      (b) => Padding(
                        padding: const EdgeInsets.only(bottom: 14),
                        child: _BookingItemCard(booking: b),
                      ),
                    ),
                  RahalGlobalFooter(
                    onQrTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const LiveQrHandoverScreen(),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class _BookingItemCard extends StatelessWidget {
  final BookingModel booking;

  const _BookingItemCard({required this.booking});

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SafeNetworkImage(
                imagePath: booking.propertyImage,
                width: 84,
                height: 84,
                borderRadius: BorderRadius.circular(16),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      booking.propertyTitle,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    if (booking.governorate.isNotEmpty)
                      Text(
                        '${booking.governorate} • ${booking.safeZoneName}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSecondary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    const SizedBox(height: 8),
                    Container(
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
                    ),
                  ],
                ),
              ),
            ],
          ),
          const Divider(height: 24),
          Wrap(
            spacing: 12,
            runSpacing: 8,
            children: [
              _MetaPill(
                icon: LucideIcons.logIn,
                label: 'الوصول: ${booking.checkInDate}',
              ),
              _MetaPill(
                icon: LucideIcons.logOut,
                label: 'المغادرة: ${booking.checkOutDate}',
              ),
              _MetaPill(
                icon: LucideIcons.moon,
                label: '${booking.nightsCount} ليالٍ',
              ),
              _MetaPill(
                icon: LucideIcons.banknote,
                label: 'الإيجار: ${booking.grossRent.toStringAsFixed(0)} ج.م',
              ),
              _MetaPill(
                icon: LucideIcons.trendingUp,
                label: 'المرحلة ${booking.trackingStageIndex}/5',
              ),
            ],
          ),
          if (booking.unlockedExactAddress.isNotEmpty &&
              (booking.status == 'CONFIRMED' ||
                  booking.status == 'CHECKED_IN')) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppTheme.iceBackground,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppTheme.borderSkyStrong),
              ),
              child: Row(
                children: [
                  const Icon(
                    LucideIcons.mapPin,
                    size: 18,
                    color: AppTheme.primaryColor,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'العنوان التفصيلي: ${booking.unlockedExactAddress}',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.primaryDark,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: () async {
                  await Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => ActiveStayHubScreen(
                        initialBooking: booking,
                      ),
                    ),
                  );
                  if (context.mounted) {
                    context.read<BookingCubit>().loadMyBookings();
                  }
                },
                icon: const Icon(LucideIcons.shield, size: 18),
                label: const Text('مركز الإقامة النشطة والعقد'),
              ),
              if (booking.canCheckIn || booking.canCheckOut)
                OutlinedButton.icon(
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const LiveQrHandoverScreen(),
                      ),
                    );
                  },
                  icon: const Icon(LucideIcons.qrCode, size: 18),
                  label: const Text('بطاقة QR / OTP'),
                ),
              if (booking.status == 'COMPLETED')
                OutlinedButton.icon(
                  onPressed: () => _openReviewDialog(context, booking),
                  icon: const Icon(LucideIcons.star, size: 18),
                  label: const Text('تقييم الإقامة ★'),
                ),
            ],
          ),
          if (booking.canCheckIn || booking.canCheckOut || booking.canCancel) ...[
            const SizedBox(height: 14),
            LayoutBuilder(
              builder: (context, constraints) {
                final primaryActionBtn = booking.canCheckIn
                    ? RahalGradientButton(
                        label: 'تأكيد استلام السكن',
                        icon: LucideIcons.keyRound,
                        gradient: AppTheme.brandAccentGradient,
                        onPressed: () => _openHandshakeCodeDialog(
                          context,
                          booking,
                          isCheckIn: true,
                        ),
                      )
                    : (booking.canCheckOut
                        ? RahalGradientButton(
                            label: 'تأكيد المغادرة وإخلاء الطرف',
                            icon: LucideIcons.logOut,
                            gradient: AppTheme.primaryButtonGradient,
                            onPressed: () => _openHandshakeCodeDialog(
                              context,
                              booking,
                              isCheckIn: false,
                            ),
                          )
                        : null);
                final cancelBtn = booking.canCancel
                    ? OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppTheme.errorColor,
                          backgroundColor: AppTheme.errorTint,
                          side: const BorderSide(color: AppTheme.errorBorder),
                          padding: const EdgeInsets.symmetric(vertical: 13),
                        ),
                        onPressed: () => _confirmCancel(context, booking),
                        icon: const Icon(LucideIcons.circleX, size: 18),
                        label: const Text('إلغاء الحجز'),
                      )
                    : null;

                if (constraints.maxWidth < 400 &&
                    primaryActionBtn != null &&
                    cancelBtn != null) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      primaryActionBtn,
                      const SizedBox(height: 10),
                      cancelBtn,
                    ],
                  );
                }

                return Row(
                  children: [
                    if (primaryActionBtn != null)
                      Expanded(child: primaryActionBtn),
                    if (primaryActionBtn != null && cancelBtn != null)
                      const SizedBox(width: 10),
                    if (cancelBtn != null) Expanded(child: cancelBtn),
                  ],
                );
              },
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _confirmCancel(
    BuildContext context,
    BookingModel booking,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('إلغاء الحجز'),
        content: Text(
          'هل أنت متأكد من إلغاء حجز "${booking.propertyTitle}"؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('تراجع'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.errorColor,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('نعم، إلغاء الحجز'),
          ),
        ],
      ),
    );
    if (confirmed == true && context.mounted) {
      await context.read<BookingCubit>().cancelBooking(booking);
    }
  }

  Future<void> _openHandshakeCodeDialog(
    BuildContext context,
    BookingModel booking, {
    required bool isCheckIn,
  }) async {
    final err = await showDialog<String?>(
      context: context,
      builder: (_) => _HandshakeCodeDialog(
        booking: booking,
        isCheckIn: isCheckIn,
        onSubmit: (code) {
          final cubit = context.read<BookingCubit>();
          return isCheckIn
              ? cubit.confirmCheckInWithCode(booking.id, code)
              : cubit.confirmCheckOutWithCode(booking.id, code);
        },
      ),
    );
    if (err == 'OK' && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            isCheckIn
                ? 'تم توثيق استلام الشقة بنجاح!'
                : 'تم توثيق المغادرة وإخلاء الطرف بنجاح!',
          ),
        ),
      );
    }
  }

  Future<void> _openReviewDialog(
    BuildContext context,
    BookingModel booking,
  ) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _PostStayReviewDialog(
        booking: booking,
        onSubmit: (rating, content) =>
            context.read<PropertyRepository>().createPropertyComment(
                  propertyId: booking.propertyId,
                  content: content,
                  rating: rating,
                ),
      ),
    );
    if (saved == true && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('شكراً لك! تم نشر تقييمك للإقامة.')),
      );
    }
  }
}

class _HandshakeCodeDialog extends StatefulWidget {
  final BookingModel booking;
  final bool isCheckIn;
  final Future<String?> Function(String code) onSubmit;

  const _HandshakeCodeDialog({
    required this.booking,
    required this.isCheckIn,
    required this.onSubmit,
  });

  @override
  State<_HandshakeCodeDialog> createState() => _HandshakeCodeDialogState();
}

class _HandshakeCodeDialogState extends State<_HandshakeCodeDialog> {
  final _codeController = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final title = widget.isCheckIn
        ? 'توثيق استلام السكن برمز المالك'
        : 'توثيق المغادرة وإخلاء الطرف';
    final hint = widget.isCheckIn
        ? 'اطلب من صاحب الشقة عرض رمز الاستلام المكون من 6 أرقام أو توكن QR وأدخله هنا لحماية أموالك.'
        : 'اطلب من صاحب الشقة رمز إخلاء الطرف بعد معاينة الشقة وأدخله هنا لتحرير الضمان.';

    return AlertDialog(
      title: Text(title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              '${widget.booking.propertyTitle}\n$hint',
              style: const TextStyle(fontSize: 12.5, height: 1.5),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: _submitting
                  ? null
                  : () async {
                      final scanned = await Navigator.of(context).push<String>(
                        MaterialPageRoute<String>(
                          builder: (_) => const QrCameraScannerScreen(),
                        ),
                      );
                      if (scanned != null &&
                          scanned.trim().isNotEmpty &&
                          mounted) {
                        setState(() {
                          _codeController.text = scanned.trim();
                          _error = null;
                        });
                      }
                    },
              icon: const Icon(LucideIcons.scanQrCode, size: 16),
              label: const Text('مسح رمز QR بالكاميرا'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _codeController,
              textDirection: TextDirection.ltr,
              decoration: InputDecoration(
                labelText: 'رمز OTP (6 أرقام) أو QR Token',
                hintText: 'مثال: 482910',
                suffixIcon: IconButton(
                  tooltip: 'لصق',
                  icon: const Icon(LucideIcons.clipboardPaste, size: 17),
                  onPressed: () async {
                    final data = await Clipboard.getData(Clipboard.kTextPlain);
                    final txt = data?.text?.trim() ?? '';
                    if (txt.isNotEmpty) {
                      _codeController.text = txt;
                    }
                  },
                ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(
                _error!,
                style: const TextStyle(
                  color: AppTheme.errorColor,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          onPressed: _submitting
              ? null
              : () async {
                  final raw = _codeController.text.replaceAll(RegExp(r'\s+'), '');
                  if (raw.isEmpty) {
                    setState(() => _error = 'يرجى إدخال رمز المالك أولاً.');
                    return;
                  }
                  setState(() {
                    _submitting = true;
                    _error = null;
                  });
                  final err = await widget.onSubmit(raw);
                  if (!context.mounted) return;
                  if (err != null) {
                    setState(() {
                      _submitting = false;
                      _error = err;
                    });
                    return;
                  }
                  Navigator.of(context).pop('OK');
                },
          child: Text(_submitting ? 'جارٍ التوثيق...' : 'توثيق وتأكيد'),
        ),
      ],
    );
  }
}

class _PostStayReviewDialog extends StatefulWidget {
  final BookingModel booking;
  final Future<void> Function(int rating, String content) onSubmit;

  const _PostStayReviewDialog({
    required this.booking,
    required this.onSubmit,
  });

  @override
  State<_PostStayReviewDialog> createState() => _PostStayReviewDialogState();
}

class _PostStayReviewDialogState extends State<_PostStayReviewDialog> {
  final _commentController = TextEditingController();
  int _rating = 5;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('تقييم الإقامة المكتملة'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              widget.booking.propertyTitle,
              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
            ),
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(5, (index) {
                final star = index + 1;
                return IconButton(
                  onPressed: _submitting
                      ? null
                      : () => setState(() => _rating = star),
                  icon: Icon(
                    star <= _rating ? Icons.star : Icons.star_border,
                    color: AppTheme.warningColor,
                    size: 28,
                  ),
                );
              }),
            ),
            TextField(
              controller: _commentController,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'اكتب تجربتك مع السكن والمضيف',
                hintText: 'النظافة، الموقع، الالتزام بالعقد...',
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(
                _error!,
                style: const TextStyle(
                  color: AppTheme.errorColor,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(false),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          onPressed: _submitting
              ? null
              : () async {
                  final text = _commentController.text.trim();
                  if (text.length < 3) {
                    setState(
                      () => _error = 'يرجى كتابة تعليق لا يقل عن 3 أحرف.',
                    );
                    return;
                  }
                  setState(() {
                    _submitting = true;
                    _error = null;
                  });
                  try {
                    await widget.onSubmit(_rating, text);
                    if (!context.mounted) return;
                    Navigator.of(context).pop(true);
                  } catch (e) {
                    if (!mounted) return;
                    setState(() {
                      _submitting = false;
                      _error = DioClient.extractErrorMessage(e);
                    });
                  }
                },
          child: Text(_submitting ? 'جارٍ النشر...' : 'نشر التقييم'),
        ),
      ],
    );
  }
}

class _MetaPill extends StatelessWidget {
  final IconData icon;
  final String label;

  const _MetaPill({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: AppTheme.iceBackground,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppTheme.borderColor),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: AppTheme.primaryColor),
          const SizedBox(width: 5),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11.5,
                color: AppTheme.textPrimary,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
