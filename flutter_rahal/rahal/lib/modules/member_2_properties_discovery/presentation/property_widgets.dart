import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../data/properties_discovery_data.dart';

// --- Merged from property_widgets.dart ---
// --- Merged from property_card.dart ---
// بطاقة عرض الوحدة السكنية في القوائم: بتعرض الصور، نوع الجمهور ونمط التأجير،
// السعر الليلي وإجمالي 3 ليالٍ، تقييم المالك الموثق، وأزرار التفاصيل والحجز الفوري.


/// بطاقة الوحدة السكنية المطابقة حرفياً لتصميم `frontend/src/components/widgets/PropertyCard.tsx`.
/// Property card verbatim React clone: 3-night total box, lock pill, distance pill, host link & Instant Book CTA.
class PropertyCard extends StatelessWidget {
  final PropertyModel property;
  final bool isOwnedByViewer;
  final VoidCallback onTap;
  final VoidCallback? onInstantBook;
  final VoidCallback? onHostTap;

  const PropertyCard({
    super.key,
    required this.property,
    this.isOwnedByViewer = false,
    required this.onTap,
    this.onInstantBook,
    this.onHostTap,
  });

  @override
  Widget build(BuildContext context) {
    final totalThreeNights = property.nightlyPrice * 3;

    return Container(
      decoration: BoxDecoration(
        color: AppTheme.surfaceColor,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppTheme.borderColor, width: 1.2),
        boxShadow: AppTheme.luxuryShadow,
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Image Stack matching React h-56
            SizedBox(
              height: 196,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  SafeNetworkImage(
                    imagePath: property.primaryImage,
                    width: double.infinity,
                    height: 196,
                  ),
                  DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.bottomCenter,
                        end: Alignment.topCenter,
                        colors: [
                          AppTheme.textPrimary.withValues(alpha: 0.8),
                          AppTheme.textPrimary.withValues(alpha: 0.18),
                          Colors.transparent,
                        ],
                      ),
                    ),
                  ),
                  // Top-Right Badges
                  if (property.images.length > 1)
                    Positioned(
                      top: 44,
                      left: 12,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 9,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: AppTheme.brandMidnight.withValues(alpha: 0.72),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: Colors.white.withValues(alpha: 0.22),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              LucideIcons.camera,
                              size: 11,
                              color: Colors.white,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              '${property.images.length} صور',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  Positioned(
                    top: 12,
                    right: 12,
                    left: 12,
                    child: Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        if (isOwnedByViewer)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: AppTheme.warningColor,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: Colors.white.withValues(alpha: 0.28),
                              ),
                            ),
                            child: const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  LucideIcons.house,
                                  size: 11,
                                  color: Colors.white,
                                ),
                                SizedBox(width: 4),
                                Text(
                                  'شقتك المعروضة',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        _AudienceBadgePill(
                          targetAudience: property.targetAudience,
                          labelAr: property.targetAudienceLabelAr,
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.94),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            property.rentalMode == 'MULTI_ROOM'
                                ? '${property.rentalModeLabelAr} • ${property.remainingRoomsLabelAr}'
                                : property.rentalModeLabelAr,
                            style: const TextStyle(
                              color: AppTheme.textPrimary,
                              fontSize: 10.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  // Bottom Location + Dual Nightly/Total Price Pill
                  Positioned(
                    bottom: 12,
                    right: 12,
                    left: 12,
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Flexible(
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.95),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(
                                  LucideIcons.mapPin,
                                  size: 13,
                                  color: AppTheme.primaryColor,
                                ),
                                const SizedBox(width: 4),
                                Flexible(
                                  child: Text(
                                    '${property.governorateAr} • ${property.walkingMinutes} د',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w800,
                                      color: AppTheme.textPrimary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              gradient: AppTheme.primaryButtonGradient,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  '${property.nightlyPrice.toStringAsFixed(0)} ج.م / ليلة',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Text(
                                  'إجمالي 3 ليالٍ: ${totalThreeNights.toStringAsFixed(0)} ج.م',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: AppTheme.primaryLight,
                                    fontSize: 9.5,
                                    fontWeight: FontWeight.w700,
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
              ),
            ),

            // Card Body
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          property.safeZoneName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.primaryColor,
                          ),
                        ),
                      ),
                      if (property.hasElevator) ...[
                        const SizedBox(width: 6),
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
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(
                                LucideIcons.arrowUpDown,
                                size: 11,
                                color: AppTheme.primaryDark,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                'أسانسير • الدور ${property.floorNumber}',
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.primaryDark,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    property.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    property.description,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: AppTheme.textSecondary,
                      height: 1.45,
                    ),
                  ),
                  const SizedBox(height: 10),
                  // Dynamic 3-night Availability Strip mirroring React (tappable -> instant book / details)
                  Material(
                    color: Colors.transparent,
                    child: InkWell(
                      onTap: onInstantBook ?? onTap,
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 7,
                        ),
                        decoration: BoxDecoration(
                          color: AppTheme.iceBackground,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.borderColor),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(
                                    LucideIcons.calendar,
                                    size: 13,
                                    color: AppTheme.primaryColor,
                                  ),
                                  const SizedBox(width: 6),
                                  Flexible(
                                    child: Text(
                                      'إجمالي 3 ليالٍ: ${totalThreeNights.toStringAsFixed(0)} ج.م',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        color: AppTheme.primaryDark,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 6),
                            const Text(
                              '✓ متاح في تواريخك',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                color: AppTheme.successColor,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      _InfoTag(
                        icon: LucideIcons.users,
                        label: property.allowedGenderLabelAr,
                        bgColor: const Color(0xFFF8FAFC),
                        fgColor: AppTheme.textPrimary,
                        borderColor: AppTheme.slateBorder,
                        iconColor: AppTheme.primaryColor,
                      ),
                      if (property.securityDeposit > 0)
                        _InfoTag(
                          icon: LucideIcons.shieldCheck,
                          label:
                              'تأمين مسترد ${property.securityDeposit.toStringAsFixed(0)} ج.م',
                          bgColor: AppTheme.successTint,
                          fgColor: AppTheme.successColor,
                          borderColor: AppTheme.successBorder,
                          iconColor: AppTheme.successColor,
                        ),
                    ],
                  ),
                  const Divider(height: 20),
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      InkWell(
                        onTap: onHostTap,
                        borderRadius: BorderRadius.circular(12),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            CircleAvatar(
                              radius: 15,
                              backgroundColor: AppTheme.primaryLight,
                              child: Text(
                                property.hostName.isNotEmpty
                                    ? property.hostName.characters.first
                                    : 'م',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.primaryDark,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    ConstrainedBox(
                                      constraints:
                                          const BoxConstraints(maxWidth: 110),
                                      child: Text(
                                        property.hostName,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w800,
                                          color: AppTheme.textPrimary,
                                        ),
                                      ),
                                    ),
                                    if (property.hostIsVerified) ...[
                                      const SizedBox(width: 3),
                                      const Icon(
                                        LucideIcons.shieldCheck,
                                        size: 13,
                                        color: AppTheme.successColor,
                                      ),
                                    ] else ...[
                                      const SizedBox(width: 3),
                                      const Icon(
                                        LucideIcons.shieldAlert,
                                        size: 13,
                                        color: AppTheme.warningColor,
                                      ),
                                    ],
                                  ],
                                ),
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(
                                      LucideIcons.star,
                                      size: 12,
                                      color: AppTheme.warningColor,
                                    ),
                                    const SizedBox(width: 3),
                                    Text(
                                      property.hostTrustScore
                                          .toStringAsFixed(1),
                                      style: const TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w800,
                                        color: AppTheme.warningColor,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          InkWell(
                            onTap: onTap,
                            borderRadius: BorderRadius.circular(12),
                            child: Container(
                              height: 36,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 11,
                              ),
                              decoration: BoxDecoration(
                                color: AppTheme.iceBackground,
                                borderRadius: BorderRadius.circular(12),
                                border:
                                    Border.all(color: AppTheme.borderSkyStrong),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    'التفاصيل',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                      color: AppTheme.primaryColor,
                                    ),
                                  ),
                                  SizedBox(width: 4),
                                  Icon(
                                    LucideIcons.arrowLeft,
                                    size: 12.5,
                                    color: AppTheme.primaryColor,
                                  ),
                                ],
                              ),
                            ),
                          ),
                          if (onInstantBook != null)
                            InkWell(
                              onTap: onInstantBook,
                              borderRadius: BorderRadius.circular(12),
                              child: Container(
                                height: 36,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                ),
                                decoration: BoxDecoration(
                                  gradient: isOwnedByViewer
                                      ? const LinearGradient(
                                          colors: [
                                            Color(0xFFF59E0B),
                                            Color(0xFFEA580C),
                                          ],
                                        )
                                      : AppTheme.primaryButtonGradient,
                                  borderRadius: BorderRadius.circular(12),
                                  boxShadow: [
                                    BoxShadow(
                                      color: (isOwnedByViewer
                                              ? const Color(0xFFEA580C)
                                              : AppTheme.primaryColor)
                                          .withValues(alpha: 0.26),
                                      blurRadius: 10,
                                      offset: const Offset(0, 3),
                                    ),
                                  ],
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(
                                      LucideIcons.zap,
                                      size: 12.5,
                                      color: Colors.white,
                                    ),
                                    const SizedBox(width: 4),
                                    Text(
                                      isOwnedByViewer ? 'تجربة الحجز' : 'حجز فوري',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w800,
                                        color: Colors.white,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _InfoTag extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color bgColor;
  final Color fgColor;
  final Color borderColor;
  final Color iconColor;

  const _InfoTag({
    required this.icon,
    required this.label,
    required this.bgColor,
    required this.fgColor,
    required this.borderColor,
    required this.iconColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: borderColor),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: iconColor),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w700,
                color: fgColor,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _AudienceBadgePill extends StatelessWidget {
  final String targetAudience;
  final String labelAr;

  const _AudienceBadgePill({
    required this.targetAudience,
    required this.labelAr,
  });

  @override
  Widget build(BuildContext context) {
    final Color bgColor;
    final IconData iconData;
    switch (targetAudience) {
      case 'FEMALES_ONLY':
        bgColor = const Color(0xFFBE185D);
        iconData = LucideIcons.userRound;
        break;
      case 'MALES_ONLY':
        bgColor = const Color(0xFF1D4ED8);
        iconData = LucideIcons.userRound;
        break;
      case 'FAMILIES_ONLY':
        bgColor = const Color(0xFF047857);
        iconData = LucideIcons.users;
        break;
      default:
        bgColor = const Color(0xFF334155);
        iconData = LucideIcons.users;
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: Colors.white.withValues(alpha: 0.24)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.16),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(iconData, size: 11.5, color: Colors.white),
          const SizedBox(width: 4),
          Text(
            labelAr,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 10.5,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}

// --- Merged from property_comments_widget.dart ---
// مكوّن واجهة مخصص لميزة الشقق والوحدات السكنية (PropertyCommentsWidget): جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// ودجت التقييمات والتعليقات العامة على الوحدة (`PropertyPublicCommentsWidget.tsx`).
/// Displays reviews/Q&A from backend + sanitized comment & star rating composer.
class PropertyCommentsWidget extends StatefulWidget {
  final String propertyId;

  const PropertyCommentsWidget({super.key, required this.propertyId});

  @override
  State<PropertyCommentsWidget> createState() => _PropertyCommentsWidgetState();
}

class _PropertyCommentsWidgetState extends State<PropertyCommentsWidget> {
  final _commentCtrl = TextEditingController();
  late Future<List<PropertyCommentModel>> _future;
  int _selectedRating = 5;
  bool _isSubmitting = false;
  ChatSanitizationInspection _inspection =
      const ChatSanitizationInspection(isClean: true);

  @override
  void initState() {
    super.initState();
    _loadComments();
  }

  void _loadComments() {
    _future =
        context.read<PropertyRepository>().getPropertyComments(widget.propertyId);
  }

  @override
  void dispose() {
    _commentCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitComment() async {
    final text = _commentCtrl.text.trim();
    if (text.isEmpty || _isSubmitting) return;
    final check = ChatSanitizer.inspectInquiryMessage(text);
    setState(() => _inspection = check);
    if (!check.isClean) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              check.warningMessageAr ??
                  'ممنوع مشاركة أرقام الهاتف أو الروابط الخارجية في التقييم — يرجى تعديل النص.',
            ),
            backgroundColor: AppTheme.warningColor,
          ),
        );
      return;
    }

    setState(() => _isSubmitting = true);
    try {
      await context.read<PropertyRepository>().createPropertyComment(
            propertyId: widget.propertyId,
            content: text,
            rating: _selectedRating,
          );
      if (!mounted) return;
      _commentCtrl.clear();
      setState(() {
        _isSubmitting = false;
        _loadComments();
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString()),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(LucideIcons.messageSquare, color: AppTheme.primaryColor),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'التقييمات والأسئلة العامة عن الوحدة',
                  style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
                ),
              ),
              IconButton(
                tooltip: 'تحديث التعليقات',
                onPressed: () => setState(_loadComments),
                icon: const Icon(LucideIcons.refreshCw, size: 20),
              ),
            ],
          ),
          const Divider(height: 18),
          FutureBuilder<List<PropertyCommentModel>>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 14),
                  child: LoadingWidget(message: 'جاري جلب التقييمات...'),
                );
              }
              if (snapshot.hasError) {
                return ErrorStateWidget(
                  message: snapshot.error.toString(),
                  onRetry: () => setState(_loadComments),
                );
              }
              final comments = snapshot.data ?? const <PropertyCommentModel>[];
              if (comments.isEmpty) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'لا توجد تقييمات عامة بعد. شارك سؤالك أو تجربتك بأمان.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 12.5,
                      color: AppTheme.textSecondary,
                    ),
                  ),
                );
              }

              return Column(
                children: comments.map((c) {
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppTheme.iceBackground,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppTheme.borderColor),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${c.authorName} • ${c.createdAt}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            if (c.rating != null)
                              RahalTrustBadge(
                                variant: RahalBadgeVariant.trustScore,
                                label: '${c.rating} ★',
                              ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          c.content,
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: AppTheme.textPrimary,
                            height: 1.5,
                          ),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              );
            },
          ),
          const Divider(height: 20),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 4,
            children: [
              const Text(
                'تقييمك:',
                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
              ),
              ...List.generate(5, (i) {
                final star = i + 1;
                return IconButton(
                  visualDensity: VisualDensity.compact,
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(minWidth: 30, minHeight: 30),
                  onPressed: () => setState(() => _selectedRating = star),
                  icon: Icon(
                    LucideIcons.star,
                    color: star <= _selectedRating
                        ? AppTheme.warningColor
                        : AppTheme.textSecondary.withValues(alpha: 0.35),
                    size: 22,
                  ),
                );
              }),
            ],
          ),
          if (!_inspection.isClean) ...[
            const SizedBox(height: 6),
            Text(
              _inspection.warningMessageAr ?? 'تمنع السياسة نشر أرقام الهواتف أو الروابط',
              style: const TextStyle(
                fontSize: 11.5,
                color: AppTheme.errorColor,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _commentCtrl,
                  onChanged: (v) => setState(
                    () => _inspection = ChatSanitizer.inspectInquiryMessage(v),
                  ),
                  decoration: const InputDecoration(
                    hintText: 'أضف تعليقاً أو تقييماً عاماً...',
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(
                onPressed: !_isSubmitting ? _submitComment : null,
                child: _isSubmitting
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('نشر'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
