import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../../core/widgets/safe_zone_map_widget.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_1_auth_kyc_notifications/presentation/public_user_profile_screen.dart';
import '../../member_3_bookings_engine/presentation/booking_request_screen.dart';
import '../../member_4_host_contracts_handover/presentation/add_property_screen.dart';
import '../data/properties_discovery_data.dart';
import '../logic/properties_discovery_cubit.dart';
import 'property_details_screen.dart';
import 'property_widgets.dart';

// --- Merged from landmark_discovery_search_screen.dart ---
// شاشة في ميزة الشقق والوحدات السكنية (LandmarkDiscoverySearchScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



enum _DiscoveryViewMode { split, grid, map }

/// صفحة البحث والاكتشاف الجغرافي بالمعالم المصرية المطابقة لـ `frontend/src/app/search/page.tsx`.
/// Dedicated Landmark Discovery & 500m Safe-Zone Radar Search screen with Split/Grid/Map modes and date filtering.
class LandmarkDiscoverySearchScreen extends StatefulWidget {
  final String? initialGovernorate;
  final String? initialLandmarkId;
  final String? initialSearchQuery;
  final bool initialCsrOnly;
  final bool showAppBar;

  const LandmarkDiscoverySearchScreen({
    super.key,
    this.initialGovernorate,
    this.initialLandmarkId,
    this.initialSearchQuery,
    this.initialCsrOnly = false,
    this.showAppBar = true,
  });

  @override
  State<LandmarkDiscoverySearchScreen> createState() =>
      _LandmarkDiscoverySearchScreenState();
}

