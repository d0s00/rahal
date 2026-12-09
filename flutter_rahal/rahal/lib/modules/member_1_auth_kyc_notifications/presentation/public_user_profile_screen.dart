import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_2_properties_discovery/presentation/property_details_screen.dart';
import '../../member_2_properties_discovery/presentation/property_widgets.dart';
import '../data/auth_kyc_notifications_data.dart';

// --- Merged from public_user_profile_screen.dart ---
// شاشة في ميزة المصادقة وحسابات المستخدمين (PublicUserProfileScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// صفحة الملف العام للمستخدم والمضيف (`frontend/src/app/users/[id]/page.tsx`).
/// Public User Profile screen showing verification status, trust stats, properties & reviews.
class PublicUserProfileScreen extends StatefulWidget {
  final String userId;

  const PublicUserProfileScreen({super.key, required this.userId});

  @override
  State<PublicUserProfileScreen> createState() =>
      _PublicUserProfileScreenState();
}

class _PublicUserProfileScreenState extends State<PublicUserProfileScreen> {
  late Future<PublicUserProfileModel> _future;

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _load() {
    _future = context.read<AuthRepository>().getPublicUserProfile(widget.userId);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الملف العام والموثوقية')),
      body: ResponsiveConstrainedBox(
        maxWidth: 920,
        child: FutureBuilder<PublicUserProfileModel>(
          future: _future,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const LoadingWidget(message: 'جاري جلب الملف العام...');
            }
            if (snapshot.hasError) {
              return ErrorStateWidget(
                message: snapshot.error.toString(),
                onRetry: () => setState(_load),
              );
            }
            final profile = snapshot.data;
            if (profile == null) {
              return const EmptyStateWidget(
                title: 'المستخدم غير موجود',
                icon: LucideIcons.userX,
              );
            }

            final properties = profile.rawProperties
                .map(PropertyModel.fromJson)
                .toList();

            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                RahalHeaderBanner(
                  badgeText: profile.role == 'HOST'
                      ? (profile.isVerified ? 'مُضيف موثوق' : 'مُضيف (غير موثوق)')
                      : profile.role == 'SUPER_ADMIN'
                          ? 'إدارة المنصة'
                          : 'نزيل / طالب',
                  badgeIcon: LucideIcons.user,
                  title: profile.fullNameAr,
                  subtitle:
                      '${profile.governorateAr} • إقامات مكتملة: ${profile.completedStaysCount} • تقييمات: ${profile.reviewsCount}',
                  trailing: CircleAvatar(
                    radius: 30,
                    backgroundColor: Colors.white.withValues(alpha: 0.2),
                    child: Text(
                      profile.avatarInitials.isEmpty
                          ? 'ر'
                          : profile.avatarInitials,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                        fontSize: 18,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    RahalTrustBadge(
                      variant: profile.isVerified
                          ? RahalBadgeVariant.verified
                          : RahalBadgeVariant.unverified,
                      label: profile.isVerified
                          ? 'موثوق بالرقم القومي'
                          : 'غير موثوق',
                    ),
                    RahalTrustBadge(
                      variant: RahalBadgeVariant.trustScore,
                      label:
                          'نقاط الثقة ${profile.trustScore.toStringAsFixed(2)} / 5.0',
                    ),
                    RahalTrustBadge(
                      variant: RahalBadgeVariant.safeZone,
                      label:
                          'متوسط التقييم ${profile.averageRating.toStringAsFixed(1)}',
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                Text(
                  'الوحدات المعروضة (${properties.length})',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 10),
                if (properties.isEmpty)
                  const EmptyStateWidget(
                    icon: LucideIcons.building2,
                    title: 'لا توجد وحدات نشطة معروضة لهذا الحساب',
                  )
                else
                  ...properties.map(
                    (p) => Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: PropertyCard(
                        property: p,
                        onTap: () {
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) =>
                                  PropertyDetailsScreen(property: p),
                            ),
                          );
                        },
                      ),
                    ),
                  ),
                const SizedBox(height: 16),
                Text(
                  'التقييمات والمراجعات (${profile.reviews.length})',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 10),
                if (profile.reviews.isEmpty)
                  const EmptyStateWidget(
                    icon: LucideIcons.star,
                    title: 'لا توجد مراجعات مسجلة بعد',
                  )
                else
                  ...profile.reviews.map(
                    (r) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: RahalLuxuryCard(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${r.authorName} • ${r.propertyTitleAr}',
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                                if (r.rating != null)
                                  RahalTrustBadge(
                                    variant: RahalBadgeVariant.trustScore,
                                    label: '${r.rating} ★',
                                  ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              r.content,
                              style: const TextStyle(
                                fontSize: 12.5,
                                color: AppTheme.textSecondary,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              r.createdAt,
                              style: const TextStyle(
                                fontSize: 11,
                                color: AppTheme.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}
