import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../logic/auth_kyc_notifications_cubit.dart';

// --- Merged from complete_google_profile_screen.dart ---
// شاشة في ميزة المصادقة وحسابات المستخدمين (CompleteGoogleProfileScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة استكمال بيانات مستخدم Google الجديد (رقم الهاتف المصري، الاسم، الدور، النوع)
/// قبل الانتقال مباشرة لشاشة توثيق البطاقة الشخصية (KYC).
class CompleteGoogleProfileScreen extends StatefulWidget {
  final AuthNeedsRegistration onboardingState;

  const CompleteGoogleProfileScreen({
    super.key,
    required this.onboardingState,
  });

  @override
  State<CompleteGoogleProfileScreen> createState() =>
      _CompleteGoogleProfileScreenState();
}

class _CompleteGoogleProfileScreenState
    extends State<CompleteGoogleProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _emailController;
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();

  late String _selectedRole;
  String _selectedGender = 'male';
  bool _submitting = false;
  bool _obscurePassword = true;

  @override
  void initState() {
    super.initState();
    _nameController = TextEditingController(
      text: widget.onboardingState.fullName,
    );
    _emailController = TextEditingController(
      text: widget.onboardingState.email,
    );
    _selectedRole = widget.onboardingState.initialRole == 'HOST'
        ? 'HOST'
        : 'GUEST';
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _submitting = true);
    final error = await context.read<AuthCubit>().completeGoogleRegistration(
      onboardingToken: widget.onboardingState.onboardingToken,
      fullName: _nameController.text.trim(),
      phoneNumber: _phoneController.text.trim(),
      role: _selectedRole,
      gender: _selectedGender,
      password: _passwordController.text.trim(),
    );
    if (!mounted) return;
    setState(() => _submitting = false);
    if (error != null) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(error),
            backgroundColor: AppTheme.errorColor,
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final isLoading =
        _submitting || context.watch<AuthCubit>().state is AuthLoading;

    return Scaffold(
      appBar: AppBar(
        title: const Text('استكمال بيانات الحساب'),
        leading: IconButton(
          icon: const Icon(LucideIcons.arrowRight),
          tooltip: 'العودة لتسجيل الدخول',
          onPressed: isLoading
              ? null
              : () => context.read<AuthCubit>().cancelGoogleRegistration(),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: ResponsiveConstrainedBox(
            maxWidth: 660,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const RahalHeaderBanner(
                  badgeText: 'خطوة 1 من 2 — استكمال البيانات',
                  badgeIcon: LucideIcons.userCheck,
                  title: 'أهلاً بك في رحال!',
                  subtitle:
                      'تم توثيق بريدك عبر Google بنجاح. أكمل رقم موبايلك وبياناتك الأساسية ثم انتقل لتوثيق حسابك بالبطاقة الشخصية.',
                ),
                const SizedBox(height: 18),
                RahalLuxuryCard(
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        TextFormField(
                          controller: _emailController,
                          readOnly: true,
                          enabled: false,
                          decoration: const InputDecoration(
                            labelText: 'بريد Google الموثّق',
                            prefixIcon: Icon(
                              LucideIcons.badgeCheck,
                              color: AppTheme.successColor,
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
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
                            labelText: 'كلمة المرور الاحتياطية (إلزامي) *',
                            hintText: '8 أحرف على الأقل (حروف وأرقام) للدخول بالبريد لاحقاً',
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
                              return 'كلمة المرور مطلوبة ولا تقل عن 8 أحرف';
                            }
                            if (!RegExp(r'[A-Za-z\u0600-\u06FF]').hasMatch(text) ||
                                !RegExp(r'\d').hasMatch(text)) {
                              return 'يجب أن تحتوي كلمة المرور على حروف وأرقام معاً';
                            }
                            return null;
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
                              : (values) =>
                                    setState(() => _selectedRole = values.first),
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
                            ButtonSegment(value: 'female', label: Text('أنثى')),
                          ],
                          selected: {_selectedGender},
                          onSelectionChanged: isLoading
                              ? null
                              : (values) => setState(
                                  () => _selectedGender = values.first,
                                ),
                        ),
                        const SizedBox(height: 16),
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: AppTheme.successTint,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: AppTheme.successBorder),
                          ),
                          child: const Row(
                            children: [
                              Icon(
                                LucideIcons.shieldCheck,
                                size: 18,
                                color: AppTheme.successColor,
                              ),
                              SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  'الخطوة التالية: سيتم توجيهك تلقائياً إلى شاشة توثيق الهوية بالبطاقة الشخصية (KYC) لتفعيل حسابك بالكامل.',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: AppTheme.successColor,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 20),
                        RahalGradientButton(
                          label: 'حفظ البيانات والانتقال لتوثيق البطاقة',
                          icon: LucideIcons.arrowLeft,
                          isLoading: isLoading,
                          gradient: AppTheme.brandAccentGradient,
                          onPressed: _submit,
                        ),
                        const SizedBox(height: 10),
                        TextButton(
                          onPressed: isLoading
                              ? null
                              : () => context
                                    .read<AuthCubit>()
                                    .cancelGoogleRegistration(),
                          child: const Text('إلغاء والعودة لتسجيل الدخول'),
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
    );
  }
}
