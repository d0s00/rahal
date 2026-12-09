import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shimmer/shimmer.dart';

import '../theme/app_theme.dart';

// --- Merged from state_widgets.dart ---
// مكوّن واجهة مشترك قابل لإعادة الاستخدام (LoadingWidget, EmptyStateWidget, ErrorStateWidget, ResponsiveConstrainedBox): متصمم بنفس هوية رحال العربية (RTL).


/// ودجات الحالات القياسية الثلاث (التحميل، الفراغ، الخطأ) بتصميم متناسق مع بطاقات رحال.
/// Standard 5-state UI widgets styled with Rahal luxury card & sky/rose tokens.

/// ودجت حالة التحميل (State 2: Loading).
class LoadingWidget extends StatelessWidget {
  final String message;

  const LoadingWidget({
    super.key,
    this.message = 'جاري تحميل البيانات...',
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppTheme.iceBackground,
                shape: BoxShape.circle,
                border: Border.all(color: AppTheme.borderSkyStrong),
              ),
              child: const SizedBox(
                width: 28,
                height: 28,
                child: CircularProgressIndicator(
                  strokeWidth: 2.8,
                  color: AppTheme.primaryColor,
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(
              message,
              style: const TextStyle(
                fontSize: 13.5,
                color: AppTheme.textSecondary,
                fontWeight: FontWeight.w700,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}

/// ودجت حالة الفراغ عند عودة مصفوفة فارغة [] من الخادم (State 4: Empty).
class EmptyStateWidget extends StatelessWidget {
  final String title;
  final String? subtitle;
  final IconData icon;
  final VoidCallback? onAction;
  final String? actionLabel;

  const EmptyStateWidget({
    super.key,
    required this.title,
    this.subtitle,
    this.icon = LucideIcons.inbox,
    this.onAction,
    this.actionLabel,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 460),
          child: RahalLuxuryCard(
            borderColor: AppTheme.borderSkyStrong,
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 68,
                  height: 68,
                  decoration: BoxDecoration(
                    color: AppTheme.iceBackground,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: AppTheme.borderSkyStrong),
                  ),
                  child: Icon(
                    icon,
                    size: 34,
                    color: AppTheme.primaryColor,
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 16.5,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textPrimary,
                  ),
                  textAlign: TextAlign.center,
                ),
                if (subtitle != null && subtitle!.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    subtitle!,
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppTheme.textSecondary,
                      height: 1.6,
                    ),
                    textAlign: TextAlign.center,
                  ),
                ],
                if (onAction != null && actionLabel != null) ...[
                  const SizedBox(height: 18),
                  OutlinedButton.icon(
                    onPressed: onAction,
                    icon: const Icon(LucideIcons.refreshCw, size: 18),
                    label: Text(actionLabel!),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// ودجت حالة الخطأ مع زر "إعادة المحاولة" الواضح (State 5: Error).
class ErrorStateWidget extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const ErrorStateWidget({
    super.key,
    required this.message,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 460),
          child: RahalLuxuryCard(
            borderColor: AppTheme.errorBorder,
            padding: const EdgeInsets.all(26),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 64,
                  height: 64,
                  decoration: BoxDecoration(
                    color: AppTheme.errorTint,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: AppTheme.errorBorder),
                  ),
                  child: const Icon(
                    LucideIcons.wifiOff,
                    size: 30,
                    color: AppTheme.errorColor,
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'تعذر تحميل البيانات من الخادم',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textPrimary,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(
                  message,
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: AppTheme.textSecondary,
                    height: 1.55,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 18),
                RahalGradientButton(
                  label: 'إعادة المحاولة',
                  icon: LucideIcons.refreshCw,
                  onPressed: onRetry,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// حاوية متجاوبة تحافظ على تناسق العرض على شاشات الويب وسطح المكتب الواسعة.
/// Responsive max-width wrapper mirroring React's `max-w-7xl` container.
class ResponsiveConstrainedBox extends StatelessWidget {
  final Widget child;
  final double maxWidth;
  final bool shrinkWrapHeight;

  const ResponsiveConstrainedBox({
    super.key,
    required this.child,
    this.maxWidth = 1240,
    this.shrinkWrapHeight = false,
  });

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      heightFactor: shrinkWrapHeight ? 1.0 : null,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}

// --- Merged from rahal_ui_components.dart ---
// مكتبة مكونات الواجهة المشتركة في رحال: الشعار، البانر، البطاقات، شارات الثقة،
// الأزرار المتدرجة بفيزياء اللمس، هيكل التحميل Shimmer، والـ Footer.


/// مكونات الهوية البصرية المشتركة المطابقة لواجهة React (`RahalNavbar`, `TrustBadge`, Luxury Cards).
/// Reusable Rahal UI primitives mirroring the Next.js/Tailwind components.

/// شعار رحال المعتمد (`RahalNavbar.tsx`): أيقونة متدرجة + اسم رحال + شارة RAHAL.
class RahalBrandLogo extends StatelessWidget {
  final bool compact;
  final bool showBadge;
  final bool showSubtitle;

  const RahalBrandLogo({
    super.key,
    this.compact = false,
    this.showBadge = true,
    this.showSubtitle = true,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: compact ? 38 : 44,
          height: compact ? 38 : 44,
          decoration: BoxDecoration(
            gradient: AppTheme.brandEmblemGradient,
            borderRadius: BorderRadius.circular(compact ? 12 : 14),
            border: Border.all(
              color: Colors.white.withValues(alpha: 0.32),
              width: 1.2,
            ),
            boxShadow: [
              BoxShadow(
                color: AppTheme.primaryColor.withValues(alpha: 0.28),
                blurRadius: 14,
                spreadRadius: -2,
                offset: const Offset(0, 6),
              ),
              BoxShadow(
                color: AppTheme.textPrimary.withValues(alpha: 0.08),
                blurRadius: 4,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Stack(
            alignment: Alignment.center,
            children: [
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(compact ? 11 : 13),
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        Colors.white.withValues(alpha: 0.24),
                        Colors.transparent,
                      ],
                      stops: const [0.0, 0.55],
                    ),
                  ),
                ),
              ),
              Icon(
                LucideIcons.heartHandshake,
                color: Colors.white,
                size: compact ? 19 : 22,
              ),
            ],
          ),
        ),
        if (!compact) ...[
          const SizedBox(width: 10),
          Flexible(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text(
                      'رحال',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                        height: 1.1,
                      ),
                    ),
                    if (showBadge) ...[
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: AppTheme.iceBackground,
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: AppTheme.borderSkyStrong),
                        ),
                        child: const Text(
                          'RAHAL',
                          style: TextStyle(
                            fontSize: 9.5,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.primaryColor,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                if (showSubtitle)
                  const Text(
                    'سكنك الآمن في مصر بالضمان المالي والعقد الموثّق',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 10.5,
                      color: AppTheme.textSecondary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

/// بانر الترويسة المتدرج المعتمد في صفحات Auth و Bookings و Host و Admin.
class RahalHeaderBanner extends StatelessWidget {
  final String badgeText;
  final IconData badgeIcon;
  final String title;
  final String subtitle;
  final Widget? trailing;
  final Color badgeAccentColor;

  const RahalHeaderBanner({
    super.key,
    required this.badgeText,
    required this.badgeIcon,
    required this.title,
    required this.subtitle,
    this.trailing,
    this.badgeAccentColor = const Color(0xFFE0F2FE),
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        gradient: AppTheme.headerBannerGradient,
        borderRadius: BorderRadius.circular(AppTheme.radiusXl),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.14),
          width: 1.0,
        ),
        boxShadow: AppTheme.elevatedShadow,
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          // Subtle Apple/Stripe atmospheric radial light orbs
          Positioned(
            top: -54,
            left: -34,
            child: IgnorePointer(
              child: Container(
                width: 180,
                height: 180,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      AppTheme.skyAccent.withValues(alpha: 0.24),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            bottom: -64,
            right: -24,
            child: IgnorePointer(
              child: Container(
                width: 190,
                height: 190,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [
                      AppTheme.brandTeal.withValues(alpha: 0.22),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(22),
            child: LayoutBuilder(
              builder: (context, constraints) {
                final isWide = constraints.maxWidth >= 680 && trailing != null;
                final mainInfo = Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.26),
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(badgeIcon, size: 14, color: badgeAccentColor),
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              badgeText,
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                                color: badgeAccentColor,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 21,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      subtitle,
                      style: TextStyle(
                        fontSize: 12.5,
                        color: Colors.white.withValues(alpha: 0.86),
                        height: 1.55,
                      ),
                    ),
                  ],
                );

                if (isWide) {
                  return Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Expanded(child: mainInfo),
                      const SizedBox(width: 18),
                      trailing!,
                    ],
                  );
                }

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    mainInfo,
                    if (trailing != null) ...[
                      const SizedBox(height: 16),
                      trailing!,
                    ],
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// بطاقة رحال البيضاء الناعمة مع استجابة لمس وحوم دقيقة (Apple/Stripe Surface Depth).
class RahalLuxuryCard extends StatefulWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? backgroundColor;
  final Color? borderColor;
  final VoidCallback? onTap;

  const RahalLuxuryCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(20),
    this.backgroundColor,
    this.borderColor,
    this.onTap,
  });

  @override
  State<RahalLuxuryCard> createState() => _RahalLuxuryCardState();
}

class _RahalLuxuryCardState extends State<RahalLuxuryCard> {
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final interactive = widget.onTap != null;
    final resolvedBorder = interactive && _isHovered
        ? AppTheme.borderSkyStrong
        : (widget.borderColor ?? AppTheme.slateBorder);
    final inner = Padding(padding: widget.padding, child: widget.child);

    final card = AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      curve: Curves.easeOutCubic,
      decoration: BoxDecoration(
        color: widget.backgroundColor ?? AppTheme.surfaceColor,
        borderRadius: BorderRadius.circular(AppTheme.radiusXl),
        border: Border.all(
          color: resolvedBorder,
          width: interactive && _isHovered ? 1.3 : 1.0,
        ),
        boxShadow:
            interactive && _isHovered ? AppTheme.elevatedShadow : AppTheme.luxuryShadow,
      ),
      clipBehavior: Clip.antiAlias,
      child: Material(
        type: MaterialType.transparency,
        child: interactive
            ? InkWell(
                onTap: widget.onTap,
                borderRadius: BorderRadius.circular(AppTheme.radiusXl),
                splashColor: AppTheme.primaryColor.withValues(alpha: 0.06),
                highlightColor: AppTheme.iceBackground.withValues(alpha: 0.6),
                child: inner,
              )
            : inner,
      ),
    );

    if (!interactive) return card;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _isHovered = true),
      onExit: (_) => setState(() => _isHovered = false),
      child: card,
    );
  }
}

/// أنواع شارات الثقة المطابقة لمكوّن `TrustBadge.tsx`.
enum RahalBadgeVariant {
  verified,
  unverified,
  safeZone,
  trustScore,
  elevator,
  warning,
  error,
}

/// شارة ثقة دائرية الحواف (`rounded-full`) مطابقة لـ `TrustBadge.tsx`.
class RahalTrustBadge extends StatelessWidget {
  final RahalBadgeVariant variant;
  final String label;
  final IconData? icon;
  final VoidCallback? onTap;

  const RahalTrustBadge({
    super.key,
    required this.variant,
    required this.label,
    this.icon,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    late final Color bg;
    late final Color fg;
    late final Color border;
    late final IconData resolvedIcon;

    switch (variant) {
      case RahalBadgeVariant.verified:
        bg = AppTheme.successTint;
        fg = AppTheme.successColor;
        border = AppTheme.successBorder;
        resolvedIcon = icon ?? LucideIcons.shieldCheck;
      case RahalBadgeVariant.unverified:
        bg = AppTheme.warningTint;
        fg = AppTheme.warningColor;
        border = AppTheme.warningBorder;
        resolvedIcon = icon ?? LucideIcons.shieldAlert;
      case RahalBadgeVariant.safeZone:
        bg = AppTheme.iceBackground;
        fg = AppTheme.primaryColor;
        border = AppTheme.borderSkyStrong;
        resolvedIcon = icon ?? LucideIcons.lock;
      case RahalBadgeVariant.trustScore:
        bg = AppTheme.warningTint;
        fg = AppTheme.warningColor;
        border = AppTheme.warningBorder;
        resolvedIcon = icon ?? LucideIcons.star;
      case RahalBadgeVariant.elevator:
        bg = AppTheme.primaryLight;
        fg = AppTheme.primaryDark;
        border = AppTheme.borderSkyStrong;
        resolvedIcon = icon ?? LucideIcons.building2;
      case RahalBadgeVariant.warning:
        bg = AppTheme.warningTint;
        fg = AppTheme.warningColor;
        border = AppTheme.warningBorder;
        resolvedIcon = icon ?? LucideIcons.clock;
      case RahalBadgeVariant.error:
        bg = AppTheme.errorTint;
        fg = AppTheme.errorColor;
        border = AppTheme.errorBorder;
        resolvedIcon = icon ?? LucideIcons.circleX;
    }

    final badgeBody = Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4.5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(resolvedIcon, size: 13.5, color: fg),
          const SizedBox(width: 5),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                color: fg,
              ),
            ),
          ),
        ],
      ),
    );

    if (onTap == null) return badgeBody;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: badgeBody,
      ),
    );
  }
}

/// زر رئيسي متدرج بفيزياء ضغط لمسي دقيقة (Apple HIG Tactile Scale + Specular Edge).
class RahalGradientButton extends StatefulWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final bool isLoading;
  final bool compact;
  final Gradient gradient;

