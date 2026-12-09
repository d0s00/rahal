import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/app_theme.dart';
import '../utils/app_helpers.dart';
import 'rahal_ui_components.dart';

// خريطة النطاق الآمن (OpenStreetMap): بتخفي العنوان الحقيقي بدائرة 500 متر قبل التأكيد،
// وبتفتح الموقع الدقيق بعد تأكيد الحجز، وتدعم اختيار الإحداثيات للمالك.


/// عنصر علامة على خريطة النطاق الآمن 500م.
class SafeZoneMapPin {
  final String id;
  final String label;
  final String subtitle;
  final double latitude;
  final double longitude;
  final double? priceEgp;
  final bool isLandmark;

  const SafeZoneMapPin({
    required this.id,
    required this.label,
    required this.subtitle,
    required this.latitude,
    required this.longitude,
    this.priceEgp,
    this.isLandmark = false,
  });
}

/// خريطة النطاق الآمن التفاعلية عبر `flutter_map` (`SafeZoneMapWidget.tsx` / Leaflet parity):
/// - قبل تأكيد الحجز: دائرة خصوصية حقيقية بقطر 500 متر لحماية موقع المضيف الدقيق.
/// - بعد تأكيد الحجز: تكشف نقطة الموقع الدقيق باللون الأخضر الزمردي مع الإحداثيات الحقيقية.
class SafeZoneMapWidget extends StatefulWidget {
  /// تعطيل تحميل مربعات الخرائط من الإنترنت أثناء اختبارات الودجت.
  static bool disableNetworkTilesForTest = false;

  final double centerLat;
  final double centerLng;
  final String zoneTitle;
  final bool isExactLocationUnlocked;
  final String? unlockedAddress;
  final List<SafeZoneMapPin> pins;
  final ValueChanged<SafeZoneMapPin>? onPinTap;
  final void Function(double lat, double lng)? onLocationPicked;
  final String? tapHintAr;
  final double height;

  const SafeZoneMapWidget({
    super.key,
    required this.centerLat,
    required this.centerLng,
    required this.zoneTitle,
    this.isExactLocationUnlocked = false,
    this.unlockedAddress,
    this.pins = const [],
    this.onPinTap,
    this.onLocationPicked,
    this.tapHintAr,
    this.height = 260,
  });

  @override
  State<SafeZoneMapWidget> createState() => _SafeZoneMapWidgetState();
}

class _SafeZoneMapWidgetState extends State<SafeZoneMapWidget> {
  final MapController _mapController = MapController();
  double _zoom = 15.0;

  @override
  void dispose() {
    _mapController.dispose();
    super.dispose();
  }

