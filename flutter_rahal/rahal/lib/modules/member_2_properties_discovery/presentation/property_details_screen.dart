import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../../core/widgets/rahal_video_player_widget.dart';
import '../../../core/widgets/safe_zone_map_widget.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_1_auth_kyc_notifications/presentation/public_user_profile_screen.dart';
import '../../member_3_bookings_engine/presentation/booking_request_screen.dart';
import '../../member_4_host_contracts_handover/presentation/sanitized_chat_widget.dart';
import '../../member_6_admin_governance/logic/admin_governance_cubit.dart';
import '../data/properties_discovery_data.dart';
import 'property_widgets.dart';

// --- Merged from property_details_screen.dart ---
// شاشة في ميزة الشقق والوحدات السكنية (PropertyDetailsScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة تفاصيل الوحدة السكنية المطابقة لـ `frontend/src/app/properties/[id]/page.tsx`.
/// Property details view mirroring React gallery framing, trust badges, and sticky booking CTA.
class PropertyDetailsScreen extends StatefulWidget {
  final PropertyModel property;

  const PropertyDetailsScreen({
    super.key,
    required this.property,
  });

  @override
  State<PropertyDetailsScreen> createState() => _PropertyDetailsScreenState();
}

class _PropertyDetailsScreenState extends State<PropertyDetailsScreen> {
  late PropertyModel _property;
  int _activeImageIndex = 0;
  late final PageController _galleryPageController;

  @override
  void initState() {
    super.initState();
    _property = widget.property;
    _galleryPageController = PageController();
    _refreshProperty();
  }

  @override
  void dispose() {
    _galleryPageController.dispose();
    super.dispose();
  }