  const RahalGradientButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.isLoading = false,
    this.compact = false,
    this.gradient = AppTheme.primaryButtonGradient,
  });

  @override
  State<RahalGradientButton> createState() => _RahalGradientButtonState();
}

class _RahalGradientButtonState extends State<RahalGradientButton> {
  bool _isPressed = false;
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final disabled = widget.onPressed == null || widget.isLoading;
    final radius = widget.compact ? AppTheme.radiusMd : AppTheme.radiusLg;

    return MouseRegion(
      cursor: disabled ? SystemMouseCursors.basic : SystemMouseCursors.click,
      onEnter: disabled ? null : (_) => setState(() => _isHovered = true),
      onExit: (_) => setState(() {
        _isHovered = false;
        _isPressed = false;
      }),
      child: AnimatedScale(
        scale: !disabled && _isPressed ? 0.975 : 1.0,
        duration: const Duration(milliseconds: 110),
        curve: Curves.easeOutCubic,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          constraints: BoxConstraints(minHeight: widget.compact ? 40 : 48),
          decoration: BoxDecoration(
            gradient: disabled
                ? LinearGradient(
                    colors: [
                      AppTheme.textSecondary.withValues(alpha: 0.36),
                      AppTheme.textSecondary.withValues(alpha: 0.36),
                    ],
                  )
                : widget.gradient,
            borderRadius: BorderRadius.circular(radius),
            border: Border.all(
              color: disabled
                  ? Colors.transparent
                  : Colors.white.withValues(alpha: _isHovered ? 0.30 : 0.18),
              width: 1.0,
            ),
            boxShadow: disabled
                ? const []
                : _isHovered
                    ? [
                        BoxShadow(
                          color: AppTheme.primaryColor.withValues(alpha: 0.34),
                          blurRadius: 18,
                          spreadRadius: -2,
                          offset: const Offset(0, 8),
                        ),
                        BoxShadow(
                          color: AppTheme.textPrimary.withValues(alpha: 0.08),
                          blurRadius: 5,
                          offset: const Offset(0, 2),
                        ),
                      ]
                    : AppTheme.buttonGlowShadow,
          ),
          clipBehavior: Clip.antiAlias,
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: disabled ? null : widget.onPressed,
              onHighlightChanged: disabled
                  ? null
                  : (pressed) {
                      if (_isPressed != pressed) {
                        setState(() => _isPressed = pressed);
                      }
                    },
              borderRadius: BorderRadius.circular(radius),
              splashColor: Colors.white.withValues(alpha: 0.18),
              highlightColor: Colors.white.withValues(alpha: 0.08),
              child: Padding(
                padding: widget.compact
                    ? const EdgeInsets.symmetric(horizontal: 15, vertical: 10)
                    : const EdgeInsets.symmetric(horizontal: 22, vertical: 13),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (widget.isLoading)
                      const SizedBox(
                        width: 17,
                        height: 17,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.2,
                          color: Colors.white,
                        ),
                      )
                    else if (widget.icon != null)
                      Icon(
                        widget.icon,
                        size: widget.compact ? 16 : 18,
                        color: Colors.white,
                      ),
                    if (widget.isLoading || widget.icon != null)
                      SizedBox(width: widget.compact ? 7 : 8),
                    Flexible(
                      child: Text(
                        widget.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: widget.compact ? 12.5 : 14,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// هيكل التحميل التمهيدي لبطاقة العقار (`SkeletonLoaders.tsx`) باستخدام Shimmer.
/// Shimmer placeholder card mirroring React PropertyCardSkeleton (`rounded-3xl border-sky-100`).
class PropertyCardSkeleton extends StatelessWidget {
  const PropertyCardSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppTheme.surfaceColor,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppTheme.borderColor),
        boxShadow: AppTheme.luxuryShadow,
      ),
      clipBehavior: Clip.antiAlias,
      child: Shimmer.fromColors(
        baseColor: AppTheme.primaryLight,
        highlightColor: AppTheme.iceBackground,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(height: 196, color: Colors.white),
            Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Container(
                        height: 14,
                        width: 110,
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                      Container(
                        height: 14,
                        width: 72,
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Container(
                    height: 18,
                    width: 210,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    height: 12,
                    width: double.infinity,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    height: 12,
                    width: 150,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(8),
                    ),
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

/// التذييل الرسمي الفاخر لمنصة رحال (`frontend/src/app/layout.tsx`) مع تعزيزات بصرية وروابط سريعة.
/// Unified luxury Rahal global footer mirroring React RootLayout footer + platform trust pillars.
class RahalGlobalFooter extends StatelessWidget {
  final VoidCallback? onExploreTap;
  final VoidCallback? onWalletTap;
  final VoidCallback? onQrTap;
  final VoidCallback? onKycTap;
  final VoidCallback? onNotificationsTap;

  const RahalGlobalFooter({
    super.key,
    this.onExploreTap,
    this.onWalletTap,
    this.onQrTap,
    this.onKycTap,
    this.onNotificationsTap,
  });

  @override
  Widget build(BuildContext context) {
    final quickLinks = <({String label, IconData icon, VoidCallback onTap})>[
      if (onExploreTap != null)
        (
          label: 'استكشاف الوحدات الموثقة',
          icon: LucideIcons.search,
          onTap: onExploreTap!,
        ),
      if (onWalletTap != null)
        (
          label: 'المحفظة المالية والضمان',
          icon: LucideIcons.wallet,
          onTap: onWalletTap!,
        ),
      if (onQrTap != null)
        (
          label: 'بوابة تسليم المفاتيح QR / OTP',
          icon: LucideIcons.qrCode,
          onTap: onQrTap!,
        ),
      if (onKycTap != null)
        (
          label: 'توثيق الهوية القومية (KYC)',
          icon: LucideIcons.shieldCheck,
          onTap: onKycTap!,
        ),
      if (onNotificationsTap != null)
        (
          label: 'مركز الإشعارات اللحظية',
          icon: LucideIcons.bell,
          onTap: onNotificationsTap!,
        ),
    ];

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 28),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [Colors.white, AppTheme.iceBackground],
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
        ),
        border: Border(top: BorderSide(color: AppTheme.borderColor)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            height: 2.5,
            decoration: const BoxDecoration(
              gradient: AppTheme.brandAccentGradient,
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 22, 16, 22),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1240),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final isWide = constraints.maxWidth >= 780;
                        final brandCol = Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const RahalBrandLogo(
                              compact: false,
                              showSubtitle: false,
                            ),
                            const SizedBox(height: 10),
                            const Text(
                              'منصة مصرية موثقة لحجز الشقق والغرف المفروشة وحماية مبالغ الضمان وعقود الإيجار الإلكترونية للطلاب والمغتربين.',
                              style: TextStyle(
                                fontSize: 12,
                                color: AppTheme.textSecondary,
                                height: 1.55,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: const [
                                RahalTrustBadge(
                                  variant: RahalBadgeVariant.safeZone,
                                  icon: LucideIcons.fileText,
                                  label: 'قانون رقم ٤ لسنة ١٩٩٦',
                                ),
                                RahalTrustBadge(
                                  variant: RahalBadgeVariant.verified,
                                  icon: LucideIcons.shieldCheck,
                                  label: 'نطاق أمان ٥٠٠م',
                                ),
                              ],
                            ),
                          ],
                        );

                        final linksCol = quickLinks.isEmpty
                            ? Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: const [
                                  Text(
                                    'ركائز الأمان والتوثيق',
                                    style: TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w800,
                                      color: AppTheme.textPrimary,
                                    ),
                                  ),
                                  SizedBox(height: 10),
                                  _FooterPillarItem(
                                    icon: LucideIcons.shieldCheck,
                                    text: 'عقود إلكترونية موثقة ببصمة SHA-256',
                                  ),
                                  SizedBox(height: 7),
                                  _FooterPillarItem(
                                    icon: LucideIcons.wallet,
                                    text: 'إيداع وسحب فوري عبر إنستاباي والمحافظ',
                                  ),
                                  SizedBox(height: 7),
                                  _FooterPillarItem(
                                    icon: LucideIcons.qrCode,
                                    text: 'مصافحة استلام ذكية عبر QR / OTP',
                                  ),
                                ],
                              )
                            : Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'روابط الوصول السريع',
                                    style: TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w800,
                                      color: AppTheme.textPrimary,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  ...quickLinks.map(
                                    (item) => Padding(
                                      padding: const EdgeInsets.only(bottom: 4),
                                      child: InkWell(
                                        onTap: item.onTap,
                                        borderRadius: BorderRadius.circular(10),
                                        child: Padding(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 6,
                                            vertical: 5,
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              Icon(
                                                item.icon,
                                                size: 14,
                                                color: AppTheme.primaryColor,
                                              ),
                                              const SizedBox(width: 7),
                                              Flexible(
                                                child: Text(
                                                  item.label,
                                                  style: const TextStyle(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w700,
                                                    color: AppTheme.primaryDark,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              );

                        final trustCol = Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: const [
                            Text(
                              'منظومة الثقة والضمان',
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                                color: AppTheme.textPrimary,
                              ),
                            ),
                            SizedBox(height: 10),
                            _FooterPillarItem(
                              icon: LucideIcons.shieldCheck,
                              text: 'توثيق الهوية بالبطاقة الشخصية للنزيل والمُضيف',
                            ),
                            SizedBox(height: 7),
                            _FooterPillarItem(
                              icon: LucideIcons.lock,
                              text: 'خصوصية تامة: إخفاء العنوان الدقيق حتى تأكيد الحجز',
                            ),
                            SizedBox(height: 7),
                            _FooterPillarItem(
                              icon: LucideIcons.landmark,
                              text: 'ضمان مالي آمن وعقد إيجار إلكتروني موثّق',
                            ),
                          ],
                        );

                        if (isWide) {
                          return Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(flex: 5, child: brandCol),
                              const SizedBox(width: 24),
                              Expanded(flex: 4, child: linksCol),
                              const SizedBox(width: 24),
                              Expanded(flex: 4, child: trustCol),
                            ],
                          );
                        }

                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            brandCol,
                            const SizedBox(height: 18),
                            linksCol,
                            const SizedBox(height: 18),
                            trustCol,
                          ],
                        );
                      },
                    ),
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16),
                      child: Divider(height: 1, color: AppTheme.borderColor),
                    ),
                    const ResponsiveFooterWrap(),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _FooterPillarItem extends StatelessWidget {
  final IconData icon;
  final String text;

  const _FooterPillarItem({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Icon(icon, size: 14, color: AppTheme.successColor),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AppTheme.textSecondary,
              height: 1.45,
            ),
          ),
        ),
      ],
    );
  }
}

class ResponsiveFooterWrap extends StatelessWidget {
  const ResponsiveFooterWrap({super.key});

  @override
  Widget build(BuildContext context) {
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      runAlignment: WrapAlignment.center,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 16,
      runSpacing: 8,
      children: const [
        Text(
          'منصة رحال (Rahal) • سكن آمن للطلاب والمغتربين في مصر',
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w800,
            color: AppTheme.textPrimary,
          ),
        ),
        Text(
          'خصوصية مضمونة • عقود إيجار موثقة • ضمان مالي آمن • © 2026 رحال',
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w700,
            color: AppTheme.primaryColor,
          ),
        ),
      ],
    );
  }
}
