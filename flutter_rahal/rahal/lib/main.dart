import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'core/config/firebase_bootstrap.dart';
import 'modules/member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import 'modules/member_2_properties_discovery/data/properties_discovery_data.dart';
import 'core/network/dio_client.dart';
import 'core/routing/app_router.dart';
import 'core/storage/cache_helper.dart';
import 'core/theme/app_theme.dart';
import 'core/widgets/main_layout.dart';
import 'core/widgets/rahal_ui_components.dart';
import 'modules/member_6_admin_governance/data/admin_governance_data.dart';
import 'modules/member_6_admin_governance/logic/admin_governance_cubit.dart';
import 'modules/member_1_auth_kyc_notifications/data/auth_kyc_notifications_data.dart';
import 'modules/member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import 'modules/member_1_auth_kyc_notifications/presentation/complete_google_profile_screen.dart';
import 'modules/member_1_auth_kyc_notifications/presentation/login_screen.dart';
import 'modules/member_1_auth_kyc_notifications/presentation/kyc_wizard_screen.dart';
import 'modules/member_3_bookings_engine/data/bookings_engine_data.dart';
import 'modules/member_3_bookings_engine/logic/bookings_engine_cubit.dart';
import 'modules/member_4_host_contracts_handover/data/host_contracts_handover_data.dart';
import 'modules/member_4_host_contracts_handover/logic/host_contracts_handover_cubit.dart';
import 'modules/member_5_wallet_disputes_verify/data/wallet_disputes_verify_data.dart';
import 'modules/member_5_wallet_disputes_verify/logic/wallet_disputes_verify_cubit.dart';

// نقطة بداية تطبيق رحال: بتثبّت معالجات الأخطاء، تهيّئ CacheHelper وFirebase،
// وتحقن الـ 11 Repository والـ 10 Cubit وتدير بوابة الدخول (_AuthGate) حسب حالة الجلسة.



/// نقطة الدخول الرئيسية لتطبيق رحال: تهيئة التخزين المحلي والربط بالخادم وحماية شاملة ضد الأخطاء غير المتوقعة.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Global synchronous & rendering Flutter error guard — prevents red/grey crash screens
  FlutterError.onError = (FlutterErrorDetails details) {
    FlutterError.presentError(details);
    debugPrint('[Rahal][FlutterError] ${details.exceptionAsString()}');
  };

  // Global uncaught async Dart/Platform error guard — prevents app termination
  PlatformDispatcher.instance.onError = (Object error, StackTrace stack) {
    debugPrint('[Rahal][UncaughtAsyncError] $error\n$stack');
    return true;
  };

  // Friendly Arabic RTL fallback UI whenever any widget fails to build
  ErrorWidget.builder = (FlutterErrorDetails details) {
    return Material(
      color: AppTheme.scaffoldBackground,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Container(
            constraints: const BoxConstraints(maxWidth: 420),
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: AppTheme.surfaceColor,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: AppTheme.errorBorder),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  LucideIcons.triangleAlert,
                  size: 38,
                  color: AppTheme.errorColor,
                ),
                const SizedBox(height: 12),
                const Text(
                  'حدث خطأ غير متوقع في عرض هذه الجزئية',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textPrimary,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'تم احتواء المشكلة بأمان. يمكنك العودة للصفحة الرئيسية والمتابعة دون فقدان جلستك.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12.5,
                    color: AppTheme.textSecondary,
                    height: 1.5,
                  ),
                ),
                const SizedBox(height: 16),
                ElevatedButton.icon(
                  onPressed: () {
                    appNavigatorKey.currentState?.popUntil((r) => r.isFirst);
                  },
                  icon: const Icon(LucideIcons.home, size: 16),
                  label: const Text('العودة للصفحة الرئيسية'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  };

  await CacheHelper.init();
  await FirebaseBootstrap.initSafely();

  runApp(const RahalApp());
}

/// الجذر الرئيسي لتطبيق رحال مع دعم كامل للغة العربية (RTL) والعمل متعدد المنصات.
class RahalApp extends StatefulWidget {
  const RahalApp({super.key});

  @override
  State<RahalApp> createState() => _RahalAppState();
}

