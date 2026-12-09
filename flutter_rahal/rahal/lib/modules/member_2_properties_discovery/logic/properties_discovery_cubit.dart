import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../core/network/dio_client.dart';
import '../data/properties_discovery_data.dart';

// --- Merged from property_cubit.dart ---
// --- Merged from property_state.dart ---
// حالات الواجهة (Sealed States) لميزة الشقق والوحدات السكنية (PropertyState, PropertyInitial, PropertyLoading, PropertySuccess): Initial و Loading و Success و Empty و Error.

/// حالات البحث واستكشاف العقارات وفق آلة الحالات الخماسية الإلزامية:
/// 1) Initial  2) Loading  3) Success  4) Empty  5) Error
/// Explicit 5-state Finite State Machine for PropertyCubit.
sealed class PropertyState {
  const PropertyState();
}

/// الحالة 1: الحالة الابتدائية قبل بدء أول طلب بحث.
class PropertyInitial extends PropertyState {
  const PropertyInitial();
}

/// الحالة 2: حالة التحميل أثناء جلب الوحدات من الخادم (تعرض LoadingWidget).
class PropertyLoading extends PropertyState {
  const PropertyLoading();
}

/// الحالة 3: حالة النجاح مع وجود وحدات سكنية مطابقة للعرض.
class PropertySuccess extends PropertyState {
  final List<PropertyModel> properties;
  final String searchQuery;
  final String? selectedGovernorate;
  final String? selectedUnitType;
  final String? selectedAllowedGender;

  const PropertySuccess({
    required this.properties,
    this.searchQuery = '',
    this.selectedGovernorate,
    this.selectedUnitType,
    this.selectedAllowedGender,
  });
}

/// الحالة 4: حالة الفراغ عندما يرجع الخادم مصفوفة فارغة [] (تعرض EmptyStateWidget).
class PropertyEmpty extends PropertyState {
  final String searchQuery;
  final String? selectedGovernorate;
  final String? selectedUnitType;
  final String? selectedAllowedGender;

  const PropertyEmpty({
    this.searchQuery = '',
    this.selectedGovernorate,
    this.selectedUnitType,
    this.selectedAllowedGender,
  });
}

/// الحالة 5: حالة الخطأ عند تعطل الشبكة أو الخادم (تعرض ErrorStateWidget + زر إعادة المحاولة).
class PropertyError extends PropertyState {
  final String message;

  const PropertyError(this.message);
}

// --- Merged from property_cubit.dart ---
// إدارة الحالة (Cubit) لميزة الشقق والوحدات السكنية (PropertyCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// وحدة إدارة حالة استكشاف وتصفية الوحدات السكنية (PropertyCubit).
/// Manages property search, governorate, landmark geo-ranking & allowedGender filtering using 5 states.
class PropertyCubit extends Cubit<PropertyState> {
  final PropertyRepository _propertyRepository;

  String _searchQuery = '';
  String? _selectedGovernorate;
  String? _selectedUnitType;
  String? _selectedAllowedGender;
  String? _selectedLandmarkId;
  double? _minPrice;
  double? _maxPrice;
  String? _sortBy;
  bool _hasElevatorOnly = false;
  bool _csrOnly = false;
  double? _latitude;
  double? _longitude;
  int _requestToken = 0;

  PropertyCubit(this._propertyRepository) : super(const PropertyInitial());

  @override
  void emit(PropertyState state) {
    if (!isClosed) super.emit(state);
  }

  String get searchQuery => _searchQuery;
  String? get selectedGovernorate => _selectedGovernorate;
  String? get selectedUnitType => _selectedUnitType;
  String? get selectedAllowedGender => _selectedAllowedGender;
  String? get selectedLandmarkId => _selectedLandmarkId;
  double? get minPrice => _minPrice;
  double? get maxPrice => _maxPrice;
  String? get sortBy => _sortBy;
  bool get hasElevatorOnly => _hasElevatorOnly;
  bool get csrOnly => _csrOnly;