  @override
  void didUpdateWidget(covariant SafeZoneMapWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.centerLat != widget.centerLat ||
        oldWidget.centerLng != widget.centerLng) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        try {
          _mapController.move(
            LatLng(widget.centerLat, widget.centerLng),
            _zoom,
          );
        } catch (e) {
          debugPrint('SafeZoneMapWidget didUpdateWidget move skipped: $e');
        }
      });
    }
  }

  void _changeZoom(double delta) {
    final next = (_zoom + delta).clamp(11.0, 18.0);
    setState(() => _zoom = next);
    try {
      _mapController.move(LatLng(widget.centerLat, widget.centerLng), next);
    } catch (e) {
      debugPrint('SafeZoneMapWidget _changeZoom skipped: $e');
    }
  }

  void _recenter() {
    setState(() => _zoom = 15.0);
    try {
      _mapController.move(LatLng(widget.centerLat, widget.centerLng), 15.0);
    } catch (e) {
      debugPrint('SafeZoneMapWidget _recenter skipped: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final unlocked = widget.isExactLocationUnlocked;
    final badgeColor = unlocked ? AppTheme.successColor : AppTheme.primaryColor;
    final center = LatLng(widget.centerLat, widget.centerLng);

    final markers = <Marker>[
      Marker(
        point: center,
        width: 40,
        height: 40,
        child: Container(
          decoration: BoxDecoration(
            color: badgeColor,
            shape: BoxShape.circle,
            border: Border.all(color: Colors.white, width: 2.5),
            boxShadow: [
              BoxShadow(
                color: badgeColor.withValues(alpha: 0.35),
                blurRadius: 10,
                offset: const Offset(0, 3),
              ),
            ],
          ),
          child: Icon(
            unlocked ? LucideIcons.mapPin : LucideIcons.navigation,
            color: Colors.white,
            size: 18,
          ),
        ),
      ),
      ...widget.pins.map(
        (pin) => Marker(
          point: LatLng(pin.latitude, pin.longitude),
          width: 112,
          height: 36,
          child: GestureDetector(
            onTap: widget.onPinTap != null ? () => widget.onPinTap!(pin) : null,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: pin.isLandmark
                    ? AppTheme.warningTint
                    : AppTheme.primaryColor,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: Colors.white, width: 1.5),
                boxShadow: AppTheme.luxuryShadow,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    pin.isLandmark ? LucideIcons.compass : LucideIcons.home,
                    size: 12,
                    color: pin.isLandmark ? AppTheme.warningColor : Colors.white,
                  ),
                  const SizedBox(width: 4),
                  Flexible(
                    child: Text(
                      pin.priceEgp != null
                          ? '${pin.priceEgp!.toStringAsFixed(0)} ج.م'
                          : pin.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        color: pin.isLandmark
                            ? AppTheme.textPrimary
                            : Colors.white,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ];

    return RahalLuxuryCard(
      padding: EdgeInsets.zero,
      borderColor: unlocked ? AppTheme.successBorder : AppTheme.borderSkyStrong,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Top Status Header
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: unlocked ? AppTheme.successTint : AppTheme.iceBackground,
              border: Border(
                bottom: BorderSide(
                  color: unlocked
                      ? AppTheme.successBorder
                      : AppTheme.borderColor,
                ),
              ),
            ),
            child: Row(
              children: [
                Icon(
                  unlocked ? LucideIcons.mapPin : LucideIcons.shieldCheck,
                  size: 18,
                  color: badgeColor,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        unlocked
                            ? 'تم فك التشفير — الموقع الدقيق مفتوح'
                            : 'خريطة النطاق الآمن ٥٠٠ متر (PostGIS)',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: badgeColor,
                        ),
                      ),
                      Text(
                        widget.zoneTitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppTheme.textSecondary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: 'تصغير',
                      onPressed: () => _changeZoom(-1),
                      icon: const Icon(LucideIcons.zoomOut, size: 17),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: 'تكبير',
                      onPressed: () => _changeZoom(1),
                      icon: const Icon(LucideIcons.zoomIn, size: 17),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: 'إعادة التمركز',
                      onPressed: _recenter,
                      icon: const Icon(LucideIcons.crosshair, size: 17),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: 'فتح في خرائط جوجل',
                      onPressed: () => ExternalLauncherHelper.openGoogleMaps(
                        widget.centerLat,
                        widget.centerLng,
                        label: widget.zoneTitle,
                      ),
                      icon: const Icon(LucideIcons.externalLink, size: 17),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // Live Interactive FlutterMap (OpenStreetMap + 500m Privacy Circle)
          SizedBox(
            height: widget.height,
            child: Stack(
              fit: StackFit.expand,
              children: [
                DecoratedBox(
                  decoration: const BoxDecoration(
                    color: AppTheme.iceBackground,
                  ),
                  child: FlutterMap(
                    mapController: _mapController,
                    options: MapOptions(
                      initialCenter: center,
                      initialZoom: _zoom,
                      minZoom: 10,
                      maxZoom: 18,
                      onTap: widget.onLocationPicked == null
                          ? null
                          : (_, point) => widget.onLocationPicked!(
                                point.latitude,
                                point.longitude,
                              ),
                    ),
                    children: [
                      if (!SafeZoneMapWidget.disableNetworkTilesForTest)
                        TileLayer(
                          urlTemplate:
                              'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                          userAgentPackageName: 'eg.rahal.app',
                        ),
                      CircleLayer(
                        circles: [
                          CircleMarker(
                            point: center,
                            radius: unlocked ? 120 : 500,
                            useRadiusInMeter: true,
                            color: badgeColor.withValues(alpha: 0.16),
                            borderStrokeWidth: 2,
                            borderColor: badgeColor.withValues(alpha: 0.78),
                          ),
                        ],
                      ),
                      MarkerLayer(markers: markers),
                    ],
                  ),
                ),
                if (widget.onLocationPicked != null)
                  Positioned(
                    top: 10,
                    right: 10,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.94),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: AppTheme.primaryColor),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            LucideIcons.mapPin,
                            size: 13,
                            color: AppTheme.primaryColor,
                          ),
                          const SizedBox(width: 5),
                          Text(
                            widget.tapHintAr ??
                                'اضغط على الخريطة لتحديد موقع الشقة بدقة',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.primaryDark,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                if (widget.pins.isNotEmpty)
                  Positioned(
                    bottom: 42,
                    right: 10,
                    left: 10,
                    child: SizedBox(
                      height: 36,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: widget.pins.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 6),
                        itemBuilder: (context, idx) {
                          final pin = widget.pins[idx];
                          return ActionChip(
                            backgroundColor:
                                Colors.white.withValues(alpha: 0.94),
                            side: BorderSide(
                              color: pin.isLandmark
                                  ? AppTheme.warningBorder
                                  : AppTheme.borderSkyStrong,
                            ),
                            avatar: Icon(
                              pin.isLandmark
                                  ? LucideIcons.compass
                                  : LucideIcons.building2,
                              size: 14,
                              color: pin.isLandmark
                                  ? AppTheme.warningColor
                                  : AppTheme.primaryColor,
                            ),
                            label: Text(
                              pin.priceEgp != null
                                  ? '${pin.priceEgp!.toStringAsFixed(0)} ج.م • ${pin.label}'
                                  : pin.label,
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: AppTheme.textPrimary,
                              ),
                            ),
                            onPressed: widget.onPinTap != null
                                ? () => widget.onPinTap!(pin)
                                : null,
                          );
                        },
                      ),
                    ),
                  ),
                Positioned(
                  bottom: 10,
                  left: 12,
                  right: 12,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.textPrimary.withValues(alpha: 0.88),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      unlocked && (widget.unlockedAddress ?? '').isNotEmpty
                          ? 'العنوان الدقيق: ${widget.unlockedAddress}'
                          : 'إحداثيات النطاق التقريبي: ${widget.centerLat.toStringAsFixed(4)}, ${widget.centerLng.toStringAsFixed(4)} • الخصوصية محمية قبل الدفع',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 10.5,
                        color: Colors.white,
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
    );
  }
}
