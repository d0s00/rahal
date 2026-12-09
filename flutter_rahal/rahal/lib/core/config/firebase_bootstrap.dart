// إعداد أساسي في نواة تطبيق Flutter (FirebaseBootstrap).
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

import '../../firebase_options.dart';

/// Safe, cross-platform Firebase initializer that never crashes the app
/// if `firebase_options.dart` or `google-services.json` have not been configured yet.
class FirebaseBootstrap {
  FirebaseBootstrap._();

  static bool _initialized = false;

  static bool get isReady => _initialized && Firebase.apps.isNotEmpty;

  static Future<void> initSafely() async {
    if (Firebase.apps.isNotEmpty) {
      _initialized = true;
      return;
    }

    try {
      final options = DefaultFirebaseOptions.currentPlatform;
      final hasConfiguredOptions =
          options.projectId.isNotEmpty &&
          options.projectId != 'UNCONFIGURED' &&
          options.apiKey.isNotEmpty &&
          options.appId.isNotEmpty;

      if (hasConfiguredOptions) {
        await Firebase.initializeApp(options: options);
        _initialized = true;
        return;
      }

      // Fallback on Android/iOS when google-services.json / GoogleService-Info.plist is present
      if (!kIsWeb &&
          (defaultTargetPlatform == TargetPlatform.android ||
              defaultTargetPlatform == TargetPlatform.iOS)) {
        await Firebase.initializeApp();
        _initialized = true;
      }
    } catch (e) {
      _initialized = false;
      debugPrint('[FirebaseBootstrap] Firebase not configured yet: $e');
    }
  }
}
