import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../data/auth_kyc_notifications_data.dart';
import '../logic/auth_kyc_notifications_cubit.dart';

// --- Merged from notifications_screen.dart ---
// شاشة في ميزة الإشعارات والتنبيهات اللحظية (NotificationsScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة مركز الإشعارات الفورية والتنبيهات المثبتة.
/// Real-time Notifications Center matching React navbar bell panel + read states.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  String _filter = 'ALL';

  @override
  void initState() {
    super.initState();
    final cubit = context.read<NotificationCubit>();
    cubit.loadNotifications(silent: cubit.state is NotificationSuccess);
  }

  Future<void> _markAllRead() async {
    final err = await context.read<NotificationCubit>().markAllAsRead();
    if (!mounted || err == null) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(err), backgroundColor: AppTheme.errorColor),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('مركز الإشعارات'),
        actions: [
          BlocBuilder<NotificationCubit, NotificationState>(
            builder: (context, state) {
              final unreadCount =
                  state is NotificationSuccess ? state.unreadCount : 0;
              if (unreadCount <= 0) return const SizedBox.shrink();
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: TextButton.icon(
                  onPressed: _markAllRead,
                  icon: const Icon(LucideIcons.checkCheck, size: 16),
                  label: Text('قراءة الكل ($unreadCount)'),
                ),
              );
            },
          ),
          IconButton(
            tooltip: 'تحديث',
            onPressed: () =>
                context.read<NotificationCubit>().loadNotifications(),
            icon: const Icon(LucideIcons.refreshCw, color: AppTheme.primaryColor),
          ),
        ],
      ),
      body: ResponsiveConstrainedBox(
        maxWidth: 860,
        child: BlocBuilder<NotificationCubit, NotificationState>(
          builder: (context, state) {
            if (state is NotificationInitial || state is NotificationLoading) {
              return const LoadingWidget(message: 'جاري تحميل الإشعارات...');
            }
            if (state is NotificationError) {
              return ErrorStateWidget(
                message: state.message,
                onRetry: () =>
                    context.read<NotificationCubit>().loadNotifications(),
              );
            }
            if (state is NotificationEmpty) {
              return EmptyStateWidget(
                icon: LucideIcons.bellOff,
                title: 'لا توجد إشعارات جديدة',
                subtitle:
                    'ستصلك هنا كافة تنبيهات الحجوزات، موافقات المضيفين، وتحريرات الضمان المالي.',
                actionLabel: 'تحديث',
                onAction: () =>
                    context.read<NotificationCubit>().loadNotifications(),
              );
            }

            final success = state as NotificationSuccess;
            final pinnedCount = success.items.where((i) => i.isPinned).length;
            final filteredItems = _filter == 'UNREAD'
                ? success.items.where((i) => !i.isRead).toList()
                : _filter == 'PINNED'
                    ? success.items.where((i) => i.isPinned).toList()
                    : success.items;

            return RefreshIndicator(
              color: AppTheme.primaryColor,
              onRefresh: () =>
                  context.read<NotificationCubit>().loadNotifications(),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  RahalHeaderBanner(
                    badgeText:
                        'غير مقروء: ${success.unreadCount} • مثبت: ${success.pinnedPendingCount > pinnedCount ? success.pinnedPendingCount : pinnedCount}',
                    badgeIcon: LucideIcons.bell,
                    title: 'التنبيهات المباشرة (${success.items.length})',
                    subtitle:
                        'إشعارات مرتبطة مباشرة بدورة الحجز ومحفظة الضمان Escrow وقرارات الإدارة.',
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ChoiceChip(
                        label: Text('الكل (${success.items.length})'),
                        selected: _filter == 'ALL',
                        onSelected: (_) => setState(() => _filter = 'ALL'),
                      ),
                      ChoiceChip(
                        label: Text('غير مقروء (${success.unreadCount})'),
                        selected: _filter == 'UNREAD',
                        onSelected: (_) => setState(() => _filter = 'UNREAD'),
                      ),
                      ChoiceChip(
                        label: Text('مثبت ($pinnedCount)'),
                        selected: _filter == 'PINNED',
                        onSelected: (_) => setState(() => _filter = 'PINNED'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  if (filteredItems.isEmpty)
                    const EmptyStateWidget(
                      icon: LucideIcons.bellOff,
                      title: 'لا توجد إشعارات ضمن هذا التصنيف حالياً',
                    )
                  else
                    ...filteredItems.map(
                      (item) => Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: _NotificationCard(item: item),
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

class _NotificationCard extends StatelessWidget {
  final NotificationItemModel item;

  const _NotificationCard({required this.item});

  Future<void> _handleTap(BuildContext context) async {
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    if (!item.isRead) {
      final err = await context.read<NotificationCubit>().markAsRead(item.id);
      if (err != null) {
        messenger.showSnackBar(
          SnackBar(content: Text(err), backgroundColor: AppTheme.errorColor),
        );
      }
    }

    final actionUrl = item.actionUrl.trim();
    if (item.type == 'SECURITY_CHAT_ALERT' || actionUrl.startsWith('/admin')) {
      navigator.pushNamed(
        actionUrl.isNotEmpty ? actionUrl : '/admin/dashboard?tab=flagged_chat',
      );
      return;
    }
    final bookingId = item.bookingId?.trim() ?? '';
    if (bookingId.isNotEmpty) {
      navigator.pushNamed('/bookings/${Uri.encodeComponent(bookingId)}/active');
      return;
    }
    final propertyId = item.propertyId?.trim() ?? '';
    if (propertyId.isNotEmpty) {
      navigator.pushNamed('/properties/${Uri.encodeComponent(propertyId)}');
      return;
    }
    if (actionUrl.isNotEmpty && actionUrl != '/') {
      navigator.pushNamed(actionUrl);
    }
  }

  String _formatArabicTimestamp(String raw) {
    final parsed = DateTime.tryParse(raw)?.toLocal();
    if (parsed == null) return raw;
    final now = DateTime.now();
    final diff = now.difference(parsed);
    if (diff.inSeconds < 60) return 'الآن';
    if (diff.inMinutes < 60) return 'منذ ${diff.inMinutes} دقيقة';
    if (diff.inHours < 24) return 'منذ ${diff.inHours} ساعة';
    if (diff.inDays == 1) return 'أمس';
    if (diff.inDays < 7) return 'منذ ${diff.inDays} أيام';
    final d = parsed.day.toString().padLeft(2, '0');
    final m = parsed.month.toString().padLeft(2, '0');
    final h = parsed.hour.toString().padLeft(2, '0');
    final min = parsed.minute.toString().padLeft(2, '0');
    return '$d/$m/${parsed.year} • $h:$min';
  }

  @override
  Widget build(BuildContext context) {
    final unread = !item.isRead;
    final typeUpper = item.type.toUpperCase();
    final isSecurityAlert = typeUpper.contains('SECURITY');
    final isBroadcast = typeUpper == 'ADMIN_BROADCAST';
    final isDirect = typeUpper == 'ADMIN_DIRECT_MESSAGE';
    final isFinancial = typeUpper.contains('ESCROW') ||
        typeUpper.contains('WALLET') ||
        typeUpper.contains('PAYOUT') ||
        typeUpper.contains('PAYMENT');
    final isBooking = typeUpper.contains('BOOKING') ||
        typeUpper.contains('CHECK') ||
        typeUpper.contains('HANDSHAKE');

    final Color accentColor = isSecurityAlert
        ? AppTheme.errorColor
        : isFinancial
            ? AppTheme.successColor
            : (isBroadcast || isDirect)
                ? AppTheme.warningColor
                : AppTheme.primaryColor;

    final Color iconBg = isSecurityAlert
        ? AppTheme.errorTint
        : isFinancial
            ? AppTheme.successTint
            : (isBroadcast || isDirect)
                ? AppTheme.warningTint
                : unread
                    ? AppTheme.primaryLight
                    : AppTheme.scaffoldBackground;

    final IconData iconData = isSecurityAlert
        ? LucideIcons.shieldAlert
        : isFinancial
            ? LucideIcons.wallet
            : isBooking
                ? LucideIcons.calendarCheck
                : isBroadcast
                    ? LucideIcons.megaphone
                    : isDirect
                        ? LucideIcons.mail
                        : item.isPinned
                            ? LucideIcons.pin
                            : LucideIcons.bell;

    return Container(
      decoration: BoxDecoration(
        color: isSecurityAlert
            ? AppTheme.errorTint
            : unread
                ? AppTheme.iceBackground
                : AppTheme.surfaceColor,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: isSecurityAlert
              ? AppTheme.errorBorder
              : unread
                  ? AppTheme.borderSkyStrong
                  : AppTheme.slateBorder,
          width: unread ? 1.4 : 1.0,
        ),
        boxShadow: unread
            ? [
                BoxShadow(
                  color: accentColor.withValues(alpha: 0.08),
                  blurRadius: 12,
                  offset: const Offset(0, 4),
                ),
              ]
            : null,
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: () => _handleTap(context),
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (unread || isSecurityAlert)
                    Container(width: 4, color: accentColor),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 42,
                            height: 42,
                            decoration: BoxDecoration(
                              color: iconBg,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                color: accentColor.withValues(alpha: 0.25),
                              ),
                            ),
                            child: Icon(
                              iconData,
                              size: 19,
                              color: unread || isSecurityAlert
                                  ? accentColor
                                  : AppTheme.textSecondary,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(
                                      child: Text(
                                        item.titleAr,
                                        style: TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: unread
                                              ? FontWeight.w800
                                              : FontWeight.w700,
                                          color: AppTheme.textPrimary,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    if (unread)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 7,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: accentColor,
                                          borderRadius:
                                              BorderRadius.circular(999),
                                        ),
                                        child: const Text(
                                          'جديد',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                            color: Colors.white,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 5),
                                Text(
                                  item.bodyAr,
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    color: AppTheme.textSecondary,
                                    height: 1.55,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        const Icon(
                                          LucideIcons.clock,
                                          size: 12,
                                          color: AppTheme.textSecondary,
                                        ),
                                        const SizedBox(width: 4),
                                        Text(
                                          _formatArabicTimestamp(
                                            item.createdAt,
                                          ),
                                          style: const TextStyle(
                                            fontSize: 11,
                                            color: AppTheme.textSecondary,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                    if (isSecurityAlert)
                                      const RahalTrustBadge(
                                        variant: RahalBadgeVariant.error,
                                        label: 'تنبيه أمني',
                                        icon: LucideIcons.shieldAlert,
                                      ),
                                    if (isFinancial)
                                      const RahalTrustBadge(
                                        variant: RahalBadgeVariant.verified,
                                        label: 'مالي / ضمان',
                                        icon: LucideIcons.wallet,
                                      ),
                                    if (isBooking && !isFinancial)
                                      const RahalTrustBadge(
                                        variant: RahalBadgeVariant.verified,
                                        label: 'حجز',
                                        icon: LucideIcons.calendarCheck,
                                      ),
                                    if (isBroadcast)
                                      const RahalTrustBadge(
                                        variant: RahalBadgeVariant.warning,
                                        label: 'تعميم إداري',
                                        icon: LucideIcons.megaphone,
                                      ),
                                    if (isDirect)
                                      const RahalTrustBadge(
                                        variant: RahalBadgeVariant.warning,
                                        label: 'رسالة الإدارة',
                                        icon: LucideIcons.mail,
                                      ),
                                    if (item.isPinned &&
                                        !isBroadcast &&
                                        !isDirect &&
                                        !isSecurityAlert)
                                      const RahalTrustBadge(
                                        variant: RahalBadgeVariant.warning,
                                        label: 'مثبت',
                                        icon: LucideIcons.pin,
                                      ),
                                    if (unread)
                                      TextButton(
                                        style: TextButton.styleFrom(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 8,
                                            vertical: 2,
                                          ),
                                          minimumSize: Size.zero,
                                          tapTargetSize:
                                              MaterialTapTargetSize.shrinkWrap,
                                        ),
                                        onPressed: () async {
                                          final messenger =
                                              ScaffoldMessenger.of(context);
                                          final err = await context
                                              .read<NotificationCubit>()
                                              .markAsRead(item.id);
                                          if (err != null) {
                                            messenger.showSnackBar(
                                              SnackBar(
                                                content: Text(err),
                                                backgroundColor:
                                                    AppTheme.errorColor,
                                              ),
                                            );
                                          }
                                        },
                                        child: const Text(
                                          'تحديد كمقروء',
                                          style: TextStyle(fontSize: 11.5),
                                        ),
                                      ),
                                  ],
                                ),
                              ],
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
        ),
      ),
    );
  }
}
