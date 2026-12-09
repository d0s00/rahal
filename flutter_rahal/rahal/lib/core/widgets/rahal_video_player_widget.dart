import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:video_player/video_player.dart';

import '../network/dio_client.dart';
import '../theme/app_theme.dart';
import '../utils/app_helpers.dart';
import '../utils/file_saver_helper.dart';

// مكوّن واجهة مشترك قابل لإعادة الاستخدام (RahalVideoPlayerWidget): متصمم بنفس هوية رحال العربية (RTL).



/// مشغل فيديو مدمج لعرض فيديو المعاينة الموثق للوحدة السكنية مع بديل الفتح الخارجي.
class RahalVideoPlayerWidget extends StatefulWidget {
  final String videoUrl;
  final double maxHeight;

  /// إيقاف تهيئة الفيديو عبر الشبكة داخل اختبارات الودجت الآلية فقط.
  static bool disableNetworkVideoForTest = false;

  const RahalVideoPlayerWidget({
    super.key,
    required this.videoUrl,
    this.maxHeight = 230,
  });

  @override
  State<RahalVideoPlayerWidget> createState() => _RahalVideoPlayerWidgetState();
}

class _RahalVideoPlayerWidgetState extends State<RahalVideoPlayerWidget> {
  VideoPlayerController? _controller;
  bool _initializing = true;
  bool _hasError = false;
  bool _muted = false;

  String get _resolvedUrl => resolveImageUrl(widget.videoUrl);

  @override
  void initState() {
    super.initState();
    _initController(fromInitState: true);
  }

