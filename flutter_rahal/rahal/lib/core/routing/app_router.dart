import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../modules/member_6_admin_governance/data/admin_governance_data.dart';
import '../../modules/member_6_admin_governance/presentation/admin_dashboard_screen.dart';
import '../../modules/member_5_wallet_disputes_verify/presentation/admin_dispute_detail_screen.dart';
import '../../modules/member_6_admin_governance/presentation/admin_user_dossier_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/login_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/profile_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/public_user_profile_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/register_screen.dart';
import '../../modules/member_3_bookings_engine/data/bookings_engine_data.dart';
import '../../modules/member_4_host_contracts_handover/presentation/active_stay_hub_screen.dart';
import '../../modules/member_3_bookings_engine/presentation/booking_request_screen.dart';
import '../../modules/member_4_host_contracts_handover/presentation/live_qr_handover_screen.dart';
import '../../modules/member_3_bookings_engine/presentation/my_bookings_screen.dart';
import '../../modules/member_4_host_contracts_handover/presentation/add_property_screen.dart';
import '../../modules/member_4_host_contracts_handover/presentation/host_properties_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/kyc_wizard_screen.dart';
import '../../modules/member_1_auth_kyc_notifications/presentation/notifications_screen.dart';
import '../../modules/member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../modules/member_2_properties_discovery/presentation/home_screen.dart';
import '../../modules/member_2_properties_discovery/presentation/landmark_discovery_search_screen.dart';
import '../../modules/member_2_properties_discovery/presentation/property_details_screen.dart';
import '../../modules/member_5_wallet_disputes_verify/presentation/verification_center_screen.dart';
import '../../modules/member_5_wallet_disputes_verify/presentation/wallet_hub_screen.dart';
import '../guards/role_guard.dart';
import '../network/dio_client.dart';
import '../widgets/rahal_ui_components.dart';

// الموجّه المركزي للشاشات (Named Routes): بيربط المسارات مثل /properties/:id و /admin/dashboard
// بالشاشات المناسبة وحراس الصلاحيات وبيحمّل البيانات من السيرفر لو الرابط جاي مباشر.


/// Centralized named route table for Rahal (Guest, Host, and Admin flows).
/// Protected admin screens are wrapped in [RoleGuardWidget] for client-side RBAC.
class AppRouter {
  AppRouter._();

  static Route<dynamic> onGenerateRoute(RouteSettings settings) {
    final rawName = settings.name ?? '/';
    final uri = Uri.tryParse(rawName);
    final path = uri?.path ?? rawName;
    final args = settings.arguments is Map<String, dynamic>
        ? settings.arguments as Map<String, dynamic>
        : const <String, dynamic>{};

    if (path == '/' || path.isEmpty) {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const HomeScreen(),
      );
    }

