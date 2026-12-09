// مكوّن واجهة مشترك قابل لإعادة الاستخدام (RahalQrCodeWidget): متصمم بنفس هوية رحال العربية (RTL).
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../theme/app_theme.dart';
import 'rahal_ui_components.dart';

/// أداة عرض رمز QR التشفيري الحي المطابق لـ `frontend/src/components/widgets/DynamicQrTokenWidget.tsx`.
/// Real ISO/IEC 18004 QR Code via `qr_flutter`, live 60s countdown & scan-line animation.
class RahalQrCodeWidget extends StatefulWidget {
  /// تعطيل التايمر والحركة أثناء اختبارات الودجت حتى لا يعلق `pumpAndSettle`.
  static bool disableAnimationsForTest = false;

  final String tokenPayload;
  final String otpCode;
  final String title;
  final String subtitle;
  final String? bookingId;
  final String? phase;
  final Color accentColor;
  final double size;

  const RahalQrCodeWidget({
    super.key,
    required this.tokenPayload,
    required this.otpCode,
    required this.title,
    required this.subtitle,
    this.bookingId,
    this.phase,
    this.accentColor = AppTheme.primaryColor,
    this.size = 176,
  });

  @override
  State<RahalQrCodeWidget> createState() => _RahalQrCodeWidgetState();
}

class _RahalQrCodeWidgetState extends State<RahalQrCodeWidget>
    with SingleTickerProviderStateMixin {
  int _secondsLeft = 60;
  int _rotationCount = 1;
  Timer? _countdownTimer;
  AnimationController? _scanController;

  @override
  void initState() {
    super.initState();
    if (!RahalQrCodeWidget.disableAnimationsForTest) {
      _scanController = AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 2400),
      )..repeat(reverse: true);
      _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (!mounted) return;
        setState(() {
          if (_secondsLeft > 1) {
            _secondsLeft--;
          } else {
            _secondsLeft = 60;
            _rotationCount++;
          }
        });
      });
    }
  }

  @override
  void dispose() {
    _countdownTimer?.cancel();
    _scanController?.dispose();
    super.dispose();
  }

  void _rotateNow() {
    setState(() {
      _secondsLeft = 60;
      _rotationCount++;
    });
  }

  String _formatOtp(String raw) {
    final clean = raw.replaceAll(RegExp(r'\s+'), '');
    if (clean.length == 6) {
      return '${clean.substring(0, 3)} ${clean.substring(3)}';
    }
    return raw;
  }

  @override
  Widget build(BuildContext context) {
    final qrData = jsonEncode({
      'schema': 'RAHAL_HANDSHAKE_V1',
      if (widget.bookingId != null && widget.bookingId!.trim().isNotEmpty)
        'bookingId': widget.bookingId!.trim(),
      if (widget.phase != null && widget.phase!.trim().isNotEmpty)
        'phase': widget.phase!.trim().toUpperCase(),
      'token': widget.tokenPayload,
      'otp': widget.otpCode.trim(),
      'rot': _rotationCount,
    });

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(18),
      borderColor: widget.accentColor.withValues(alpha: 0.35),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  gradient: AppTheme.primaryButtonGradient,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(
                  LucideIcons.qrCode,
                  color: Colors.white,
                  size: 20,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.title,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                        color: widget.accentColor,
                      ),
                    ),
                    Text(
                      widget.subtitle,
                      style: const TextStyle(
                        fontSize: 11,
                        color: AppTheme.textSecondary,
                        height: 1.45,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              OutlinedButton.icon(
                onPressed: _rotateNow,
                style: OutlinedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                ),
                icon: const Icon(LucideIcons.refreshCw, size: 13),
                label: const Text(
                  'توليد فوري',
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const Divider(height: 22),
          Center(
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [AppTheme.iceBackground, Colors.white],
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                ),
                borderRadius: BorderRadius.circular(24),
                border: Border.all(
                  color: widget.accentColor.withValues(alpha: 0.3),
                  width: 2,
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Stack(
                    alignment: Alignment.center,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: AppTheme.borderColor),
                        ),
                        child: QrImageView(
                          data: qrData,
                          version: QrVersions.auto,
                          size: widget.size,
                          backgroundColor: Colors.white,
                          eyeStyle: const QrEyeStyle(
                            eyeShape: QrEyeShape.square,
                            color: AppTheme.textPrimary,
                          ),
                          dataModuleStyle: const QrDataModuleStyle(
                            dataModuleShape: QrDataModuleShape.square,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                      ),
                      if (_scanController != null)
                        Positioned.fill(
                          child: IgnorePointer(
                            child: AnimatedBuilder(
                              animation: _scanController!,
                              builder: (_, _) => Align(
                                alignment: Alignment(
                                  0,
                                  -1.0 + (_scanController!.value * 2.0),
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                  ),
                                  child: Container(
                                    height: 2,
                                    decoration: BoxDecoration(
                                      gradient: LinearGradient(
                                        colors: [
                                          Colors.transparent,
                                          widget.accentColor,
                                          Colors.transparent,
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.textPrimary,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Wrap(
                      spacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        const Icon(
                          LucideIcons.clock,
                          size: 13,
                          color: AppTheme.skyAccent,
                        ),
                        Text(
                          'صلاحية التوكن: $_secondsLeft ثانية',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        Text(
                          '• دورة #$_rotationCount',
                          style: const TextStyle(
                            color: AppTheme.skyAccent,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: widget.size + 20,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: _secondsLeft / 60,
                        minHeight: 6,
                        backgroundColor: AppTheme.primaryLight,
                        valueColor: AlwaysStoppedAnimation<Color>(
                          widget.accentColor,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: AppTheme.iceBackground,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.borderSkyStrong),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          LucideIcons.keyRound,
                          size: 16,
                          color: AppTheme.primaryColor,
                        ),
                        SizedBox(width: 6),
                        Flexible(
                          child: Text(
                            'كود التسليم البديل (OTP):',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    InkWell(
                      onTap: () {
                        Clipboard.setData(ClipboardData(text: widget.otpCode));
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text('تم نسخ كود التحقق بنجاح'),
                          ),
                        );
                      },
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.borderSkyStrong),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Directionality(
                              textDirection: TextDirection.ltr,
                              child: Text(
                                _formatOtp(widget.otpCode),
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 1.8,
                                  color: widget.accentColor,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            const Icon(
                              LucideIcons.copy,
                              size: 13,
                              color: AppTheme.primaryColor,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
                const Divider(height: 18),
                const Text(
                  'البصمة الرقمية المعتمدة للحجز (Cryptographic Token):',
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                    color: AppTheme.textSecondary,
                  ),
                ),
                const SizedBox(height: 4),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppTheme.borderColor),
                  ),
                  child: SelectableText(
                    widget.tokenPayload,
                    style: const TextStyle(
                      fontSize: 10.5,
                      color: AppTheme.primaryDark,
                      fontFamily: 'monospace',
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