  void _openFullScreenGallery(List<String> images, int initialIndex) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => _FullScreenGalleryScreen(
          images: images,
          initialIndex: initialIndex,
        ),
      ),
    );
  }

  @override
  void didUpdateWidget(covariant PropertyDetailsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.property.id != widget.property.id) {
      _property = widget.property;
      _activeImageIndex = 0;
      _refreshProperty();
    }
  }

  Future<void> _refreshProperty() async {
    if (_property.id.isEmpty) return;
    try {
      final fresh = await context
          .read<PropertyRepository>()
          .getPropertyById(_property.id);
      if (!mounted) return;
      setState(() {
        _property = fresh;
      });
    } catch (e) {
      debugPrint('PropertyDetailsScreen._refreshProperty error: $e');
    }
  }

  Future<void> _moderateCurrentProperty({required bool approve}) async {
    String notes = approve
        ? 'تمت مراجعة الوحدة واعتمادها للنشر'
        : 'تم رفض الوحدة لعدم استيفاء شروط المراجعة';
    if (!approve) {
      final ctrl = TextEditingController();
      try {
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('رفض / إيقاف الوحدة السكنية'),
            content: TextField(
              controller: ctrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'سبب الرفض أو الملاحظات للمضيف',
                hintText: 'اكتب السبب لإبلاغ المالك...',
              ),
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
                child: const Text('تأكيد الرفض'),
              ),
            ],
          ),
        );
        if (confirmed != true || !mounted) return;
        if (ctrl.text.trim().isNotEmpty) {
          notes = ctrl.text.trim();
        }
      } finally {
        ctrl.dispose();
      }
    }
    if (!mounted) return;
    await context.read<AdminCubit>().moderateProperty(
          propertyId: _property.id,
          approve: approve,
          notes: notes,
        );
    await _refreshProperty();
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            approve
                ? 'تم اعتماد الوحدة السكنية ونشرها بنجاح.'
                : 'تم رفض/إيقاف الوحدة السكنية بنجاح.',
          ),
          backgroundColor:
              approve ? AppTheme.successColor : AppTheme.warningColor,
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final property = _property;
    final cleanImages =
        property.images.where((e) => e.trim().isNotEmpty).toList();
    final images = cleanImages.isNotEmpty
        ? cleanImages
        : (property.imageUrl.trim().isNotEmpty
            ? <String>[property.imageUrl]
            : <String>['']);

    final authState = context.watch<AuthCubit>().state;
    final currentUser =
        authState is AuthAuthenticated ? authState.user : null;
    final isOwnProperty =
        currentUser != null && currentUser.id == property.hostId;
    final isAdminViewer = currentUser != null && currentUser.isAdmin;
    final canModerate = currentUser != null &&
        currentUser.hasAdminPermission('manage_properties');
    final isApprovedAndActive = property.isApproved &&
        property.isActive &&
        property.moderationStatus.toUpperCase() == 'APPROVED';

    return Scaffold(
      appBar: AppBar(
        title: const Text('تفاصيل الوحدة السكنية'),
        actions: [
          IconButton(
            tooltip: 'مشاركة الوحدة',
            icon: const Icon(LucideIcons.share2),
            onPressed: () {
              SharePlus.instance.share(
                ShareParams(
                  text:
                      '${property.title}\n${property.governorateAr} • ${property.nightlyPrice.toStringAsFixed(0)} ج.م/ليلة\n${ApiConstants.serverOrigin}/properties/${property.id}',
                ),
              );
            },
          ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          decoration: const BoxDecoration(
            color: AppTheme.surfaceColor,
            border: Border(top: BorderSide(color: AppTheme.borderColor)),
          ),
          child: ResponsiveConstrainedBox(
            maxWidth: 940,
            shrinkWrapHeight: true,
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${property.nightlyPrice.toStringAsFixed(0)} ج.م / ليلة',
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.primaryColor,
                        ),
                      ),
                      if (property.securityDeposit > 0)
                        Text(
                          'تأمين مسترد: ${property.securityDeposit.toStringAsFixed(0)} ج.م',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTheme.successColor,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                if (isOwnProperty)
                  const RahalTrustBadge(
                    variant: RahalBadgeVariant.warning,
                    label: 'هذه وحدتك السكنية',
                    icon: LucideIcons.home,
                  )
                else if (!isApprovedAndActive)
                  RahalTrustBadge(
                    variant: RahalBadgeVariant.warning,
                    label: property.statusLabelAr,
                    icon: LucideIcons.shieldAlert,
                  )
                else
                  RahalGradientButton(
                    label: 'طلب حجز',
                    icon: LucideIcons.calendarDays,
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) =>
                              BookingRequestScreen(property: property),
                        ),
                      );
                    },
                  ),
              ],
            ),
          ),
        ),
      ),
      body: ResponsiveConstrainedBox(
        maxWidth: 940,
        child: RefreshIndicator(
          onRefresh: _refreshProperty,
          child: ListView(
            padding: const EdgeInsets.all(16),
          children: [
            if (isAdminViewer || (isOwnProperty && !isApprovedAndActive)) ...[
              RahalLuxuryCard(
                borderColor: isApprovedAndActive
                    ? AppTheme.successColor
                    : AppTheme.warningColor,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Icon(
                          isApprovedAndActive
                              ? LucideIcons.shieldCheck
                              : LucideIcons.shieldAlert,
                          size: 18,
                          color: isApprovedAndActive
                              ? AppTheme.successColor
                              : AppTheme.warningColor,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'حالة الاعتماد والمراجعة: ${property.statusLabelAr}',
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if ((property.moderationNotes ?? '').trim().isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        'ملاحظات المراجعة: ${property.moderationNotes}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ],
                    if (isAdminViewer &&
                        (property.hostPhone ?? '').trim().isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        'هاتف المضيف (للإدارة): ${property.hostPhone}',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.primaryDark,
                        ),
                      ),
                    ],
                    if (canModerate) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          if (!isApprovedAndActive)
                            ElevatedButton.icon(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: AppTheme.successColor,
                              ),
                              onPressed: () =>
                                  _moderateCurrentProperty(approve: true),
                              icon: const Icon(LucideIcons.checkCircle2,
                                  size: 16),
                              label: const Text('اعتماد ونشر'),
                            ),
                          if (property.moderationStatus.toUpperCase() !=
                              'REJECTED')
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                foregroundColor: AppTheme.errorColor,
                                side: const BorderSide(
                                    color: AppTheme.errorBorder),
                              ),
                              onPressed: () =>
                                  _moderateCurrentProperty(approve: false),
                              icon: const Icon(LucideIcons.ban, size: 16),
                              label: const Text('رفض مع سبب'),
                            ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                const RahalTrustBadge(
                  variant: RahalBadgeVariant.safeZone,
                  label: 'موقع محمي الخصوصية',
                ),
                RahalTrustBadge(
                  variant: property.hostIsVerified
                      ? RahalBadgeVariant.verified
                      : RahalBadgeVariant.unverified,
                  label: property.hostIsVerified
                      ? 'مالك موثوق الهوية'
                      : 'مالك غير موثوق',
                ),
                if (property.hasElevator)
                  RahalTrustBadge(
                    variant: RahalBadgeVariant.elevator,
                    label: 'أسانسير متاح • الدور ${property.floorNumber}',
                  ),
                RahalTrustBadge(
                  variant: RahalBadgeVariant.trustScore,
                  label: property.hostTrustScore.toStringAsFixed(1),
                ),
                if (property.isCsrSupported)
                  RahalTrustBadge(
                    variant: RahalBadgeVariant.verified,
                    label:
                        'مدعوم بمبادرة الخير CSR (${property.csrDiscountPercent > 0 ? property.csrDiscountPercent : 35}%)',
                    icon: LucideIcons.heartHandshake,
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              property.title,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: AppTheme.textPrimary,
                height: 1.3,
              ),
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                const Icon(
                  LucideIcons.mapPin,
                  size: 18,
                  color: AppTheme.primaryColor,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    '${property.safeZoneName} (${property.governorateAr})',
                    style: const TextStyle(
                      fontSize: 13.5,
                      color: AppTheme.textSecondary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            RahalLuxuryCard(
              padding: const EdgeInsets.all(10),
              child: Column(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(18),
                    child: SizedBox(
                      height: 260,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          PageView.builder(
                            controller: _galleryPageController,
                            itemCount: images.length,
                            onPageChanged: (index) =>
                                setState(() => _activeImageIndex = index),
                            itemBuilder: (context, index) => GestureDetector(
                              onTap: () => _openFullScreenGallery(images, index),
                              child: SafeNetworkImage(
                                imagePath: images[index],
                                width: double.infinity,
                                height: 260,
                              ),
                            ),
                          ),
                          if (images.length > 1)
                            Positioned(
                              top: 10,
                              left: 10,
                              child: GestureDetector(
                                onTap: () => _openFullScreenGallery(
                                  images,
                                  _activeImageIndex,
                                ),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 5,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.black.withValues(alpha: 0.72),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text(
                                    '📷 ${_activeImageIndex + 1} / ${images.length} (تكبير)',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          Positioned(
                            bottom: 12,
                            right: 12,
                            left: 12,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: AppTheme.textPrimary.withValues(alpha: 0.85),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(
                                  color: AppTheme.skyAccent.withValues(alpha: 0.35),
                                ),
                              ),
                              child: const Row(
                                children: [
                                  Icon(
                                    LucideIcons.lock,
                                    size: 15,
                                    color: AppTheme.skyAccent,
                                  ),
                                  SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      'يظهر العنوان الدقيق فور موافقة المضيف وتأكيد الحجز',
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  if (images.length > 1) ...[
                    const SizedBox(height: 10),
                    SizedBox(
                      height: 58,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: images.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 8),
                        itemBuilder: (context, idx) {
                          final active = idx == _activeImageIndex;
                          return GestureDetector(
                            onTap: () {
                              setState(() => _activeImageIndex = idx);
                              _galleryPageController.animateToPage(
                                idx,
                                duration: const Duration(milliseconds: 260),
                                curve: Curves.easeOut,
                              );
                            },
                            child: Container(
                              width: 78,
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: active
                                      ? AppTheme.primaryColor
                                      : AppTheme.borderSkyStrong,
                                  width: active ? 2.5 : 1,
                                ),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: SafeNetworkImage(
                                imagePath: images[idx],
                                width: 78,
                                height: 58,
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            RahalLuxuryCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'وصف الوحدة والمواصفات',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    property.description,
                    style: const TextStyle(
                      fontSize: 13.5,
                      color: AppTheme.textSecondary,
                      height: 1.65,
                    ),
                  ),
                  const Divider(height: 24),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      _DetailChip(
                        icon: LucideIcons.building2,
                        title: 'النوع',
                        value: property.unitTypeLabelAr,
                      ),
                      _DetailChip(
                        icon: LucideIcons.doorOpen,
                        title: 'نظام التأجير',
                        value: property.rentalMode == 'MULTI_ROOM'
                            ? '${property.rentalModeLabelAr} (${property.remainingRoomsLabelAr})'
                            : property.rentalModeLabelAr,
                      ),
                      _DetailChip(
                        icon: LucideIcons.users,
                        title: 'الفئة',
                        value: property.targetAudienceLabelAr,
                      ),
                      _DetailChip(
                        icon: LucideIcons.layers,
                        title: 'الدور',
                        value: 'الدور ${property.floorNumber}',
                      ),
                      _DetailChip(
                        icon: LucideIcons.chevronUp,
                        title: 'المصعد',
                        value: property.hasElevator ? 'متوفر' : 'غير متوفر',
                      ),
                      _DetailChip(
                        icon: LucideIcons.user,
                        title: 'السعة القصوى',
                        value: '${property.maxOccupants} نزلاء',
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (property.amenities.isNotEmpty) ...[
              const SizedBox(height: 14),
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'المرافق والخدمات المتوفرة',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: property.amenities
                          .map(
                            (item) => Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 7,
                              ),
                              decoration: BoxDecoration(
                                color: AppTheme.iceBackground,
                                borderRadius: BorderRadius.circular(12),
                                border:
                                    Border.all(color: AppTheme.borderSkyStrong),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(
                                    LucideIcons.circleCheck,
                                    size: 15,
                                    color: AppTheme.successColor,
                                  ),
                                  const SizedBox(width: 6),
                                  Flexible(
                                    child: Text(
                                      item,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: AppTheme.textPrimary,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          )
                          .toList(),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 14),
            RahalLuxuryCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: const [
                  Row(
                    children: [
                      Icon(
                        LucideIcons.scale,
                        size: 18,
                        color: AppTheme.primaryColor,
                      ),
                      SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'شروط وأحكام منصة رحال القانونية (ملزمة وموثقة بالعقد)',
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.primaryDark,
                          ),
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 6),
                  Text(
                    'يخضع الحجز لأحدث إصدار سارٍ من شروط وأحكام المنصة القانونية، وتُحفظ نسخة ثابتة منه داخل العقد الرقمي الموثق بالبصمة التشفيرية SHA-256 فور تأكيد الحجز ولا تتأثر بأي تعديلات مستقبلية.',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppTheme.textSecondary,
                      height: 1.5,
                    ),
                  ),
                ],
              ),
            ),
            if (property.houseRules.isNotEmpty) ...[
              const SizedBox(height: 14),
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'شروط خاصة من المالك — بالاتفاق بين الطرفين — غير ملزمة كقانون منصة',
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'هذه الشروط متفق عليها ودياً بين المالك والمستأجر (يمكن التنازل عنها بالتراضي، وتُستخدم كقرينة موثقة عند النزاع) وهي منفصلة تماماً عن القوانين الإلزامية للمنصة.',
                      style: TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.textSecondary,
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 8),
                    ...property.houseRules.map(
                      (rule) => Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Icon(
                              LucideIcons.fileText,
                              size: 17,
                              color: AppTheme.primaryColor,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                rule,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppTheme.textSecondary,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if ((property.verificationVideoUrl ?? '').trim().isNotEmpty) ...[
              const SizedBox(height: 14),
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Row(
                      children: [
                        Icon(
                          LucideIcons.video,
                          size: 18,
                          color: AppTheme.primaryColor,
                        ),
                        SizedBox(width: 8),
                        Text(
                          'فيديو المعاينة الموثق للوحدة',
                          style: TextStyle(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    RahalVideoPlayerWidget(
                      videoUrl: property.verificationVideoUrl!,
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 14),
            SafeZoneMapWidget(
              centerLat: property.approxLatitude,
              centerLng: property.approxLongitude,
              zoneTitle:
                  '${property.safeZoneName} • على بُعد ${property.walkingMinutes} دقيقة مشياً',
              isExactLocationUnlocked: isOwnProperty,
              pins: [
                SafeZoneMapPin(
                  id: property.id,
                  label: property.unitTypeLabelAr,
                  subtitle: property.safeZoneName,
                  latitude: property.approxLatitude,
                  longitude: property.approxLongitude,
                  priceEgp: property.nightlyPrice,
                ),
              ],
            ),
            const SizedBox(height: 14),
            RahalLuxuryCard(
              padding: const EdgeInsets.all(14),
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                onTap: property.hostId.isNotEmpty
                    ? () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => PublicUserProfileScreen(
                              userId: property.hostId,
                            ),
                          ),
                        );
                      }
                    : null,
                leading: CircleAvatar(
                  radius: 24,
                  backgroundColor: AppTheme.primaryLight,
                  child: Text(
                    property.hostName.isNotEmpty
                        ? property.hostName.characters.first
                        : 'م',
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppTheme.primaryDark,
                    ),
                  ),
                ),
                title: Text(
                  property.hostName,
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                  ),
                ),
                subtitle: Text(
                  'تقييم المضيف: ${property.hostTrustScore.toStringAsFixed(1)} / 5.0 • اضغط لعرض الملف العام',
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                  ),
                ),
                trailing: RahalTrustBadge(
                  variant: property.hostIsVerified
                      ? RahalBadgeVariant.verified
                      : RahalBadgeVariant.unverified,
                  label: property.hostIsVerified ? 'مضيف موثوق' : 'غير موثوق',
                ),
              ),
            ),
            const SizedBox(height: 14),
            PropertyCommentsWidget(propertyId: property.id),
            if (currentUser != null) ...[
              const SizedBox(height: 14),
              SanitizedChatWidget(
                propertyId: property.id,
                hostId: property.hostId,
                hostName: property.hostName,
                currentUserId: currentUser.id,
              ),
            ],
            const SizedBox(height: 24),
          ],
          ),
        ),
      ),
    );
  }
}

class _DetailChip extends StatelessWidget {
  final IconData icon;
  final String title;
  final String value;

  const _DetailChip({
    required this.icon,
    required this.title,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: AppTheme.iceBackground,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.borderSkyStrong),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: AppTheme.primaryColor),
          const SizedBox(width: 6),
          Text(
            '$title: ',
            style: const TextStyle(
              fontSize: 12,
              color: AppTheme.textSecondary,
            ),
          ),
          Flexible(
            child: Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: AppTheme.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _FullScreenGalleryScreen extends StatefulWidget {
  final List<String> images;
  final int initialIndex;

  const _FullScreenGalleryScreen({
    required this.images,
    required this.initialIndex,
  });

  @override
  State<_FullScreenGalleryScreen> createState() =>
      _FullScreenGalleryScreenState();
}

class _FullScreenGalleryScreenState extends State<_FullScreenGalleryScreen> {
  late final PageController _controller;
  late int _currentIndex;

  @override
  void initState() {
    super.initState();
    _currentIndex = widget.initialIndex;
    _controller = PageController(initialPage: widget.initialIndex);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Text(
          'صور الشقة (${_currentIndex + 1} / ${widget.images.length})',
          style: const TextStyle(fontSize: 14, color: Colors.white),
        ),
      ),
      body: PageView.builder(
        controller: _controller,
        itemCount: widget.images.length,
        onPageChanged: (idx) => setState(() => _currentIndex = idx),
        itemBuilder: (_, idx) => InteractiveViewer(
          child: Center(
            child: SafeNetworkImage(
              imagePath: widget.images[idx],
              fit: BoxFit.contain,
            ),
          ),
        ),
      ),
    );
  }
}