    if (path == '/search') {
      final gov =
          (args['governorate'] ?? uri?.queryParameters['governorate'])?.toString();
      final lm =
          (args['landmarkId'] ?? uri?.queryParameters['landmark'])?.toString();
      final q = (args['searchQuery'] ?? uri?.queryParameters['q'])?.toString();
      final csrRaw = args['csrOnly'] ?? uri?.queryParameters['csrSupported'];
      final csrOnly = csrRaw == true || csrRaw?.toString() == 'true';
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => LandmarkDiscoverySearchScreen(
          initialGovernorate: gov,
          initialLandmarkId: lm,
          initialSearchQuery: q,
          initialCsrOnly: csrOnly,
        ),
      );
    }

    if (path == '/unauthorized') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => UnauthorizedScreen(
          titleAr: args['titleAr']?.toString(),
          subtitleAr: args['subtitleAr']?.toString(),
          enableAutoRedirect: args['enableAutoRedirect'] != false,
        ),
      );
    }

    if (path == '/auth') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const LoginScreen(),
      );
    }

    if (path == '/register') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const RegisterScreen(),
      );
    }

    if (path == '/checkout') {
      final prop = args['property'];
      if (prop is PropertyModel) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => BookingRequestScreen(property: prop),
        );
      }
      final propId = (args['propertyId'] ?? uri?.queryParameters['propertyId'])?.toString();
      if (propId != null && propId.trim().isNotEmpty) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => _RemotePropertyCheckoutLoader(propertyId: propId.trim()),
        );
      }
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const LandmarkDiscoverySearchScreen(),
      );
    }

    if (path == '/bookings') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const MyBookingsScreen(),
      );
    }

    final activeStayMatch = RegExp(r'^/bookings/([^/]+)/active$').firstMatch(path);
    if (activeStayMatch != null) {
      final bookingId = Uri.decodeComponent(activeStayMatch.group(1) ?? '').trim();
      final initialBooking = args['booking'];
      if (initialBooking is BookingModel) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => ActiveStayHubScreen(
            initialBooking: initialBooking,
            isHostView: args['isHostView'] == true,
          ),
        );
      }
      if (bookingId.isNotEmpty) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => _RemoteActiveStayLoader(
            bookingId: bookingId,
            isHostView: args['isHostView'] == true,
          ),
        );
      }
    }

    if (path == '/qr') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const LiveQrHandoverScreen(),
      );
    }

    if (path == '/wallet') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const WalletHubScreen(),
      );
    }

    if (path == '/kyc') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const KycWizardScreen(),
      );
    }

    if (path == '/notifications') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const NotificationsScreen(),
      );
    }

    if (path == '/profile') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const ProfileScreen(),
      );
    }

    if (path == '/host/dashboard' || path == '/host/bookings') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const HostPropertiesScreen(),
      );
    }

    if (path == '/host/add-property' || path == '/properties/new') {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => const AddPropertyScreen(),
      );
    }

    if (path.startsWith('/properties/') && path != '/properties/new') {
      final propertyId = Uri.decodeComponent(
        path.replaceFirst('/properties/', '').trim(),
      );
      if (propertyId.isNotEmpty) {
        final prop = args['property'];
        if (prop is PropertyModel) {
          return MaterialPageRoute<void>(
            settings: settings,
            builder: (_) => PropertyDetailsScreen(property: prop),
          );
        }
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => _RemotePropertyDetailsLoader(propertyId: propertyId),
        );
      }
    }

    if (path == '/admin/dashboard') {
      final tabParam = uri?.queryParameters['tab']?.trim();
      final mappedSection = tabParam == 'flagged_chat'
          ? 'SECURITY_ALERTS'
          : tabParam == 'notifications' || tabParam == 'announcements'
              ? 'NOTIFICATIONS'
              : tabParam == 'disputes'
                  ? 'DISPUTES'
                  : null;
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => RoleGuardWidget(
          allowedRoles: const ['SUPER_ADMIN'],
          screenNameAr: 'لوحة تحكم الإدارة',
          child: AdminDashboardScreen(initialSection: mappedSection),
        ),
      );
    }

    final adminDisputeMatch = RegExp(r'^/admin/disputes/([^/]+)$').firstMatch(path);
    if (adminDisputeMatch != null) {
      final disputeArg = args['dispute'];
      if (disputeArg is AdminDisputeModel) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => AdminDisputeDetailScreen(dispute: disputeArg),
        );
      }
      final disputeId = Uri.decodeComponent(adminDisputeMatch.group(1) ?? '').trim();
      if (disputeId.isNotEmpty) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => RoleGuardWidget(
            allowedRoles: const ['SUPER_ADMIN'],
            requiredAnyPermissions: const ['manage_disputes'],
            screenNameAr: 'ملف النزاع والأدلة',
            child: _RemoteAdminDisputeLoader(disputeId: disputeId),
          ),
        );
      }
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => RoleGuardWidget(
          allowedRoles: const ['SUPER_ADMIN'],
          screenNameAr: 'لوحة تحكم الإدارة',
          child: const AdminDashboardScreen(),
        ),
      );
    }

    if (path == '/verify' || path == '/admin/verification') {
      final hash = (args['hash'] ??
              args['ref'] ??
              uri?.queryParameters['q'] ??
              uri?.queryParameters['hash'] ??
              uri?.queryParameters['ref'])
          ?.toString();
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => VerificationCenterScreen(
          initialHash: hash,
          isAdminRoute: path == '/admin/verification',
        ),
      );
    }

    if (path.startsWith('/admin/users/')) {
      final userId = Uri.decodeComponent(
        path.replaceFirst('/admin/users/', '').trim(),
      );
      if (userId.isNotEmpty) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => RoleGuardWidget(
            allowedRoles: const ['SUPER_ADMIN'],
            requiredAnyPermissions: const ['manage_users', 'manage_staff'],
            screenNameAr: 'ملف مراقبة المستخدم 360°',
            child: AdminUserDossierScreen(userId: userId),
          ),
        );
      }
    }

    if (path.startsWith('/users/')) {
      final userId = Uri.decodeComponent(
        path.replaceFirst('/users/', '').trim(),
      );
      if (userId.isNotEmpty) {
        return MaterialPageRoute<void>(
          settings: settings,
          builder: (_) => PublicUserProfileScreen(userId: userId),
        );
      }
    }

    return MaterialPageRoute<void>(
      settings: settings,
      builder: (_) => const UnauthorizedScreen(enableAutoRedirect: false),
    );
  }
}

