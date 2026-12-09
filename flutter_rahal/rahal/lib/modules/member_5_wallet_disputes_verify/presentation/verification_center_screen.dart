import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/guards/role_guard.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/file_saver_helper.dart';
import '../../../core/widgets/qr_camera_scanner_screen.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';
import '../../member_4_host_contracts_handover/presentation/active_stay_hub_screen.dart';
import '../../member_6_admin_governance/data/admin_governance_data.dart';
import '../data/wallet_disputes_verify_data.dart';
import 'admin_dispute_detail_screen.dart';

// --- Merged from verification_center_screen.dart ---
// شاشة في ميزة التحقق التشفيري وبصمات SHA-256 (VerificationCenterScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.


/// شاشة مركز التحقق التشفيري وأصالة المحاضر بتبويبين (`/verify` & `/admin/verification`).
/// 1:1 mirror of React `VerificationCenterView` + live camera QR scanner for printed dossiers.
class VerificationCenterScreen extends StatefulWidget {
  final String? initialHash;
  final bool isAdminRoute;

  const VerificationCenterScreen({
    super.key,
    this.initialHash,
    this.isAdminRoute = false,
  });

  @override
  State<VerificationCenterScreen> createState() =>
      _VerificationCenterScreenState();
}

class _VerificationCenterScreenState extends State<VerificationCenterScreen> {
  final _hashController = TextEditingController();
  final _imagePicker = ImagePicker();

  int _activeTab = 0; // 0: Hash/Ref Lookup, 1: File Integrity Checker

  bool _isSearching = false;
  VerificationLookupModel? _lookupResult;
  String? _lookupErrorAr;

  bool _isVerifyingFile = false;
  String? _selectedFileName;
  VerifyFileResultModel? _fileResult;
  String? _fileErrorAr;

  bool _isNavigatingToRecord = false;
  bool _isDownloadingPdf = false;