class _RahalAppState extends State<RahalApp> {
  late final DioClient _dioClient;
  late final AuthRepository _authRepository;
  late final MetaRepository _metaRepository;
  late final PropertyRepository _propertyRepository;
  late final BookingRepository _bookingRepository;
  late final HostRepository _hostRepository;
  late final AdminRepository _adminRepository;
  late final NotificationRepository _notificationRepository;
  late final WalletRepository _walletRepository;
  late final KycRepository _kycRepository;
  late final InquiryRepository _inquiryRepository;
  late final VerificationRepository _verificationRepository;

  late final AuthCubit _authCubit;
  late final DemoAccountsCubit _demoAccountsCubit;
  late final MetaCubit _metaCubit;
  late final PropertyCubit _propertyCubit;
  late final BookingCubit _bookingCubit;
  late final HostCubit _hostCubit;
  late final AdminCubit _adminCubit;
  late final NotificationCubit _notificationCubit;
  late final WalletCubit _walletCubit;
  late final KycCubit _kycCubit;
  late final InquiryCubit _inquiryCubit;

  @override
  void initState() {
    super.initState();
    _dioClient = DioClient();
    _authRepository = AuthRepository(_dioClient);
    _metaRepository = MetaRepository(_dioClient);
    _propertyRepository = PropertyRepository(_dioClient);
    _bookingRepository = BookingRepository(_dioClient);
    _hostRepository = HostRepository(_dioClient);
    _adminRepository = AdminRepository(_dioClient);
    _notificationRepository = NotificationRepository(_dioClient);
    _walletRepository = WalletRepository(_dioClient);
    _kycRepository = KycRepository(_dioClient);
    _inquiryRepository = InquiryRepository(_dioClient);
    _verificationRepository = VerificationRepository(_dioClient);

    _authCubit = AuthCubit(_authRepository);
    _demoAccountsCubit = DemoAccountsCubit(_authRepository);
    _metaCubit = MetaCubit(_metaRepository)..loadMetaOptions();
    _propertyCubit = PropertyCubit(_propertyRepository);
    _bookingCubit = BookingCubit(_bookingRepository);
    _hostCubit = HostCubit(_hostRepository);
    _adminCubit = AdminCubit(_adminRepository);
    _notificationCubit = NotificationCubit(_notificationRepository);
    _walletCubit = WalletCubit(_walletRepository);
    _kycCubit = KycCubit(_kycRepository);
    _inquiryCubit = InquiryCubit(_inquiryRepository);

    // ربط معترض المصادقة (401) بإغلاق الجلسة وتصفير الحالات تلقائياً
    _dioClient.onUnauthorized = _authCubit.forceLogout;

    // فحص الجلسة المحفوظة عند إقلاع التطبيق
    _authCubit.checkSession();
  }

  @override
  void dispose() {
    _authCubit.close();
    _demoAccountsCubit.close();
    _metaCubit.close();
    _propertyCubit.close();
    _bookingCubit.close();
    _hostCubit.close();
    _adminCubit.close();
    _notificationCubit.close();
    _walletCubit.close();
    _kycCubit.close();
    _inquiryCubit.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiRepositoryProvider(
      providers: [
        RepositoryProvider<AuthRepository>.value(value: _authRepository),
        RepositoryProvider<MetaRepository>.value(value: _metaRepository),
        RepositoryProvider<PropertyRepository>.value(
          value: _propertyRepository,
        ),
        RepositoryProvider<BookingRepository>.value(value: _bookingRepository),
        RepositoryProvider<HostRepository>.value(value: _hostRepository),
        RepositoryProvider<AdminRepository>.value(value: _adminRepository),
        RepositoryProvider<NotificationRepository>.value(
          value: _notificationRepository,
        ),
        RepositoryProvider<WalletRepository>.value(value: _walletRepository),
        RepositoryProvider<KycRepository>.value(value: _kycRepository),
        RepositoryProvider<InquiryRepository>.value(value: _inquiryRepository),
        RepositoryProvider<VerificationRepository>.value(
          value: _verificationRepository,
        ),
      ],
      child: MultiBlocProvider(
        providers: [
          BlocProvider<AuthCubit>.value(value: _authCubit),
          BlocProvider<DemoAccountsCubit>.value(value: _demoAccountsCubit),
          BlocProvider<MetaCubit>.value(value: _metaCubit),
          BlocProvider<PropertyCubit>.value(value: _propertyCubit),
          BlocProvider<BookingCubit>.value(value: _bookingCubit),
          BlocProvider<HostCubit>.value(value: _hostCubit),
          BlocProvider<AdminCubit>.value(value: _adminCubit),
          BlocProvider<NotificationCubit>.value(value: _notificationCubit),
          BlocProvider<WalletCubit>.value(value: _walletCubit),
          BlocProvider<KycCubit>.value(value: _kycCubit),
          BlocProvider<InquiryCubit>.value(value: _inquiryCubit),
        ],
        child: MaterialApp(
          navigatorKey: appNavigatorKey,
          title: 'رحال — سكن الطلاب والمغتربين',
          debugShowCheckedModeBanner: false,
          locale: const Locale('ar'),
          supportedLocales: const [
            Locale('ar'),
            Locale('en'),
          ],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: AppTheme.lightTheme,
          themeMode: ThemeMode.light,
          onGenerateRoute: AppRouter.onGenerateRoute,
          home: const _AuthGate(),
        ),
      ),
    );
  }
}