class _RemotePropertyDetailsLoader extends StatelessWidget {
  final String propertyId;

  const _RemotePropertyDetailsLoader({required this.propertyId});

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<PropertyModel>(
      future: context.read<PropertyRepository>().getPropertyById(propertyId),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(
            body: LoadingWidget(message: 'جاري تحميل تفاصيل الوحدة...'),
          );
        }
        if (snapshot.hasError || !snapshot.hasData) {
          return Scaffold(
            appBar: AppBar(title: const Text('تفاصيل الوحدة')),
            body: ErrorStateWidget(
              message: snapshot.error != null
                  ? DioClient.extractErrorMessage(snapshot.error!)
                  : 'تعذر تحميل بيانات الوحدة المطلوبة.',
              onRetry: () => Navigator.of(context)
                  .pushReplacementNamed('/properties/$propertyId'),
            ),
          );
        }
        return PropertyDetailsScreen(property: snapshot.data!);
      },
    );
  }
}

class _RemotePropertyCheckoutLoader extends StatelessWidget {
  final String propertyId;

  const _RemotePropertyCheckoutLoader({required this.propertyId});

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<PropertyModel>(
      future: context.read<PropertyRepository>().getPropertyById(propertyId),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(
            body: LoadingWidget(message: 'جاري تجهيز صفحة الحجز...'),
          );
        }
        if (snapshot.hasError || !snapshot.hasData) {
          return Scaffold(
            appBar: AppBar(title: const Text('إتمام الحجز')),
            body: ErrorStateWidget(
              message: snapshot.error != null
                  ? DioClient.extractErrorMessage(snapshot.error!)
                  : 'تعذر تحميل بيانات الوحدة المطلوبة للحجز.',
              onRetry: () => Navigator.of(context)
                  .pushReplacementNamed('/checkout?propertyId=$propertyId'),
            ),
          );
        }
        return BookingRequestScreen(property: snapshot.data!);
      },
    );
  }
}

class _RemoteActiveStayLoader extends StatelessWidget {
  final String bookingId;
  final bool isHostView;

  const _RemoteActiveStayLoader({
    required this.bookingId,
    this.isHostView = false,
  });

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<BookingModel>(
      future: context.read<BookingRepository>().getBookingById(bookingId),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(
            body: LoadingWidget(message: 'جاري تحميل بيانات الإقامة...'),
          );
        }
        if (snapshot.hasError || !snapshot.hasData) {
          return Scaffold(
            appBar: AppBar(title: const Text('متابعة الإقامة')),
            body: ErrorStateWidget(
              message: snapshot.error != null
                  ? DioClient.extractErrorMessage(snapshot.error!)
                  : 'تعذر تحميل تفاصيل الحجز المطلوب.',
              onRetry: () => Navigator.of(context)
                  .pushReplacementNamed('/bookings/$bookingId/active'),
            ),
          );
        }
        return ActiveStayHubScreen(
          initialBooking: snapshot.data!,
          isHostView: isHostView,
        );
      },
    );
  }
}

class _RemoteAdminDisputeLoader extends StatelessWidget {
  final String disputeId;

  const _RemoteAdminDisputeLoader({required this.disputeId});

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<AdminDisputeModel>(
      future: context.read<AdminRepository>().getDisputeById(disputeId),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(
            body: LoadingWidget(message: 'جاري تحميل ملف النزاع...'),
          );
        }
        if (snapshot.hasError || !snapshot.hasData) {
          return Scaffold(
            appBar: AppBar(title: const Text('ملف النزاع')),
            body: ErrorStateWidget(
              message: snapshot.error != null
                  ? DioClient.extractErrorMessage(snapshot.error!)
                  : 'تعذر تحميل ملف النزاع المطلوب.',
              onRetry: () => Navigator.of(context)
                  .pushReplacementNamed('/admin/disputes/$disputeId'),
            ),
          );
        }
        return AdminDisputeDetailScreen(dispute: snapshot.data!);
      },
    );
  }
}
