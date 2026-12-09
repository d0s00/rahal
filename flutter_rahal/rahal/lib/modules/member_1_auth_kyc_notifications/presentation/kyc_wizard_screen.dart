import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../data/auth_kyc_notifications_data.dart';
import '../logic/auth_kyc_notifications_cubit.dart';

// --- Merged from kyc_wizard_screen.dart ---
// شاشة في ميزة توثيق الهوية بالبطاقة القومية (KYC) (KycWizardScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



/// معالج التحقق البيومتري المباشر من الهوية القومية (`frontend/src/app/kyc/page.tsx`).
/// Multi-step Live KYC Verification Wizard mirroring React KYC flow & 14-digit National ID extraction.
class KycWizardScreen extends StatefulWidget {
  const KycWizardScreen({super.key});

  @override
  State<KycWizardScreen> createState() => _KycWizardScreenState();
}

class _KycWizardScreenState extends State<KycWizardScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nationalIdCtrl = TextEditingController();
  final _fullNameCtrl = TextEditingController();

  NationalIdParseResult? _parsedId;

  Uint8List? _frontBytes;
  String? _frontMedia;
  Uint8List? _backBytes;
  String? _backMedia;
  Uint8List? _selfieBytes;
  String? _selfieMedia;
  Uint8List? _proofBytes;
  String? _proofMedia;
  String _proofType = 'student_id';

  @override
  void initState() {
    super.initState();
    context.read<KycCubit>().loadKycData();
  }

  @override
  void dispose() {
    _nationalIdCtrl.dispose();
    _fullNameCtrl.dispose();
    super.dispose();
  }

  Future<void> _showMediaSourceSheet(String slot, String labelAr) async {
    final isSelfieOnly = slot == 'selfie';
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'إرفاق $labelAr',
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (isSelfieOnly) ...[
                const SizedBox(height: 6),
                const Text(
                  'يفضل التقاط صورة سيلفي واضحة مباشرة بالكاميرا، ويمكن اختيار صورة واضحة من الجهاز عند استخدام الويب أو الكمبيوتر.',
                  style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
                ),
              ],
              const SizedBox(height: 12),
              ListTile(
                leading: const Icon(LucideIcons.camera, color: AppTheme.primaryColor),
                title: const Text('التقاط مباشر بالكاميرا'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.camera),
              ),
              ListTile(
                leading: const Icon(LucideIcons.image, color: AppTheme.successColor),
                title: const Text('اختيار صورة من الجهاز / المعرض'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.gallery),
              ),
            ],
          ),
        ),
      ),
    );
    if (source != null) {
      await _pickMedia(slot, source: source);
    }
  }

  Future<void> _pickMedia(
    String slot, {
    ImageSource source = ImageSource.gallery,
  }) async {
    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(
        source: source,
        maxWidth: 1024,
        imageQuality: 75,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      final lowerName = picked.name.toLowerCase();
      final mimeSub = lowerName.endsWith('.png')
          ? 'png'
          : lowerName.endsWith('.webp')
              ? 'webp'
              : 'jpeg';
      final dataUri = 'data:image/$mimeSub;base64,${base64Encode(bytes)}';
      if (!mounted) return;
      setState(() {
        switch (slot) {
          case 'front':
            _frontBytes = bytes;
            _frontMedia = dataUri;
          case 'back':
            _backBytes = bytes;
            _backMedia = dataUri;
          case 'selfie':
            _selfieBytes = bytes;
            _selfieMedia = dataUri;
          case 'proof':
            _proofBytes = bytes;
            _proofMedia = dataUri;
        }
      });
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('تعذر فتح الكاميرا/المعرض، تأكد من صلاحيات الجهاز.'),
        ),
      );
    }
  }

  void _onNationalIdChanged(String value) {
    final res = EgyptianNationalIdParser.parse(
      value,
      fullNameAr: _fullNameCtrl.text.trim(),
    );
    setState(() => _parsedId = res);
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final parsed = EgyptianNationalIdParser.parse(
      _nationalIdCtrl.text.trim(),
      fullNameAr: _fullNameCtrl.text.trim(),
    );
    if (!parsed.isValid) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(parsed.errorAr ?? 'الرقم القومي المصري غير صالح'),
          backgroundColor: AppTheme.errorColor,
        ),
      );
      return;
    }

    final missing = <String>[
      if (_frontMedia == null || _frontMedia!.isEmpty) 'صورة وجه البطاقة الأمامي',
      if (_backMedia == null || _backMedia!.isEmpty) 'صورة ظهر البطاقة الخلفي',
      if (_selfieMedia == null || _selfieMedia!.isEmpty) 'صورة السيلفي الحية',
    ];
    if (missing.isNotEmpty) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              'يرجى تصوير أو رفع المستندات المطلوبة أولاً: ${missing.join('، ')}',
            ),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      return;
    }

    final err = await context.read<KycCubit>().submitVerification(
          nationalId: parsed.normalizedId,
          fullNameOnId: _fullNameCtrl.text.trim(),
          idFrontMedia: _frontMedia!,
          idBackMedia: _backMedia!,
          selfieLiveMedia: _selfieMedia!,
          intentProofMedia: _proofMedia,
          intentProofType: _proofMedia != null ? _proofType : null,
        );
    if (!mounted) return;
    if (err != null) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(err),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      return;
    }
    await context.read<AuthCubit>().checkSession();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('توثيق الهوية القومية (Live KYC)'),
        actions: [
          IconButton(
            tooltip: 'تحديث الحالة',
            onPressed: () => context.read<KycCubit>().loadKycData(),
            icon: const Icon(LucideIcons.refreshCw, color: AppTheme.primaryColor),
          ),
        ],
      ),
      body: ResponsiveConstrainedBox(
        maxWidth: 900,
        child: BlocConsumer<KycCubit, KycState>(
          listener: (context, state) {
            if (state is KycSuccess && state.actionMessage != null) {
              ScaffoldMessenger.of(context)
                ..hideCurrentSnackBar()
                ..showSnackBar(
                  SnackBar(
                    content: Text(state.actionMessage!),
                    backgroundColor: AppTheme.successColor,
                  ),
                );
            }
          },
          builder: (context, state) {
            if (state is KycInitial || state is KycLoading) {
              return const LoadingWidget(
                message: 'جاري تحميل حالة التوثيق ومراحل الفحص من الخادم...',
              );
            }
            if (state is KycError) {
              return ErrorStateWidget(
                message: state.message,
                onRetry: () => context.read<KycCubit>().loadKycData(),
              );
            }
            if (state is KycEmpty) {
              return EmptyStateWidget(
                icon: LucideIcons.shieldCheck,
                title: 'لا تتوفر مراحل توثيق من الخادم حالياً',
                actionLabel: 'تحديث',
                onAction: () => context.read<KycCubit>().loadKycData(),
              );
            }

            final success = state as KycSuccess;
            return RefreshIndicator(
              color: AppTheme.primaryColor,
              onRefresh: () => context.read<KycCubit>().loadKycData(),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  const RahalHeaderBanner(
                    badgeText: 'توثيق الهوية القومية المصرية (KYC)',
                    badgeIcon: LucideIcons.userCheck,
                    badgeAccentColor: Color(0xFF6EE7B7),
                    title: 'بوابة توثيق البطاقة الشخصية',
                    subtitle:
                        'ارفع صور بطاقتك القومية وصورة سيلفي واضحة لمراجعتها وتفعيل حسابك للحجز ونشر الوحدات بأمان.',
                  ),
                  const SizedBox(height: 16),
                  _buildStatusCard(success.status),
                  const SizedBox(height: 16),
                  if (success.stages.isNotEmpty) ...[
                    _buildStagesCard(success.stages),
                    const SizedBox(height: 16),
                  ],
                  if (!success.status.isVerified && !success.status.isPending)
                    _buildVerificationForm(),
                  const SizedBox(height: 24),
                  const RahalGlobalFooter(),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildStatusCard(KycStatusModel status) {
    final verified = status.isVerified;
    final pending = status.isPending;
    final rejected = status.isRejected;
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      backgroundColor: verified
          ? AppTheme.successTint
          : pending
              ? AppTheme.warningTint
              : rejected
                  ? AppTheme.errorTint
                  : AppTheme.iceBackground,
      borderColor: verified
          ? AppTheme.successBorder
          : pending
              ? AppTheme.warningBorder
              : rejected
                  ? AppTheme.errorBorder
                  : AppTheme.borderSkyStrong,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            verified
                ? LucideIcons.badgeCheck
                : pending
                    ? LucideIcons.hourglass
                    : rejected
                        ? LucideIcons.alertTriangle
                        : LucideIcons.idCard,
            color: verified
                ? AppTheme.successColor
                : pending
                    ? AppTheme.warningColor
                    : rejected
                        ? AppTheme.errorColor
                        : AppTheme.primaryColor,
            size: 28,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  verified
                      ? 'حسابك موثق بالرقم القومي ومعتمد ✓'
                      : pending
                          ? 'تم استلام مستنداتك — قيد المراجعة الآن'
                          : rejected
                              ? 'تعذر اعتماد المستندات — يرجى إعادة الرفع بصور أوضح'
                              : 'لم يتم رفع مستندات الهوية القومية بعد',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: verified
                        ? AppTheme.successColor
                        : pending
                            ? AppTheme.warningColor
                            : rejected
                                ? AppTheme.errorColor
                                : AppTheme.primaryDark,
                  ),
                ),
                if (status.nationalIdMasked.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    'الرقم المقنّع: ${status.nationalIdMasked} • المحافظة: ${status.governorate}',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppTheme.textSecondary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
                if ((status.rejectionReason ?? '').isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    'سبب الرفض: ${status.rejectionReason}',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppTheme.errorColor,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStagesCard(List<KycStageModel> stages) {
    final coreStages = stages
        .where(
          (s) =>
              s.key != 'intentProof' &&
              s.key != 'intent_proof',
        )
        .toList();
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'مراحل التوثيق الأساسية (٣ خطوات)',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 10),
          ...coreStages.asMap().entries.map((entry) {
            final idx = entry.key + 1;
            final s = entry.value;
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  CircleAvatar(
                    radius: 12,
                    backgroundColor: AppTheme.primaryLight,
                    child: Text(
                      '$idx',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.primaryDark,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          s.titleAr,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        if (s.instructionAr.isNotEmpty)
                          Text(
                            s.instructionAr,
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.textSecondary,
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildVerificationForm() {
    final parsed = _parsedId;
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'إدخال الرقم القومي والوثائق المصورة',
              style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _fullNameCtrl,
              decoration: const InputDecoration(
                labelText: 'الاسم الكامل كما في البطاقة القومية *',
                prefixIcon: Icon(LucideIcons.user),
              ),
              validator: (v) => (v ?? '').trim().length < 3
                  ? 'أدخل الاسم الكامل المطابق للبطاقة'
                  : null,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _nationalIdCtrl,
              keyboardType: TextInputType.number,
              maxLength: 14,
              onChanged: _onNationalIdChanged,
              decoration: const InputDecoration(
                labelText: 'الرقم القومي المصري (14 رقماً) *',
                hintText: '30205150101234',
                prefixIcon: Icon(LucideIcons.idCard),
              ),
              validator: (v) {
                final check = EgyptianNationalIdParser.parse(v ?? '');
                return check.isValid ? null : check.errorAr;
              },
            ),
            if (parsed != null && parsed.parsed != null) ...[
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppTheme.successTint,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppTheme.successBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'تم استخراج بيانات السجل المدني آلياً ✓',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.successColor,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'تاريخ الميلاد: ${parsed.parsed!.birthDate}\n'
                      'محافظة الميلاد: ${parsed.parsed!.governorateAr}\n'
                      'النوع: ${parsed.parsed!.genderLabelAr}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textPrimary,
                        height: 1.5,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppTheme.iceBackground,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppTheme.borderSkyStrong),
              ),
              child: const Text(
                'ملاحظة: يعتمد التوثيق العام حصرياً على وجه وظهر البطاقة القومية وصورة السيلفي الحية. يمكن رفع المستندات التكميلية الداخلية (كارنيه الجامعة / إثبات الحالة المرضية) لاحقاً من داخل شاشة الملف الشخصي.',
                style: TextStyle(
                  fontSize: 11.5,
                  color: AppTheme.textSecondary,
                  height: 1.45,
                ),
              ),
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                _MediaSlotButton(
                  title: 'وجه البطاقة الأمامي *',
                  bytes: _frontBytes,
                  onTap: () => _showMediaSourceSheet('front', 'وجه البطاقة الأمامي'),
                ),
                _MediaSlotButton(
                  title: 'ظهر البطاقة الخلفي *',
                  bytes: _backBytes,
                  onTap: () => _showMediaSourceSheet('back', 'ظهر البطاقة الخلفي'),
                ),
                _MediaSlotButton(
                  title: 'سيلفي واضح للوجه *',
                  bytes: _selfieBytes,
                  onTap: () => _showMediaSourceSheet('selfie', 'صورة السيلفي الحية'),
                ),
                _MediaSlotButton(
                  title: 'إثبات إضافي (اختياري)',
                  bytes: _proofBytes,
                  onTap: () => _showMediaSourceSheet(
                    'proof',
                    'مستند إثبات إضافي (كارنيه / مستشفى / ملكية)',
                  ),
                ),
              ],
            ),
            if (_proofBytes != null) ...[
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _proofType,
                isExpanded: true,
                decoration: const InputDecoration(
                  labelText: 'نوع المستند الإضافي (اختياري)',
                  isDense: true,
                ),
                items: const [
                  DropdownMenuItem(value: 'student_id', child: Text('كارنيه الجامعة / إثبات قيد')),
                  DropdownMenuItem(value: 'medical_report', child: Text('تقرير طبي / جواب مستشفى')),
                  DropdownMenuItem(value: 'property_deed', child: Text('عقد ملكية أو إيصال مرافق (للمالك)')),
                ],
                onChanged: (v) {
                  if (v != null) setState(() => _proofType = v);
                },
              ),
            ],
            const SizedBox(height: 18),
            RahalGradientButton(
              label: 'إرسال مستندات التوثيق للمراجعة',
              icon: LucideIcons.shieldCheck,
              gradient: AppTheme.brandAccentGradient,
              onPressed: _submit,
            ),
          ],
        ),
      ),
    );
  }
}

class _MediaSlotButton extends StatelessWidget {
  final String title;
  final Uint8List? bytes;
  final VoidCallback onTap;

  const _MediaSlotButton({
    required this.title,
    required this.bytes,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final hasFile = bytes != null;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        width: 155,
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: hasFile ? AppTheme.successTint : AppTheme.iceBackground,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: hasFile ? AppTheme.successBorder : AppTheme.borderSkyStrong,
          ),
        ),
        child: Column(
          children: [
            if (hasFile)
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.memory(
                  bytes!,
                  height: 54,
                  width: double.infinity,
                  fit: BoxFit.cover,
                ),
              )
            else
              const Icon(
                LucideIcons.camera,
                color: AppTheme.primaryColor,
                size: 28,
              ),
            const SizedBox(height: 6),
            Text(
              hasFile ? '$title ✓' : title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w800,
                color: hasFile ? AppTheme.successColor : AppTheme.textPrimary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
