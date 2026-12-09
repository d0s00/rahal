import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/guards/role_guard.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../../core/widgets/rahal_video_player_widget.dart';
import '../../../core/widgets/safe_zone_map_widget.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_1_auth_kyc_notifications/presentation/kyc_wizard_screen.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import '../data/host_contracts_handover_data.dart';
import '../logic/host_contracts_handover_cubit.dart';

// --- Merged from add_property_screen.dart ---
// شاشة في ميزة لوحة المالك وإدارة عقاراته (AddPropertyScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



/// شاشة إضافة وحدة سكنية جديدة المطابقة لـ `HostPropertyCreationWizard.tsx` وتعتمد كلياً على خيارات الخادم.
/// Add Property screen aligned to Rahal React styling and 100% API-driven MetaCubit options.
class AddPropertyScreen extends StatefulWidget {
  const AddPropertyScreen({super.key});

  @override
  State<AddPropertyScreen> createState() => _AddPropertyScreenState();
}

class _AddPropertyScreenState extends State<AddPropertyScreen> {
  final _formKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _descController = TextEditingController();
  final _cityController = TextEditingController();
  final _addressController = TextEditingController();
  final _priceController = TextEditingController();
  final _depositController = TextEditingController();
  final _floorController = TextEditingController();
  final _occupantsController = TextEditingController();
  final _totalRoomsController = TextEditingController(text: '2');
  final _houseRulesController = TextEditingController();
  final _customHouseRuleController = TextEditingController();

  GovernorateOption? _selectedGov;
  String? _selectedUnitType;
  String _selectedRentalMode = 'WHOLE_APARTMENT';
  String? _selectedGender;
  final Set<String> _selectedAmenities = <String>{};
  bool _hasElevator = false;
  bool _hasHallCamera = false;
  bool _antiSurveillancePledge = true;
  bool _isSubmitting = false;
  bool _isUploadingImages = false;
  bool _isUploadingVideo = false;
  int _currentStep = 0;

  final List<Uint8List> _pickedImagesBytes = [];
  final List<String> _uploadedImageUrls = [];
  String? _uploadedVideoUrl;
  String? _uploadedVideoName;
  double? _capturedLat;
  double? _capturedLng;
  double? _capturedAccuracyMeters;
  bool _isLocatingGps = false;

