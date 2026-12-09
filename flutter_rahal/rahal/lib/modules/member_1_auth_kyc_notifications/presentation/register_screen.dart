import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import '../logic/auth_kyc_notifications_cubit.dart';

// --- Merged from register_screen.dart ---
// شاشة في ميزة المصادقة وحسابات المستخدمين (RegisterScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة إنشاء حساب جديد بتصميم رحال (`auth/page.tsx`).
/// Registration screen aligned to Rahal React visual language supporting GUEST and HOST.
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();

  String _selectedRole = 'GUEST';
  String _selectedGender = 'male';
  String? _selectedGovernorate;
  bool _obscurePassword = true;

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _submitRegister() {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final cleanEmail = _emailController.text.trim();
    context.read<AuthCubit>().register(
          fullName: _nameController.text.trim(),
          email: cleanEmail.isNotEmpty ? cleanEmail : null,
          phoneNumber: _phoneController.text.trim(),
          role: _selectedRole,
          gender: _selectedGender,
          governorate: _selectedGovernorate,
          password: _passwordController.text,
        );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('إنشاء حساب جديد')),
      body: BlocConsumer<AuthCubit, AuthState>(
        listener: (context, state) {
          if (state is AuthAuthenticated || state is AuthNeedsRegistration) {
            Navigator.of(context).popUntil((route) => route.isFirst);
          } else if (state is AuthError) {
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
                maxWidth: 660,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const RahalHeaderBanner(
                      badgeText: 'تسجيل مباشر وسريع',
                      badgeIcon: LucideIcons.userPlus,
                      title: 'انضم إلى مجتمع رحال',
                      subtitle:
                          'أنشئ حسابك كطالب باحث عن سكن أو كمُضيف لعرض وحداتك السكنية الموثقة.',
                    ),
                    const SizedBox(height: 18),
                    RahalLuxuryCard(
                      child: Form(
                        key: _formKey,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            TextFormField(
                              controller: _nameController,
                              enabled: !isLoading,
                              decoration: const InputDecoration(
                                labelText: 'الاسم الكامل *',
                                hintText: 'مثال: سارة محمود أحمد',
                                prefixIcon: Icon(
                                  LucideIcons.idCard,
                                  color: AppTheme.primaryColor,
                                ),
                              ),
                              validator: (v) {
                                if ((v ?? '').trim().length < 3) {
                                  return 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل)';
                                }
                                return null;
                              },
                            ),
                            const SizedBox(height: 14),
                            TextFormField(
                              controller: _emailController,
                              enabled: !isLoading,
                              keyboardType: TextInputType.emailAddress,
                              decoration: const InputDecoration(
                                labelText: 'البريد الإلكتروني *',
                                hintText: 'name@gmail.com',
                                prefixIcon: Icon(
                                  LucideIcons.mail,
                                  color: AppTheme.primaryColor,
                                ),
                              ),
                              validator: (v) {
                                final text = (v ?? '').trim();
                                final regex = RegExp(
                                  r'^[\w\.\-]+@([\w\-]+\.)+[\w\-]{2,}$',
                                );
                                if (text.isEmpty || !regex.hasMatch(text)) {
                                  return 'يرجى إدخال بريد إلكتروني صحيح (إلزامي)';
                                }
                                return null;
                              },
                            ),
                            const SizedBox(height: 14),
                            TextFormField(
                              controller: _phoneController,
                              enabled: !isLoading,
                              keyboardType: TextInputType.phone,
                              decoration: const InputDecoration(
                                labelText: 'رقم الموبايل المصري *',
                                hintText: '01012345678',
                                prefixIcon: Icon(
                                  LucideIcons.phone,
                                  color: AppTheme.successColor,
                                ),
                              ),
                              validator: (v) {
                                final cleaned = (v ?? '')
                                    .trim()
                                    .replaceAll(RegExp(r'[\s\-]'), '');
                                final regex = RegExp(
                                  r'^(?:\+?20|0020|0)?1[0125]\d{8}$',
                                );
                                if (!regex.hasMatch(cleaned)) {
                                  return 'رقم الهاتف يجب أن يكون مصرياً صالحاً (010/011/012/015)';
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
                                hintText: '8 أحرف على الأقل (حروف وأرقام)',
                                prefixIcon: const Icon(
                                  LucideIcons.lock,
                                  color: AppTheme.primaryColor,
                                ),
                                suffixIcon: IconButton(
                                  onPressed: () => setState(
                                    () => _obscurePassword = !_obscurePassword,
                                  ),
                                  icon: Icon(
                                    _obscurePassword
                                        ? LucideIcons.eye
                                        : LucideIcons.eyeOff,
                                    size: 18,
                                  ),
                                ),
                              ),
                              validator: (v) {
                                final text = (v ?? '').trim();
                                if (text.length < 8) {
                                  return 'كلمة المرور يجب أن لا تقل عن 8 أحرف';
                                }
                                if (!RegExp(r'[A-Za-z\u0600-\u06FF]').hasMatch(text) ||
                                    !RegExp(r'\d').hasMatch(text)) {
                                  return 'يجب أن تحتوي كلمة المرور على حروف وأرقام معاً';
                                }
                                return null;
                              },
                            ),
                            Builder(
                              builder: (context) {
                                List<String> govs = const [];
                                try {
                                  govs = context
                                          .watch<MetaCubit>()
                                          .state
                                          .maybeOptions
                                          ?.governorates
                                          .map((g) => g.nameAr)
                                          .toList() ??
                                      const [];
                                } catch (_) {}
                                if (govs.isEmpty) return const SizedBox.shrink();
                                final safeGov = govs.contains(_selectedGovernorate)
                                    ? _selectedGovernorate
                                    : null;
                                return Padding(
                                  padding: const EdgeInsets.only(top: 14),
                                  child: DropdownButtonFormField<String>(
                                    initialValue: safeGov,
                                    isExpanded: true,
                                    menuMaxHeight: 300,
                                    decoration: const InputDecoration(
                                      labelText: 'المحافظة (اختياري)',
                                      prefixIcon: Icon(
                                        LucideIcons.mapPin,
                                        color: AppTheme.primaryColor,
                                      ),
                                    ),
                                    hint: const Text('اختر محافظتك'),
                                    items: govs
                                        .map(
                                          (g) => DropdownMenuItem<String>(
                                            value: g,
                                            child: Text(g),
                                          ),
                                        )
                                        .toList(),
                                    onChanged: isLoading
                                        ? null
                                        : (v) => setState(
                                              () => _selectedGovernorate = v,
                                            ),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 18),
                            const Text(
                              'نوع الحساب',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 8),
                            SegmentedButton<String>(
                              segments: const [
                                ButtonSegment(
                                  value: 'GUEST',
                                  label: Text('طالب / مستأجر'),
                                  icon: Icon(LucideIcons.graduationCap),
                                ),
                                ButtonSegment(
                                  value: 'HOST',
                                  label: Text('مُضيف (مالك)'),
                                  icon: Icon(LucideIcons.building2),
                                ),
                              ],
                              selected: {_selectedRole},
                              onSelectionChanged: isLoading
                                  ? null
                                  : (values) {
                                      setState(
                                        () => _selectedRole = values.first,
                                      );
                                    },
                            ),
                            const SizedBox(height: 16),
                            const Text(
                              'النوع',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 8),
                            SegmentedButton<String>(
                              segments: const [
                                ButtonSegment(value: 'male', label: Text('ذكر')),
                                ButtonSegment(
                                  value: 'female',
                                  label: Text('أنثى'),
                                ),
                              ],
                              selected: {_selectedGender},
                              onSelectionChanged: isLoading
                                  ? null
                                  : (values) {
                                      setState(
                                        () => _selectedGender = values.first,
                                      );
                                    },
                            ),
                            const SizedBox(height: 24),
                            RahalGradientButton(
                              label: 'إنشاء الحساب والدخول',
                              icon: LucideIcons.circleCheck,
                              isLoading: isLoading,
                              gradient: AppTheme.brandAccentGradient,
                              onPressed: _submitRegister,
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
                              onPressed: isLoading
                                  ? null
                                  : () => context
                                      .read<AuthCubit>()
                                      .signInWithGoogle(role: _selectedRole),
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 13,
                                  horizontal: 16,
                                ),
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
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 24),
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
}
