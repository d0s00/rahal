import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../data/auth_kyc_notifications_data.dart';
import '../logic/auth_kyc_notifications_cubit.dart';
import 'register_screen.dart';

// --- Merged from login_screen.dart ---
// ============================================================================
// الملف: login_screen.dart
// الوظيفة (Purpose): شاشة واجهة مستخدم (Flutter Screen) (LoginScreen): تعرض تجربة عربية كاملة (RTL) متجاوبة وتربط تفاعل المستخدم بالـ Cubit.
// الطبقة المعمارية (Layer): Flutter Mobile — Presentation Layer (Arabic RTL Screens & Widgets)
// مسار الربط (Flow): يُستدعى داخل شجرة التطبيق (RahalApp / AppRouter) ويتكامل مع DioClient وـ Cubits لتحديث الواجهة.
// ملاحظات الأداء والأمان (Perf/Security): يحرر الموارد (dispose) ويفحص isClosed/mounted لمنع تسرب الذاكرة (Memory Leaks).
// ============================================================================


/// شاشة تسجيل الدخول المطابقة لتصميم `frontend/src/app/auth/page.tsx`.
/// Login screen faithfully aligned to Rahal React 2-column Auth layout + API-driven demo switcher.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifierController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;

  @override
  void initState() {
    super.initState();
    final demoCubit = context.read<DemoAccountsCubit>();
    if (demoCubit.state is DemoAccountsInitial) {
      demoCubit.loadDemoAccounts();
    }
  }

  @override
  void dispose() {
    _identifierController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _submitLogin() {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    context.read<AuthCubit>().login(
          identifier: _identifierController.text.trim(),
          password: _passwordController.text,
        );
  }

  void _signInWithGoogle() {
    context.read<AuthCubit>().signInWithGoogle();
  }

  Widget _buildLoginFormCard(BuildContext context, bool isLoading) {
    return RahalLuxuryCard(
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: AppTheme.successTint,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: AppTheme.successBorder,
                  ),
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      LucideIcons.shieldCheck,
                      size: 13,
                      color: AppTheme.successColor,
                    ),
                    SizedBox(width: 5),
                    Flexible(
                      child: Text(
                        'دخول موثق بالبريد أو الهاتف',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.successColor,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 10),
            const Text(
              'تسجيل الدخول',
              style: TextStyle(
                fontSize: 19,
                fontWeight: FontWeight.w800,
                color: AppTheme.textPrimary,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              'أدخل بريدك الإلكتروني أو رقم الهاتف المصري المسجل للمتابعة',
              style: TextStyle(
                fontSize: 12.5,
                color: AppTheme.textSecondary,
              ),
            ),
            const SizedBox(height: 18),
            TextFormField(
              controller: _identifierController,
              enabled: !isLoading,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(
                labelText: 'البريد الإلكتروني أو رقم الهاتف المصري *',
                hintText: 'name@rahal.eg أو 01012345678',
                prefixIcon: Icon(
                  LucideIcons.user,
                  color: AppTheme.primaryColor,
                  size: 18,
                ),
              ),
              validator: (value) {
                final text = (value ?? '').trim();
                if (text.isEmpty) {
                  return 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف';
                }
                if (text.contains('@')) {
                  final emailRegex = RegExp(
                    r'^[\w\.\-]+@([\w\-]+\.)+[\w\-]{2,}$',
                  );
                  if (!emailRegex.hasMatch(text)) {
                    return 'صيغة البريد الإلكتروني غير صحيحة';
                  }
                } else {
                  final cleaned = text.replaceAll(RegExp(r'[\s\-]'), '');
                  final phoneRegex = RegExp(
                    r'^(?:\+?20|0020|0)?1[0125]\d{8}$',
                  );
                  if (!phoneRegex.hasMatch(cleaned)) {
                    return 'أدخل رقم هاتف مصري صالح (010 / 011 / 012 / 015)';
                  }
                }
                return null;
              },
            ),
            const SizedBox(height: 14),
            TextFormField(
              controller: _passwordController,
              enabled: !isLoading,
              obscureText: _obscurePassword,
              decoration: InputDecoration(
                labelText: 'كلمة المرور *',
                hintText: '••••••••',
                prefixIcon: const Icon(
                  LucideIcons.lock,
                  color: AppTheme.primaryColor,
                  size: 18,
                ),
                suffixIcon: IconButton(
                  onPressed: () {
                    setState(() {
                      _obscurePassword = !_obscurePassword;
                    });
                  },
                  icon: Icon(
                    _obscurePassword ? LucideIcons.eye : LucideIcons.eyeOff,
                    size: 18,
                  ),
                ),
              ),
              validator: (value) {
                if ((value ?? '').trim().length < 6) {
                  return 'كلمة المرور يجب أن لا تقل عن 6 أحرف';
                }
                return null;
              },
              onFieldSubmitted: (_) => _submitLogin(),
            ),
            const SizedBox(height: 20),
            RahalGradientButton(
              label: 'دخول إلى المنصة',
              icon: LucideIcons.logIn,
              isLoading: isLoading,
              onPressed: _submitLogin,
            ),
            const SizedBox(height: 12),
            Row(
              children: const [
                Expanded(child: Divider()),
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: 10),
                  child: Text(
                    'أو',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppTheme.textSecondary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Expanded(child: Divider()),
              ],
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: isLoading ? null : _signInWithGoogle,
              style: OutlinedButton.styleFrom(
                padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 16),
                backgroundColor: Colors.white,
                foregroundColor: AppTheme.textPrimary,
                side: BorderSide(color: AppTheme.borderColor),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              icon: const Icon(
                LucideIcons.globe,
                size: 18,
                color: Color(0xFF4285F4),
              ),
              label: const Text(
                'المتابعة باستخدام Google',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: isLoading
                  ? null
                  : () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const RegisterScreen(),
                        ),
                      );
                    },
              icon: const Icon(LucideIcons.userPlus, size: 17),
              label: const Text('ليس لديك حساب؟ إنشاء حساب جديد'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BlocConsumer<AuthCubit, AuthState>(
        listener: (context, state) {
          if (state is AuthError) {
            ScaffoldMessenger.of(context)
              ..hideCurrentSnackBar()
              ..showSnackBar(
                SnackBar(
                  content: Text(state.message),
                  backgroundColor: AppTheme.errorColor,
                ),
              );
          }
        },
        builder: (context, state) {
          final isLoading = state is AuthLoading;

          return SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: ResponsiveConstrainedBox(
                maxWidth: 1080,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Center(child: RahalBrandLogo()),
                    const SizedBox(height: 18),
                    const RahalHeaderBanner(
                      badgeText: 'بوابة الحساب الموحد الآمن',
                      badgeIcon: LucideIcons.shieldCheck,
                      title: 'مرحباً بك في منصة رحال',
                      subtitle:
                          'سجّل الدخول لاستكشاف وحجز الوحدات السكنية الموثقة بالقرب من جامعتك أو إدارة عقاراتك وطلبات الحجز.',
                    ),
                    const SizedBox(height: 18),
                    LayoutBuilder(
                      builder: (context, constraints) {
                        if (constraints.maxWidth >= 860) {
                          return Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                flex: 6,
                                child: _buildLoginFormCard(context, isLoading),
                              ),
                              const SizedBox(width: 18),
                              Expanded(
                                flex: 5,
                                child: _buildDemoSwitcher(context, isLoading),
                              ),
                            ],
                          );
                        }
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            _buildLoginFormCard(context, isLoading),
                            const SizedBox(height: 18),
                            _buildDemoSwitcher(context, isLoading),
                          ],
                        );
                      },
                    ),
                    const RahalGlobalFooter(),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildDemoSwitcher(BuildContext context, bool isLoading) {
    return RahalLuxuryCard(
      backgroundColor: AppTheme.iceBackground,
      borderColor: AppTheme.borderSkyStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: AppTheme.primaryLight,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppTheme.borderSkyStrong),
                ),
                child: const Icon(
                  LucideIcons.zap,
                  color: AppTheme.primaryColor,
                  size: 18,
                ),
              ),
              const SizedBox(width: 10),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'التبديل السريع بين الحسابات التجريبية',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                    Text(
                      'حسابات موثقة تُجلب مباشرة من الخادم لتجربة جميع الأدوار',
                      style: TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          BlocBuilder<DemoAccountsCubit, DemoAccountsState>(
            builder: (context, demoState) {
              if (demoState is DemoAccountsInitial ||
                  demoState is DemoAccountsLoading) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Row(
                    children: [
                      SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                      SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'جاري جلب الحسابات التجريبية من الخادم...',
                          style: TextStyle(
                            fontSize: 12.5,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              }

              if (demoState is DemoAccountsError) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      demoState.message,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.errorColor,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: () =>
                          context.read<DemoAccountsCubit>().loadDemoAccounts(),
                      icon: const Icon(LucideIcons.refreshCw, size: 16),
                      label: const Text('إعادة المحاولة'),
                    ),
                  ],
                );
              }

              if (demoState is DemoAccountsEmpty) {
                return const Text(
                  'لا توجد حسابات تجريبية متاحة من الخادم حالياً.',
                  style: TextStyle(
                    fontSize: 12.5,
                    color: AppTheme.textSecondary,
                  ),
                );
              }

              final accounts = (demoState as DemoAccountsSuccess).accounts;
              return Wrap(
                spacing: 10,
                runSpacing: 10,
                children: accounts
                    .map(
                      (account) => _DemoAccountTile(
                        account: account,
                        isLoading: isLoading,
                        onTap: () {
                          context.read<AuthCubit>().quickDemoLogin(
                                accountId: account.id,
                                role: account.role,
                              );
                        },
                      ),
                    )
                    .toList(),
              );
            },
          ),
        ],
      ),
    );
  }
}