  Future<void> _captureCurrentGps() async {
    setState(() => _isLocatingGps = true);
    try {
      final loc = await LocationService.getCurrentLocation();
      if (!mounted) return;
      setState(() {
        _capturedLat = loc.latitude;
        _capturedLng = loc.longitude;
        _capturedAccuracyMeters = loc.accuracyMeters;
        _isLocatingGps = false;
      });
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              'تم التقاط موقع الشقة بدقة ±${loc.accuracyMeters.toStringAsFixed(0)} م',
            ),
            backgroundColor: AppTheme.successColor,
          ),
        );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isLocatingGps = false);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(e.toString().replaceFirst('Exception: ', '')),
            backgroundColor: AppTheme.errorColor,
          ),
        );
    }
  }

  @override
  void initState() {
    super.initState();
    final metaCubit = context.read<MetaCubit>();
    if (metaCubit.state is MetaInitial) {
      metaCubit.loadMetaOptions();
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descController.dispose();
    _cityController.dispose();
    _addressController.dispose();
    _priceController.dispose();
    _depositController.dispose();
    _floorController.dispose();
    _occupantsController.dispose();
    _totalRoomsController.dispose();
    _houseRulesController.dispose();
    _customHouseRuleController.dispose();
    super.dispose();
  }

  Future<void> _pickVideo() async {
    final choice = await showModalBottomSheet<ImageSource?>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'إضافة فيديو جولة للشقة (اختياري)',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              ListTile(
                leading: const Icon(LucideIcons.video, color: AppTheme.primaryColor),
                title: const Text('اختيار فيديو من الجهاز / المعرض'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.gallery),
              ),
              ListTile(
                leading: const Icon(LucideIcons.camera, color: AppTheme.successColor),
                title: const Text('تصوير فيديو مباشر بالكاميرا'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.camera),
              ),
            ],
          ),
        ),
      ),
    );
    if (choice == null || !mounted) return;
    try {
      final picker = ImagePicker();
      final video = await picker.pickVideo(
        source: choice,
        maxDuration: const Duration(minutes: 3),
      );
      if (video == null || !mounted) return;
      final bytes = await video.readAsBytes();
      if (!mounted) return;
      setState(() => _isUploadingVideo = true);
      final uploaded = await context.read<HostRepository>().uploadPropertyVideo(
            bytes: bytes,
            filename: video.name.isNotEmpty ? video.name : 'walkthrough.mp4',
          );
      if (!mounted) return;
      setState(() {
        _isUploadingVideo = false;
        if (uploaded.isNotEmpty) {
          _uploadedVideoUrl = uploaded;
          _uploadedVideoName = video.name.isNotEmpty ? video.name : 'walkthrough.mp4';
        }
      });
      if (uploaded.isNotEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('تم رفع فيديو المعاينة وحفظه على الخادم بنجاح.'),
            backgroundColor: AppTheme.successColor,
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _isUploadingVideo = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    }
  }

  Future<void> _pickImages() async {
    final remaining = 8 - _uploadedImageUrls.length;
    if (remaining <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('الحد الأقصى للصور هو 8 صور للوحدة السكنية.')),
      );
      return;
    }

    final choice = await showModalBottomSheet<ImageSource?>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'اختر مصدر صور الشقة (حتى 8 صور)',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              ListTile(
                leading: const Icon(LucideIcons.images, color: AppTheme.primaryColor),
                title: const Text('اختيار من المعرض (متعدد)'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.gallery),
              ),
              ListTile(
                leading: const Icon(LucideIcons.camera, color: AppTheme.successColor),
                title: const Text('التقاط مباشر بالكاميرا'),
                onTap: () => Navigator.of(ctx).pop(ImageSource.camera),
              ),
            ],
          ),
        ),
      ),
    );
    if (choice == null || !mounted) return;

    try {
      final picker = ImagePicker();
      final selectedFiles = choice == ImageSource.camera
          ? [
              await picker.pickImage(
                source: ImageSource.camera,
                maxWidth: 1600,
                imageQuality: 85,
              ),
            ].whereType<XFile>().toList()
          : (await picker.pickMultiImage(
              maxWidth: 1600,
              imageQuality: 85,
            ))
              .take(remaining)
              .toList();

      if (selectedFiles.isEmpty) return;
      final payloads = <({Uint8List bytes, String filename})>[];
      final rawBytes = <Uint8List>[];
      for (final file in selectedFiles.take(remaining)) {
        final bytes = await file.readAsBytes();
        rawBytes.add(bytes);
        payloads.add((
          bytes: bytes,
          filename: file.name.isNotEmpty ? file.name : 'property.jpg',
        ));
      }

      if (!mounted) return;
      setState(() => _isUploadingImages = true);
      final uploadedUrls = await context
          .read<HostRepository>()
          .uploadPropertyImages(payloads, prefix: 'prop');
      if (!mounted) return;
      setState(() {
        _isUploadingImages = false;
        _pickedImagesBytes.addAll(rawBytes.take(uploadedUrls.length));
        _uploadedImageUrls.addAll(uploadedUrls);
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تم رفع ${uploadedUrls.length} صور بنجاح وحفظها على الخادم.'),
          backgroundColor: AppTheme.successColor,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isUploadingImages = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    }
  }

  Future<void> _submit() async {
    int? failingStep;
    String? failingMsg;

    final priceVal = double.tryParse(_priceController.text.trim());
    final depositRaw = _depositController.text.trim();
    final floorRaw = _floorController.text.trim();
    final occupantsRaw = _occupantsController.text.trim();

    final depositVal = depositRaw.isEmpty ? 0.0 : double.tryParse(depositRaw);
    final floorVal = floorRaw.isEmpty ? 1 : int.tryParse(floorRaw);
    final occupantsVal = occupantsRaw.isEmpty ? 2 : int.tryParse(occupantsRaw);

    if (_titleController.text.trim().length < 5 ||
        _descController.text.trim().length < 10 ||
        _selectedUnitType == null) {
      failingStep = 0;
      failingMsg =
          'يرجى إكمال الحقول الإجبارية (العنوان، الوصف، ونوع الوحدة) في الخطوة 1.';
    } else if (_selectedGov == null || _addressController.text.trim().length < 5) {
      failingStep = 1;
      failingMsg =
          'يرجى اختيار المحافظة وإدخال العنوان التفصيلي في الخطوة 2.';
    } else if (priceVal == null ||
        priceVal <= 0 ||
        priceVal > 50000 ||
        depositVal == null ||
        depositVal < 0 ||
        floorVal == null ||
        floorVal < 0 ||
        occupantsVal == null ||
        occupantsVal < 1) {
      failingStep = 2;
      failingMsg =
          'يرجى إدخال سعر الليلة بشكل صحيح (1 - 50000 ج.م) ومراجعة الحقول الرقمية في الخطوة 3.';
    } else if (_uploadedImageUrls.isEmpty) {
      failingStep = 3;
      failingMsg =
          'يرجى إضافة صورة واحدة حقيقية على الأقل للوحدة السكنية في الخطوة 4 قبل النشر.';
    }

    if (failingStep != null) {
      setState(() => _currentStep = failingStep!);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _formKey.currentState?.validate();
      });
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              failingMsg ??
                  'يرجى إكمال الحقول المطلوبة في الخطوة ${failingStep + 1}',
            ),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      return;
    }

    if (!(_formKey.currentState?.validate() ?? false)) return;
    final selectedGov = _selectedGov;
    if (selectedGov == null || _selectedUnitType == null) {
      return;
    }

    if (!_antiSurveillancePledge) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text(
              'يجب الموافقة على ميثاق الخصوصية وعدم وجود كاميرات داخل الغرف قبل النشر.',
            ),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      return;
    }

    setState(() => _isSubmitting = true);

    final rules = _houseRulesController.text
        .split('\n')
        .map((line) => line.trim())
        .where((line) => line.isNotEmpty)
        .toList();

    final cityText = _cityController.text.trim().isNotEmpty
        ? _cityController.text.trim()
        : selectedGov.defaultCityAr;

    final payload = <String, dynamic>{
      'title': _titleController.text.trim(),
      'description': _descController.text.trim(),
      'unitType': _selectedUnitType,
      'rentalMode': _selectedRentalMode,
      'totalRooms': _selectedRentalMode == 'MULTI_ROOM'
          ? (int.tryParse(_totalRoomsController.text.trim()) ?? 2).clamp(2, 20)
          : 1,
      'governorate': selectedGov.nameEn,
      'city': cityText,
      'safeZoneName': cityText,
      'exactAddress': _addressController.text.trim(),
      'latitude': _capturedLat ?? selectedGov.latitude,
      'longitude': _capturedLng ?? selectedGov.longitude,
      'floorNumber': floorVal,
      'hasElevator': _hasElevator,
      'maxOccupants': occupantsVal,
      'allowedGender': _selectedGender ?? 'any',
      'targetAudience': (_selectedGender ?? 'any') == 'female_only'
          ? 'FEMALES_ONLY'
          : (_selectedGender ?? 'any') == 'male_only'
              ? 'MALES_ONLY'
              : (_selectedGender ?? 'any') == 'families_only'
                  ? 'FAMILIES_ONLY'
                  : 'ALL',
      'antiSurveillancePledge': _antiSurveillancePledge,
      'hasHallCamera': _hasHallCamera,
      'amenities': _selectedAmenities.toList(),
      if (rules.isNotEmpty) 'houseRules': rules,
      if (rules.isNotEmpty) 'customOwnerRules': rules,
      'nightlyPrice': priceVal,
      'securityDeposit': depositVal,
      if (_uploadedImageUrls.isNotEmpty) 'images': _uploadedImageUrls,
      if (_uploadedVideoUrl != null && _uploadedVideoUrl!.isNotEmpty)
        'verificationVideoKey': _uploadedVideoUrl,
    };

    final error = await context.read<HostCubit>().createProperty(payload);
    if (!mounted) return;
    setState(() => _isSubmitting = false);

    if (error == null) {
      context.read<PropertyCubit>().refresh();
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('تم نشر الوحدة السكنية بنجاح!'),
            backgroundColor: AppTheme.successColor,
          ),
        );
      Navigator.of(context).pop();
    } else {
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
    final authState = context.watch<AuthCubit>().state;
    final currentUser =
        authState is AuthAuthenticated ? authState.user : null;

    if (currentUser != null && !currentUser.isKycVerified) {
      return Scaffold(
        appBar: AppBar(title: const Text('إضافة وحدة سكنية جديدة')),
        body: Center(
          child: ResponsiveConstrainedBox(
            maxWidth: 560,
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(22),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Icon(
                      LucideIcons.shieldAlert,
                      size: 46,
                      color: AppTheme.warningColor,
                    ),
                    const SizedBox(height: 14),
                    const Text(
                      'يلزم توثيق البطاقة الشخصية أولاً',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'لضمان أمان الطلاب وحماية حقوقك كمُضيف، يُشترط اعتماد بطاقتك القومية أولاً، وبعدها تُنشر وحداتك السكنية تلقائياً بشارة موثق.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13,
                        color: AppTheme.textSecondary,
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 18),
                    RahalGradientButton(
                      label: 'توثيق البطاقة الشخصية الآن',
                      icon: LucideIcons.idCard,
                      onPressed: () {
                        Navigator.of(context).pushReplacement(
                          MaterialPageRoute<void>(
                            builder: (_) => const KycWizardScreen(),
                          ),
                        );
                      },
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    return RoleGuardWidget(
      allowedRoles: const ['GUEST', 'HOST', 'SUPER_ADMIN'],
      screenNameAr: 'إضافة وحدة سكنية جديدة',
      child: Scaffold(
        appBar: AppBar(title: const Text('إضافة وحدة سكنية جديدة')),
        body: ResponsiveConstrainedBox(
          maxWidth: 800,
          child: BlocBuilder<MetaCubit, MetaState>(
            builder: (context, metaState) {
              if (metaState is MetaInitial || metaState is MetaLoading) {
                return const LoadingWidget(
                  message: 'جاري تحميل خيارات المحافظات والوحدات من الخادم...',
                );
              }

              if (metaState is MetaError) {
                return ErrorStateWidget(
                  message: metaState.message,
                  onRetry: () => context.read<MetaCubit>().loadMetaOptions(),
                );
              }

              if (metaState is MetaEmpty) {
                return EmptyStateWidget(
                  title: 'تعذر جلب خيارات الإضافة من الخادم',
                  actionLabel: 'إعادة المحاولة',
                  onAction: () => context.read<MetaCubit>().loadMetaOptions(),
                );
              }

              final options = (metaState as MetaSuccess).options;
              return _buildForm(options);
            },
          ),
        ),
      ),
    );
  }

  Widget _buildForm(MetaOptionsModel options) {
    final validUnitType =
        options.unitTypes.any((o) => o.value == _selectedUnitType)
            ? _selectedUnitType
            : null;
    final validGender =
        options.allowedGenders.any((o) => o.value == _selectedGender)
            ? _selectedGender
            : null;
    final validGov = options.governorates.contains(_selectedGov)
        ? _selectedGov
        : null;
    const stepLabels = [
      '1. الأساسية',
      '2. الموقع والنطاق',
      '3. التسعير والقواعد',
      '4. المرافق والنشر',
    ];

    return Form(
      key: _formKey,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const RahalHeaderBanner(
            badgeText: 'معالج إضافة عقار موثق (4 خطوات)',
            badgeIcon: LucideIcons.building2,
            title: 'أضف وحدتك السكنية للطلاب',
            subtitle:
                'املأ تفاصيل الشقة أو الغرفة بدقة؛ تظل بيانات العنوان الدقيق محمية حتى تأكيد الحجز.',
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: List.generate(stepLabels.length, (i) {
              return ChoiceChip(
                label: Text(stepLabels[i]),
                selected: _currentStep == i,
                onSelected: _isSubmitting
                    ? null
                    : (_) => setState(() => _currentStep = i),
              );
            }),
          ),
          const SizedBox(height: 14),
          IndexedStack(
            index: _currentStep,
            children: [
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'الخطوة 1: البيانات الأساسية والنوع',
                      style:
                          TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _titleController,
                      enabled: !_isSubmitting,
                      decoration: const InputDecoration(
                        labelText: 'عنوان الوحدة السكنية *',
                        hintText: 'مثال: شقة طلابية مجهزة بجوار جامعة القاهرة',
                      ),
                      validator: (v) => (v ?? '').trim().length < 5
                          ? 'يرجى كتابة عنوان واضح (5 أحرف على الأقل)'
                          : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _descController,
                      enabled: !_isSubmitting,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'وصف تفصيلي للوحدة *',
                        hintText: 'اذكر المميزات والقرب من المواصلات والخدمات...',
                      ),
                      validator: (v) => (v ?? '').trim().length < 10
                          ? 'يرجى كتابة وصف لا يقل عن 10 أحرف'
                          : null,
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: validUnitType,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'نوع الوحدة *',
                      ),
                      hint: const Text('اختر نوع الوحدة'),
                      items: options.unitTypes
                          .map(
                            (o) => DropdownMenuItem(
                              value: o.value,
                              child: Text(o.labelAr),
                            ),
                          )
                          .toList(),
                      validator: (v) =>
                          v == null ? 'يرجى اختيار نوع الوحدة' : null,
                      onChanged: _isSubmitting
                          ? null
                          : (v) => setState(() => _selectedUnitType = v),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: _selectedRentalMode,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'نظام التأجير *',
                      ),
                      items: const [
                        DropdownMenuItem(
                          value: 'WHOLE_APARTMENT',
                          child: Text('شقة كاملة (تختفي فور قبول الحجز)'),
                        ),
                        DropdownMenuItem(
                          value: 'MULTI_ROOM',
                          child: Text('غرف متعددة داخل نفس الشقة'),
                        ),
                        DropdownMenuItem(
                          value: 'SINGLE_ROOM',
                          child: Text('غرفة منفصلة مستقلة'),
                        ),
                      ],
                      onChanged: _isSubmitting
                          ? null
                          : (v) => setState(
                                () => _selectedRentalMode =
                                    v ?? 'WHOLE_APARTMENT',
                              ),
                    ),
                    if (_selectedRentalMode == 'MULTI_ROOM') ...[
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _totalRoomsController,
                        enabled: !_isSubmitting,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'عدد الغرف المتاحة للتأجير *',
                          hintText: 'مثال: 3',
                        ),
                        validator: (v) {
                          if (_selectedRentalMode != 'MULTI_ROOM') return null;
                          final parsed = int.tryParse(v?.trim() ?? '');
                          if (parsed == null || parsed < 2) {
                            return 'أدخل عدد غرف لا يقل عن 2';
                          }
                          return null;
                        },
                      ),
                    ],
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: validGender,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'الفئة المسموح لها بالسكن (اختياري)',
                      ),
                      hint: const Text('اختر الفئة المسموحة (الافتراضي: الجميع)'),
                      items: options.allowedGenders
                          .map(
                            (o) => DropdownMenuItem(
                              value: o.value,
                              child: Text(o.labelAr),
                            ),
                          )
                          .toList(),
                      onChanged: _isSubmitting
                          ? null
                          : (v) => setState(() => _selectedGender = v),
                    ),
                  ],
                ),
              ),
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'الخطوة 2: الموقع الجغرافي على الخريطة',
                      style:
                          TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 14),
                    DropdownButtonFormField<GovernorateOption>(
                      initialValue: validGov,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'المحافظة *'),
                      hint: const Text('اختر المحافظة'),
                      items: options.governorates
                          .map(
                            (g) => DropdownMenuItem(
                              value: g,
                              child: Text(g.nameAr),
                            ),
                          )
                          .toList(),
                      validator: (v) =>
                          v == null ? 'يرجى اختيار المحافظة' : null,
                      onChanged: _isSubmitting
                          ? null
                          : (gov) {
                              if (gov == null) return;
                              setState(() {
                                _selectedGov = gov;
                                if (_cityController.text.trim().isEmpty) {
                                  _cityController.text = gov.defaultCityAr;
                                }
                              });
                            },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _cityController,
                      enabled: !_isSubmitting,
                      decoration: const InputDecoration(
                        labelText: 'الحي / المعلم القريب (اختياري)',
                        hintText: 'مثال: المنيل والقصر العيني',
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _addressController,
                      enabled: !_isSubmitting,
                      decoration: const InputDecoration(
                        labelText:
                            'العنوان التفصيلي (يظهر للطالب بعد الموافقة فقط) *',
                      ),
                      validator: (v) => (v ?? '').trim().length < 5
                          ? 'يرجى إدخال العنوان التفصيلي للوحدة'
                          : null,
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 10,
                      runSpacing: 8,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        OutlinedButton.icon(
                          onPressed: (_isSubmitting || _isLocatingGps)
                              ? null
                              : _captureCurrentGps,
                          icon: _isLocatingGps
                              ? const SizedBox(
                                  width: 15,
                                  height: 15,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(LucideIcons.locateFixed, size: 16),
                          label: Text(
                            _isLocatingGps
                                ? 'جارٍ تحديد الموقع...'
                                : 'تحديد موقع الشقة تلقائياً (GPS)',
                          ),
                        ),
                        if (_capturedLat != null && _capturedLng != null)
                          RahalTrustBadge(
                            variant: RahalBadgeVariant.verified,
                            label: _capturedAccuracyMeters != null
                                ? 'GPS ±${_capturedAccuracyMeters!.toStringAsFixed(0)}م'
                                : 'تم تحديد الموقع على الخريطة ✓',
                          ),
                      ],
                    ),
                    if (_selectedGov != null || _capturedLat != null) ...[
                      const SizedBox(height: 14),
                      SafeZoneMapWidget(
                        centerLat: _capturedLat ?? _selectedGov!.latitude,
                        centerLng: _capturedLng ?? _selectedGov!.longitude,
                        userGpsLat: _capturedLat,
                        userGpsLng: _capturedLng,
                        showPrivacyCircle: false,
                        zoneTitle: _selectedGov != null
                            ? '${_selectedGov!.nameAr} • ${_cityController.text.trim().isNotEmpty ? _cityController.text.trim() : _selectedGov!.defaultCityAr}'
                            : 'موقعك الفعلي الملتقط (GPS)',
                        onLocationPicked: (lat, lng) {
                          setState(() {
                            _capturedLat = lat;
                            _capturedLng = lng;
                            _capturedAccuracyMeters = null;
                          });
                        },
                        height: 215,
                      ),
                    ],
                  ],
                ),
              ),
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'الخطوة 3: التسعير والتأمين والقواعد',
                      style:
                          TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: TextFormField(
                            controller: _priceController,
                            enabled: !_isSubmitting,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(
                              labelText: 'سعر الليلة (ج.م) *',
                              hintText: 'مثال: 250',
                            ),
                            validator: (v) {
                              final n = double.tryParse((v ?? '').trim());
                              if (n == null || n <= 0 || n > 50000) {
                                return 'أدخل سعراً بين 1 و 50000';
                              }
                              return null;
                            },
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextFormField(
                            controller: _depositController,
                            enabled: !_isSubmitting,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(
                              labelText: 'التأمين المسترد (اختياري)',
                              hintText: '0',
                            ),
                            validator: (v) {
                              final raw = (v ?? '').trim();
                              if (raw.isEmpty) return null;
                              final n = double.tryParse(raw);
                              if (n == null || n < 0) {
                                return 'أدخل 0 أو أكثر';
                              }
                              return null;
                            },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextFormField(
                            controller: _floorController,
                            enabled: !_isSubmitting,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(
                              labelText: 'رقم الدور (اختياري)',
                              hintText: '1',
                            ),
                            validator: (v) {
                              final raw = (v ?? '').trim();
                              if (raw.isEmpty) return null;
                              final n = int.tryParse(raw);
                              if (n == null || n < 0) {
                                return 'رقم غير صالح';
                              }
                              return null;
                            },
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextFormField(
                            controller: _occupantsController,
                            enabled: !_isSubmitting,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(
                              labelText: 'أقصى عدد نزلاء (اختياري)',
                              hintText: '2',
                            ),
                            validator: (v) {
                              final raw = (v ?? '').trim();
                              if (raw.isEmpty) return null;
                              final n = int.tryParse(raw);
                              if (n == null || n < 1) {
                                return 'على الأقل 1';
                              }
                              return null;
                            },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      activeThumbColor: AppTheme.primaryColor,
                      title: const Text(
                        'يتوفر مصعد كهربائي (أسانسير)',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
                      value: _hasElevator,
                      onChanged: _isSubmitting
                          ? null
                          : (val) => setState(() => _hasElevator = val),
                    ),
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.iceBackground,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppTheme.borderSkyStrong),
                      ),
                      child: const Text(
                        'شروط خاصة من المالك (بالاتفاق — غير ملزمة كقانون منصة): تُعرض للمستأجر للموافقة عليها وتُحفظ كقرينة في العقد دون أن تعدّل قوانين المنصة.',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    if (options.houseRulePresets.isNotEmpty) ...[
                      const Text(
                        'قواعد منزل مقترحة (اضغط للإضافة/الإزالة):',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: options.houseRulePresets.map((preset) {
                          final lines = _houseRulesController.text
                              .split('\n')
                              .map((e) => e.trim())
                              .where((e) => e.isNotEmpty)
                              .toList();
                          final selected = lines.contains(preset);
                          return FilterChip(
                            selected: selected,
                            checkmarkColor: Colors.white,
                            label: Text(
                              preset,
                              style: TextStyle(
                                fontSize: 11.5,
                                color: selected
                                    ? Colors.white
                                    : AppTheme.textPrimary,
                              ),
                            ),
                            onSelected: _isSubmitting
                                ? null
                                : (isSelected) {
                                    setState(() {
                                      if (isSelected && !lines.contains(preset)) {
                                        lines.add(preset);
                                      } else if (!isSelected) {
                                        lines.remove(preset);
                                      }
                                      _houseRulesController.text =
                                          lines.join('\n');
                                    });
                                  },
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 10),
                    ],
                    TextFormField(
                      controller: _houseRulesController,
                      enabled: !_isSubmitting,
                      maxLines: 2,
                      decoration: const InputDecoration(
                        labelText: 'قواعد السكن (اختياري — قاعدة في كل سطر)',
                        hintText: 'مثال: منع التدخين داخل الوحدة',
                      ),
                    ),
                    const SizedBox(height: 10),
                    const Text(
                      'شروط خاصة من المالك — بالاتفاق بين الطرفين — غير ملزمة كقانون منصة:',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _customHouseRuleController,
                            enabled: !_isSubmitting,
                            decoration: const InputDecoration(
                              hintText: 'اكتب شرطاً خاصاً بك (مثال: ممنوع الحفلات أو الحيوانات)',
                              isDense: true,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        FilledButton.icon(
                          onPressed: _isSubmitting
                              ? null
                              : () {
                                  final clean = _customHouseRuleController.text.trim();
                                  if (clean.isEmpty) return;
                                  final lines = _houseRulesController.text
                                      .split('\n')
                                      .map((e) => e.trim())
                                      .where((e) => e.isNotEmpty)
                                      .toList();
                                  if (!lines.contains(clean)) {
                                    lines.add(clean);
                                    setState(() {
                                      _houseRulesController.text = lines.join('\n');
                                      _customHouseRuleController.clear();
                                    });
                                  } else {
                                    _customHouseRuleController.clear();
                                  }
                                },
                          icon: const Icon(LucideIcons.plus, size: 15),
                          label: const Text('إضافة شرط'),
                        ),
                      ],
                    ),
                    Builder(
                      builder: (context) {
                        final customLines = _houseRulesController.text
                            .split('\n')
                            .map((e) => e.trim())
                            .where(
                              (e) =>
                                  e.isNotEmpty &&
                                  !options.houseRulePresets.contains(e),
                            )
                            .toList();
                        if (customLines.isEmpty) return const SizedBox.shrink();
                        return Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: customLines.map((rule) {
                              return InputChip(
                                label: Text(
                                  rule,
                                  style: const TextStyle(fontSize: 11.5),
                                ),
                                onDeleted: _isSubmitting
                                    ? null
                                    : () {
                                        final lines = _houseRulesController.text
                                            .split('\n')
                                            .map((e) => e.trim())
                                            .where((e) => e.isNotEmpty && e != rule)
                                            .toList();
                                        setState(() {
                                          _houseRulesController.text =
                                              lines.join('\n');
                                        });
                                      },
                              );
                            }).toList(),
                          ),
                        );
                      },
                    ),
                  ],
                ),
              ),
              RahalLuxuryCard(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'الخطوة 4: المرافق وصور الوحدة والمراجعة',
                      style:
                          TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                    if (options.amenities.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: options.amenities.map((amenity) {
                          final selected =
                              _selectedAmenities.contains(amenity.key);
                          return FilterChip(
                            selected: selected,
                            checkmarkColor: Colors.white,
                            label: Text(
                              amenity.labelAr,
                              style: TextStyle(
                                color: selected
                                    ? Colors.white
                                    : AppTheme.textPrimary,
                              ),
                            ),
                            onSelected: _isSubmitting
                                ? null
                                : (isSelected) {
                                    setState(() {
                                      if (isSelected) {
                                        _selectedAmenities.add(amenity.key);
                                      } else {
                                        _selectedAmenities.remove(amenity.key);
                                      }
                                    });
                                  },
                          );
                        }).toList(),
                      ),
                    ],
                    const Divider(height: 22),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            'صور الوحدة السكنية (${_pickedImagesBytes.length} مختارة)',
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                        OutlinedButton.icon(
                          onPressed: (_isSubmitting || _isUploadingImages)
                              ? null
                              : _pickImages,
                          icon: _isUploadingImages
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(LucideIcons.images, size: 17),
                          label: Text(
                            _isUploadingImages ? 'جارٍ الرفع...' : 'إضافة صور',
                          ),
                        ),
                      ],
                    ),
                    if (_pickedImagesBytes.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      SizedBox(
                        height: 112,
                        child: ListView.separated(
                          scrollDirection: Axis.horizontal,
                          itemCount: _pickedImagesBytes.length,
                          separatorBuilder: (_, _) => const SizedBox(width: 10),
                          itemBuilder: (_, idx) => Stack(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(14),
                                child: Image.memory(
                                  _pickedImagesBytes[idx],
                                  width: 128,
                                  height: 112,
                                  fit: BoxFit.cover,
                                ),
                              ),
                              Positioned(
                                top: 6,
                                right: 6,
                                child: InkWell(
                                  onTap: _isSubmitting
                                      ? null
                                      : () => setState(() {
                                            _pickedImagesBytes.removeAt(idx);
                                            if (idx < _uploadedImageUrls.length) {
                                              _uploadedImageUrls.removeAt(idx);
                                            }
                                          }),
                                  child: Container(
                                    padding: const EdgeInsets.all(4),
                                    decoration: const BoxDecoration(
                                      color: Colors.black87,
                                      shape: BoxShape.circle,
                                    ),
                                    child: const Icon(
                                      LucideIcons.x,
                                      size: 13,
                                      color: Colors.white,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            _uploadedVideoName != null
                                ? 'فيديو المعاينة: $_uploadedVideoName ✓'
                                : 'فيديو جولة توثيقية للشقة (اختياري)',
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5),
                          ),
                        ),
                        OutlinedButton.icon(
                          onPressed: (_isSubmitting || _isUploadingVideo)
                              ? null
                              : _pickVideo,
                          icon: _isUploadingVideo
                              ? const SizedBox(
                                  width: 15,
                                  height: 15,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(LucideIcons.video, size: 16),
                          label: Text(_isUploadingVideo ? 'جارٍ الرفع...' : 'رفع فيديو'),
                        ),
                      ],
                    ),
                    if (_uploadedVideoUrl != null &&
                        _uploadedVideoUrl!.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      RahalVideoPlayerWidget(
                        videoUrl: _uploadedVideoUrl!,
                        maxHeight: 200,
                      ),
                    ],
                    const SizedBox(height: 12),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      activeThumbColor: AppTheme.primaryColor,
                      title: const Text(
                        'توجد كاميرا مراقبة في مدخل العمارة الخارجي فقط',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      value: _hasHallCamera,
                      onChanged: _isSubmitting
                          ? null
                          : (val) => setState(() => _hasHallCamera = val),
                    ),
                    const SizedBox(height: 8),
                    Material(
                      color: AppTheme.iceBackground,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: const BorderSide(color: AppTheme.borderSkyStrong),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: CheckboxListTile(
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        activeColor: AppTheme.primaryColor,
                        value: _antiSurveillancePledge,
                        onChanged: _isSubmitting
                            ? null
                            : (val) => setState(
                                  () => _antiSurveillancePledge = val ?? false,
                                ),
                        title: const Text(
                          'أتعهد قانونياً بالالتزام بميثاق الخصوصية وعدم وجود أي كاميرات مراقبة داخل الشقة أو الغرف.',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              if (_currentStep > 0) ...[
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _isSubmitting
                        ? null
                        : () => setState(() => _currentStep--),
                    icon: const Icon(LucideIcons.arrowLeft),
                    label: const Text('السابق'),
                  ),
                ),
                const SizedBox(width: 10),
              ],
              Expanded(
                flex: 2,
                child: _currentStep < 3
                    ? RahalGradientButton(
                        label: 'التالي (${_currentStep + 1}/4)',
                        icon: LucideIcons.arrowRight,
                        onPressed: _isSubmitting
                            ? null
                            : () => setState(() => _currentStep++),
                      )
                    : RahalGradientButton(
                        label: _isSubmitting
                            ? 'جاري النشر...'
                            : 'نشر الوحدة السكنية',
                        icon: LucideIcons.upload,
                        isLoading: _isSubmitting,
                        gradient: AppTheme.brandAccentGradient,
                        onPressed: _submit,
                      ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          const RahalGlobalFooter(),
          const SizedBox(height: 16),
        ],
      ),
    );
  }
}
