import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import '../../member_1_auth_kyc_notifications/presentation/notifications_screen.dart';
import '../../member_5_wallet_disputes_verify/presentation/wallet_hub_screen.dart';
import '../data/auth_kyc_notifications_data.dart';
import '../logic/auth_kyc_notifications_cubit.dart';
import 'kyc_wizard_screen.dart';
import 'public_user_profile_screen.dart';

// --- Merged from profile_screen.dart ---
// شاشة في ميزة المصادقة وحسابات المستخدمين (ProfileScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة الملف الشخصي وإدارة الحساب (`frontend/src/app/profile/page.tsx`).
/// Full Profile & Settings screen: KYC portal, Wallet Hub, Notifications, Public Profile & Account Closure.
class ProfileScreen extends StatelessWidget {
  final bool showAppBar;

  const ProfileScreen({super.key, this.showAppBar = true});

  Future<void> _pickAndUploadAvatar(BuildContext context) async {
    final source = await showModalBottomSheet<ImageSource?>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'تحديث الصورة الشخصية',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              ListTile(
                leading: const Icon(LucideIcons.images, color: AppTheme.primaryColor),
                title: const Text('اختيار صورة من المعرض'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.gallery),
              ),
              ListTile(
                leading: const Icon(LucideIcons.camera, color: AppTheme.successColor),
                title: const Text('التقاط صورة بالكاميرا'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.camera),
              ),
            ],
          ),
        ),
      ),
    );
    if (source == null || !context.mounted) return;

    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(
        source: source,
        maxWidth: 1024,
        imageQuality: 85,
      );
      if (picked == null || !context.mounted) return;
      final bytes = await picked.readAsBytes();
      if (!context.mounted) return;
      final authCubit = context.read<AuthCubit>();

      final errorMsg = await authCubit.uploadAndSetAvatar(
        bytes: bytes,
        filename: picked.name.isNotEmpty ? picked.name : 'avatar.jpg',
      );
      if (!context.mounted) return;
      if (errorMsg != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(errorMsg),
            backgroundColor: AppTheme.errorColor,
          ),
        );
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('تم رفع وتحديث الصورة الشخصية بنجاح.'),
          backgroundColor: AppTheme.successColor,
        ),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    }
  }

  Future<void> _showEditProfileDialog(
    BuildContext context,
    UserModel user,
  ) async {
    // Load governorates and payout methods dynamically from Backend API (/meta/options)
    try {
      final metaCubit = context.read<MetaCubit>();
      if (metaCubit.state.maybeOptions == null) {
        await metaCubit.loadMetaOptions();
      }
    } catch (_) {}
    if (!context.mounted) return;

    final formKey = GlobalKey<FormState>();
    final nameCtrl = TextEditingController(text: user.fullName);
    final emailCtrl = TextEditingController(text: user.email);
    final phoneCtrl = TextEditingController(text: user.phoneNumber);
    String selectedGender =
        user.gender == 'female' ? 'female' : 'male';
    final List<String> governoratesList = () {
      try {
        final metaGovs = context
                .read<MetaCubit>()
                .state
                .maybeOptions
                ?.governorates
                .map((g) => g.nameAr.trim())
                .where((name) => name.isNotEmpty)
                .toList() ??
            <String>[];
        final currentGov = user.governorate.trim();
        if (currentGov.isNotEmpty && !metaGovs.contains(currentGov)) {
          return <String>[currentGov, ...metaGovs];
        }
        return metaGovs;
      } catch (_) {
        return const <String>[];
      }
    }();
    String? selectedGovernorate =
        governoratesList.contains(user.governorate.trim())
            ? user.governorate.trim()
            : null;
    final bioCtrl = TextEditingController(text: user.bioAr);
    final emergencyCtrl =
        TextEditingController(text: user.emergencyContactPhone);
    final payoutCtrl = TextEditingController(text: user.preferredPayoutHandle);
    final beneficiaryCtrl =
        TextEditingController(text: user.bankBeneficiaryName);
    String selectedPayoutMethod = user.preferredPayoutMethod.isNotEmpty
        ? user.preferredPayoutMethod
        : 'INSTAPAY';
    String selectedRole =
        user.role.toUpperCase() == 'HOST' ? 'HOST' : 'GUEST';
    final bool isAdminUser = user.role.toUpperCase() == 'SUPER_ADMIN';
    final bool identityLocked = user.isKycVerified;
    final List<LabelOption> payoutMethods = () {
      try {
        return context.read<MetaCubit>().state.maybeOptions?.payoutMethods ??
            const <LabelOption>[];
      } catch (_) {
        return const <LabelOption>[];
      }
    }();

    try {
      if (payoutMethods.isNotEmpty &&
          !payoutMethods.any((m) => m.value == selectedPayoutMethod)) {
        selectedPayoutMethod = payoutMethods.first.value;
      }
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDialogState) {
            final safePayoutValue =
                payoutMethods.any((m) => m.value == selectedPayoutMethod)
                    ? selectedPayoutMethod
                    : (payoutMethods.isNotEmpty
                        ? payoutMethods.first.value
                        : null);
            return AlertDialog(
              title: const Text('تعديل بيانات الحساب'),
              content: SingleChildScrollView(
                child: Form(
                  key: formKey,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextFormField(
                        controller: nameCtrl,
                        readOnly: identityLocked,
                        decoration: InputDecoration(
                          labelText: identityLocked
                              ? 'الاسم الكامل (موثق من البطاقة القومية)'
                              : 'الاسم الكامل *',
                          helperText: identityLocked
                              ? 'غير قابل للتعديل بعد توثيق الهوية القومية'
                              : null,
                        ),
                        validator: (v) => (v ?? '').trim().length < 3
                            ? 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل)'
                            : null,
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: phoneCtrl,
                        keyboardType: TextInputType.phone,
                        decoration:
                            const InputDecoration(labelText: 'رقم الهاتف *'),
                        validator: (v) {
                          final cleaned = (v ?? '')
                              .trim()
                              .replaceAll(RegExp(r'[\s\-\(\)]'), '');
                          final phoneRegex =
                              RegExp(r'^(?:\+?20|0020|0)?1[0125]\d{8}$');
                          if (!phoneRegex.hasMatch(cleaned)) {
                            return 'أدخل رقم هاتف مصري صالح (010 / 011 / 012 / 015)';
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: emailCtrl,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                            labelText: 'البريد الإلكتروني (اختياري)'),
                        validator: (v) {
                          final raw = (v ?? '').trim();
                          if (raw.isEmpty) return null;
                          if (!raw.contains('@') || !raw.contains('.')) {
                            return 'أدخل بريداً إلكترونياً صالحاً أو اتركه فارغاً';
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String>(
                        initialValue: selectedGender,
                        isExpanded: true,
                        decoration: InputDecoration(
                          labelText: identityLocked
                              ? 'النوع (موثق من البطاقة القومية)'
                              : 'النوع (لمطابقة شروط السكن)',
                          helperText: identityLocked
                              ? 'غير قابل للتعديل بعد التوثيق لحماية ضوابط السكن'
                              : null,
                        ),
                        items: const [
                          DropdownMenuItem<String>(
                            value: 'male',
                            child: Text('ذكر'),
                          ),
                          DropdownMenuItem<String>(
                            value: 'female',
                            child: Text('أنثى'),
                          ),
                        ],
                        onChanged: identityLocked
                            ? null
                            : (v) {
                                if (v != null) {
                                  setDialogState(() => selectedGender = v);
                                }
                              },
                      ),
                      if (!isAdminUser) ...[
                        const SizedBox(height: 10),
                        DropdownButtonFormField<String>(
                          initialValue: selectedRole,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'نوع الحساب الأساسي',
                          ),
                          items: const [
                            DropdownMenuItem<String>(
                              value: 'GUEST',
                              child: Text('طالب / مستأجر'),
                            ),
                            DropdownMenuItem<String>(
                              value: 'HOST',
                              child: Text('مُضيف / مالك عقار'),
                            ),
                          ],
                          onChanged: (v) {
                            if (v != null) {
                              setDialogState(() => selectedRole = v);
                            }
                          },
                        ),
                      ],
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String>(
                        initialValue: selectedGovernorate,
                        isExpanded: true,
                        menuMaxHeight: 320,
                        decoration: const InputDecoration(
                          labelText: 'المحافظة (اختر من محافظات مصر الـ 27)',
                          prefixIcon: Icon(
                            LucideIcons.mapPin,
                            size: 18,
                            color: AppTheme.primaryColor,
                          ),
                        ),
                        hint: const Text('اختر المحافظة'),
                        items: governoratesList
                            .map(
                              (gov) => DropdownMenuItem<String>(
                                value: gov,
                                child: Text(gov),
                              ),
                            )
                            .toList(),
                        onChanged: (v) {
                          setDialogState(() => selectedGovernorate = v);
                        },
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: bioCtrl,
                        maxLines: 2,
                        decoration: const InputDecoration(
                            labelText: 'نبذة تعريفية (اختياري)'),
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: emergencyCtrl,
                        keyboardType: TextInputType.phone,
                        decoration: const InputDecoration(
                            labelText: 'هاتف الطوارئ (اختياري)'),
                        validator: (v) {
                          final raw = (v ?? '').trim();
                          if (raw.isEmpty) return null;
                          final digits =
                              raw.replaceAll(RegExp(r'[\s\-\(\)]'), '');
                          if (digits.length < 8) {
                            return 'أدخل رقم هاتف صالح أو اتركه فارغاً';
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String>(
                        initialValue: safePayoutValue,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'قناة السحب المفضلة (اختياري)',
                        ),
                        hint: Text(
                          payoutMethods.isEmpty
                              ? selectedPayoutMethod
                              : 'اختر قناة السحب',
                        ),
                        items: payoutMethods
                            .map(
                              (m) => DropdownMenuItem<String>(
                                value: m.value,
                                child: Text(m.labelAr),
                              ),
                            )
                            .toList(),
                        onChanged: payoutMethods.isEmpty
                            ? null
                            : (v) {
                                if (v != null) {
                                  setDialogState(
                                      () => selectedPayoutMethod = v);
                                }
                              },
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: payoutCtrl,
                        decoration: const InputDecoration(
                          labelText:
                              'حساب استلام الأرباح (اختياري - InstaPay / محفظة / IBAN)',
                        ),
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: beneficiaryCtrl,
                        decoration: const InputDecoration(
                          labelText: 'اسم المستفيد (اختياري)',
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(false),
                  child: const Text('إلغاء'),
                ),
                ElevatedButton(
                  onPressed: () {
                    if (!(formKey.currentState?.validate() ?? false)) return;
                    Navigator.of(ctx).pop(true);
                  },
                  child: const Text('حفظ التعديلات'),
                ),
              ],
            );
          },
        ),
      );

      if (confirmed == true && context.mounted) {
        final error = await context.read<AuthCubit>().updateProfile(
              fullName: identityLocked ? null : nameCtrl.text.trim(),
              email: emailCtrl.text.trim(),
              phoneNumber: phoneCtrl.text.trim(),
              role: isAdminUser ? null : selectedRole,
              gender: identityLocked ? null : selectedGender,
              governorate: selectedGovernorate ?? '',
              bioAr: bioCtrl.text.trim(),
              emergencyContactPhone: emergencyCtrl.text.trim(),
              preferredPayoutMethod: selectedPayoutMethod,
              preferredPayoutHandle: payoutCtrl.text.trim(),
              bankBeneficiaryName: beneficiaryCtrl.text.trim(),
            );
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                error ?? 'تم حفظ تعديلات الملف الشخصي بنجاح.',
              ),
              backgroundColor:
                  error != null ? AppTheme.errorColor : AppTheme.successColor,
            ),
          );
        }
      }
    } finally {
      nameCtrl.dispose();
      emailCtrl.dispose();
      phoneCtrl.dispose();
      bioCtrl.dispose();
      emergencyCtrl.dispose();
      payoutCtrl.dispose();
      beneficiaryCtrl.dispose();
    }
  }

  Future<void> _showChangePasswordDialog(
    BuildContext context,
    UserModel user,
  ) async {
    final formKey = GlobalKey<FormState>();
    final currentCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    final confirmCtrl = TextEditingController();
    bool obscureCurrent = true;
    bool obscureNew = true;

    try {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDialogState) => AlertDialog(
            title: Text(
              user.hasPassword
                  ? 'تغيير كلمة المرور'
                  : 'تعيين كلمة مرور لحسابك',
            ),
            content: SingleChildScrollView(
              child: Form(
                key: formKey,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (!user.hasPassword)
                      const Padding(
                        padding: EdgeInsets.only(bottom: 12),
                        child: Text(
                          'حسابك مسجل عبر Google ولا يملك كلمة مرور احتياطية بعد. عيّن كلمة مرور قوية الآن حتى تتمكن من الدخول بالبريد وكلمة المرور في أي وقت.',
                          style: TextStyle(
                            fontSize: 12,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                      ),
                    if (user.hasPassword) ...[
                      TextFormField(
                        controller: currentCtrl,
                        obscureText: obscureCurrent,
                        decoration: InputDecoration(
                          labelText: 'كلمة المرور الحالية *',
                          prefixIcon: const Icon(LucideIcons.lock, size: 17),
                          suffixIcon: IconButton(
                            onPressed: () => setDialogState(
                              () => obscureCurrent = !obscureCurrent,
                            ),
                            icon: Icon(
                              obscureCurrent
                                  ? LucideIcons.eye
                                  : LucideIcons.eyeOff,
                              size: 17,
                            ),
                          ),
                        ),
                        validator: (v) => (v ?? '').trim().isEmpty
                            ? 'يرجى إدخال كلمة المرور الحالية'
                            : null,
                      ),
                      const SizedBox(height: 12),
                    ],
                    TextFormField(
                      controller: newCtrl,
                      obscureText: obscureNew,
                      decoration: InputDecoration(
                        labelText: 'كلمة المرور الجديدة *',
                        hintText: '8 أحرف على الأقل (حروف وأرقام)',
                        prefixIcon: const Icon(LucideIcons.keyRound, size: 17),
                        suffixIcon: IconButton(
                          onPressed: () =>
                              setDialogState(() => obscureNew = !obscureNew),
                          icon: Icon(
                            obscureNew ? LucideIcons.eye : LucideIcons.eyeOff,
                            size: 17,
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
                          return 'يجب أن تحتوي على حروف وأرقام معاً';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: confirmCtrl,
                      obscureText: obscureNew,
                      decoration: const InputDecoration(
                        labelText: 'تأكيد كلمة المرور الجديدة *',
                        prefixIcon: Icon(LucideIcons.shieldCheck, size: 17),
                      ),
                      validator: (v) {
                        if ((v ?? '').trim() != newCtrl.text.trim()) {
                          return 'كلمتا المرور غير متطابقتين';
                        }
                        return null;
                      },
                    ),
                  ],
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('إلغاء'),
              ),
              ElevatedButton(
                onPressed: () {
                  if (formKey.currentState?.validate() ?? false) {
                    Navigator.of(ctx).pop(true);
                  }
                },
                child: const Text('حفظ كلمة المرور'),
              ),
            ],
          ),
        ),
      );

      if (confirmed == true && context.mounted) {
        final error = await context.read<AuthCubit>().changePassword(
              currentPassword: user.hasPassword ? currentCtrl.text.trim() : null,
              newPassword: newCtrl.text.trim(),
            );
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                error ?? 'تم حفظ كلمة المرور بنجاح. يمكنك الآن الدخول بها في أي وقت.',
              ),
              backgroundColor:
                  error != null ? AppTheme.errorColor : AppTheme.successColor,
            ),
          );
        }
      }
    } finally {
      currentCtrl.dispose();
      newCtrl.dispose();
      confirmCtrl.dispose();
    }
  }

  Future<void> _showCloseAccountDialog(BuildContext context) async {
    final reasonCtrl = TextEditingController();
    try {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('إغلاق الحساب نهائياً'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'سيتم إغلاق حسابك، إيقاف إعلاناتك مؤقتاً، ورد الأرصدة المتاحة بالمحفظة تلقائياً.',
                  style: TextStyle(fontSize: 13),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: reasonCtrl,
                  decoration: const InputDecoration(
                    labelText: 'سبب الإغلاق (اختياري)',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('تراجع'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.errorColor,
              ),
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('تأكيد إغلاق الحساب'),
            ),
          ],
        ),
      );
      if (confirmed == true && context.mounted) {
        final errorMsg = await context
            .read<AuthCubit>()
            .closeAccount(reason: reasonCtrl.text);
        if (errorMsg != null && context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(errorMsg),
              backgroundColor: AppTheme.errorColor,
              duration: const Duration(seconds: 5),
            ),
          );
        }
      }
    } finally {
      reasonCtrl.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: showAppBar
          ? AppBar(
              title: const Text('الملف الشخصي والإعدادات'),
              actions: [
                IconButton(
                  tooltip: 'تحديث البيانات من الخادم',
                  onPressed: () => context.read<AuthCubit>().refreshProfile(),
                  icon: const Icon(
                    LucideIcons.refreshCw,
                    size: 19,
                    color: AppTheme.primaryColor,
                  ),
                ),
              ],
            )
          : null,
      body: BlocBuilder<AuthCubit, AuthState>(
        builder: (context, state) {
          if (state is AuthLoading) {
            return const LoadingWidget(message: 'جاري تحديث الملف الشخصي...');
          }
          if (state is AuthError) {
            return ErrorStateWidget(
              message: state.message,
              onRetry: () => context.read<AuthCubit>().refreshProfile(),
            );
          }
          if (state is! AuthAuthenticated) {
            return const EmptyStateWidget(
              title: 'لم يتم تسجيل الدخول',
              icon: LucideIcons.userX,
            );
          }

          final user = state.user;

          return ResponsiveConstrainedBox(
            maxWidth: 820,
            child: ListView(
              padding: const EdgeInsets.all(20),
              children: [
                RahalHeaderBanner(
                  badgeText: user.roleLabelAr,
                  badgeIcon: LucideIcons.badgeCheck,
                  title: user.fullName,
                  subtitle: user.email.isNotEmpty
                      ? user.email
                      : (user.isKycVerified
                          ? 'حساب موثوق بالرقم القومي'
                          : 'حساب غير موثوق'),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (!showAppBar) ...[
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.white,
                            backgroundColor:
                                Colors.white.withValues(alpha: 0.14),
                            side: BorderSide(
                              color: Colors.white.withValues(alpha: 0.45),
                            ),
                          ),
                          onPressed: () =>
                              context.read<AuthCubit>().refreshProfile(),
                          icon: const Icon(LucideIcons.refreshCw, size: 15),
                          label: const Text('تحديث'),
                        ),
                        const SizedBox(width: 10),
                      ],
                      InkWell(
                        borderRadius: BorderRadius.circular(32),
                        onTap: () => _pickAndUploadAvatar(context),
                        child: Stack(
                          clipBehavior: Clip.none,
                          children: [
                            CircleAvatar(
                              radius: 30,
                              backgroundColor:
                                  Colors.white.withValues(alpha: 0.18),
                              child: user.avatarUrl.trim().isNotEmpty
                                  ? ClipOval(
                                      child: SafeNetworkImage(
                                        imagePath: user.avatarUrl,
                                        width: 60,
                                        height: 60,
                                      ),
                                    )
                                  : Text(
                                      user.avatarInitials.isNotEmpty
                                          ? user.avatarInitials
                                          : '•',
                                      style: const TextStyle(
                                        fontSize: 19,
                                        fontWeight: FontWeight.w800,
                                        color: Colors.white,
                                      ),
                                    ),
                            ),
                            Positioned(
                              bottom: -2,
                              left: -2,
                              child: Container(
                                padding: const EdgeInsets.all(4),
                                decoration: BoxDecoration(
                                  color: AppTheme.primaryColor,
                                  shape: BoxShape.circle,
                                  border: Border.all(
                                    color: Colors.white,
                                    width: 1.5,
                                  ),
                                ),
                                child: const Icon(
                                  LucideIcons.camera,
                                  size: 12,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    RahalTrustBadge(
                      variant: user.isKycVerified
                          ? RahalBadgeVariant.verified
                          : RahalBadgeVariant.unverified,
                      label: user.isKycVerified
                          ? 'موثوق (${user.nationalIdMasked.isNotEmpty ? user.nationalIdMasked : "KYC"})'
                          : 'غير موثوق — أكمل التوثيق',
                      onTap: user.isKycVerified
                          ? null
                          : () => Navigator.of(context).push(
                                MaterialPageRoute<void>(
                                  builder: (_) => const KycWizardScreen(),
                                ),
                              ),
                    ),
                    RahalTrustBadge(
                      variant: RahalBadgeVariant.trustScore,
                      label:
                          'مؤشر الثقة ${user.trustScore.toStringAsFixed(2)} / 5.0',
                    ),
                    RahalTrustBadge(
                      variant: RahalBadgeVariant.safeZone,
                      label:
                          'الرصيد المتاح: ${user.availableWalletBalance.toStringAsFixed(0)} ج.م',
                      icon: LucideIcons.wallet,
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                // Quick Action Hub matching profile/page.tsx
                RahalLuxuryCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Expanded(
                            child: Text(
                              'مركز الخدمات السريعة للحساب',
                              style: TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          TextButton.icon(
                            onPressed: () =>
                                _showEditProfileDialog(context, user),
                            icon: const Icon(LucideIcons.pencil, size: 16),
                            label: const Text('تعديل البيانات'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 10,
                        runSpacing: 10,
                        children: [
                          _QuickHubAction(
                            icon: LucideIcons.wallet,
                            label: 'المحفظة والضمان',
                            color: AppTheme.successColor,
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const WalletHubScreen(),
                              ),
                            ),
                          ),
                          _QuickHubAction(
                            icon: LucideIcons.shieldCheck,
                            label: user.isKycVerified
                                ? 'تفاصيل التوثيق (KYC)'
                                : 'توثيق الهوية الآن',
                            color: AppTheme.primaryColor,
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const KycWizardScreen(),
                              ),
                            ),
                          ),
                          _QuickHubAction(
                            icon: LucideIcons.bell,
                            label: 'الإشعارات',
                            color: AppTheme.warningColor,
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const NotificationsScreen(),
                              ),
                            ),
                          ),
                          _QuickHubAction(
                            icon: LucideIcons.globe,
                            label: 'عرض ملفي العام',
                            color: AppTheme.primaryDark,
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) =>
                                    PublicUserProfileScreen(userId: user.id),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                RahalLuxuryCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Icon(
                            LucideIcons.shieldCheck,
                            color: AppTheme.primaryColor,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'ربط الهوية الرقمية عبر Google',
                                  style: TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Text(
                                  user.authProvider == 'google'
                                      ? '✓ مرتبط بحساب Google ومثبت على الخادم'
                                      : 'اربط حسابك بـ Google لزيادة مؤشر الثقة +0.15',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    color: user.authProvider == 'google'
                                        ? AppTheme.successColor
                                        : AppTheme.textSecondary,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: user.authProvider == 'google'
                            ? const RahalTrustBadge(
                                variant: RahalBadgeVariant.verified,
                                label: '✓ مرتبط بحساب Google',
                              )
                            : ElevatedButton.icon(
                                onPressed: () async {
                                  final error = await context
                                      .read<AuthCubit>()
                                      .linkGoogleAccount();
                                  if (!context.mounted) return;
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        error ??
                                            'تم ربط حساب Google بنجاح وتحديث مؤشر الثقة.',
                                      ),
                                      backgroundColor: error != null
                                          ? AppTheme.errorColor
                                          : AppTheme.successColor,
                                    ),
                                  );
                                },
                                icon: const Icon(LucideIcons.link, size: 15),
                                label: const Text('ربط حساب Google (+0.15)'),
                              ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                RahalLuxuryCard(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Column(
                    children: [
                      _InfoTile(
                        icon: LucideIcons.mail,
                        label: 'البريد الإلكتروني',
                        value: user.email.isEmpty ? 'غير محدد' : user.email,
                      ),
                      const Divider(height: 1),
                      _InfoTile(
                        icon: LucideIcons.phone,
                        label: 'رقم الهاتف',
                        value: user.phoneNumber.isEmpty
                            ? 'غير محدد'
                            : user.phoneNumber,
                      ),
                      const Divider(height: 1),
                      _InfoTile(
                        icon: LucideIcons.mapPin,
                        label: 'المحافظة',
                        value: user.governorate.isEmpty
                            ? 'غير محدد'
                            : user.governorate,
                      ),
                      if (user.bioAr.isNotEmpty) ...[
                        const Divider(height: 1),
                        _InfoTile(
                          icon: LucideIcons.info,
                          label: 'النبذة التعريفية',
                          value: user.bioAr,
                        ),
                      ],
                      if (user.preferredPayoutHandle.isNotEmpty) ...[
                        const Divider(height: 1),
                        _InfoTile(
                          icon: LucideIcons.landmark,
                          label: 'حساب استلام الأرباح (${user.preferredPayoutMethod})',
                          value: user.preferredPayoutHandle,
                        ),
                      ],
                      if (user.bankBeneficiaryName.isNotEmpty) ...[
                        const Divider(height: 1),
                        _InfoTile(
                          icon: LucideIcons.userCheck,
                          label: 'اسم المستفيد البنكي',
                          value: user.bankBeneficiaryName,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                _SupplementaryDocSection(user: user),
                const SizedBox(height: 18),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: user.hasPassword
                        ? AppTheme.primaryColor
                        : AppTheme.warningColor,
                    side: BorderSide(
                      color: user.hasPassword
                          ? AppTheme.primaryColor
                          : AppTheme.warningColor,
                    ),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  onPressed: () => _showChangePasswordDialog(context, user),
                  icon: const Icon(LucideIcons.keyRound, size: 18),
                  label: Text(
                    user.hasPassword
                        ? 'تغيير كلمة المرور'
                        : 'تنبيه أمني: عيّن كلمة مرور احتياطية لحسابك الآن',
                  ),
                ),
                const SizedBox(height: 12),
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.successColor,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  onPressed: () {
                    Navigator.of(context).pushNamed('/verify');
                  },
                  icon: const Icon(LucideIcons.shieldCheck, size: 18),
                  label: const Text('مركز التحقق التشفيري وفحص المستندات (SHA-256)'),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.errorColor,
                    backgroundColor: AppTheme.errorTint,
                    side: const BorderSide(color: AppTheme.errorBorder),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  onPressed: () async {
                    final confirmed = await showDialog<bool>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        title: const Text('تسجيل الخروج'),
                        content: const Text(
                          'هل أنت متأكد من رغبتك في تسجيل الخروج من الحساب الحالي؟',
                        ),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.of(ctx).pop(false),
                            child: const Text('إلغاء'),
                          ),
                          ElevatedButton(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppTheme.errorColor,
                            ),
                            onPressed: () => Navigator.of(ctx).pop(true),
                            child: const Text('خروج'),
                          ),
                        ],
                      ),
                    );
                    if (confirmed == true && context.mounted) {
                      await context.read<AuthCubit>().logout();
                    }
                  },
                  icon: const Icon(LucideIcons.logOut),
                  label: const Text('تسجيل الخروج'),
                ),
                const SizedBox(height: 10),
                TextButton.icon(
                  style: TextButton.styleFrom(
                    foregroundColor: AppTheme.errorColor,
                  ),
                  onPressed: () => _showCloseAccountDialog(context),
                  icon: const Icon(LucideIcons.trash2, size: 18),
                  label: const Text('إغلاق الحساب نهائياً ورد الأرصدة'),
                ),
                RahalGlobalFooter(
                  onWalletTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const WalletHubScreen(),
                    ),
                  ),
                  onKycTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const KycWizardScreen(),
                    ),
                  ),
                  onNotificationsTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const NotificationsScreen(),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _SupplementaryDocSection extends StatefulWidget {
  final UserModel user;

  const _SupplementaryDocSection({required this.user});

  @override
  State<_SupplementaryDocSection> createState() =>
      _SupplementaryDocSectionState();
}

class _SupplementaryDocSectionState extends State<_SupplementaryDocSection> {
  final _institutionCtrl = TextEditingController();
  String? _selectedType;
  XFile? _pickedFile;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _selectedType = widget.user.specialCaseType.isNotEmpty
        ? widget.user.specialCaseType
        : null;
    _institutionCtrl.text = widget.user.specialCaseInstitution;
  }

  @override
  void didUpdateWidget(covariant _SupplementaryDocSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.user.specialCaseType != oldWidget.user.specialCaseType &&
        widget.user.specialCaseType.isNotEmpty) {
      _selectedType = widget.user.specialCaseType;
    }
    if (widget.user.specialCaseInstitution !=
            oldWidget.user.specialCaseInstitution &&
        _institutionCtrl.text.isEmpty) {
      _institutionCtrl.text = widget.user.specialCaseInstitution;
    }
  }

  @override
  void dispose() {
    _institutionCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickFile() async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      imageQuality: 85,
    );
    if (picked == null || !mounted) return;
    setState(() => _pickedFile = picked);
  }

  Future<void> _submit() async {
    final docType = (_selectedType ?? '').trim();
    if (docType.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('يرجى اختيار نوع المستند التكميلي أولاً.'),
          backgroundColor: AppTheme.warningColor,
        ),
      );
      return;
    }
    if (_pickedFile == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('يرجى اختيار صورة المستند التكميلي قبل الحفظ.'),
          backgroundColor: AppTheme.warningColor,
        ),
      );
      return;
    }
    setState(() => _submitting = true);
    try {
      final bytes = await _pickedFile!.readAsBytes();
      if (!mounted) return;
      await context.read<KycRepository>().uploadSupplementaryDocument(
            bytes: bytes,
            filename: _pickedFile!.name,
            specialCaseType: docType,
            specialCaseInstitution: _institutionCtrl.text.trim(),
          );
      if (!mounted) return;
      await context.read<AuthCubit>().refreshProfileSilently();
      if (!mounted) return;
      setState(() => _pickedFile = null);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'تم حفظ المستند التكميلي بسرية في السجل الداخلي للإدارة فقط ✓',
          ),
          backgroundColor: AppTheme.successColor,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    MetaOptionsModel? metaOptions;
    try {
      metaOptions = context.watch<MetaCubit>().state.maybeOptions;
    } catch (_) {}
    final proofTypes = metaOptions?.intentProofTypes ?? const <LabelOption>[];
    final safeType = proofTypes.any((p) => p.value == _selectedType)
        ? _selectedType
        : (proofTypes.isNotEmpty ? proofTypes.first.value : null);
    if (_selectedType == null && safeType != null) {
      _selectedType = safeType;
    }

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(
                LucideIcons.building2,
                size: 18,
                color: AppTheme.primaryColor,
              ),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'المستندات التكميلية الداخلية (للإدارة فقط)',
                  style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800),
                ),
              ),
              if (widget.user.hasSupplementaryDocument)
                const RahalTrustBadge(
                  variant: RahalBadgeVariant.safeZone,
                  label: 'محفوظ بسجل الإدارة ✓',
                ),
            ],
          ),
          const SizedBox(height: 6),
          const Text(
            'تُحفظ كارنيهات الجامعة أو التقارير الطبية بسرية تامة داخل السجل الداخلي للإدارة ولا تظهر للعامة ولا تؤثر على شارة توثيق الهوية.',
            style: TextStyle(fontSize: 11.5, color: AppTheme.textSecondary, height: 1.4),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: safeType,
            isExpanded: true,
            decoration: const InputDecoration(
              labelText: 'نوع المستند التكميلي',
            ),
            hint: const Text('جاري تحميل الخيارات...'),
            items: proofTypes
                .map(
                  (p) => DropdownMenuItem<String>(
                    value: p.value,
                    child: Text(p.labelAr),
                  ),
                )
                .toList(),
            onChanged: proofTypes.isEmpty
                ? null
                : (v) => setState(() => _selectedType = v),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _institutionCtrl,
            decoration: const InputDecoration(
              labelText: 'اسم الجامعة أو المستشفى / الجهة المُصدرة',
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _submitting ? null : _pickFile,
                  icon: const Icon(LucideIcons.upload, size: 16),
                  label: Text(
                    _pickedFile != null
                        ? _pickedFile!.name
                        : 'اختيار صورة المستند',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              ElevatedButton.icon(
                onPressed: _submitting ? null : _submit,
                icon: const Icon(LucideIcons.lock, size: 15),
                label: Text(_submitting ? 'جاري الحفظ...' : 'حفظ داخلياً'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _QuickHubAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickHubAction({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      style: OutlinedButton.styleFrom(
        foregroundColor: color,
        backgroundColor: color.withValues(alpha: 0.08),
        side: BorderSide(color: color.withValues(alpha: 0.3)),
      ),
      onPressed: onTap,
      icon: Icon(icon, size: 18),
      label: Text(label),
    );
  }
}

class _InfoTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _InfoTile({
    required this.icon,
    required this.label,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: Container(
        width: 38,
        height: 38,
        decoration: BoxDecoration(
          color: AppTheme.iceBackground,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.borderSkyStrong),
        ),
        child: Icon(icon, color: AppTheme.primaryColor, size: 19),
      ),
      title: Text(
        label,
        style: const TextStyle(
          fontSize: 11.5,
          color: AppTheme.textSecondary,
          fontWeight: FontWeight.w600,
        ),
      ),
      subtitle: Text(
        value,
        style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w800,
          color: AppTheme.textPrimary,
        ),
      ),
    );
  }
}
