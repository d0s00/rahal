// أداة مساعدة مشتركة في التطبيق: دوال جاهزة بتستخدمها الشاشات المختلفة.
import 'dart:io';
import 'dart:typed_data';

import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

/// حفظ ملف ثنائي (مثل PDF) على أندرويد وسطح المكتب وفتحه مباشرة عند الطلب.
Future<String> saveDownloadedFile({
  required Uint8List bytes,
  required String filename,
  String mimeType = 'application/pdf',
  bool openAfterSave = true,
}) async {
  final target = await _persistBinaryFile(bytes: bytes, filename: filename);
  if (openAfterSave) {
    try {
      await OpenFilex.open(target.path, type: mimeType);
    } catch (_) {
      // تجاهل خطأ عدم توفر عارض PDF في بيئات الاختبار مع إرجاع مسار الحفظ الفعلي
    }
  }
  return target.path;
}

/// حفظ ومشاركة ملف ثنائي (مثل PDF) عبر نافذة المشاركة الأصلية للجهاز.
Future<String> shareDownloadedFile({
  required Uint8List bytes,
  required String filename,
  String? text,
  String mimeType = 'application/pdf',
}) async {
  final target = await _persistBinaryFile(bytes: bytes, filename: filename);
  try {
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile(target.path, mimeType: mimeType, name: target.uri.pathSegments.last)],
        text: (text != null && text.trim().isNotEmpty) ? text.trim() : filename,
      ),
    );
  } catch (_) {}
  return target.path;
}

Future<File> _persistBinaryFile({
  required Uint8List bytes,
  required String filename,
}) async {
  final safeName = filename
      .replaceAll('..', '_')
      .replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
  if (Platform.isAndroid) {
    final downloadsDir = Directory('/storage/emulated/0/Download');
    if (await downloadsDir.exists()) {
      try {
        final target = File('${downloadsDir.path}/$safeName');
        await target.writeAsBytes(bytes, flush: true);
        return target;
      } catch (_) {}
    }
  }

  Directory baseDir;
  try {
    baseDir = await getApplicationDocumentsDirectory();
  } catch (_) {
    try {
      baseDir = await getTemporaryDirectory();
    } catch (_) {
      baseDir = Directory.systemTemp;
    }
  }
  final target = File('${baseDir.path}${Platform.pathSeparator}$safeName');
  await target.writeAsBytes(bytes, flush: true);
  return target;
}
