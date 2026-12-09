// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use

// ============================================================================
// الملف: file_saver_web.dart
// الوظيفة (Purpose): ملف أساسي في منظومة رحال (file_saver_web.dart): يساهم في البنية التحتية أو التكامل الوظيفي للمنصة.
// الطبقة المعمارية (Layer): Flutter Mobile — Core Infrastructure (Networking, Routing, Guards & Shared UI)
// مسار الربط (Flow): يُستدعى داخل شجرة التطبيق (RahalApp / AppRouter) ويتكامل مع DioClient وـ Cubits لتحديث الواجهة.
// ملاحظات الأداء والأمان (Perf/Security): يلتزم بـ Null-Safety والاتجاه العربي RTL وتفادي إعادة البناء غير الضرورية.
// ============================================================================
import 'dart:html' as html;
import 'dart:typed_data';

import 'package:share_plus/share_plus.dart';

/// تنزيل ملف ثنائي (مثل PDF) مباشرة عبر متصفح الويب باستخدام Blob.
Future<String> saveDownloadedFile({
  required Uint8List bytes,
  required String filename,
  String mimeType = 'application/pdf',
  bool openAfterSave = true,
}) async {
  final blob = html.Blob([bytes], mimeType);
  final url = html.Url.createObjectUrlFromBlob(blob);
  final anchor = html.AnchorElement(href: url)
    ..setAttribute('download', filename)
    ..style.display = 'none';
  html.document.body?.children.add(anchor);
  anchor.click();
  anchor.remove();
  if (openAfterSave) {
    html.window.open(url, '_blank');
  }
  Future<void>.delayed(
    const Duration(seconds: 3),
    () => html.Url.revokeObjectUrl(url),
  );
  return filename;
}

/// تنزيل ومشاركة ملف ثنائي على الويب عبر Web Share API أو التنزيل المباشر.
Future<String> shareDownloadedFile({
  required Uint8List bytes,
  required String filename,
  String? text,
  String mimeType = 'application/pdf',
}) async {
  await saveDownloadedFile(
    bytes: bytes,
    filename: filename,
    mimeType: mimeType,
    openAfterSave: false,
  );
  try {
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile.fromData(bytes, mimeType: mimeType, name: filename)],
        text: (text != null && text.trim().isNotEmpty) ? text.trim() : filename,
      ),
    );
  } catch (_) {}
  return filename;
}