class _LandmarkDiscoverySearchScreenState
    extends State<LandmarkDiscoverySearchScreen> {
  final _searchController = TextEditingController();
  Timer? _searchDebounce;

  late String _selectedGovernorate;
  late String _selectedLandmarkId;
  String _selectedUnitType = 'ALL';
  String _selectedRentalMode = 'ALL';
  String _selectedAllowedGender = 'ALL';
  String _sortBy = 'relevance';
  bool _elevatorOnly = false;
  late bool _csrOnly;
  double _maxPriceEgp = 5000;
  bool _filterByDates = false;
  late DateTime _checkInDate;
  late DateTime _checkOutDate;
  bool _showFilters = false;
  _DiscoveryViewMode _viewMode = _DiscoveryViewMode.split;

  bool _isLoading = true;
  bool _isLocatingGps = false;
  double? _userGpsLat;
  double? _userGpsLng;
  String? _errorMessage;
  List<PropertyModel> _properties = const [];
  String _selectedPropertyId = '';
  int _requestToken = 0;

  Future<void> _detectUserLocation() async {
    setState(() => _isLocatingGps = true);
    try {
      final loc = await LocationService.getCurrentLocation();
      if (!mounted) return;
      setState(() {
        _userGpsLat = loc.latitude;
        _userGpsLng = loc.longitude;
        _selectedGovernorate = 'ALL';
        _selectedLandmarkId = 'ALL';
        _sortBy = 'nearest';
        _isLocatingGps = false;
      });
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              'تم تحديد موقعك الفعلي (GPS ±${loc.accuracyMeters.toStringAsFixed(0)}م) — جاري عرض جميع الشقق مرتّبة من الأقرب إليك',
            ),
            backgroundColor: AppTheme.successColor,
          ),
        );
      await _executeSearch();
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
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    _checkInDate = today.add(const Duration(days: 1));
    _checkOutDate = today.add(const Duration(days: 4));

    _selectedGovernorate =
        (widget.initialGovernorate?.trim().isNotEmpty ?? false)
            ? widget.initialGovernorate!.trim()
            : 'ALL';
    _selectedLandmarkId =
        (widget.initialLandmarkId?.trim().isNotEmpty ?? false)
            ? widget.initialLandmarkId!.trim()
            : 'ALL';
    _searchController.text = widget.initialSearchQuery?.trim() ?? '';
    _csrOnly = widget.initialCsrOnly;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final metaCubit = context.read<MetaCubit>();
      final opts = metaCubit.state.maybeOptions;
      if (opts != null && _selectedGovernorate != 'ALL') {
        for (final g in opts.governorates) {
          if (g.nameEn.toLowerCase() == _selectedGovernorate.toLowerCase()) {
            setState(() => _selectedGovernorate = g.nameAr);
            break;
          }
        }
      }
      if (metaCubit.state is MetaInitial || metaCubit.state is MetaError) {
        metaCubit.loadMetaOptions();
      }
      _executeSearch();
    });
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  int get _nightsCount => _checkOutDate.difference(_checkInDate).inDays;

  String _formatDateApi(DateTime date) {
    final m = date.month.toString().padLeft(2, '0');
    final d = date.day.toString().padLeft(2, '0');
    return '${date.year}-$m-$d';
  }

  String? _canonicalTargetAudience(String raw) {
    switch (raw.toLowerCase()) {
      case 'female_only':
      case 'females_only':
        return 'FEMALES_ONLY';
      case 'male_only':
      case 'males_only':
        return 'MALES_ONLY';
      case 'families_only':
      case 'family_only':
        return 'FAMILIES_ONLY';
      case 'all':
      case 'any':
        return null;
      default:
        return raw.toUpperCase();
    }
  }

  Future<void> _executeSearch() async {
    final token = ++_requestToken;
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final metaState = context.read<MetaCubit>().state;
    LandmarkOption? selectedLandmark;
    if (metaState is MetaSuccess && _selectedLandmarkId != 'ALL') {
      for (final lm in metaState.options.landmarks) {
        if (lm.id == _selectedLandmarkId) {
          selectedLandmark = lm;
          break;
        }
      }
    }

    try {
      final results = await context.read<PropertyRepository>().getProperties(
            searchQuery: _searchController.text.trim(),
            governorate:
                _selectedGovernorate == 'ALL' ? null : _selectedGovernorate,
            unitType: _selectedUnitType == 'ALL' ? null : _selectedUnitType,
            rentalMode: _selectedRentalMode == 'ALL' ? null : _selectedRentalMode,
            targetAudience: _canonicalTargetAudience(_selectedAllowedGender),
            allowedGender:
                _selectedAllowedGender == 'ALL' ? null : _selectedAllowedGender,
            maxPrice: _maxPriceEgp < 5000 ? _maxPriceEgp : null,
            hasElevator: _elevatorOnly ? true : null,
            isCsrSupported: _csrOnly ? true : null,
            sortBy: _sortBy,
            latitude: _userGpsLat ?? selectedLandmark?.latitude,
            longitude: _userGpsLng ?? selectedLandmark?.longitude,
            radiusMeters: null,
            checkInDate: _filterByDates ? _formatDateApi(_checkInDate) : null,
            checkOutDate: _filterByDates ? _formatDateApi(_checkOutDate) : null,
          );

      if (!mounted || token != _requestToken) return;
      setState(() {
        _properties = results;
        _isLoading = false;
        if (results.isEmpty) {
          _selectedPropertyId = '';
        } else if (!results.any((p) => p.id == _selectedPropertyId)) {
          _selectedPropertyId = results.first.id;
        }
      });
    } catch (e) {
      if (!mounted || token != _requestToken) return;
      setState(() {
        _isLoading = false;
        _properties = const [];
        _selectedPropertyId = '';
        _errorMessage = DioClient.extractErrorMessage(e);
      });
    }
  }

  void _resetAllFilters() {
    setState(() {
      _selectedGovernorate = 'ALL';
      _selectedLandmarkId = 'ALL';
      _selectedUnitType = 'ALL';
      _selectedRentalMode = 'ALL';
      _selectedAllowedGender = 'ALL';
      _sortBy = 'relevance';
      _elevatorOnly = false;
      _csrOnly = false;
      _maxPriceEgp = 5000;
      _filterByDates = false;
      _userGpsLat = null;
      _userGpsLng = null;
      _searchController.clear();
    });
    _executeSearch();
  }

  Future<void> _pickCheckInDate() async {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      initialDate: _checkInDate.isBefore(today) ? today : _checkInDate,
      firstDate: today,
      lastDate: today.add(const Duration(days: 365)),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _checkInDate = picked;
      if (!_checkOutDate.isAfter(_checkInDate)) {
        _checkOutDate = _checkInDate.add(const Duration(days: 1));
      }
      _filterByDates = true;
    });
    _executeSearch();
  }

  Future<void> _pickCheckOutDate() async {
    final minDate = _checkInDate.add(const Duration(days: 1));
    final picked = await showDatePicker(
      context: context,
      initialDate: _checkOutDate.isBefore(minDate) ? minDate : _checkOutDate,
      firstDate: minDate,
      lastDate: _checkInDate.add(const Duration(days: 365)),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _checkOutDate = picked;
      _filterByDates = true;
    });
    _executeSearch();
  }

  LandmarkOption? _resolveActiveLandmark(MetaOptionsModel? options) {
    if (options == null) return null;
    if (_selectedLandmarkId != 'ALL') {
      for (final lm in options.landmarks) {
        if (lm.id == _selectedLandmarkId) return lm;
      }
    }
    if (_selectedGovernorate != 'ALL') {
      for (final lm in options.landmarks) {
        if (lm.governorateAr == _selectedGovernorate) return lm;
      }
    }
    return options.landmarks.isNotEmpty ? options.landmarks.first : null;
  }

  PropertyModel? get _selectedProperty {
    if (_properties.isEmpty) return null;
    for (final p in _properties) {
      if (p.id == _selectedPropertyId) return p;
    }
    return _properties.first;
  }

  @override
  Widget build(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final currentUserId =
        authState is AuthAuthenticated ? authState.user.id : '';
    final metaState = context.watch<MetaCubit>().state;
    final options = metaState is MetaSuccess ? metaState.options : null;
    final activeLandmark = _resolveActiveLandmark(options);

    return Scaffold(
      appBar: widget.showAppBar
          ? AppBar(
              title: const Text('استكشاف الشقق والخريطة'),
              actions: [
                IconButton(
                  tooltip: 'تحديث النتائج',
                  icon: const Icon(LucideIcons.refreshCw, size: 19),
                  onPressed: _executeSearch,
                ),
              ],
            )
          : null,
      body: LayoutBuilder(
        builder: (context, constraints) {
          final canSplit = constraints.maxWidth >= 900;
          final effectiveMode = !canSplit && _viewMode == _DiscoveryViewMode.split
              ? _DiscoveryViewMode.grid
              : _viewMode;

          return RefreshIndicator(
            color: AppTheme.primaryColor,
            onRefresh: _executeSearch,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                RahalHeaderBanner(
                  badgeText: 'استكشاف الشقق على الخريطة والـ GPS',
                  badgeIcon: LucideIcons.mapPin,
                  title: 'استكشف السكن العلاجي والطلابي في جميع محافظات مصر',
                  subtitle:
                      'ابحث بالمحافظة أو المعلم أو عبر موقعك الحالي (GPS) وشاهد جميع الشقق المتاحة مباشرة على الخريطة.',
                  trailing: _buildViewModeToggle(canSplit, effectiveMode),
                ),
                const SizedBox(height: 16),
                _buildSearchHeaderCard(options),
                const SizedBox(height: 16),
                _buildResultsArea(
                  constraints.maxWidth,
                  effectiveMode,
                  currentUserId,
                  activeLandmark,
                ),
                const SizedBox(height: 24),
                const RahalGlobalFooter(),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildViewModeToggle(
    bool canSplit,
    _DiscoveryViewMode effectiveMode,
  ) {
    Widget buildChip({
      required _DiscoveryViewMode mode,
      required IconData icon,
      required String label,
    }) {
      final selected = effectiveMode == mode;
      return ChoiceChip(
        selected: selected,
        showCheckmark: false,
        selectedColor: AppTheme.primaryColor,
        backgroundColor: Colors.white,
        checkmarkColor: Colors.white,
        avatar: Icon(
          icon,
          size: 14,
          color: selected ? Colors.white : AppTheme.primaryColor,
        ),
        label: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: selected ? FontWeight.w800 : FontWeight.w700,
            color: selected ? Colors.white : AppTheme.textPrimary,
          ),
        ),
        onSelected: (_) => setState(() => _viewMode = mode),
      );
    }

    return Container(
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.white.withValues(alpha: 0.35)),
      ),
      child: Wrap(
        spacing: 6,
        runSpacing: 6,
        children: [
          if (canSplit)
            buildChip(
              mode: _DiscoveryViewMode.split,
              icon: LucideIcons.sparkles,
              label: 'عرض مزدوج (خريطة + بطاقات)',
            ),
          buildChip(
            mode: _DiscoveryViewMode.grid,
            icon: LucideIcons.layoutGrid,
            label: 'البطاقات فقط',
          ),
          buildChip(
            mode: _DiscoveryViewMode.map,
            icon: LucideIcons.mapPin,
            label: 'الخريطة فقط',
          ),
        ],
      ),
    );
  }

  Widget _buildSearchHeaderCard(MetaOptionsModel? options) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchController,
                  textInputAction: TextInputAction.search,
                  onChanged: (_) {
                    setState(() {});
                    _searchDebounce?.cancel();
                    _searchDebounce = Timer(
                      const Duration(milliseconds: 300),
                      () {
                        if (mounted) _executeSearch();
                      },
                    );
                  },
                  onSubmitted: (_) {
                    _searchDebounce?.cancel();
                    _executeSearch();
                  },
                  decoration: InputDecoration(
                    hintText: 'ابحث باسم الجامعة، المستشفى، أو الحي...',
                    prefixIcon: const Icon(LucideIcons.search, size: 18),
                    suffixIcon: _searchController.text.isNotEmpty
                        ? IconButton(
                            tooltip: 'مسح البحث',
                            icon: const Icon(LucideIcons.x, size: 16),
                            onPressed: () {
                              _searchDebounce?.cancel();
                              _searchController.clear();
                              setState(() {});
                              _executeSearch();
                            },
                          )
                        : null,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              RahalGradientButton(
                compact: true,
                label: 'بحث',
                icon: LucideIcons.search,
                onPressed: () {
                  _searchDebounce?.cancel();
                  _executeSearch();
                },
              ),
            ],
          ),
          if (options != null && _searchController.text.trim().isNotEmpty) ...[
            Builder(
              builder: (context) {
                final q = _searchController.text.trim();
                final matchingGovs = options.governorates
                    .where((g) => ArabicSearchHelper.matches(
                        [g.nameAr, g.nameEn, g.centersAr], q))
                    .take(4)
                    .toList();
                final matchingLandmarks = options.landmarks
                    .where((l) => ArabicSearchHelper.matches(
                        [l.nameAr, l.shortNameAr, l.governorateAr], q))
                    .take(4)
                    .toList();
                if (matchingGovs.isEmpty && matchingLandmarks.isEmpty) {
                  return const SizedBox.shrink();
                }
                return Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      ...matchingGovs.map(
                        (g) => ActionChip(
                          avatar: const Icon(LucideIcons.mapPin, size: 13),
                          label: Text(
                            'محافظة ${g.nameAr}',
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          onPressed: () {
                            _searchDebounce?.cancel();
                            setState(() {
                              _selectedGovernorate = g.nameAr;
                              _selectedLandmarkId = 'ALL';
                              _searchController.clear();
                            });
                            _executeSearch();
                          },
                        ),
                      ),
                      ...matchingLandmarks.map(
                        (lm) => ActionChip(
                          avatar: const Icon(LucideIcons.compass, size: 13),
                          label: Text(
                            lm.shortNameAr,
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          onPressed: () {
                            _searchDebounce?.cancel();
                            setState(() {
                              _selectedGovernorate = lm.governorateAr;
                              _selectedLandmarkId = lm.id;
                              _searchController.clear();
                            });
                            _executeSearch();
                          },
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ],
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: <(String, String)>[
                ('relevance', 'الأكثر صلة'),
                ('nearest', 'الأقرب للموقع'),
                ('price_asc', 'الأقل سعراً'),
                ('price_desc', 'الأعلى سعراً'),
                ('rating', 'الأعلى تقييماً'),
                ('newest', 'الأحدث'),
              ].map((s) {
                final selected = _sortBy == s.$1;
                return Padding(
                  padding: const EdgeInsets.only(left: 6),
                  child: ChoiceChip(
                    label: Text(
                      s.$2,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: selected ? Colors.white : AppTheme.textPrimary,
                      ),
                    ),
                    selected: selected,
                    selectedColor: AppTheme.primaryColor,
                    backgroundColor: AppTheme.iceBackground,
                    showCheckmark: false,
                    onSelected: (_) {
                      setState(() => _sortBy = s.$1);
                      _executeSearch();
                    },
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              OutlinedButton.icon(
                onPressed: () => setState(() => _showFilters = !_showFilters),
                icon: Icon(
                  _showFilters
                      ? LucideIcons.chevronUp
                      : LucideIcons.slidersHorizontal,
                  size: 16,
                ),
                label: Text(_showFilters ? 'إخفاء الفلاتر' : 'خيارات التصفية'),
              ),
              ActionChip(
                avatar: Icon(
                  LucideIcons.calendarDays,
                  size: 15,
                  color: _filterByDates
                      ? AppTheme.primaryDark
                      : AppTheme.textSecondary,
                ),
                backgroundColor:
                    _filterByDates ? AppTheme.iceBackground : null,
                label: Text(
                  _filterByDates
                      ? '${_formatDateApi(_checkInDate)} ➔ ${_formatDateApi(_checkOutDate)} ($_nightsCount ليالٍ)'
                      : 'تحديد تواريخ الإقامة',
                ),
                onPressed: _pickCheckInDate,
              ),
              if (_filterByDates)
                ActionChip(
                  avatar: const Icon(LucideIcons.x, size: 14),
                  label: const Text('إلغاء قيد التاريخ'),
                  onPressed: () {
                    setState(() => _filterByDates = false);
                    _executeSearch();
                  },
                ),
              ActionChip(
                avatar: _isLocatingGps
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(
                        LucideIcons.locateFixed,
                        size: 15,
                        color: _userGpsLat != null
                            ? AppTheme.successColor
                            : AppTheme.primaryColor,
                      ),
                backgroundColor:
                    _userGpsLat != null ? AppTheme.successTint : null,
                label: Text(
                  _userGpsLat != null
                      ? 'قريب من موقعي (GPS ✓)'
                      : 'بالقرب من موقعي (GPS)',
                ),
                onPressed: _isLocatingGps
                    ? null
                    : () {
                        if (_userGpsLat != null) {
                          setState(() {
                            _userGpsLat = null;
                            _userGpsLng = null;
                          });
                          _executeSearch();
                        } else {
                          _detectUserLocation();
                        }
                      },
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: AppTheme.iceBackground,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: AppTheme.borderSkyStrong),
                ),
                child: Text(
                  'النتائج: ${_properties.length}',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primaryDark,
                  ),
                ),
              ),
            ],
          ),
          if (_showFilters) ...[
            const Divider(height: 24),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                OutlinedButton.icon(
                  onPressed: _pickCheckInDate,
                  icon: const Icon(LucideIcons.calendarCheck, size: 15),
                  label: Text('الوصول: ${_formatDateApi(_checkInDate)}'),
                ),
                OutlinedButton.icon(
                  onPressed: _pickCheckOutDate,
                  icon: const Icon(LucideIcons.calendarX, size: 15),
                  label: Text('المغادرة: ${_formatDateApi(_checkOutDate)}'),
                ),
              ],
            ),
            if (options != null && options.governorates.isNotEmpty) ...[
              const SizedBox(height: 14),
              const Text(
                'المحافظة:',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('كل المحافظات'),
                    selected: _selectedGovernorate == 'ALL',
                    onSelected: (_) {
                      setState(() {
                        _selectedGovernorate = 'ALL';
                        _selectedLandmarkId = 'ALL';
                      });
                      _executeSearch();
                    },
                  ),
                  ...options.governorates.map(
                    (gov) => ChoiceChip(
                      label: Text('${gov.nameAr} (${gov.activeListingsCount})'),
                      selected: _selectedGovernorate == gov.nameAr,
                      onSelected: (_) {
                        setState(() {
                          _selectedGovernorate = gov.nameAr;
                          _selectedLandmarkId = 'ALL';
                        });
                        _executeSearch();
                      },
                    ),
                  ),
                ],
              ),
            ],
            if (options != null && options.landmarks.isNotEmpty) ...[
              const SizedBox(height: 14),
              const Text(
                'المعالم والجامعات والمستشفيات:',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('كل المعالم'),
                    selected: _selectedLandmarkId == 'ALL',
                    onSelected: (_) {
                      setState(() => _selectedLandmarkId = 'ALL');
                      _executeSearch();
                    },
                  ),
                  ...options.landmarks.map(
                    (lm) => ChoiceChip(
                      label: Text(lm.shortNameAr),
                      selected: _selectedLandmarkId == lm.id,
                      onSelected: (_) {
                        setState(() {
                          _selectedLandmarkId = lm.id;
                          if (lm.governorateAr.isNotEmpty) {
                            _selectedGovernorate = lm.governorateAr;
                          }
                        });
                        _executeSearch();
                      },
                    ),
                  ),
                ],
              ),
            ],
            if (options != null && options.unitTypes.isNotEmpty) ...[
              const SizedBox(height: 14),
              const Text(
                'نوع الوحدة:',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('الكل'),
                    selected: _selectedUnitType == 'ALL',
                    onSelected: (_) {
                      setState(() => _selectedUnitType = 'ALL');
                      _executeSearch();
                    },
                  ),
                  ...options.unitTypes.map(
                    (u) => ChoiceChip(
                      label: Text(u.labelAr),
                      selected: _selectedUnitType == u.value,
                      onSelected: (_) {
                        setState(() => _selectedUnitType = u.value);
                        _executeSearch();
                      },
                    ),
                  ),
                ],
              ),
            ],
            if (options != null && options.allowedGenders.isNotEmpty) ...[
              const SizedBox(height: 14),
              const Text(
                'الفئة المسموحة:',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('الكل'),
                    selected: _selectedAllowedGender == 'ALL',
                    onSelected: (_) {
                      setState(() => _selectedAllowedGender = 'ALL');
                      _executeSearch();
                    },
                  ),
                  ...options.allowedGenders.map(
                    (g) => ChoiceChip(
                      label: Text(g.labelAr),
                      selected: _selectedAllowedGender == g.value,
                      onSelected: (_) {
                        setState(() => _selectedAllowedGender = g.value);
                        _executeSearch();
                      },
                    ),
                  ),
                ],
              ),
            ],
            const SizedBox(height: 14),
            const Text(
              'نظام التأجير:',
              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: const [
                ('ALL', 'الكل'),
                ('WHOLE_APARTMENT', 'شقة كاملة'),
                ('MULTI_ROOM', 'غرف متعددة'),
                ('SINGLE_ROOM', 'غرفة منفصلة'),
              ]
                  .map(
                    (item) => ChoiceChip(
                      label: Text(item.$2),
                      selected: _selectedRentalMode == item.$1,
                      onSelected: (_) {
                        setState(() => _selectedRentalMode = item.$1);
                        _executeSearch();
                      },
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text(
                  'الحد الأقصى للسعر الليلي:',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                ),
                Text(
                  _maxPriceEgp >= 5000
                      ? 'الكل (٥,٠٠٠+ ج.م)'
                      : '${_maxPriceEgp.toStringAsFixed(0)} ج.م / ليلة',
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primaryDark,
                    fontSize: 12.5,
                  ),
                ),
              ],
            ),
            Slider(
              value: _maxPriceEgp,
              min: 100,
              max: 5000,
              divisions: 49,
              label: '${_maxPriceEgp.toStringAsFixed(0)} ج.م',
              onChanged: (v) => setState(() => _maxPriceEgp = v),
              onChangeEnd: (_) => _executeSearch(),
            ),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilterChip(
                  label: const Text('مصعد متوفر فقط'),
                  selected: _elevatorOnly,
                  onSelected: (v) {
                    setState(() => _elevatorOnly = v);
                    _executeSearch();
                  },
                ),
                FilterChip(
                  label: const Text('وحدات التكافل الخيري CSR'),
                  selected: _csrOnly,
                  onSelected: (v) {
                    setState(() => _csrOnly = v);
                    _executeSearch();
                  },
                ),
                TextButton.icon(
                  onPressed: _resetAllFilters,
                  icon: const Icon(LucideIcons.rotateCcw, size: 15),
                  label: const Text('إعادة ضبط الفلاتر'),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildResultsArea(
    double width,
    _DiscoveryViewMode effectiveMode,
    String currentUserId,
    LandmarkOption? activeLandmark,
  ) {
    if (_isLoading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 48),
        child: LoadingWidget(message: 'جاري البحث في النطاق الجغرافي...'),
      );
    }

    if (_errorMessage != null) {
      return RahalLuxuryCard(
        borderColor: AppTheme.warningBorder,
        backgroundColor: AppTheme.warningTint,
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            const Icon(
              LucideIcons.triangleAlert,
              color: AppTheme.warningColor,
              size: 34,
            ),
            const SizedBox(height: 10),
            Text(
              _errorMessage!,
              textAlign: TextAlign.center,
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 14),
            ElevatedButton.icon(
              onPressed: _executeSearch,
              icon: const Icon(LucideIcons.refreshCw, size: 16),
              label: const Text('إعادة المحاولة'),
            ),
          ],
        ),
      );
    }

    if (_properties.isEmpty) {
      return RahalLuxuryCard(
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            const Icon(
              LucideIcons.building2,
              size: 40,
              color: AppTheme.primaryColor,
            ),
            const SizedBox(height: 12),
            const Text(
              'لا توجد وحدات مطابقة للفلاتر الحالية',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            const Text(
              'يمكنك إعادة ضبط الفلاتر لعرض جميع المحافظات، أو إضافة وحدة سكنية جديدة.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12.5, color: AppTheme.textSecondary),
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              alignment: WrapAlignment.center,
              children: [
                ElevatedButton(
                  onPressed: _resetAllFilters,
                  child: const Text('إعادة ضبط جميع الفلاتر'),
                ),
                OutlinedButton.icon(
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const AddPropertyScreen(),
                      ),
                    );
                  },
                  icon: const Icon(LucideIcons.circlePlus, size: 16),
                  label: const Text('+ إضافة شقة جديدة'),
                ),
              ],
            ),
          ],
        ),
      );
    }

    final mapWidget = _buildRadarMapSection(activeLandmark);
    final cardsColumn = _buildCardsGrid(
      width: effectiveMode == _DiscoveryViewMode.split ? width * 0.56 : width,
      currentUserId: currentUserId,
    );

    if (effectiveMode == _DiscoveryViewMode.map) {
      return mapWidget;
    }

    if (effectiveMode == _DiscoveryViewMode.split) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(flex: 7, child: cardsColumn),
          const SizedBox(width: 16),
          Expanded(flex: 5, child: mapWidget),
        ],
      );
    }

    return cardsColumn;
  }

  Widget _buildCardsGrid({
    required double width,
    required String currentUserId,
  }) {
    final columns = width >= 980 ? 2 : 1;
    if (columns == 1) {
      return Column(
        children: _properties
            .map(
              (property) => Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: _buildSelectablePropertyCard(property, currentUserId),
              ),
            )
            .toList(),
      );
    }

    final rows = <Widget>[];
    for (var i = 0; i < _properties.length; i += 2) {
      final first = _properties[i];
      final second = i + 1 < _properties.length ? _properties[i + 1] : null;
      rows.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: _buildSelectablePropertyCard(first, currentUserId)),
              const SizedBox(width: 14),
              Expanded(
                child: second != null
                    ? _buildSelectablePropertyCard(second, currentUserId)
                    : const SizedBox.shrink(),
              ),
            ],
          ),
        ),
      );
    }
    return Column(children: rows);
  }

  Widget _buildSelectablePropertyCard(
    PropertyModel property,
    String currentUserId,
  ) {
    final isSelected = property.id == _selectedPropertyId;
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(25),
        border: isSelected
            ? Border.all(color: AppTheme.primaryColor, width: 2)
            : null,
      ),
      child: PropertyCard(
        property: property,
        isOwnedByViewer:
            currentUserId.isNotEmpty && property.hostId == currentUserId,
        onTap: () {
          setState(() => _selectedPropertyId = property.id);
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => PropertyDetailsScreen(property: property),
            ),
          );
        },
        onInstantBook: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => BookingRequestScreen(
                property: property,
                initialCheckInDate: _filterByDates ? _checkInDate : null,
                initialCheckOutDate: _filterByDates ? _checkOutDate : null,
              ),
            ),
          );
        },
        onHostTap: property.hostId.isNotEmpty
            ? () {
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        PublicUserProfileScreen(userId: property.hostId),
                  ),
                );
              }
            : null,
      ),
    );
  }

  Widget _buildRadarMapSection(LandmarkOption? activeLandmark) {
    final focused = _selectedProperty;
    final centerLat = _userGpsLat ??
        activeLandmark?.latitude ??
        focused?.approxLatitude ??
        30.0444;
    final centerLng = _userGpsLng ??
        activeLandmark?.longitude ??
        focused?.approxLongitude ??
        31.2357;
    final zoneTitle = _userGpsLat != null
        ? 'جميع الشقق على الخريطة (مرتّبة من الأقرب لموقعك GPS)'
        : (activeLandmark?.nameAr ??
            focused?.safeZoneName ??
            'جميع الشقق المتاحة على الخريطة (${_properties.length})');

    final pins = _properties
        .map(
          (p) => SafeZoneMapPin(
            id: p.id,
            label: p.title,
            subtitle: '${p.governorateAr} • ${p.safeZoneName}',
            latitude: p.approxLatitude,
            longitude: p.approxLongitude,
            priceEgp: p.nightlyPrice,
          ),
        )
        .toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SafeZoneMapWidget(
          centerLat: centerLat,
          centerLng: centerLng,
          userGpsLat: _userGpsLat,
          userGpsLng: _userGpsLng,
          showPrivacyCircle: false,
          zoneTitle: zoneTitle,
          pins: pins,
          height: 360,
          onPinTap: (pin) => setState(() => _selectedPropertyId = pin.id),
        ),
        if (focused != null) ...[
          const SizedBox(height: 12),
          RahalLuxuryCard(
            backgroundColor: AppTheme.iceBackground,
            borderColor: AppTheme.borderSkyStrong,
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  focused.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${focused.governorateAr} • ${focused.safeZoneName} • ${focused.nightlyPrice.toStringAsFixed(0)} ج.م/ليلة',
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 10),
                ElevatedButton.icon(
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) =>
                            PropertyDetailsScreen(property: focused),
                      ),
                    );
                  },
                  icon: const Icon(LucideIcons.externalLink, size: 16),
                  label: const Text('عرض التفاصيل والحجز'),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}
