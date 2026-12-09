import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_1_auth_kyc_notifications/presentation/kyc_wizard_screen.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import '../../member_4_host_contracts_handover/logic/host_contracts_handover_cubit.dart';
import '../../member_5_wallet_disputes_verify/data/wallet_disputes_verify_data.dart';
import '../../member_5_wallet_disputes_verify/presentation/wallet_hub_screen.dart';
import '../data/bookings_engine_data.dart';
import '../logic/bookings_engine_cubit.dart';

// --- Merged from booking_request_screen.dart ---
// شاشة في ميزة الحجوزات والضمان والتسليم (BookingRequestScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة طلب الحجز وتوقيع العقد الرقمي المطابقة لتصميم `frontend/src/app/checkout/page.tsx`.
/// Escrow Checkout Screen mirroring React promo coupon, CSR discount, payment method & Law No. 4/1996 contract signing.
class BookingRequestScreen extends StatefulWidget {
  final PropertyModel property;
  final DateTime? initialCheckInDate;
  final DateTime? initialCheckOutDate;

  const BookingRequestScreen({
    super.key,
    required this.property,
    this.initialCheckInDate,
    this.initialCheckOutDate,
  });

  @override
  State<BookingRequestScreen> createState() => _BookingRequestScreenState();
}

class _BookingRequestScreenState extends State<BookingRequestScreen> {
  final _formKey = GlobalKey<FormState>();
  final _purposeController = TextEditingController();
  final _couponController = TextEditingController();

  late DateTime _checkInDate;
  late DateTime _checkOutDate;
  int _companionsCount = 1;
  int _roomsBooked = 1;
  bool _isSubmitting = false;
  String? _dateValidationError;