  /// تحميل الوحدات السكنية من الخادم مع تطبيق الفلاتر الحالية وإصدار إحدى الحالات الخمس.
  /// Fetches filtered properties and emits Loading -> Success | Empty | Error.
  Future<void> loadProperties({
    String? searchQuery,
    String? governorate,
    bool clearGovernorate = false,
    String? unitType,
    bool clearUnitType = false,
    String? allowedGender,
    bool clearAllowedGender = false,
    double? minPrice,
    bool clearMinPrice = false,
    double? maxPrice,
    bool clearMaxPrice = false,
    String? sortBy,
    bool clearSortBy = false,
    bool? hasElevatorOnly,
    bool? csrOnly,
    bool clearLandmark = false,
  }) async {
    if (searchQuery != null) _searchQuery = searchQuery.trim();
    if (clearGovernorate) {
      _selectedGovernorate = null;
    } else if (governorate != null) {
      _selectedGovernorate =
          governorate.trim().isEmpty ? null : governorate.trim();
    }

    if (clearUnitType) {
      _selectedUnitType = null;
    } else if (unitType != null) {
      _selectedUnitType = unitType.trim().isEmpty ? null : unitType.trim();
    }

    if (clearAllowedGender) {
      _selectedAllowedGender = null;
    } else if (allowedGender != null) {
      _selectedAllowedGender =
          allowedGender.trim().isEmpty ? null : allowedGender.trim();
    }

    if (clearMinPrice) {
      _minPrice = null;
    } else if (minPrice != null) {
      _minPrice = minPrice;
    }

    if (clearMaxPrice) {
      _maxPrice = null;
    } else if (maxPrice != null) {
      _maxPrice = maxPrice;
    }

    if (clearSortBy) {
      _sortBy = null;
    } else if (sortBy != null) {
      _sortBy = sortBy.trim().isEmpty ? null : sortBy.trim();
    }

    if (hasElevatorOnly != null) _hasElevatorOnly = hasElevatorOnly;
    if (csrOnly != null) _csrOnly = csrOnly;

    if (clearLandmark) {
      _selectedLandmarkId = null;
      _latitude = null;
      _longitude = null;
    }

    final token = ++_requestToken;
    emit(const PropertyLoading());

    try {
      final items = await _propertyRepository.getProperties(
        searchQuery: _searchQuery,
        governorate: _selectedGovernorate,
        unitType: _selectedUnitType,
        allowedGender: _selectedAllowedGender,
        minPrice: _minPrice,
        maxPrice: _maxPrice,
        sortBy: _sortBy,
        hasElevator: _hasElevatorOnly ? true : null,
        isCsrSupported: _csrOnly ? true : null,
        latitude: _latitude,
        longitude: _longitude,
      );

      if (token != _requestToken) return;

      if (items.isEmpty) {
        emit(
          PropertyEmpty(
            searchQuery: _searchQuery,
            selectedGovernorate: _selectedGovernorate,
            selectedUnitType: _selectedUnitType,
            selectedAllowedGender: _selectedAllowedGender,
          ),
        );
      } else {
        emit(
          PropertySuccess(
            properties: items,
            searchQuery: _searchQuery,
            selectedGovernorate: _selectedGovernorate,
            selectedUnitType: _selectedUnitType,
            selectedAllowedGender: _selectedAllowedGender,
          ),
        );
      }
    } catch (e) {
      if (token != _requestToken) return;
      emit(PropertyError(DioClient.extractErrorMessage(e)));
    }
  }

  /// تطبيق فلتر المعالم الديناميكي القادم من الخادم باستخدام إحداثياته الجغرافية الحقيقية.
  /// Applies a backend LandmarkOption (lat/lng proximity ranking) and reloads units.
  Future<void> applyLandmarkFilter(LandmarkOption landmark) async {
    _selectedLandmarkId = landmark.id;
    _latitude = landmark.latitude;
    _longitude = landmark.longitude;
    _selectedGovernorate = null;
    await loadProperties();
  }