class _DemoAccountTile extends StatelessWidget {
  final UserModel account;
  final bool isLoading;
  final VoidCallback onTap;

  const _DemoAccountTile({
    required this.account,
    required this.isLoading,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isHost = account.isHost;
    final isAdmin = account.isAdmin;
    final accent = isAdmin
        ? AppTheme.textPrimary
        : isHost
            ? AppTheme.successColor
            : AppTheme.primaryColor;

    return Material(
      color: AppTheme.surfaceColor,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: isLoading ? null : onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: AppTheme.borderSkyStrong),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircleAvatar(
                radius: 16,
                backgroundColor: accent.withValues(alpha: 0.12),
                child: Icon(
                  isAdmin
                      ? LucideIcons.shieldAlert
                      : isHost
                          ? LucideIcons.building2
                          : LucideIcons.home,
                  size: 16,
                  color: accent,
                ),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      account.fullName.isNotEmpty
                          ? account.fullName
                          : account.roleLabelAr,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                    Text(
                      account.roleLabelAr,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: accent,
                      ),
                    ),
                    Text(
                      '${account.isKycVerified ? 'موثق KYC' : 'غير موثق'} • ${account.availableWalletBalance.toStringAsFixed(0)} ج.م',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 10,
                        color: AppTheme.textSecondary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