  @override
  void initState() {
    super.initState();
    final preset = (widget.initialHash ?? '').trim();
    if (preset.isNotEmpty) {
      _hashController.text = preset;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _runHashLookup(preset);
      });
    }
  }

  @override
  void dispose() {
    _hashController.dispose();
    super.dispose();
  }

  String _extractLookupTokenFromQr(String scannedRaw) {
    final trimmed = scannedRaw.trim();
    final uri = Uri.tryParse(trimmed);
    if (uri != null && uri.queryParameters.isNotEmpty) {
      final token = uri.queryParameters['hash'] ??
          uri.queryParameters['q'] ??
          uri.queryParameters['ref'];
      if (token != null && token.trim().isNotEmpty) {
        return token.trim();
      }
    }
    return trimmed;
  }

  Future<void> _scanQrCodeFromPrintedDossier() async {
    try {
      final scanned = await Navigator.of(context).push<String>(
        MaterialPageRoute<String>(
          builder: (_) => const QrCameraScannerScreen(
            title: 'مسح رمز QR من المحضر الرسمي',
            subtitle:
                'وجّه الكاميرا نحو رمز QR المطبوع أسفل محضر إثبات الواقعة للتحقق الفوري',
          ),
        ),
      );
      if (scanned == null || scanned.trim().isEmpty || !mounted) return;
      final token = _extractLookupTokenFromQr(scanned);
      _hashController.text = token;
      setState(() => _activeTab = 0);
      await _runHashLookup(token);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'تعذر فتح الكاميرا على هذا الجهاز؛ يمكنك لصق الرقم المرجعي أو البصمة يدوياً.',
          ),
        ),
      );
    }
  }

  Future<void> _runHashLookup(String rawQuery) async {
    final clean = rawQuery.trim();
    if (clean.isEmpty) {
      setState(() {
        _lookupErrorAr =
            'يرجى إدخال أو لصق رقم القضية (RHL-DSP-...) أو بصمة SHA-256 أو رقم محضر الشرطة.';
      });
      return;
    }

    setState(() {
      _isSearching = true;
      _lookupErrorAr = null;
      _lookupResult = null;
      _fileResult = null;
      _fileErrorAr = null;
    });

    try {
      final result =
          await context.read<VerificationRepository>().lookupHash(clean);
      if (!mounted) return;
      setState(() => _lookupResult = result);
    } catch (e) {
      if (!mounted) return;
      setState(() => _lookupErrorAr = DioClient.extractErrorMessage(e));
    } finally {
      if (mounted) setState(() => _isSearching = false);
    }
  }

  Future<void> _pasteAndSearch() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final text = (data?.text ?? '').trim();
    if (!mounted) return;
    if (text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('الحافظة فارغة حالياً — انسخ رقم القضية أو بصمة SHA-256 أولاً.'),
        ),
      );
      return;
    }
    _hashController.text = text;
    await _runHashLookup(text);
  }

  Future<void> _pickAndVerifyEvidenceFile() async {
    try {
      final picked = await _imagePicker.pickImage(source: ImageSource.gallery);
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      if (!mounted) return;
      setState(() {
        _selectedFileName = picked.name;
        _isVerifyingFile = true;
        _fileErrorAr = null;
        _fileResult = null;
        _lookupResult = null;
        _lookupErrorAr = null;
      });

      final result = await context.read<VerificationRepository>().verifyFile(
            bytes: bytes,
            fileName: picked.name,
          );
      if (!mounted) return;
      setState(() {
        _fileResult = result;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _fileErrorAr = DioClient.extractErrorMessage(e));
    } finally {
      if (mounted) setState(() => _isVerifyingFile = false);
    }
  }

  Future<void> _copyText(String value) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(
          content: Text('تم نسخ البصمة التشفيرية بنجاح ✓'),
          backgroundColor: AppTheme.successColor,
          duration: Duration(seconds: 2),
        ),
      );
  }

  Future<void> _downloadOfficialPdf(VerificationLookupModel cert) async {
    final bkId = (cert.bookingId ?? '').trim();
    if (bkId.isEmpty || _isDownloadingPdf) return;
    setState(() => _isDownloadingPdf = true);
    try {
      final bytes = await context
          .read<BookingRepository>()
          .downloadPoliceReportPdf(bkId);
      final fname =
          '${cert.caseRef ?? cert.policeReportNumber ?? 'RAHAL-DOSSIER'}.pdf';
      await saveDownloadedFile(
        bytes: bytes,
        filename: fname,
        mimeType: 'application/pdf',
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
      if (mounted) setState(() => _isDownloadingPdf = false);
    }
  }

  Future<void> _jumpToLinkedRecord(VerificationLookupModel cert) async {
    if (_isNavigatingToRecord) return;
    setState(() => _isNavigatingToRecord = true);
    try {
      if ((cert.disputeId ?? '').isNotEmpty &&
          cert.accessScope == 'ADMIN_STAFF') {
        final dispute = await context
            .read<AdminRepository>()
            .getDisputeById(cert.disputeId!);
        if (!mounted) return;
        await Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => AdminDisputeDetailScreen(dispute: dispute),
          ),
        );
        return;
      }

      if ((cert.bookingId ?? '').isNotEmpty) {
        final booking = await context
            .read<BookingRepository>()
            .getBookingById(cert.bookingId!);
        if (!mounted) return;
        await Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => ActiveStayHubScreen(initialBooking: booking),
          ),
        );
        return;
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(DioClient.extractErrorMessage(e)),
          backgroundColor: AppTheme.errorColor,
        ),
      );
    } finally {
      if (mounted) setState(() => _isNavigatingToRecord = false);
    }
  }

  VerificationLookupModel? get _activeCertificate {
    if (_activeTab == 0) {
      return (_lookupResult != null && _lookupResult!.found)
          ? _lookupResult
          : null;
    }
    final matched = _fileResult?.matchedRecord;
    return (matched != null && matched.found) ? matched : null;
  }

  @override
  Widget build(BuildContext context) {
    final cert = _activeCertificate;

    final scaffold = Scaffold(
      appBar: AppBar(
        title: Text(
          widget.isAdminRoute
              ? 'مركز التحقق التشفيري للإدارة (SHA-256)'
              : 'مركز التحقق التشفيري (SHA-256)',
        ),
      ),
      body: ResponsiveConstrainedBox(
        maxWidth: 960,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const RahalHeaderBanner(
              badgeText: 'مركز التحقق التشفيري وأصالة المحاضر (SHA-256)',
              badgeIcon: LucideIcons.shieldCheck,
              badgeAccentColor: Color(0xFF34D399),
              title: 'التحقق من أصالة المحاضر الرسمية والعقود وملفات الأدلة',
              subtitle:
                  'ابحث برقم القضية (RHL-DSP-...) أو رقم محضر الشرطة أو بصمة SHA-256 أو امسح رمز QR من المحضر المطبوع، أو افحص سلامة أي صورة دليل.',
            ),
            const SizedBox(height: 14),

            // 2-Tab Switcher
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: () => setState(() => _activeTab = 0),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          vertical: 11,
                          horizontal: 8,
                        ),
                        decoration: BoxDecoration(
                          color: _activeTab == 0
                              ? Colors.white
                              : Colors.transparent,
                          borderRadius: BorderRadius.circular(14),
                          boxShadow: _activeTab == 0
                              ? [
                                  BoxShadow(
                                    color: Colors.black.withValues(alpha: 0.06),
                                    blurRadius: 6,
                                  ),
                                ]
                              : null,
                        ),
                        child: const Text(
                          '١. التحقق بالمرجع أو البصمة',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: () => setState(() => _activeTab = 1),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          vertical: 11,
                          horizontal: 8,
                        ),
                        decoration: BoxDecoration(
                          color: _activeTab == 1
                              ? Colors.white
                              : Colors.transparent,
                          borderRadius: BorderRadius.circular(14),
                          boxShadow: _activeTab == 1
                              ? [
                                  BoxShadow(
                                    color: Colors.black.withValues(alpha: 0.06),
                                    blurRadius: 6,
                                  ),
                                ]
                              : null,
                        ),
                        child: const Text(
                          '٢. فحص سلامة ملف/صورة',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // Tab 1: Hash / Case Ref / Police Report Lookup + Paste + Camera QR Scanner
            if (_activeTab == 0)
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Row(
                      children: [
                        Icon(LucideIcons.fileSearch, color: AppTheme.primaryColor),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'التحقق برقم المحضر أو البصمة الرقمية (SHA-256)',
                            style: TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'يدعم رقم القضية (RHL-DSP-2026-...)، رقم محضر الشرطة الرسمي، بصمة العقد، توقيع المستأجر/المالك، أو بصمة حزمة الأدلة.',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _hashController,
                      textDirection: TextDirection.ltr,
                      onSubmitted: _runHashLookup,
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                      ),
                      decoration: const InputDecoration(
                        hintText: 'RHL-DSP-2026-XXXXXXXX أو SHA-256 أو رقم المحضر...',
                        prefixIcon: Icon(LucideIcons.hash, size: 18),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _isSearching ? null : _pasteAndSearch,
                          icon: const Icon(LucideIcons.clipboardPaste, size: 16),
                          label: const Text('لصق'),
                        ),
                        OutlinedButton.icon(
                          onPressed: _isSearching
                              ? null
                              : _scanQrCodeFromPrintedDossier,
                          icon: const Icon(LucideIcons.qrCode, size: 16),
                          label: const Text('مسح QR من المحضر'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    ElevatedButton.icon(
                      onPressed: _isSearching
                          ? null
                          : () => _runHashLookup(_hashController.text),
                      icon: _isSearching
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(LucideIcons.search, size: 17),
                      label: const Text('تحقق الآن من قاعدة البيانات الرسمية'),
                    ),
                    if (_lookupErrorAr != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFFFBEB),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: const Color(0xFFFDE68A)),
                        ),
                        child: Text(
                          _lookupErrorAr!,
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF92400E),
                          ),
                        ),
                      ),
                    ],
                    if (_lookupResult != null && !_lookupResult!.found) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: AppTheme.errorTint,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: AppTheme.errorBorder),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Icon(
                              LucideIcons.circleX,
                              color: AppTheme.errorColor,
                              size: 20,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'غير مطابق — لم يتم العثور على هذا الختم أو المرجع في سجلات رحال',
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                      color: AppTheme.errorColor,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    'القيمة "${_lookupResult!.query}" غير مسجلة في قاعدة البيانات الرسمية.',
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),

            // Tab 2: File Integrity Checker Card
            if (_activeTab == 1)
              RahalLuxuryCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Row(
                      children: [
                        Icon(LucideIcons.fileCheck, color: AppTheme.successColor),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'فحص سلامة ملف أو صورة دليل (Verify File Integrity)',
                            style: TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'اختر صورة دليل من جهازك ليقوم الخادم بحساب بصمتها الحية SHA-256 ومطابقتها فوراً مع سجلات التحكيم المجمدة.',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        foregroundColor: AppTheme.successColor,
                        side: const BorderSide(
                          color: AppTheme.successColor,
                          width: 1.4,
                        ),
                      ),
                      onPressed:
                          _isVerifyingFile ? null : _pickAndVerifyEvidenceFile,
                      icon: _isVerifyingFile
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(LucideIcons.upload, size: 18),
                      label: Text(
                        _isVerifyingFile
                            ? 'جاري حساب البصمة الحية SHA-256...'
                            : (_selectedFileName != null
                                ? 'فحص ملف آخر (آخر ملف: $_selectedFileName)'
                                : 'اختيار صورة دليل للتحقق من سلامتها'),
                      ),
                    ),
                    if (_fileErrorAr != null) ...[
                      const SizedBox(height: 10),
                      Text(
                        _fileErrorAr!,
                        style: const TextStyle(
                          color: AppTheme.errorColor,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                    if (_fileResult != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: _fileResult!.isAuthentic
                              ? const Color(0xFFECFDF5)
                              : AppTheme.errorTint,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: _fileResult!.isAuthentic
                                ? const Color(0xFF6EE7B7)
                                : AppTheme.errorBorder,
                            width: 1.4,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Icon(
                                  _fileResult!.isAuthentic
                                      ? LucideIcons.circleCheck
                                      : LucideIcons.circleX,
                                  color: _fileResult!.isAuthentic
                                      ? AppTheme.successColor
                                      : AppTheme.errorColor,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    _fileResult!.isAuthentic
                                        ? 'الملف أصلي ولم يُعدَّل 100% (MATCH_CONFIRMED_UNALTERED)'
                                        : 'غير مطابق أو تم التعديل (NO_MATCH_OR_MODIFIED)',
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                      color: _fileResult!.isAuthentic
                                          ? const Color(0xFF065F46)
                                          : AppTheme.errorColor,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              _fileResult!.messageAr,
                              style: const TextStyle(fontSize: 12.5, height: 1.5),
                            ),
                            const SizedBox(height: 8),
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'البصمة الحية المحسوبة للملف (Live SHA-256):',
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                      color: AppTheme.textSecondary,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  SelectableText(
                                    _fileResult!.computedSha256,
                                    textDirection: TextDirection.ltr,
                                    style: const TextStyle(
                                      fontFamily: 'monospace',
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),

            // 3. Green Verification Certificate Card
            if (cert != null) ...[
              const SizedBox(height: 16),
              Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(
                    color: AppTheme.successColor,
                    width: 1.8,
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: AppTheme.successColor.withValues(alpha: 0.12),
                      blurRadius: 16,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          colors: [Color(0xFF059669), Color(0xFF0F766E)],
                        ),
                        borderRadius: BorderRadius.vertical(
                          top: Radius.circular(20),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  LucideIcons.shieldCheck,
                                  color: Color(0xFF059669),
                                  size: 16,
                                ),
                                SizedBox(width: 6),
                                Flexible(
                                  child: Text(
                                    'موثق وسليم 100% (AUTHENTIC_VERIFIED)',
                                    style: TextStyle(
                                      color: Color(0xFF065F46),
                                      fontSize: 12,
                                      fontWeight: FontWeight.w900,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            'نوع التطابق: ${cert.matchTypeLabelAr ?? cert.matchType ?? 'موثق'}',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'وقت الفحص: ${cert.verifiedAt}',
                            style: const TextStyle(
                              color: Color(0xFFD1FAE5),
                              fontSize: 11.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if ((cert.caseRef ?? cert.policeReportNumber ?? '')
                              .isNotEmpty)
                            _MetaRow(
                              label: 'الرقم المرجعي للقضية',
                              value: cert.caseRef ?? cert.policeReportNumber!,
                              isMono: true,
                            ),
                          if ((cert.officialPoliceReportNumber ?? '').isNotEmpty)
                            _MetaRow(
                              label: 'رقم محضر الشرطة',
                              value:
                                  '${cert.officialPoliceReportNumber!}${(cert.officialPoliceStationAr ?? '').isNotEmpty ? ' — ${cert.officialPoliceStationAr}' : ''}',
                            ),
                          if ((cert.incidentCategoryLabelAr ?? '').isNotEmpty)
                            _MetaRow(
                              label: 'تصنيف الواقعة',
                              value: cert.incidentCategoryLabelAr!,
                            ),
                          _MetaRow(
                            label: 'الوحدة السكنية',
                            value:
                                '${cert.propertyTitleAr ?? '—'}${(cert.governorateAr ?? '').isNotEmpty ? ' (${cert.governorateAr})' : ''}',
                          ),
                          _MetaRow(
                            label: 'المالك / المضيف',
                            value: cert.ownerNameAr ?? '—',
                          ),
                          _MetaRow(
                            label: 'المستأجر / النزيل',
                            value: cert.renterNameAr ?? '—',
                          ),
                          if ((cert.contractId ?? '').isNotEmpty)
                            _MetaRow(
                              label: 'رقم العقد المرتبط',
                              value: cert.contractId!,
                              isMono: true,
                            ),
                          const Divider(height: 22),
                          const Text(
                            'تفصيل البصمات التشفيرية المسجلة (SHA-256)',
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 10),
                          if ((cert.hashes.evidenceSealHash ?? '').isNotEmpty)
                            _HashBreakdownTile(
                              label: 'بصمة حزمة الأدلة (evidenceBundleHash)',
                              value: cert.hashes.evidenceSealHash!,
                              onCopy: () =>
                                  _copyText(cert.hashes.evidenceSealHash!),
                            ),
                          if ((cert.hashes.contractHashSha256 ?? '').isNotEmpty)
                            _HashBreakdownTile(
                              label: 'بصمة العقد الرقمي (contractHash)',
                              value: cert.hashes.contractHashSha256!,
                              onCopy: () =>
                                  _copyText(cert.hashes.contractHashSha256!),
                            ),
                          if ((cert.hashes.renterSignatureHash ?? '').isNotEmpty)
                            _HashBreakdownTile(
                              label: 'توقيع قبول المستأجر (renterAcceptanceHash)',
                              value: cert.hashes.renterSignatureHash!,
                              onCopy: () =>
                                  _copyText(cert.hashes.renterSignatureHash!),
                            ),
                          if ((cert.hashes.ownerSignatureHash ?? '').isNotEmpty)
                            _HashBreakdownTile(
                              label: 'توقيع قبول المالك (ownerAcceptanceHash)',
                              value: cert.hashes.ownerSignatureHash!,
                              onCopy: () =>
                                  _copyText(cert.hashes.ownerSignatureHash!),
                            ),
                          if (cert.isAuthorizedParty &&
                              ((cert.bookingId ?? '').isNotEmpty ||
                                  (cert.disputeId ?? '').isNotEmpty)) ...[
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                if ((cert.bookingId ?? '').isNotEmpty)
                                  ElevatedButton.icon(
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: AppTheme.textPrimary,
                                      foregroundColor: const Color(0xFFFCD34D),
                                    ),
                                    onPressed: _isDownloadingPdf
                                        ? null
                                        : () => _downloadOfficialPdf(cert),
                                    icon: _isDownloadingPdf
                                        ? const SizedBox(
                                            width: 15,
                                            height: 15,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                              color: Color(0xFFFCD34D),
                                            ),
                                          )
                                        : const Icon(LucideIcons.download, size: 16),
                                    label: const Text('تحميل المحضر الرسمي PDF'),
                                  ),
                                if ((cert.bookingId ?? '').isNotEmpty ||
                                    (cert.accessScope == 'ADMIN_STAFF' &&
                                        (cert.disputeId ?? '').isNotEmpty))
                                  ElevatedButton.icon(
                                    onPressed: _isNavigatingToRecord
                                        ? null
                                        : () => _jumpToLinkedRecord(cert),
                                    icon: _isNavigatingToRecord
                                        ? const SizedBox(
                                            width: 16,
                                            height: 16,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                              color: Colors.white,
                                            ),
                                          )
                                        : const Icon(LucideIcons.externalLink, size: 17),
                                    label: Text(
                                      cert.navigationLabelAr ??
                                          'الانتقال المباشر إلى العقد / النزاع',
                                    ),
                                  ),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 24),
            const RahalGlobalFooter(),
          ],
        ),
      ),
    );
    if (widget.isAdminRoute) {
      return RoleGuardWidget(
        allowedRoles: const ['SUPER_ADMIN'],
        screenNameAr: 'مركز التحقق التشفيري للإدارة',
        child: scaffold,
      );
    }
    return scaffold;
  }
}

class _MetaRow extends StatelessWidget {
  final String label;
  final String value;
  final bool isMono;

  const _MetaRow({
    required this.label,
    required this.value,
    this.isMono = false,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 128,
            child: Text(
              '$label:',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppTheme.textSecondary,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              textDirection: isMono ? TextDirection.ltr : null,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w800,
                fontFamily: isMono ? 'monospace' : null,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _HashBreakdownTile extends StatelessWidget {
  final String label;
  final String value;
  final VoidCallback onCopy;

  const _HashBreakdownTile({
    required this.label,
    required this.value,
    required this.onCopy,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF065F46),
                  ),
                ),
              ),
              IconButton(
                onPressed: onCopy,
                icon: const Icon(LucideIcons.copy, size: 15),
                tooltip: 'نسخ البصمة',
                visualDensity: VisualDensity.compact,
              ),
            ],
          ),
          SelectableText(
            value,
            textDirection: TextDirection.ltr,
            style: const TextStyle(
              fontFamily: 'monospace',
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}