/// بوابة التوجيه التلقائي: تفتح MainLayout إذا وُجدت جلسة موثقة، أو LoginScreen خلاف ذلك.
class _AuthGate extends StatefulWidget {
  const _AuthGate();

  @override
  State<_AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<_AuthGate> with WidgetsBindingObserver {
  bool _bootResolved = false;
  String? _activeUserId;
  AuthNeedsRegistration? _lastOnboardingState;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        mounted &&
        context.read<AuthCubit>().state is AuthAuthenticated) {
      context.read<AuthCubit>().refreshProfileSilently();
      context.read<NotificationCubit>().loadNotifications(silent: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<AuthCubit, AuthState>(
      listener: (context, state) {
        if (state is AuthAuthenticated ||
            state is AuthUnauthenticated ||
            state is AuthNeedsRegistration) {
          _bootResolved = true;
        }
        if (state is AuthAuthenticated) {
          _lastOnboardingState = null;
          if (_activeUserId != state.user.id) {
            _activeUserId = state.user.id;
            context.read<InquiryCubit>().clear();
          }
          context.read<NotificationCubit>().startPolling();
          if (state.requiresKyc) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              appNavigatorKey.currentState?.push(
                MaterialPageRoute<void>(
                  builder: (_) => const KycWizardScreen(),
                ),
              );
            });
          }
        }
        if (state is AuthNeedsRegistration) {
          _lastOnboardingState = state;
        }
        if (state is AuthUnauthenticated) {
          _activeUserId = null;
          _lastOnboardingState = null;
          context.read<BookingCubit>().reset();
          context.read<HostCubit>().reset();
          context.read<AdminCubit>().reset();
          context.read<KycCubit>().reset();
          context.read<NotificationCubit>().clear();
          context.read<InquiryCubit>().clear();
          context.read<WalletCubit>().clear();
          appNavigatorKey.currentState?.popUntil((route) => route.isFirst);
        }
      },
      builder: (context, state) {
        if (state is AuthAuthenticated) {
          return MainLayout(key: ValueKey(state.user.id));
        }
        if (state is AuthNeedsRegistration) {
          return CompleteGoogleProfileScreen(onboardingState: state);
        }
        // Keep active session or onboarding screen mounted during transient in-session loading/error states
        if (_bootResolved &&
            (state is AuthLoading || state is AuthError)) {
          if (_activeUserId != null) {
            return MainLayout(key: ValueKey(_activeUserId!));
          }
          if (_lastOnboardingState != null) {
            return CompleteGoogleProfileScreen(
              onboardingState: _lastOnboardingState!,
            );
          }
        }

        if (!_bootResolved) {
          if (state is AuthInitial || state is AuthLoading) {
            return const Scaffold(
              body: LoadingWidget(message: 'جاري التحقق من الجلسة...'),
            );
          }
          if (state is AuthError) {
            return Scaffold(
              body: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    ErrorStateWidget(
                      message: state.message,
                      onRetry: () => context.read<AuthCubit>().checkSession(),
                    ),
                    TextButton(
                      onPressed: () {
                        _bootResolved = true;
                        context.read<AuthCubit>().logout();
                      },
                      child: const Text('تسجيل الخروج والعودة للدخول'),
                    ),
                  ],
                ),
              ),
            );
          }
        }

        return const LoginScreen();
      },
    );
  }
}
