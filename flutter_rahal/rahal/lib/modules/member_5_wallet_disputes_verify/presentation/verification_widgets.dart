import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/utils/file_saver_helper.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';
import '../../member_3_bookings_engine/presentation/booking_widgets.dart';
import '../data/wallet_disputes_verify_data.dart';

// --- Merged from verification_widgets.dart ---
// --- Merged from admin_contracts_search_card.dart ---
// مكوّن واجهة مخصص لميزة التحقق التشفيري وبصمات SHA-256 (AdminContractsSearchCard): جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// قسم البحث في سجل العقود الرقمية وبصماتها التشفيرية للإدارة (`GET /api/v1/admin/contracts`).
class AdminContractsSearchCard extends StatefulWidget {
  const AdminContractsSearchCard({super.key});

  @override
  State<AdminContractsSearchCard> createState() =>
      _AdminContractsSearchCardState();
}

class _AdminContractsSearchCardState extends State<AdminContractsSearchCard> {
  final _searchCtrl = TextEditingController();
  bool _loading = false;
  List<AdminContractModel> _contracts = const [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadContracts());
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadContracts([String? query]) async {
    if (!mounted) return;
    setState(() => _loading = true);
    try {
      final list = await context
          .read<VerificationRepository>()
          .listAdminContracts(search: query ?? _searchCtrl.text.trim());
      if (!mounted) return;
      setState(() => _contracts = list);
    } catch (_) {
      // الاحتفاظ بالحالة الحالية بصمت في حال عدم صلاحية الوصول.
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      borderColor: const Color(0xFFA7F3D0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Row(
            children: [
              Icon(LucideIcons.fileCheck, color: AppTheme.successColor, size: 19),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'سجل العقود الرقمية والأختام التشفيرية (SHA-256)',
                  style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          const Text(
            'ابحث ببصمة العقد أو توقيع الطرفين (SHA-256) أو رقم المحضر المرجعي للتحقق الفوري.',
            style: TextStyle(fontSize: 11.5, color: AppTheme.textSecondary),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchCtrl,
                  onChanged: (_) => setState(() {}),
                  onSubmitted: _loadContracts,
                  decoration: InputDecoration(
                    hintText: 'بحث ببصمة العقد SHA-256، رقم المحضر، أو اسم الوحدة...',
                    prefixIcon: const Icon(LucideIcons.search, size: 17),
                    isDense: true,
                    suffixIcon: _searchCtrl.text.isNotEmpty
                        ? IconButton(
                            onPressed: () {
                              _searchCtrl.clear();
                              _loadContracts('');
                            },
                            icon: const Icon(LucideIcons.x, size: 15),
                          )
                        : null,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(
                onPressed: _loading ? null : () => _loadContracts(),
                child: _loading
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('بحث'),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (_contracts.isEmpty && !_loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 8),
              child: Text(
                'لا توجد عقود مطابقة للبحث الحالي.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
              ),
            )
          else
            ..._contracts.take(10).map((c) {
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            c.propertyTitleAr,
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        RahalTrustBadge(
                          variant: RahalBadgeVariant.verified,
                          label: c.bookingStatus,
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        if ((c.hostAvatarUrl ?? '').isNotEmpty) ...[
                          ClipRRect(
                            borderRadius: BorderRadius.circular(999),
                            child: SafeNetworkImage(
                              imagePath: c.hostAvatarUrl,
                              width: 24,
                              height: 24,
                              fit: BoxFit.cover,
                            ),
                          ),
                          const SizedBox(width: 6),
                        ],
                        Expanded(
                          child: Text(
                            'المالك: ${c.hostFullNameAr}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        const SizedBox(width: 8),
                        if ((c.guestAvatarUrl ?? '').isNotEmpty) ...[
                          ClipRRect(
                            borderRadius: BorderRadius.circular(999),
                            child: SafeNetworkImage(
                              imagePath: c.guestAvatarUrl,
                              width: 24,
                              height: 24,
                              fit: BoxFit.cover,
                            ),
                          ),
                          const SizedBox(width: 6),
                        ],
                        Expanded(
                          child: Text(
                            'المستأجر: ${c.guestFullNameAr}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                    if (c.checkInDate.isNotEmpty || c.grossRentEgp > 0) ...[
                      const SizedBox(height: 4),
                      Text(
                        '${c.checkInDate.isNotEmpty ? 'المدة: ${c.checkInDate} ← ${c.checkOutDate} • ' : ''}الإيجار: ${c.grossRentEgp.toStringAsFixed(0)} ج.م • التأمين: ${c.securityDepositEgp.toStringAsFixed(0)} ج.م',
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ],
                    if ((c.disputeId ?? '').isNotEmpty &&
                        (c.policeReportNumber ?? '').isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        'محضر النزاع: ${c.policeReportNumber}',
                        textDirection: TextDirection.ltr,
                        style: const TextStyle(
                          fontFamily: 'monospace',
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.errorColor,
                        ),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        FilledButton.icon(
                          style: FilledButton.styleFrom(
                            visualDensity: VisualDensity.compact,
                          ),
                          onPressed: () => showDigitalContractDialog(
                            context,
                            bookingId: c.bookingId,
                          ),
                          icon: const Icon(LucideIcons.fileText, size: 14),
                          label: const Text('عرض العقد الكامل'),
                        ),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            visualDensity: VisualDensity.compact,
                          ),
                          onPressed: () async {
                            final messenger = ScaffoldMessenger.of(context);
                            try {
                              final bytes = await context
                                  .read<BookingRepository>()
                                  .downloadContractPdf(c.bookingId);
                              final saved = await saveDownloadedFile(
                                bytes: bytes,
                                filename: 'rahal-contract-${c.bookingId}.pdf',
                              );
                              messenger.showSnackBar(
                                SnackBar(
                                  content: Text('تم تحميل العقد PDF: $saved'),
                                  backgroundColor: AppTheme.successColor,
                                ),
                              );
                            } catch (e) {
                              messenger.showSnackBar(
                                SnackBar(
                                  content: Text(e.toString()),
                                  backgroundColor: AppTheme.errorColor,
                                ),
                              );
                            }
                          },
                          icon: const Icon(LucideIcons.download, size: 14),
                          label: const Text('PDF'),
                        ),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppTheme.successColor,
                            side: const BorderSide(color: AppTheme.successColor),
                            visualDensity: VisualDensity.compact,
                          ),
                          onPressed: () {
                            Navigator.of(context).pushNamed(
                              '/admin/verification?hash=${Uri.encodeQueryComponent(c.contractHashSha256)}',
                              arguments: {'hash': c.contractHashSha256},
                            );
                          },
                          icon: const Icon(LucideIcons.shieldCheck, size: 14),
                          label: const Text('التحقق'),
                        ),
                      ],
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }
}

// --- Merged from cryptographic_seals_card.dart ---
// مكوّن واجهة مخصص لميزة التحقق التشفيري وبصمات SHA-256 (CryptographicSealsCard): جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// بطاقة «وثيقة التوثيق والبصمات الرقمية (SHA-256)» القابلة للطي
/// تعرض الرقم المرجعي للقضية (`RHL-DSP-...`)، رقم محضر الشرطة الرسمي، والبصمات الحقيقية
/// مع أزرار النسخ وزر «تحميل ملف المحضر الرسمي (PDF)» وزر «تحقق من السلامة الآن».
class CryptographicSealsCard extends StatefulWidget {
  final String titleAr;
  final String? bookingId;
  final String? caseRef;
  final String? officialPoliceReportNumber;
  final String? officialPoliceStationAr;
  final String? contractId;
  final String? contractHashSha256;
  final String? renterSignatureHash;
  final String? ownerSignatureHash;
  final String? evidenceSealHash;
  final String? policeReportNumber;
  final String? timestampIso;
  final bool initiallyExpanded;
  final bool isAdminRoute;

  const CryptographicSealsCard({
    super.key,
    this.titleAr = 'وثيقة التوثيق والبصمات الرقمية (SHA-256)',
    this.bookingId,
    this.caseRef,
    this.officialPoliceReportNumber,
    this.officialPoliceStationAr,
    this.contractId,
    this.contractHashSha256,
    this.renterSignatureHash,
    this.ownerSignatureHash,
    this.evidenceSealHash,
    this.policeReportNumber,
    this.timestampIso,
    this.initiallyExpanded = false,
    this.isAdminRoute = false,
  });

  @override
  State<CryptographicSealsCard> createState() => _CryptographicSealsCardState();
}

class _SealEntry {
  final String id;
  final String labelAr;
  final String value;
  final Color bgColor;
  final Color borderColor;
  final Color accentColor;

  const _SealEntry({
    required this.id,
    required this.labelAr,
    required this.value,
    required this.bgColor,
    required this.borderColor,
    required this.accentColor,
  });
}

class _CryptographicSealsCardState extends State<CryptographicSealsCard> {
  late bool _expanded;
  String? _copiedId;
  bool _downloadingPdf = false;

  @override
  void initState() {
    super.initState();
    _expanded = widget.initiallyExpanded;
  }

  String? get _effectiveCaseRef {
    if ((widget.caseRef ?? '').trim().isNotEmpty) return widget.caseRef!.trim();
    if ((widget.policeReportNumber ?? '').trim().isNotEmpty) {
      return widget.policeReportNumber!.trim();
    }
    return null;
  }

  List<_SealEntry> _buildEntries() {
    final entries = <_SealEntry>[];
    if (_effectiveCaseRef != null) {
      entries.add(
        _SealEntry(
          id: 'caseRef',
          labelAr: 'الرقم المرجعي الرسمي للقضية (Case Reference)',
          value: _effectiveCaseRef!,
          bgColor: const Color(0xFFFFF1F2),
          borderColor: const Color(0xFFFECDD3),
          accentColor: const Color(0xFFBE123C),
        ),
      );
    }
    if ((widget.officialPoliceReportNumber ?? '').trim().isNotEmpty) {
      final station = (widget.officialPoliceStationAr ?? '').trim();
      entries.add(
        _SealEntry(
          id: 'officialPolice',
          labelAr: station.isNotEmpty
              ? 'رقم محضر الشرطة الرسمي ($station)'
              : 'رقم محضر الشرطة الرسمي (Official Police Report)',
          value: widget.officialPoliceReportNumber!.trim(),
          bgColor: const Color(0xFFFAF5FF),
          borderColor: const Color(0xFFE9D5FF),
          accentColor: const Color(0xFF6B21A8),
        ),
      );
    }
    if ((widget.evidenceSealHash ?? '').trim().isNotEmpty) {
      entries.add(
        _SealEntry(
          id: 'evidence',
          labelAr: 'بصمة حزمة الأدلة والواقعة (evidenceBundleHash)',
          value: widget.evidenceSealHash!.trim(),
          bgColor: const Color(0xFFFFFBEB),
          borderColor: const Color(0xFFFDE68A),
          accentColor: const Color(0xFFB45309),
        ),
      );
    }
    if ((widget.contractHashSha256 ?? '').trim().isNotEmpty) {
      entries.add(
        _SealEntry(
          id: 'contract',
          labelAr: 'بصمة العقد الرقمي (contractHash)',
          value: widget.contractHashSha256!.trim(),
          bgColor: const Color(0xFFF0F9FF),
          borderColor: const Color(0xFFBAE6FD),
          accentColor: const Color(0xFF0369A1),
        ),
      );
    }
    if ((widget.renterSignatureHash ?? '').trim().isNotEmpty) {
      entries.add(
        _SealEntry(
          id: 'renter',
          labelAr: 'توقيع قبول المستأجر (renterAcceptanceHash)',
          value: widget.renterSignatureHash!.trim(),
          bgColor: const Color(0xFFECFDF5),
          borderColor: const Color(0xFFA7F3D0),
          accentColor: const Color(0xFF047857),
        ),
      );
    }
    if ((widget.ownerSignatureHash ?? '').trim().isNotEmpty) {
      entries.add(
        _SealEntry(
          id: 'owner',
          labelAr: 'توقيع قبول المالك (ownerAcceptanceHash)',
          value: widget.ownerSignatureHash!.trim(),
          bgColor: const Color(0xFFEEF2FF),
          borderColor: const Color(0xFFC7D2FE),
          accentColor: const Color(0xFF4338CA),
        ),
      );
    }
    return entries;
  }

  Future<void> _copyValue(String id, String value) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!mounted) return;
    setState(() => _copiedId = id);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(
          content: Text('تم نسخ البصمة التشفيرية بنجاح ✓'),
          backgroundColor: AppTheme.successColor,
          duration: Duration(seconds: 2),
        ),
      );
    Future<void>.delayed(const Duration(seconds: 2), () {
      if (mounted && _copiedId == id) {
        setState(() => _copiedId = null);
      }
    });
  }

  bool get _hasDisputeArtifact =>
      _effectiveCaseRef != null ||
      (widget.evidenceSealHash?.trim().isNotEmpty == true);

  Future<void> _downloadOfficialDossierPdf() async {
    final bkId = (widget.bookingId ?? '').trim();
    if (bkId.isEmpty || _downloadingPdf) return;
    setState(() => _downloadingPdf = true);
    try {
      final repo = context.read<BookingRepository>();
      final bytes = _hasDisputeArtifact
          ? await repo.downloadPoliceReportPdf(bkId)
          : await repo.downloadContractPdf(bkId);
      final fileName = _hasDisputeArtifact
          ? '${_effectiveCaseRef ?? 'RHL-DSP-${bkId.substring(0, bkId.length >= 8 ? 8 : bkId.length).toUpperCase()}'}.pdf'
          : 'rahal-contract-${bkId.substring(0, bkId.length >= 8 ? 8 : bkId.length)}.pdf';
      await saveDownloadedFile(
        bytes: bytes,
        filename: fileName,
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
      if (mounted) setState(() => _downloadingPdf = false);
    }
  }

  void _openVerifyScreen(String hash) {
    final basePath = widget.isAdminRoute ? '/admin/verification' : '/verify';
    final refPart = _effectiveCaseRef != null
        ? 'ref=${Uri.encodeQueryComponent(_effectiveCaseRef!)}&'
        : '';
    Navigator.of(context).pushNamed(
      '$basePath?${refPart}hash=${Uri.encodeQueryComponent(hash)}',
      arguments: {'hash': hash, 'ref': _effectiveCaseRef},
    );
  }

  @override
  Widget build(BuildContext context) {
    final entries = _buildEntries();
    if (entries.isEmpty) {
      return const SizedBox.shrink();
    }

    final primaryHash = (widget.evidenceSealHash?.trim().isNotEmpty == true)
        ? widget.evidenceSealHash!.trim()
        : (widget.contractHashSha256?.trim().isNotEmpty == true)
            ? widget.contractHashSha256!.trim()
            : entries.first.value;

    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFFECFDF5), Colors.white, Color(0xFFF0F9FF)],
          begin: AlignmentDirectional.topStart,
          end: AlignmentDirectional.bottomEnd,
        ),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFA7F3D0), width: 1.2),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: () => setState(() => _expanded = !_expanded),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: AppTheme.successColor,
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: const Icon(
                          LucideIcons.fingerprint,
                          color: Colors.white,
                          size: 20,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              widget.titleAr,
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                                color: AppTheme.textPrimary,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${entries.length} بصمات حقيقية موثقة'
                              '${_effectiveCaseRef != null ? ' • $_effectiveCaseRef' : ''}',
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: AppTheme.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 6),
                      Icon(
                        _expanded
                            ? LucideIcons.chevronUp
                            : LucideIcons.chevronDown,
                        size: 18,
                        color: AppTheme.textSecondary,
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      if ((widget.bookingId ?? '').trim().isNotEmpty)
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.textPrimary,
                            foregroundColor: const Color(0xFFFCD34D),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 8,
                            ),
                            textStyle: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          onPressed: _downloadingPdf
                              ? null
                              : _downloadOfficialDossierPdf,
                          icon: _downloadingPdf
                              ? const SizedBox(
                                  width: 14,
                                  height: 14,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Color(0xFFFCD34D),
                                  ),
                                )
                              : const Icon(LucideIcons.download, size: 15),
                          label: Text(
                            _hasDisputeArtifact
                                ? 'تحميل ملف المحضر الرسمي (PDF)'
                                : 'تحميل العقد الموثق (PDF)',
                          ),
                        ),
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.successColor,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          textStyle: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        onPressed: () => _openVerifyScreen(primaryHash),
                        icon: const Icon(LucideIcons.shieldCheck, size: 15),
                        label: const Text('تحقق من السلامة الآن'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          if (_expanded) ...[
            const Divider(height: 1, color: Color(0xFFD1FAE5)),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: entries.map((item) {
                  final isCopied = _copiedId == item.id;
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: item.bgColor,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: item.borderColor),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Icon(
                              LucideIcons.hash,
                              size: 14,
                              color: item.accentColor,
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                item.labelAr,
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: item.accentColor,
                                ),
                              ),
                            ),
                            TextButton.icon(
                              style: TextButton.styleFrom(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              onPressed: () => _copyValue(item.id, item.value),
                              icon: Icon(
                                isCopied ? LucideIcons.check : LucideIcons.copy,
                                size: 13,
                                color: isCopied
                                    ? AppTheme.successColor
                                    : AppTheme.textPrimary,
                              ),
                              label: Text(
                                isCopied ? 'تم النسخ' : 'نسخ',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: isCopied
                                      ? AppTheme.successColor
                                      : AppTheme.textPrimary,
                                ),
                              ),
                            ),
                            const SizedBox(width: 4),
                            TextButton(
                              style: TextButton.styleFrom(
                                backgroundColor: AppTheme.textPrimary,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              onPressed: () => _openVerifyScreen(item.value),
                              child: const Text(
                                'فحص',
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.9),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: SelectableText(
                            item.value,
                            textDirection: TextDirection.ltr,
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: AppTheme.textPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

// --- Merged from police_report_linking_card.dart ---
// مكوّن واجهة مخصص لميزة التحقق التشفيري وبصمات SHA-256 (PoliceReportLinkingCard): جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.


/// بطاقة ربط رقم محضر الشرطة الرسمي وقسم الشرطة والتاريخ ورد الطرف المقابل بسجل النزاع.
/// Mirrors `PoliceReportLinkingCard.tsx` (`PATCH /api/v1/disputes/:id/police-report`).
class PoliceReportLinkingCard extends StatefulWidget {
  final String disputeOrBookingId;
  final String? caseRef;
  final String? initialOfficialNumber;
  final String? initialPoliceStationAr;
  final String? initialReportDateIso;
  final String? initialRespondentDefenseAr;
  final bool allowDefenseField;
  final void Function(Map<String, dynamic> updated)? onUpdated;

  const PoliceReportLinkingCard({
    super.key,
    required this.disputeOrBookingId,
    this.caseRef,
    this.initialOfficialNumber,
    this.initialPoliceStationAr,
    this.initialReportDateIso,
    this.initialRespondentDefenseAr,
    this.allowDefenseField = true,
    this.onUpdated,
  });

  @override
  State<PoliceReportLinkingCard> createState() =>
      _PoliceReportLinkingCardState();
}

class _PoliceReportLinkingCardState extends State<PoliceReportLinkingCard> {
  late final TextEditingController _numberCtrl;
  late final TextEditingController _stationCtrl;
  late final TextEditingController _dateCtrl;
  late final TextEditingController _defenseCtrl;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _numberCtrl = TextEditingController(text: widget.initialOfficialNumber ?? '');
    _stationCtrl =
        TextEditingController(text: widget.initialPoliceStationAr ?? '');
    final rawDate = (widget.initialReportDateIso ?? '').trim();
    _dateCtrl = TextEditingController(
      text: rawDate.length >= 10 ? rawDate.substring(0, 10) : rawDate,
    );
    _defenseCtrl =
        TextEditingController(text: widget.initialRespondentDefenseAr ?? '');
  }

  @override
  void dispose() {
    _numberCtrl.dispose();
    _stationCtrl.dispose();
    _dateCtrl.dispose();
    _defenseCtrl.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final numVal = _numberCtrl.text.trim();
    final defenseVal = _defenseCtrl.text.trim();
    if (numVal.isEmpty && defenseVal.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('أدخل رقم محضر الشرطة الرسمي أو نص الرد قبل الحفظ.'),
          backgroundColor: AppTheme.errorColor,
        ),
      );
      return;
    }

    setState(() => _saving = true);
    try {
      final updated =
          await context.read<BookingRepository>().updateDisputePoliceReport(
                disputeOrBookingId: widget.disputeOrBookingId,
                officialPoliceReportNumber: numVal.isEmpty ? null : numVal,
                officialPoliceStationAr: _stationCtrl.text.trim().isEmpty
                    ? null
                    : _stationCtrl.text.trim(),
                officialPoliceReportDate: _dateCtrl.text.trim().isEmpty
                    ? null
                    : _dateCtrl.text.trim(),
                respondentDefenseAr:
                    widget.allowDefenseField && defenseVal.isNotEmpty
                        ? defenseVal
                        : null,
              );
      if (!mounted) return;
      widget.onUpdated?.call(updated);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'تم ربط محضر الشرطة الرسمي وتحديث ملف الـ PDF والبصمة التشفيرية ✓',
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
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      borderColor: const Color(0xFFC7D2FE),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: const Color(0xFF4F46E5),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(
                  LucideIcons.fileBadge,
                  color: Colors.white,
                  size: 19,
                ),
              ),
              const SizedBox(width: 10),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'ربط رقم محضر الشرطة الرسمي والرد القانوني',
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    SizedBox(height: 2),
                    Text(
                      'يُحدّث قاعدة البيانات وملف المحضر الرسمي PDF والبصمة التشفيرية فوراً.',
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
          const SizedBox(height: 12),
          TextField(
            controller: _numberCtrl,
            decoration: const InputDecoration(
              labelText: 'رقم محضر الشرطة (مثال: 4521/2026 إداري)',
              prefixIcon: Icon(LucideIcons.hash, size: 17),
              isDense: true,
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _stationCtrl,
            decoration: const InputDecoration(
              labelText: 'قسم / مركز الشرطة',
              hintText: 'مثال: قسم شرطة مصر القديمة',
              prefixIcon: Icon(LucideIcons.building2, size: 17),
              isDense: true,
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _dateCtrl,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(
              labelText: 'تاريخ المحضر (YYYY-MM-DD)',
              hintText: '2026-11-27',
              prefixIcon: Icon(LucideIcons.calendar, size: 17),
              isDense: true,
            ),
          ),
          if (widget.allowDefenseField) ...[
            const SizedBox(height: 10),
            TextField(
              controller: _defenseCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'رد ودفاع المشكو في حقه (اختياري)',
                isDense: true,
              ),
            ),
          ],
          const SizedBox(height: 12),
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF4F46E5),
              foregroundColor: Colors.white,
            ),
            onPressed: _saving ? null : _save,
            icon: _saving
                ? const SizedBox(
                    width: 15,
                    height: 15,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Icon(LucideIcons.save, size: 16),
            label: const Text('حفظ وتحديث ملف المحضر الرسمي PDF'),
          ),
        ],
      ),
    );
  }
}