  String _paymentMethod = 'WALLET';
  String _occupantRelation = 'لنفسي';
  bool _acceptedLegalLiability = false;
  bool _applyCsrSubsidy = false;
  bool _contractAccepted = false;
  String _contractTemplateText = '';
  FinancialConfigModel? _financialConfig;
  bool _isValidatingCoupon = false;
  CouponValidationModel? _couponValidation;
  String? _couponError;
  Set<String> _unavailableDates = const {};
  WalletSummaryModel? _walletSummary;
  bool _isLoadingWallet = true;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final initIn = widget.initialCheckInDate != null
        ? DateTime(
            widget.initialCheckInDate!.year,
            widget.initialCheckInDate!.month,
            widget.initialCheckInDate!.day,
          )
        : null;
    final initOut = widget.initialCheckOutDate != null
        ? DateTime(
            widget.initialCheckOutDate!.year,
            widget.initialCheckOutDate!.month,
            widget.initialCheckOutDate!.day,
          )
        : null;
    _checkInDate = (initIn != null && !initIn.isBefore(today))
        ? initIn
        : today.add(const Duration(days: 1));
    _checkOutDate = (initOut != null && initOut.isAfter(_checkInDate))
        ? initOut
        : _checkInDate.add(const Duration(days: 3));
    _applyCsrSubsidy = widget.property.isCsrSupported;
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadContractTemplate());
  }

  @override
  void dispose() {
    _purposeController.dispose();
    _couponController.dispose();
    super.dispose();
  }

  Future<void> _loadContractTemplate() async {
    if (!mounted) return;
    final bookingRepo = context.read<BookingRepository>();
    final walletRepo = context.read<WalletRepository>();
    final propertyRepo = context.read<PropertyRepository>();
    try {
      final text = await bookingRepo.getContractTemplateText();
      if (mounted && text.trim().isNotEmpty) {
        setState(() => _contractTemplateText = text);
      }
    } catch (e) {
      debugPrint('BookingRequestScreen contract template load notice: $e');
    }
    try {
      final cfg = await walletRepo.getFinancialConfig();
      if (mounted) {
        setState(() => _financialConfig = cfg);
      }
    } catch (e) {
      debugPrint('BookingRequestScreen financial config load notice: $e');
    }
    try {
      final wallet = await walletRepo.getMyWallet();
      if (mounted) {
        setState(() {
          _walletSummary = wallet;
          _isLoadingWallet = false;
        });
      }
    } catch (e) {
      debugPrint('BookingRequestScreen wallet load notice: $e');
      if (mounted) {
        setState(() => _isLoadingWallet = false);
      }
    }
    try {
      final days = await propertyRepo.getPropertyAvailability(widget.property.id);
      if (mounted) {
        setState(() {
          _unavailableDates = {
            for (final d in days)
              if (!d.isAvailable) d.date,
          };
          _validateDates();
        });
      }
    } catch (e) {
      debugPrint('BookingRequestScreen availability load notice: $e');
    }
  }

  int get _nightsCount => _checkOutDate.difference(_checkInDate).inDays;

  double get _totalRent =>
      (_nightsCount > 0 ? _nightsCount : 0) *
      widget.property.nightlyPrice *
      _roomsBooked;

  double get _computedBasePlatformFee {
    final cfg = _financialConfig;
    final rate = cfg?.commissionValue ?? 8.0;
    final type = (cfg?.commissionType ?? 'PERCENTAGE').toUpperCase();
    final nights = _nightsCount > 0 ? _nightsCount : 1;
    switch (type) {
      case 'FIXED':
        return rate;
      case 'FIXED_PER_NIGHT':
      case 'DAILY_FIXED':
        return rate * nights;
      default:
        return double.parse(((_totalRent * rate) / 100).toStringAsFixed(2));
    }
  }

  double get _computedCsrDiscount {
    final cfg = _financialConfig;
    if (!_applyCsrSubsidy ||
        !widget.property.isCsrSupported ||
        (cfg != null && !cfg.csrDiscountEnabled)) {
      return 0;
    }
    final baseFee = _computedBasePlatformFee;
    final val = cfg?.csrDiscountPercent ??
        (widget.property.csrDiscountPercent > 0
            ? widget.property.csrDiscountPercent.toDouble()
            : 35.0);
    final discType = (cfg?.csrCommissionDiscountType ?? 'PERCENTAGE').toUpperCase();
    if (discType == 'FIXED') {
      return val > baseFee ? baseFee : double.parse(val.toStringAsFixed(2));
    }
    return double.parse(((baseFee * val) / 100).toStringAsFixed(2));
  }

  double get _effectivePlatformFee {
    final v = _couponValidation;
    if (v != null && v.isValid) {
      return v.finalPlatformFee;
    }
    final fee = _computedBasePlatformFee - _computedCsrDiscount;
    return fee < 0 ? 0 : fee;
  }

  double get _estimatedTotalWithDeposit {
    // [خطوة 1] حساب إجمالي الضمان (الإيجار × عدد الغرف + رسوم المنصة بعد الدعم/الكوبون + التأمين) بتعقيد O(1).
    final v = _couponValidation;
    if (v != null && v.isValid) {
      return v.totalWithDeposit;
    }
    return _totalRent + _effectivePlatformFee + widget.property.securityDeposit;
  }

  Future<void> _validateCoupon() async {
    final code = _couponController.text.trim();
    if (code.isEmpty) {
      setState(() {
        _couponValidation = null;
        _couponError = 'أدخل كود الخصم أولاً (مثال: RAHAL50 أو WELCOME100)';
      });
      return;
    }
    setState(() {
      _isValidatingCoupon = true;
      _couponError = null;
    });
    try {
      final res = await context.read<BookingRepository>().validateCoupon(
            code: code,
            propertyId: widget.property.id,
            nightsCount: _nightsCount > 0 ? _nightsCount : 1,
            applyCsrDiscount: _applyCsrSubsidy,
          );
      if (!mounted) return;
      setState(() {
        _couponValidation = res.isValid ? res : null;
        _couponError = res.isValid ? null : (res.notesAr.isNotEmpty ? res.notesAr : 'كود الخصم غير صالح');
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _couponValidation = null;
        _couponError = DioClient.extractErrorMessage(e);
      });
    } finally {
      if (mounted) setState(() => _isValidatingCoupon = false);
    }
  }

  String _formatDateApi(DateTime dt) => DateFormat('yyyy-MM-dd').format(dt);

  Future<void> _pickCheckIn() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      initialDate: _checkInDate.isBefore(today) ? today : _checkInDate,
      firstDate: today,
      lastDate: today.add(const Duration(days: 365)),
    );
    if (picked == null || !mounted) return;

    setState(() {
      _checkInDate = DateTime(picked.year, picked.month, picked.day);
      if (!_checkOutDate.isAfter(_checkInDate)) {
        _checkOutDate = _checkInDate.add(const Duration(days: 1));
      }
      _couponValidation = null;
      _couponError = null;
      _validateDates();
    });
  }

  Future<void> _pickCheckOut() async {
    final minOut = _checkInDate.add(const Duration(days: 1));
    final picked = await showDatePicker(
      context: context,
      initialDate: _checkOutDate.isBefore(minOut) ? minOut : _checkOutDate,
      firstDate: minOut,
      lastDate: _checkInDate.add(const Duration(days: 180)),
    );
    if (picked == null || !mounted) return;

    setState(() {
      _checkOutDate = DateTime(picked.year, picked.month, picked.day);
      _couponValidation = null;
      _couponError = null;
      _validateDates();
    });
  }

  bool _validateDates() {
    // [خطوة 2] التحقق من صلاحية نطاق التواريخ [checkIn, checkOut) وخلوه من الأيام المحجوبة بتعقيد O(D) عبر Set.
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);

    if (_checkInDate.isBefore(today)) {
      _dateValidationError = 'لا يمكن اختيار تاريخ وصول في الماضي.';
      return false;
    }
    if (!_checkOutDate.isAfter(_checkInDate)) {
      _dateValidationError =
          'تاريخ المغادرة يجب أن يكون بعد تاريخ الوصول بيوم واحد على الأقل.';
      return false;
    }
    var cursor = DateTime(
      _checkInDate.year,
      _checkInDate.month,
      _checkInDate.day,
    );
    final end = DateTime(
      _checkOutDate.year,
      _checkOutDate.month,
      _checkOutDate.day,
    );
    while (cursor.isBefore(end)) {
      final apiDate = _formatDateApi(cursor);
      if (_unavailableDates.contains(apiDate)) {
        _dateValidationError =
            'التاريخ $apiDate محجوز مسبقاً أو محجوب من المضيف. يرجى اختيار فترة متاحة.';
        return false;
      }
      cursor = cursor.add(const Duration(days: 1));
    }
    _dateValidationError = null;
    return true;
  }

  Future<void> _submitBooking() async {
    if (_isSubmitting) return;
    // [خطوة 3] التحقق من النموذج والتواريخ والموافقة الصريحة على بنود العقد الإيجاري الرقمي.
    final validForm = _formKey.currentState?.validate() ?? false;
    final validDates = _validateDates();
    setState(() {});
    if (!validForm || !validDates) return;
    if (!_contractAccepted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text(
              'يجب الموافقة على بنود العقد الإيجاري الرقمي قبل إتمام تفويض الضمان.',
            ),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      return;
    }

    // [خطوة 4] إلزام إقرار المسؤولية القانونية الكاملة عند الحجز لوحدة مقيدة الجمهور أو بالوكالة (ولي الأمر).
    final isRestrictedOrProxy =
        widget.property.targetAudience != 'ALL' ||
        widget.property.allowedGender != 'any' ||
        _occupantRelation != 'لنفسي';
    if (isRestrictedOrProxy && !_acceptedLegalLiability) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text(
              'يرجى تفعيل إقرار المسؤولية القانونية لفئة الوحدة / الحجز بالوكالة أولاً.',
            ),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      return;
    }

    setState(() => _isSubmitting = true);

    // [خطوة 5] إرسال طلب الحجز عبر BookingCubit مع تمرير عدد الغرف (MULTI_ROOM) وإقرار المسؤولية ومفتاح عدم التكرار.
    final errorMessage = await context.read<BookingCubit>().requestBooking(
          propertyId: widget.property.id,
          checkInDate: _formatDateApi(_checkInDate),
          checkOutDate: _formatDateApi(_checkOutDate),
          companionsCount: _companionsCount,
          roomsBooked: _roomsBooked,
          guestPurpose: _purposeController.text.trim(),
          paymentMethod: _paymentMethod,
          applyCsrSubsidy: _applyCsrSubsidy,
          occupantRelation: _occupantRelation,
          acceptedLegalLiability:
              isRestrictedOrProxy ? _acceptedLegalLiability : true,
          promoCouponCode: _couponValidation?.isValid == true
              ? _couponValidation!.code
              : (_couponController.text.trim().isNotEmpty
                  ? _couponController.text.trim().toUpperCase()
                  : null),
        );

    if (!mounted) return;
    setState(() => _isSubmitting = false);

    if (errorMessage == null) {
      context.read<AuthCubit>().refreshProfileSilently();
      context.read<PropertyCubit>().refresh();
      final hostCubit = context.read<HostCubit>();
      if (hostCubit.state is! HostInitial) {
        hostCubit.loadDashboard();
      }
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text(
              'تم إرسال طلب الحجز بنجاح! يمكنك متابعته من تبويب حجوزاتي.',
            ),
            backgroundColor: AppTheme.successColor,
          ),
        );
      Navigator.of(context).popUntil((route) => route.isFirst);
    } else {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(errorMessage),
            backgroundColor: AppTheme.errorColor,
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final property = widget.property;
    final authState = context.watch<AuthCubit>().state;
    final needsKyc =
        authState is AuthAuthenticated && !authState.user.isKycVerified;

    return Scaffold(
      appBar: AppBar(title: const Text('تأكيد طلب الحجز')),
      body: ResponsiveConstrainedBox(
        maxWidth: 780,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const RahalHeaderBanner(
              badgeText: 'حجز موثق بخطوات بسيطة',
              badgeIcon: LucideIcons.calendarDays,
              title: 'تقديم طلب حجز الوحدة',
              subtitle:
                  'حدد تواريخ الوصول والمغادرة وراجع ملخص التكلفة قبل إرسال الطلب للمضيف.',
            ),
            if (needsKyc) ...[
              const SizedBox(height: 12),
              RahalLuxuryCard(
                backgroundColor: AppTheme.warningTint,
                borderColor: AppTheme.warningBorder,
                padding: const EdgeInsets.all(14),
                child: Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  alignment: WrapAlignment.spaceBetween,
                  children: [
                    const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          LucideIcons.shieldAlert,
                          color: AppTheme.warningColor,
                          size: 20,
                        ),
                        SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            'يتطلب تأكيد الحجز توثيق هويتك بالرقم القومي (KYC) أولاً لحماية الطرفين.',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.textPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                    ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.warningColor,
                      ),
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => const KycWizardScreen(),
                          ),
                        );
                      },
                      icon: const Icon(LucideIcons.shieldCheck, size: 15),
                      label: const Text('وثّق هويتك الآن'),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            RahalLuxuryCard(
              backgroundColor: AppTheme.iceBackground,
              borderColor: AppTheme.borderSkyStrong,
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  SafeNetworkImage(
                    imagePath: property.primaryImage,
                    width: 86,
                    height: 86,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          property.title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 15,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${property.governorateAr} • ${property.safeZoneName}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTheme.textSecondary,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          '${property.nightlyPrice.toStringAsFixed(0)} ج.م / ليلة',
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            color: AppTheme.primaryColor,
                            fontSize: 14,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            RahalLuxuryCard(
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'تواريخ الإقامة وعدد الأفراد',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: _DateSelectorBox(
                            label: 'تاريخ الوصول',
                            dateText: _formatDateApi(_checkInDate),
                            onTap: _isSubmitting ? null : _pickCheckIn,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: _DateSelectorBox(
                            label: 'تاريخ المغادرة',
                            dateText: _formatDateApi(_checkOutDate),
                            onTap: _isSubmitting ? null : _pickCheckOut,
                          ),
                        ),
                      ],
                    ),
                    if (_unavailableDates.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: AppTheme.warningTint,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.warningBorder),
                        ),
                        child: Text(
                          'تواريخ غير متاحة خلال الفترة القادمة: ${(_unavailableDates.toList()..sort()).take(5).join(' • ')}${_unavailableDates.length > 5 ? ' ...' : ''}',
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: AppTheme.warningColor,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ],
                    if (_dateValidationError != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.errorTint,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: AppTheme.errorBorder),
                        ),
                        child: Text(
                          _dateValidationError!,
                          style: const TextStyle(
                            color: AppTheme.errorColor,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: AppTheme.iceBackground,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'عدد الأفراد / النزلاء',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 13.5,
                                  ),
                                ),
                                Text(
                                  'الحد الأقصى للوحدة: ${property.maxOccupants} أفراد',
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    color: AppTheme.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          IconButton.outlined(
                            onPressed: !_isSubmitting && _companionsCount > 1
                                ? () => setState(() => _companionsCount--)
                                : null,
                            icon: const Icon(LucideIcons.minus),
                          ),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            child: Text(
                              '$_companionsCount',
                              style: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          IconButton.outlined(
                            onPressed: !_isSubmitting &&
                                    _companionsCount < property.maxOccupants
                                ? () => setState(() => _companionsCount++)
                                : null,
                            icon: const Icon(LucideIcons.plus),
                          ),
                        ],
                      ),
                    ),
                    if (property.rentalMode == 'MULTI_ROOM' &&
                        property.availableRooms > 1) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 10,
                        ),
                        decoration: BoxDecoration(
                          color: AppTheme.iceBackground,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: AppTheme.borderSkyStrong),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'عدد الغرف المطلوبة',
                                    style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 13.5,
                                    ),
                                  ),
                                  Text(
                                    'المتاح حالياً: ${property.remainingRoomsLabelAr}',
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      color: AppTheme.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton.outlined(
                              onPressed: !_isSubmitting && _roomsBooked > 1
                                  ? () => setState(() {
                                        _roomsBooked--;
                                        _couponValidation = null;
                                        _couponError = null;
                                      })
                                  : null,
                              icon: const Icon(LucideIcons.minus),
                            ),
                            Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 12),
                              child: Text(
                                '$_roomsBooked',
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            IconButton.outlined(
                              onPressed: !_isSubmitting &&
                                      _roomsBooked < property.availableRooms
                                  ? () => setState(() {
                                        _roomsBooked++;
                                        _couponValidation = null;
                                        _couponError = null;
                                      })
                                  : null,
                              icon: const Icon(LucideIcons.plus),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _purposeController,
                      enabled: !_isSubmitting,
                      maxLines: 2,
                      decoration: const InputDecoration(
                        labelText: 'الغرض من الإقامة (اختياري)',
                        hintText:
                            'مثال: دراسة جامعية / تدريب عملي / مرافقة مريض',
                        prefixIcon: Icon(
                          LucideIcons.fileText,
                          color: AppTheme.primaryColor,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    // Promo Coupon Section
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'كود الخصم الترويجي والدعم المجتمعي (اختياري)',
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _couponController,
                                  enabled: !_isSubmitting && !_isValidatingCoupon,
                                  textCapitalization:
                                      TextCapitalization.characters,
                                  decoration: const InputDecoration(
                                    hintText: 'مثال: RAHAL50 أو WELCOME100',
                                    isDense: true,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              OutlinedButton(
                                onPressed: (_isSubmitting || _isValidatingCoupon)
                                    ? null
                                    : _validateCoupon,
                                child: _isValidatingCoupon
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                        ),
                                      )
                                    : const Text('تطبيق'),
                              ),
                            ],
                          ),
                          if (_couponError != null) ...[
                            const SizedBox(height: 6),
                            Text(
                              _couponError!,
                              style: const TextStyle(
                                color: AppTheme.errorColor,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                          if (_couponValidation?.isValid == true) ...[
                            const SizedBox(height: 8),
                            RahalTrustBadge(
                              variant: RahalBadgeVariant.verified,
                              label:
                                  'تم تفعيل ${_couponValidation!.code}: خصم ${_couponValidation!.couponDiscountAmount.toStringAsFixed(0)} ج.م',
                            ),
                          ],
                          Material(
                            type: MaterialType.transparency,
                            child: SwitchListTile(
                              contentPadding: EdgeInsets.zero,
                              activeThumbColor: AppTheme.successColor,
                              title: const Text(
                                'تفعيل مبادرة الدعم الطلابي / CSR',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              subtitle: widget.property.isCsrSupported
                                  ? Text(
                                      'وحدة مدعومة (${widget.property.csrDiscountPercent}% تخفيض من رسوم الخدمة)',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: AppTheme.successColor,
                                      ),
                                    )
                                  : const Text(
                                      'هذه الوحدة غير مشمولة حالياً ببرنامج الدعم المجتمعي (CSR)',
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: AppTheme.textSecondary,
                                      ),
                                    ),
                              value: widget.property.isCsrSupported && _applyCsrSubsidy,
                              onChanged: (_isSubmitting || !widget.property.isCsrSupported)
                                  ? null
                                  : (v) => setState(() {
                                        _applyCsrSubsidy = v;
                                        _couponValidation = null;
                                        _couponError = null;
                                      }),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    // Payment Method Selector
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'وسيلة دفع وتفويض الضمان المالي',
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Builder(
                            builder: (context) {
                              MetaOptionsModel? metaOptions;
                              try {
                                metaOptions = context
                                    .watch<MetaCubit>()
                                    .state
                                    .maybeOptions;
                              } catch (_) {}
                              final paymentMethods =
                                  metaOptions?.paymentMethods ?? const [];
                              if (paymentMethods.isEmpty) {
                                return const Text(
                                  'جاري تحميل وسائل الدفع المعتمدة من الخادم...',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: AppTheme.textSecondary,
                                  ),
                                );
                              }
                              return Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: paymentMethods
                                    .map(
                                      (method) => ChoiceChip(
                                        label: Text(method.labelAr),
                                        selected:
                                            _paymentMethod == method.value,
                                        onSelected: _isSubmitting
                                            ? null
                                            : (_) => setState(
                                                  () => _paymentMethod =
                                                      method.value,
                                                ),
                                      ),
                                    )
                                    .toList(),
                              );
                            },
                          ),
                          if (!_isLoadingWallet && _walletSummary != null) ...[
                            const SizedBox(height: 10),
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: AppTheme.iceBackground,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: AppTheme.borderSkyStrong,
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Text(
                                    'رصيد المحفظة المتاح: ${_walletSummary!.availableBalance.toStringAsFixed(0)} ج.م • الضمان المحجوز: ${_walletSummary!.escrowHeldBalance.toStringAsFixed(0)} ج.م',
                                    style: const TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: AppTheme.primaryDark,
                                    ),
                                  ),
                                  if (_walletSummary!.availableBalance <
                                      _estimatedTotalWithDeposit) ...[
                                    const SizedBox(height: 6),
                                    Text(
                                      'الرصيد المتاح لا يكفي لتغطية إجمالي الضمان (${(_estimatedTotalWithDeposit - _walletSummary!.availableBalance).toStringAsFixed(0)} ج.م فرق مطلوب). يرجى شحن محفظة رحال أولاً لإتمام الحجز بأمان.',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                        color: AppTheme.errorColor,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Align(
                                      alignment:
                                          AlignmentDirectional.centerStart,
                                      child: OutlinedButton.icon(
                                        onPressed: () async {
                                          final walletRepo =
                                              this.context.read<WalletRepository>();
                                          await Navigator.of(this.context).push(
                                            MaterialPageRoute<void>(
                                              builder: (_) =>
                                                  const WalletHubScreen(),
                                            ),
                                          );
                                          if (!mounted) return;
                                          try {
                                            final freshWallet = await walletRepo
                                                .getMyWallet();
                                            if (mounted) {
                                              setState(() => _walletSummary =
                                                  freshWallet);
                                            }
                                          } catch (_) {}
                                        },
                                        icon: const Icon(
                                          LucideIcons.wallet,
                                          size: 15,
                                        ),
                                        label: const Text('شحن المحفظة الآن'),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: AppTheme.iceBackground,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'ملخص التكلفة والضمان المالي (Escrow)',
                            style: TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 10),
                          _SummaryRow(
                            label: 'عدد الليالي',
                            value: '$_nightsCount ليالٍ',
                          ),
                          const SizedBox(height: 6),
                          _SummaryRow(
                            label: 'قيمة الإيجار الأساسي',
                            value: '${_totalRent.toStringAsFixed(0)} ج.م',
                          ),
                          const SizedBox(height: 6),
                          _SummaryRow(
                            label: _couponValidation != null
                                ? 'رسوم الخدمة بعد الخصم'
                                : 'رسوم حماية المنصة',
                            value:
                                '${_effectivePlatformFee.toStringAsFixed(0)} ج.م',
                          ),
                          if (_couponValidation == null &&
                              _computedCsrDiscount > 0) ...[
                            const SizedBox(height: 6),
                            _SummaryRow(
                              label: 'خصم المبادرة الطلابية CSR',
                              value:
                                  '-${_computedCsrDiscount.toStringAsFixed(0)} ج.م',
                            ),
                          ],
                          if (_couponValidation != null) ...[
                            if (_couponValidation!.couponDiscountAmount > 0) ...[
                              const SizedBox(height: 6),
                              _SummaryRow(
                                label: 'خصم الكوبون (${_couponValidation!.code})',
                                value:
                                    '-${_couponValidation!.couponDiscountAmount.toStringAsFixed(0)} ج.م',
                              ),
                            ],
                            if (_couponValidation!.csrDiscountAmount > 0) ...[
                              const SizedBox(height: 6),
                              _SummaryRow(
                                label: 'خصم المبادرة الطلابية CSR',
                                value:
                                    '-${_couponValidation!.csrDiscountAmount.toStringAsFixed(0)} ج.م',
                              ),
                            ],
                          ],
                          if (property.securityDeposit > 0) ...[
                            const SizedBox(height: 6),
                            _SummaryRow(
                              label: 'مبلغ التأمين المسترد',
                              value:
                                  '${property.securityDeposit.toStringAsFixed(0)} ج.م',
                            ),
                          ],
                          const Divider(height: 20),
                          _SummaryRow(
                            label: 'إجمالي المبلغ المطلوب بالضمان',
                            value:
                                '${_estimatedTotalWithDeposit.toStringAsFixed(0)} ج.م',
                            isHighlighted: true,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: AppTheme.iceBackground,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'صفة شاغل الوحدة (شخصي أو بالوكالة لولي الأمر):',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 8),
                          DropdownButtonFormField<String>(
                            initialValue: _occupantRelation,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              isDense: true,
                              filled: true,
                              fillColor: Colors.white,
                            ),
                            items: const [
                              DropdownMenuItem(
                                value: 'لنفسي',
                                child: Text('لنفسي (المستأجر المباشر)'),
                              ),
                              DropdownMenuItem(
                                value: 'لابنتي',
                                child: Text('لابنتي (حجز ولي أمر بالوكالة)'),
                              ),
                              DropdownMenuItem(
                                value: 'لابني',
                                child: Text('لابني (حجز ولي أمر بالوكالة)'),
                              ),
                              DropdownMenuItem(
                                value: 'قريب',
                                child: Text('قريب / أحد أفراد الأسرة'),
                              ),
                              DropdownMenuItem(
                                value: 'لمريض مرافق بالعلاج',
                                child: Text('لمريض مرافق بالعلاج'),
                              ),
                              DropdownMenuItem(
                                value: 'لعائلتي',
                                child: Text('لعائلتي'),
                              ),
                            ],
                            onChanged: _isSubmitting
                                ? null
                                : (val) {
                                    if (val != null) {
                                      setState(() => _occupantRelation = val);
                                    }
                                  },
                          ),
                          if (widget.property.targetAudience != 'ALL' ||
                              widget.property.allowedGender != 'any' ||
                              _occupantRelation != 'لنفسي') ...[
                            const SizedBox(height: 8),
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: AppTheme.warningColor
                                    .withValues(alpha: 0.08),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: AppTheme.warningColor
                                      .withValues(alpha: 0.35),
                                ),
                              ),
                              child: Text(
                                'تنبيه وإقرار مسؤولية قانونية: هذه الوحدة مخصصة لفئة (${widget.property.targetAudienceLabelAr}). يُسمح لك بإتمام الحجز (مثل حجز ولي الأمر لابنه أو ابنته) بالاتفاق المباشر مع المالك، وتخلي المنصة مسؤوليتها تماماً. بإتمام الحجز، تقر بأنك بصفتك المستأجر المتعاقد تتحمل المسؤولية القانونية الكاملة عن أي مخالفة أو نزاع قد ينشأ.',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  height: 1.5,
                                  fontWeight: FontWeight.w600,
                                  color: AppTheme.textPrimary,
                                ),
                              ),
                            ),
                            const SizedBox(height: 6),
                            Material(
                              type: MaterialType.transparency,
                              child: CheckboxListTile(
                                contentPadding: EdgeInsets.zero,
                                controlAffinity: ListTileControlAffinity.leading,
                                activeColor: AppTheme.successColor,
                                value: _acceptedLegalLiability,
                                onChanged: _isSubmitting
                                    ? null
                                    : (val) => setState(
                                          () => _acceptedLegalLiability =
                                              val ?? false,
                                        ),
                                title: Text(
                                  'أقر بالمسؤولية القانونية الكاملة عن التزام شاغل الوحدة بضوابط الفئة (${widget.property.targetAudienceLabelAr}) وصفة الإشغال ($_occupantRelation).',
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    if (widget.property.houseRules.isNotEmpty) ...[
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFFBEB),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0xFFFCD34D)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              'شروط خاصة من المالك — بالاتفاق بين الطرفين — غير ملزمة كقانون منصة (${widget.property.houseRules.length}):',
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF92400E),
                              ),
                            ),
                            const SizedBox(height: 6),
                            ...widget.property.houseRules.asMap().entries.map(
                              (entry) => Padding(
                                padding: const EdgeInsets.only(bottom: 4),
                                child: Text(
                                  '${entry.key + 1}. ${entry.value}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: AppTheme.textPrimary,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            const Text(
                              'هذه الشروط خاصة بالاتفاق المباشر بين المالك والمستأجر وتُحفظ كنسخة مرجعية فقط؛ ولا تُعد بديلاً عن شروط وأحكام المنصة القانونية.',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: Color(0xFFB45309),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                    ],
                    // Digital Contract Preview & Acceptance
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: AppTheme.scaffoldBackground,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: AppTheme.slateBorder),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Row(
                            children: [
                              Icon(
                                LucideIcons.gavel,
                                size: 18,
                                color: AppTheme.primaryDark,
                              ),
                              SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  'العقد الإيجاري الرقمي (قانون 4 لسنة 1996)',
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxHeight: 110),
                            child: SingleChildScrollView(
                              child: Text(
                                _contractTemplateText.isEmpty
                                    ? 'جاري تحميل بنود العقد الإيجاري من الخادم...'
                                    : _contractTemplateText,
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: AppTheme.textSecondary,
                                  height: 1.55,
                                ),
                              ),
                            ),
                          ),
                          const Divider(height: 16),
                          Material(
                            type: MaterialType.transparency,
                            child: CheckboxListTile(
                              contentPadding: EdgeInsets.zero,
                              controlAffinity: ListTileControlAffinity.leading,
                              activeColor: AppTheme.primaryColor,
                              value: _contractAccepted,
                              onChanged: _isSubmitting
                                  ? null
                                  : (val) => setState(
                                        () => _contractAccepted = val ?? false,
                                      ),
                              title: const Text(
                                'أقر بقراءة بنود العقد والموافقة على توقيعه رقمياً وتفويض حجز الضمان المالي.',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                    RahalGradientButton(
                      label: _isSubmitting
                          ? 'جاري توثيق العقد وإرسال الطلب...'
                          : 'توقيع العقد وإرسال طلب الحجز',
                      icon: LucideIcons.shieldCheck,
                      isLoading: _isSubmitting,
                      gradient: AppTheme.brandAccentGradient,
                      onPressed: _submitBooking,
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}

class _DateSelectorBox extends StatelessWidget {
  final String label;
  final String dateText;
  final VoidCallback? onTap;

  const _DateSelectorBox({
    required this.label,
    required this.dateText,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppTheme.iceBackground,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppTheme.borderSkyStrong),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                color: AppTheme.textSecondary,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 5),
            Row(
              children: [
                const Icon(
                  LucideIcons.calendar,
                  size: 16,
                  color: AppTheme.primaryColor,
                ),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    dateText,
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 14,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  final String label;
  final String value;
  final bool isHighlighted;

  const _SummaryRow({
    required this.label,
    required this.value,
    this.isHighlighted = false,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Expanded(
          child: Text(
            label,
            style: TextStyle(
              fontSize: isHighlighted ? 14.5 : 13,
              fontWeight: isHighlighted ? FontWeight.w800 : FontWeight.w600,
              color:
                  isHighlighted ? AppTheme.textPrimary : AppTheme.textSecondary,
            ),
          ),
        ),
        const SizedBox(width: 8),
        Text(
          value,
          style: TextStyle(
            fontSize: isHighlighted ? 17 : 13.5,
            fontWeight: FontWeight.w800,
            color: isHighlighted ? AppTheme.primaryColor : AppTheme.textPrimary,
          ),
        ),
      ],
    );
  }
}