  /// إعادة ضبط جميع فلاتر البحث وجلب كافة الوحدات المتاحة من الخادم.
  /// Clears search, governorate, unitType, landmark, price, elevator, CSR & gender filters.
  Future<void> resetFilters() async {
    _searchQuery = '';
    _selectedGovernorate = null;
    _selectedUnitType = null;
    _selectedAllowedGender = null;
    _selectedLandmarkId = null;
    _minPrice = null;
    _maxPrice = null;
    _sortBy = null;
    _hasElevatorOnly = false;
    _csrOnly = false;
    _latitude = null;
    _longitude = null;
    await loadProperties();
  }

  /// تحديث النتائج مع الاحتفاظ بالفلاتر النشطة (للسحب للتحديث وإعادة المحاولة).
  /// Refreshes the list preserving active filters (used by Pull-to-Refresh & Retry).
  Future<void> refresh() async {
    await loadProperties();
  }
}

// --- Merged from meta_cubit.dart ---
// --- Merged from meta_state.dart ---
// طبقة البيانات الديناميكية (Meta) (MetaState, MetaInitial, MetaLoading, MetaSuccess): بتجيب المحافظات والمعالم والمرافق من السيرفر بدل كتابتها ثابتة.

/// حالات البيانات الوصفية وفق آلة الحالات الخماسية الإلزامية:
/// 1) Initial  2) Loading  3) Success  4) Empty  5) Error
/// Explicit 5-state Finite State Machine for MetaCubit.
sealed class MetaState {
  const MetaState();

  MetaOptionsModel? get maybeOptions =>
      this is MetaSuccess ? (this as MetaSuccess).options : null;
}

/// الحالة 1: الحالة الابتدائية قبل جلب الخيارات.
class MetaInitial extends MetaState {
  const MetaInitial();
}

/// الحالة 2: حالة التحميل أثناء جلب الخيارات من الخادم.
class MetaLoading extends MetaState {
  const MetaLoading();
}

/// الحالة 3: حالة النجاح مع كافة الخيارات القادمة من الخادم ومحتوى الصفحة الرئيسية.
class MetaSuccess extends MetaState {
  final MetaOptionsModel options;
  final LandingContentModel? landingContent;

  const MetaSuccess(this.options, {this.landingContent});
}

/// الحالة 4: حالة الفراغ إذا أعاد الخادم قوائم فارغة.
class MetaEmpty extends MetaState {
  const MetaEmpty();
}

/// الحالة 5: حالة الخطأ عند تعذر الاتصال بالخادم (مع زر إعادة المحاولة).
class MetaError extends MetaState {
  final String message;

  const MetaError(this.message);
}

// --- Merged from meta_cubit.dart ---
// طبقة البيانات الديناميكية (Meta) (MetaCubit): بتجيب المحافظات والمعالم والمرافق من السيرفر بدل كتابتها ثابتة.


/// وحدة إدارة حالة البيانات الوصفية للمنصة (MetaCubit).
/// Fetches and caches server-provided dropdown/filter metadata during session using 5 states.
class MetaCubit extends Cubit<MetaState> {
  final MetaRepository _metaRepository;

  MetaCubit(this._metaRepository) : super(const MetaInitial());

  @override
  void emit(MetaState state) {
    if (!isClosed) super.emit(state);
  }

  /// جلب جميع الخيارات الديناميكية (المحافظات، المعالم، الأنواع، الفئات، المرافق) من الخادم.
  /// Loads metadata options from GET /meta/options and emits Loading -> Success | Empty | Error.
  Future<void> loadMetaOptions() async {
    if (state is MetaLoading) return;
    emit(const MetaLoading());
    try {
      final options = await _metaRepository.getMetaOptions();
      LandingContentModel? landing;
      try {
        landing = await _metaRepository.getLandingContent();
      } catch (e) {
        debugPrint('MetaCubit.loadMetaOptions landing fallback: $e');
      }

      if (options.isEmpty) {
        emit(const MetaEmpty());
      } else {
        emit(MetaSuccess(options, landingContent: landing));
      }
    } catch (e) {
      emit(MetaError(DioClient.extractErrorMessage(e)));
    }
  }
}
