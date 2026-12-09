import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/storage/cache_helper.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/qr_camera_scanner_screen.dart';
import '../../../core/widgets/rahal_qr_code_widget.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_4_host_contracts_handover/logic/host_contracts_handover_cubit.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';
import '../../member_3_bookings_engine/logic/bookings_engine_cubit.dart';
import 'active_stay_hub_screen.dart';

// --- Merged from live_qr_handover_screen.dart ---
// شاشة في ميزة الحجوزات والضمان والتسليم (LiveQrHandoverScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// بوابة المصافحة الرقمية الحية (`frontend/src/app/qr/page.tsx`).
/// Live QR & OTP Handover Hub for Guests & Hosts.
class LiveQrHandoverScreen extends StatefulWidget {
  final List<BookingModel>? initialBookings;

  const LiveQrHandoverScreen({super.key, this.initialBookings});

  @override
  State<LiveQrHandoverScreen> createState() => _LiveQrHandoverScreenState();
}

class _LiveQrHandoverScreenState extends State<LiveQrHandoverScreen> {
  String? _selectedBookingId;
  final _codeController = TextEditingController();
  bool _isSubmitting = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _ensureLoaded());
  }

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _ensureLoaded() async {
    if (!mounted || widget.initialBookings != null) return;
    final hostCubit = context.read<HostCubit>();
    final bookingCubit = context.read<BookingCubit>();
    await Future.wait([
      if (hostCubit.state is HostInitial) hostCubit.loadDashboard(),
      if (bookingCubit.state is BookingInitial) bookingCubit.loadMyBookings(),
    ]);
  }

  Future<void> _reloadAll() async {
    try {
      await Future.wait([
        context.read<HostCubit>().loadDashboard(),
        context.read<BookingCubit>().loadMyBookings(),
        context.read<AuthCubit>().refreshProfileSilently(),
      ]);
    } catch (_) {}
  }

  String _currentUserId(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    if (authState is AuthAuthenticated) {
      return authState.user.id.trim();
    }
    return (CacheHelper.userId ?? '').trim();
  }

  List<BookingModel> _resolveBookings(BuildContext context) {
    final seen = <String>{};
    final combined = <BookingModel>[];
    final hs = context.watch<HostCubit>().state;
    if (hs is HostSuccess) {
      for (final b in hs.bookings) {
        if (seen.add(b.id)) combined.add(b);
      }
    }
    final bs = context.watch<BookingCubit>().state;
    if (bs is BookingSuccess) {
      for (final b in bs.bookings) {
        if (seen.add(b.id)) combined.add(b);
      }
    }
    return combined.isNotEmpty
        ? combined
        : (widget.initialBookings ?? const []);
  }

  Future<void> _verifySelected(BookingModel booking) async {
    final code = _codeController.text.trim();
    if (code.isEmpty) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('أدخل رمز التحقق OTP أو QR Token أولاً.'),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      return;
    }

    setState(() => _isSubmitting = true);
    try {
      final repo = context.read<BookingRepository>();
      if (booking.canCheckIn) {
        await repo.confirmCheckIn(bookingId: booking.id, checkInOtp: code);
      } else {
        await repo.confirmCheckOut(bookingId: booking.id, codeOrToken: code);
      }
      if (!mounted) return;
      _codeController.clear();
      await _reloadAll();
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              booking.canCheckIn
                  ? 'تم التحقق من استلام المفتاح بنجاح!'
                  : 'تم التحقق من المغادرة ورد التأمين بنجاح!',
            ),
            backgroundColor: AppTheme.successColor,
          ),
        );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(DioClient.extractErrorMessage(e)),
            backgroundColor: AppTheme.errorColor,
          ),
        );
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final currentUserId = _currentUserId(context);
    final bookings = _resolveBookings(context);
    final isLoadingHost = context.watch<HostCubit>().state is HostLoading;
    final isLoadingGuest = context.watch<BookingCubit>().state is BookingLoading;

    final actionable = bookings
        .where((b) => b.canCheckIn || b.canCheckOut)
        .toList();
    final displayList = actionable.isNotEmpty ? actionable : bookings;

    BookingModel? selected;
    if (displayList.isNotEmpty) {
      selected = displayList.firstWhere(
        (b) => b.id == _selectedBookingId,
        orElse: () => displayList.first,
      );
    }

    final isBookingOwner = selected != null &&
        currentUserId.isNotEmpty &&
        currentUserId == selected.hostId;

    return Scaffold(
      appBar: AppBar(
        title: const Text('بوابة تسليم المفاتيح QR / OTP'),
        actions: [
          IconButton(
            tooltip: 'تحديث',
            onPressed: _isSubmitting ? null : _reloadAll,
            icon: const Icon(LucideIcons.refreshCw),
          ),
        ],
      ),
      body: ResponsiveConstrainedBox(
        maxWidth: 880,
        child: (isLoadingHost || isLoadingGuest) && displayList.isEmpty
            ? const LoadingWidget(message: 'جاري تحميل حجوزات التسليم...')
            : displayList.isEmpty || selected == null
                ? EmptyStateWidget(
                    icon: LucideIcons.qrCode,
                    title: 'لا توجد حجوزات نشطة للمصافحة الرقمية حالياً',
                    subtitle:
                        'بمجرد موافقة المضيف على حجز جديد ستظهر بطاقة QR و OTP الحية هنا تلقائياً.',
                    actionLabel: 'تحديث الحجوزات',
                    onAction: _reloadAll,
                  )
                : ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      const RahalHeaderBanner(
                        badgeText: 'بروتوكول المصافحة الثنائية Escrow',
                        badgeIcon: LucideIcons.qrCode,
                        title: 'تسليم واستلام السكن برمز QR / OTP',
                        subtitle:
                            'امسح الرمز المشفر أو أدخل كود التحقق المرسل لتوثيق الاستلام وتحرير دفعات الضمان المالي بأمان.',
                      ),
                      const SizedBox(height: 14),
                      RahalLuxuryCard(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            const Text(
                              'اختر الحجز المطلوب مصافحته:',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 10),
                            DropdownButtonFormField<String>(
                              initialValue:
                                  displayList.any((b) => b.id == selected?.id)
                                      ? selected.id
                                      : null,
                              isExpanded: true,
                              items: displayList
                                  .map(
                                    (b) => DropdownMenuItem(
                                      value: b.id,
                                      child: Text(
                                        '${b.propertyTitle} — ${b.statusLabelAr}',
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  )
                                  .toList(),
                              onChanged: (val) =>
                                  setState(() => _selectedBookingId = val),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                      if (selected.canCheckIn || selected.canCheckOut) ...[
                        Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: RahalTrustBadge(
                            variant: isBookingOwner
                                ? RahalBadgeVariant.warning
                                : RahalBadgeVariant.safeZone,
                            label: isBookingOwner
                                ? 'أنت صاحب الشقة — اعرض الرمز للمستأجر عند المقابلة'
                                : 'أنت المستأجر — أدخل الرمز السري من صاحب الشقة',
                          ),
                        ),
                        const SizedBox(height: 12),
                        if (isBookingOwner)
                          RahalQrCodeWidget(
                            bookingId: selected.id,
                            phase: selected.canCheckIn ? 'CHECK_IN' : 'CHECK_OUT',
                            tokenPayload: selected.canCheckIn
                                ? (selected.checkInQrToken ??
                                    'RAHAL-CI-${selected.id}')
                                : (selected.checkOutQrToken ??
                                    'RAHAL-CO-${selected.id}'),
                            otpCode: selected.canCheckIn
                                ? ((selected.checkInOtp ?? '').trim().isNotEmpty
                                    ? selected.checkInOtp!
                                    : 'بانتظار رمز الخادم')
                                : ((selected.checkOutOtp ?? '')
                                        .trim()
                                        .isNotEmpty
                                    ? selected.checkOutOtp!
                                    : 'بانتظار رمز الخادم'),
                            title: selected.canCheckIn
                                ? 'رمز تسليم الشقة للمستأجر (Check-In)'
                                : 'رمز إخلاء الطرف ورد التأمين (Check-Out)',
                            subtitle: selected.canCheckIn
                                ? 'أظهر هذا الرمز أو الرقم للمستأجر عند باب الشقة ليقوم بتوثيقه من حسابه. لا يمكن تفعيل الاستلام بدون موافقة الطرفين.'
                                : 'لا تُظهر هذا الرمز للمستأجر إلا بعد معاينة الشقة والتأكد من سلامتها واستلام المفتاح.',
                            accentColor: selected.canCheckIn
                                ? AppTheme.primaryColor
                                : AppTheme.successColor,
                            size: 190,
                          )
                        else
                          RahalLuxuryCard(
                            borderColor: (selected.canCheckIn
                                    ? AppTheme.primaryColor
                                    : AppTheme.successColor)
                                .withValues(alpha: 0.35),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  selected.canCheckIn
                                      ? 'توثيق استلام الشقة من صاحب الشقة'
                                      : 'توثيق المغادرة وإخلاء الطرف من صاحب الشقة',
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  selected.canCheckIn
                                      ? 'اطلب من صاحب الشقة إظهار رمز QR أو كود الاستلام المكون من 6 أرقام من هاتفه وأدخله هنا لتأكيد الاستلام.'
                                      : 'بعد فحص الشقة وتسليم المفتاح، اطلب كود المغادرة أو امسح رمز QR من هاتف صاحب الشقة لاسترداد التأمين فوراً.',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: AppTheme.textSecondary,
                                    height: 1.45,
                                  ),
                                ),
                                const SizedBox(height: 12),
                                OutlinedButton.icon(
                                  onPressed: _isSubmitting
                                      ? null
                                      : () async {
                                          final messenger =
                                              ScaffoldMessenger.of(context);
                                          final scanned = await Navigator.of(
                                            context,
                                          ).push<String>(
                                            MaterialPageRoute<String>(
                                              builder: (_) =>
                                                  const QrCameraScannerScreen(),
                                            ),
                                          );
                                          if (scanned != null &&
                                              scanned.trim().isNotEmpty &&
                                              mounted) {
                                            setState(() {
                                              _codeController.text =
                                                  scanned.trim();
                                            });
                                            messenger
                                              ..hideCurrentSnackBar()
                                              ..showSnackBar(
                                                const SnackBar(
                                                  content: Text(
                                                    'تم مسح رمز QR بنجاح — اضغط تأكيد لإتمام المصافحة.',
                                                  ),
                                                  backgroundColor:
                                                      AppTheme.successColor,
                                                ),
                                              );
                                          }
                                        },
                                  icon: const Icon(
                                    LucideIcons.scanQrCode,
                                    size: 16,
                                  ),
                                  label: const Text('مسح رمز QR بالكاميرا'),
                                ),
                                const SizedBox(height: 10),
                                Row(
                                  children: [
                                    Expanded(
                                      child: TextField(
                                        controller: _codeController,
                                        enabled: !_isSubmitting,
                                        decoration: const InputDecoration(
                                          labelText:
                                              'كود صاحب الشقة أو QR الممسوح',
                                          hintText:
                                              'أدخل الرقم (6 أرقام) أو الصق QR Token',
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    OutlinedButton.icon(
                                      onPressed: _isSubmitting
                                          ? null
                                          : () async {
                                              final clip =
                                                  await Clipboard.getData(
                                                'text/plain',
                                              );
                                              final pasted =
                                                  clip?.text?.trim() ?? '';
                                              if (pasted.isNotEmpty) {
                                                _codeController.text = pasted;
                                              }
                                            },
                                      icon: const Icon(
                                        LucideIcons.clipboardPaste,
                                        size: 15,
                                      ),
                                      label: const Text('لصق'),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 12),
                                RahalGradientButton(
                                  label: selected.canCheckIn
                                      ? 'تأكيد مصافحة الاستلام #1'
                                      : 'تأكيد مصافحة المغادرة #2',
                                  icon: LucideIcons.shieldCheck,
                                  isLoading: _isSubmitting,
                                  gradient: selected.canCheckIn
                                      ? AppTheme.primaryButtonGradient
                                      : AppTheme.brandAccentGradient,
                                  onPressed: _isSubmitting
                                      ? null
                                      : () => _verifySelected(selected!),
                                ),
                              ],
                            ),
                          ),
                      ] else
                        RahalLuxuryCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              RahalTrustBadge(
                                variant: RahalBadgeVariant.warning,
                                label:
                                    'حالة الحجز الحالية: ${selected.statusLabelAr}',
                              ),
                              const SizedBox(height: 10),
                              const Text(
                                'لا يتطلب هذا الحجز مصافحة QR/OTP في هذه المرحلة. يمكنك متابعة كافة التفاصيل والضمان من مركز الإقامة النشطة.',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: AppTheme.textSecondary,
                                  height: 1.5,
                                ),
                              ),
                            ],
                          ),
                        ),
                      const SizedBox(height: 14),
                      OutlinedButton.icon(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) => ActiveStayHubScreen(
                                initialBooking: selected!,
                                isHostView: isBookingOwner,
                              ),
                            ),
                          );
                        },
                        icon: const Icon(LucideIcons.externalLink),
                        label: const Text('فتح مركز الإقامة النشطة والتفاصيل الكاملة'),
                      ),
                      const SizedBox(height: 24),
                      const RahalGlobalFooter(),
                    ],
                  ),
      ),
    );
  }
}