  @override
  void didUpdateWidget(covariant RahalVideoPlayerWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.videoUrl != widget.videoUrl) {
      _disposeController();
      _initController();
    }
  }

  Future<void> _initController({bool fromInitState = false}) async {
    final url = _resolvedUrl;
    if (url.isEmpty || RahalVideoPlayerWidget.disableNetworkVideoForTest) {
      if (fromInitState) {
        _initializing = false;
        _hasError = url.isEmpty;
      } else if (mounted) {
        setState(() {
          _initializing = false;
          _hasError = url.isEmpty;
        });
      }
      return;
    }

    final uri = Uri.tryParse(url);
    if (uri == null) {
      if (fromInitState) {
        _initializing = false;
        _hasError = true;
      } else if (mounted) {
        setState(() {
          _initializing = false;
          _hasError = true;
        });
      }
      return;
    }

    if (fromInitState) {
      _initializing = true;
      _hasError = false;
    } else if (mounted) {
      setState(() {
        _initializing = true;
        _hasError = false;
      });
    }

    final headers = buildProtectedMediaHttpHeaders(url);
    final ctrl = VideoPlayerController.networkUrl(
      uri,
      httpHeaders: headers,
    );
    _controller = ctrl;
    try {
      await ctrl.initialize();
      if (!mounted || _controller != ctrl) {
        ctrl.dispose();
        return;
      }
      await ctrl.setLooping(true);
      if (!mounted || _controller != ctrl) return;
      setState(() {
        _initializing = false;
      });
    } catch (_) {
      if (!mounted || _controller != ctrl) return;
      setState(() {
        _initializing = false;
        _hasError = true;
      });
    }
  }

  void _disposeController() {
    final ctrl = _controller;
    _controller = null;
    if (ctrl != null) {
      ctrl.dispose();
    }
  }

  @override
  void dispose() {
    _disposeController();
    super.dispose();
  }

  Future<void> _openOrDownloadVideo(String url) async {
    if (isProtectedBackendMediaUrl(url)) {
      try {
        final response = await DioClient().dio.get<List<int>>(
              url,
              options: Options(
                responseType: ResponseType.bytes,
                headers: buildProtectedMediaHttpHeaders(url),
              ),
            );
        final bytes = response.data;
        if (bytes == null || bytes.isEmpty) {
          throw Exception('ملف الفيديو فارغ');
        }
        final seg = Uri.tryParse(url)?.pathSegments.lastOrNull ?? 'evidence.mp4';
        final filename = seg.isNotEmpty ? seg : 'evidence.mp4';
        final saved = await saveDownloadedFile(
          bytes: Uint8List.fromList(bytes),
          filename: filename,
        );
        if (!mounted) return;
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text('تم تنزيل الفيديو المحمي بنجاح: $saved'),
              backgroundColor: AppTheme.successColor,
            ),
          );
      } catch (e) {
        if (!mounted) return;
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(DioClient.extractErrorMessage(e)),
              backgroundColor: AppTheme.errorColor,
            ),
          );
      }
      return;
    }
    await ExternalLauncherHelper.openExternalUrl(url);
  }

  @override
  Widget build(BuildContext context) {
    final url = _resolvedUrl;
    final ctrl = _controller;

    if (RahalVideoPlayerWidget.disableNetworkVideoForTest) {
      return Container(
        height: 120,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: AppTheme.iceBackground,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppTheme.borderSkyStrong),
        ),
        child: const Text(
          'معاينة فيديو المعاينة الموثق',
          style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
        ),
      );
    }

    if (_initializing) {
      return Container(
        height: 170,
        decoration: BoxDecoration(
          color: Colors.black87,
          borderRadius: BorderRadius.circular(14),
        ),
        child: const Center(
          child: CircularProgressIndicator(color: Colors.white),
        ),
      );
    }

    if (_hasError || ctrl == null || !ctrl.value.isInitialized) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppTheme.iceBackground,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppTheme.borderSkyStrong),
        ),
        child: Wrap(
          spacing: 10,
          runSpacing: 8,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            const Text(
              'فيديو المعاينة المرفق متاح عبر الخادم',
              style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
            ),
            if (url.isNotEmpty)
              OutlinedButton.icon(
                onPressed: () => _openOrDownloadVideo(url),
                icon: const Icon(LucideIcons.externalLink, size: 15),
                label: const Text('فتح الفيديو'),
              ),
          ],
        ),
      );
    }

    final aspect = ctrl.value.aspectRatio > 0 ? ctrl.value.aspectRatio : 16 / 9;

    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: Container(
        color: Colors.black,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ConstrainedBox(
              constraints: BoxConstraints(maxHeight: widget.maxHeight),
              child: AspectRatio(
                aspectRatio: aspect,
                child: ValueListenableBuilder<VideoPlayerValue>(
                  valueListenable: ctrl,
                  builder: (context, value, _) {
                    return Stack(
                      alignment: Alignment.center,
                      children: [
                        VideoPlayer(ctrl),
                        GestureDetector(
                          onTap: () {
                            if (value.isPlaying) {
                              ctrl.pause();
                            } else {
                              ctrl.play();
                            }
                          },
                          child: Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.45),
                              shape: BoxShape.circle,
                            ),
                            child: Icon(
                              value.isPlaying
                                  ? LucideIcons.pause
                                  : LucideIcons.play,
                              color: Colors.white,
                              size: 26,
                            ),
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
            VideoProgressIndicator(
              ctrl,
              allowScrubbing: true,
              colors: const VideoProgressColors(
                playedColor: AppTheme.skyAccent,
                bufferedColor: Colors.white38,
                backgroundColor: Colors.white12,
              ),
            ),
            Container(
              color: Colors.black87,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              child: Row(
                children: [
                  ValueListenableBuilder<VideoPlayerValue>(
                    valueListenable: ctrl,
                    builder: (context, value, _) => IconButton(
                      visualDensity: VisualDensity.compact,
                      color: Colors.white,
                      tooltip: value.isPlaying ? 'إيقاف مؤقت' : 'تشغيل',
                      icon: Icon(
                        value.isPlaying ? LucideIcons.pause : LucideIcons.play,
                        size: 18,
                      ),
                      onPressed: () {
                        if (value.isPlaying) {
                          ctrl.pause();
                        } else {
                          ctrl.play();
                        }
                      },
                    ),
                  ),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    color: Colors.white,
                    tooltip: _muted ? 'إلغاء كتم الصوت' : 'كتم الصوت',
                    icon: Icon(
                      _muted ? LucideIcons.volumeX : LucideIcons.volume2,
                      size: 18,
                    ),
                    onPressed: () async {
                      final nextMuted = !_muted;
                      await ctrl.setVolume(nextMuted ? 0.0 : 1.0);
                      if (mounted) setState(() => _muted = nextMuted);
                    },
                  ),
                  const Spacer(),
                  if (url.isNotEmpty)
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      color: Colors.white,
                      tooltip: 'فتح خارجياً',
                      icon: const Icon(LucideIcons.externalLink, size: 17),
                      onPressed: () => _openOrDownloadVideo(url),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
