import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/guards/role_guard.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import '../../member_2_properties_discovery/presentation/property_details_screen.dart';
import '../../member_3_bookings_engine/data/bookings_engine_data.dart';
import '../../member_3_bookings_engine/logic/bookings_engine_cubit.dart';
import '../../member_4_host_contracts_handover/presentation/active_stay_hub_screen.dart';
import '../../member_4_host_contracts_handover/presentation/live_qr_handover_screen.dart';
import '../../member_5_wallet_disputes_verify/presentation/wallet_hub_screen.dart';
import '../data/host_contracts_handover_data.dart';
import '../logic/host_contracts_handover_cubit.dart';
import 'add_property_screen.dart';

// --- Merged from host_properties_screen.dart ---
// شاشة في ميزة لوحة المالك وإدارة عقاراته (HostPropertiesScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



/// شاشة إدارة وحدات وطلبات المضيف المطابقة لـ `frontend/src/app/host/dashboard/page.tsx`.
/// Full Host Dashboard: KPIs, My Properties (+Availability Blocking Calendar), Incoming Bookings (Approve/Reject/ActiveStay), and Safe Inquiries Inbox.
class HostPropertiesScreen extends StatefulWidget {
  final bool showAppBar;

  const HostPropertiesScreen({super.key, this.showAppBar = true});

  @override
  State<HostPropertiesScreen> createState() => _HostPropertiesScreenState();
}

class _HostPropertiesScreenState extends State<HostPropertiesScreen> {
  int _activeTab = 0; // 0: Properties, 1: Incoming Bookings, 2: Inquiries
  bool _inquiriesLoaded = false;
  final _hostSearchCtrl = TextEditingController();

  @override
  void dispose() {
    _hostSearchCtrl.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    final cubit = context.read<HostCubit>();
    if (cubit.state is HostInitial) {
      cubit.loadDashboard();
    }
  }

  void _selectTab(int tab) {
    setState(() => _activeTab = tab);
    if (tab == 2 && !_inquiriesLoaded) {
      _inquiriesLoaded = true;
      context.read<InquiryCubit>().loadHostInquiries();
    }
  }

  @override
  Widget build(BuildContext context) {
    final hostState = context.watch<HostCubit>().state;
    final currentBookings =
        hostState is HostSuccess ? hostState.bookings : const <BookingModel>[];

    return RoleGuardWidget(
      allowedRoles: const ['GUEST', 'HOST', 'SUPER_ADMIN'],
      screenNameAr: 'مركز تحكم المالك',
      child: Scaffold(
        appBar: widget.showAppBar
            ? AppBar(
                title: const Text('مركز تحكم المالك'),
                actions: [
                  IconButton(
                    tooltip: 'المحفظة وسحب الأرباح',
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const WalletHubScreen(),
                        ),
                      );
                    },
                    icon: const Icon(
                      LucideIcons.wallet,
                      color: AppTheme.successColor,
                    ),
                  ),
                  IconButton(
                    tooltip: 'بوابة تسليم المفاتيح QR / OTP',
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => LiveQrHandoverScreen(
                            initialBookings: currentBookings.isNotEmpty
                                ? currentBookings
                                : null,
                          ),
                        ),
                      );
                    },
                    icon: const Icon(
                      LucideIcons.qrCode,
                      color: AppTheme.primaryDark,
                    ),
                  ),
                  IconButton(
                    tooltip: 'تحديث',
                    onPressed: () {
                      context.read<HostCubit>().loadDashboard();
                      if (_activeTab == 2) {
                        context.read<InquiryCubit>().loadHostInquiries();
                      }
                    },
                    icon: const Icon(
                      LucideIcons.refreshCw,
                      color: AppTheme.primaryColor,
                    ),
                  ),
                ],
              )
            : null,
        floatingActionButton: widget.showAppBar
            ? FloatingActionButton.extended(
                backgroundColor: AppTheme.primaryColor,
                foregroundColor: Colors.white,
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const AddPropertyScreen(),
                    ),
                  );
                },
                icon: const Icon(LucideIcons.circlePlus),
                label: const Text(
                  'إضافة وحدة',
                  style: TextStyle(fontWeight: FontWeight.w800),
                ),
              )
            : null,
        body: ResponsiveConstrainedBox(
          maxWidth: 1020,
          child: BlocConsumer<HostCubit, HostState>(
            listener: (context, state) {
              if (state is HostSuccess && state.actionMessage != null) {
                if (!state.isActionError) {
                  context.read<PropertyCubit>().refresh();
                  context.read<AuthCubit>().refreshProfileSilently();
                  final bookingCubit = context.read<BookingCubit>();
                  if (bookingCubit.state is! BookingInitial) {
                    bookingCubit.loadMyBookings();
                  }
                }
                ScaffoldMessenger.of(context)
                  ..hideCurrentSnackBar()
                  ..showSnackBar(
                    SnackBar(
                      content: Text(state.actionMessage!),
                      backgroundColor: state.isActionError
                          ? AppTheme.errorColor
                          : AppTheme.successColor,
                    ),
                  );
              }
            },
            builder: (context, state) {
              if (state is HostInitial || state is HostLoading) {
                return const LoadingWidget(message: 'جاري تحميل مركز المضيف...');
              }

              if (state is HostError) {
                return ErrorStateWidget(
                  message: state.message,
                  onRetry: () => context.read<HostCubit>().loadDashboard(),
                );
              }

              final properties = state is HostSuccess
                  ? state.properties
                  : const <PropertyModel>[];
              final bookings = state is HostSuccess
                  ? state.bookings
                  : const <BookingModel>[];
              final pendingCount =
                  bookings.where((b) => b.canHostRespond).length;

              return RefreshIndicator(
                color: AppTheme.primaryColor,
                onRefresh: () async {
                  await context.read<HostCubit>().loadDashboard();
                  if (_activeTab == 2 && context.mounted) {
                    await context.read<InquiryCubit>().loadHostInquiries();
                  }
                },
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                  children: [
                    RahalHeaderBanner(
                      badgeText: 'مركز تحكم المالك',
                      badgeIcon: LucideIcons.building2,
                      title:
                          'وحداتي (${properties.length}) • طلبات الحجز (${bookings.length})',
                      subtitle:
                          'أدر وحداتك السكنية، اضبط تقويم الحظر والإتاحة، اعتمد طلبات الحجز، ورد على استفسارات الطلاب بأمان.',
                      trailing: OutlinedButton.icon(
                        onPressed: () {
                          context.read<HostCubit>().loadDashboard();
                          if (_activeTab == 2) {
                            context.read<InquiryCubit>().loadHostInquiries();
                          }
                        },
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.white,
                          backgroundColor: Colors.white.withValues(alpha: 0.14),
                          side: BorderSide(
                            color: Colors.white.withValues(alpha: 0.35),
                          ),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                        ),
                        icon: const Icon(LucideIcons.refreshCw, size: 15),
                        label: const Text('تحديث'),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: [
                        _HostKpiChip(
                          icon: LucideIcons.building2,
                          label: 'الوحدات: ${properties.length}',
                          color: AppTheme.primaryColor,
                        ),
                        _HostKpiChip(
                          icon: LucideIcons.mail,
                          label: 'بانتظار موافقتك: $pendingCount',
                          color: AppTheme.warningColor,
                        ),
                        ActionChip(
                          avatar: const Icon(
                            LucideIcons.wallet,
                            size: 16,
                            color: AppTheme.successColor,
                          ),
                          label: const Text(
                            'المحفظة وسحب الأرباح',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          onPressed: () {
                            Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => const WalletHubScreen(),
                              ),
                            );
                          },
                        ),
                        ActionChip(
                          avatar: const Icon(
                            LucideIcons.qrCode,
                            size: 16,
                            color: AppTheme.primaryDark,
                          ),
                          label: const Text(
                            'بوابة تسليم المفتاح QR',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          onPressed: () {
                            Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => LiveQrHandoverScreen(
                                  initialBookings: bookings.isNotEmpty
                                      ? bookings
                                      : null,
                                ),
                              ),
                            );
                          },
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        ChoiceChip(
                          label: Text('عقاراتي (${properties.length})'),
                          selected: _activeTab == 0,
                          onSelected: (_) => _selectTab(0),
                        ),
                        ChoiceChip(
                          label: Text('الطلبات الواردة (${bookings.length})'),
                          selected: _activeTab == 1,
                          onSelected: (_) => _selectTab(1),
                        ),
                        ChoiceChip(
                          label: const Text('صندوق الاستفسارات'),
                          selected: _activeTab == 2,
                          onSelected: (_) => _selectTab(2),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    if (_activeTab != 2) ...[
                      TextField(
                        controller: _hostSearchCtrl,
                        onChanged: (_) => setState(() {}),
                        decoration: InputDecoration(
                          hintText: _activeTab == 0
                              ? 'ابحث في وحداتك (العنوان، المنطقة، المحافظة)...'
                              : 'ابحث في الطلبات الواردة (النزيل، الوحدة، التاريخ، الكود)...',
                          prefixIcon: const Icon(LucideIcons.search, size: 18),
                          isDense: true,
                          suffixIcon: _hostSearchCtrl.text.isNotEmpty
                              ? IconButton(
                                  onPressed: () {
                                    _hostSearchCtrl.clear();
                                    setState(() {});
                                  },
                                  icon: const Icon(LucideIcons.x, size: 16),
                                )
                              : null,
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (_activeTab == 0) ...[
                      Builder(
                        builder: (context) {
                          final q = _hostSearchCtrl.text.trim();
                          final filteredProps = q.isEmpty
                              ? properties
                              : properties
                                  .where(
                                    (p) => ArabicSearchHelper.matches([
                                      p.id,
                                      p.title,
                                      p.description,
                                      p.governorate,
                                      p.safeZoneName,
                                      p.amenities,
                                    ], q),
                                  )
                                  .toList();
                          if (filteredProps.isEmpty) {
                            return EmptyStateWidget(
                              icon: LucideIcons.building2,
                              title: q.isEmpty
                                  ? 'لم تقم بإضافة أي وحدات سكنية بعد'
                                  : 'لا توجد وحدات مطابقة للبحث "$q"',
                              subtitle: q.isEmpty
                                  ? 'اضغط على "اعرض شقتك الآن" لنشر أول شقة أو غرفة للإيجار بأمان.'
                                  : 'جرب كلمات بحث أخرى أو امسح مربع البحث.',
                              actionLabel: q.isEmpty ? 'اعرض شقتك الآن' : 'مسح البحث',
                              onAction: () async {
                                if (q.isNotEmpty) {
                                  _hostSearchCtrl.clear();
                                  setState(() {});
                                  return;
                                }
                                await Navigator.of(context).push(
                                  MaterialPageRoute<void>(
                                    builder: (_) => const AddPropertyScreen(),
                                  ),
                                );
                                if (context.mounted) {
                                  context.read<HostCubit>().loadDashboard();
                                }
                              },
                            );
                          }
                          return Column(
                            children: filteredProps
                                .map(
                                  (prop) => Padding(
                                    padding: const EdgeInsets.only(bottom: 12),
                                    child: _HostPropertyTile(property: prop),
                                  ),
                                )
                                .toList(),
                          );
                        },
                      ),
                    ] else if (_activeTab == 1) ...[
                      Builder(
                        builder: (context) {
                          final q = _hostSearchCtrl.text.trim();
                          final filteredBookings = q.isEmpty
                              ? bookings
                              : bookings
                                  .where(
                                    (b) => ArabicSearchHelper.matches([
                                      b.id,
                                      b.propertyTitle,
                                      b.governorate,
                                      b.safeZoneName,
                                      b.guestName,
                                      b.guestPurpose,
                                      b.checkInDate,
                                      b.checkOutDate,
                                      b.status,
                                    ], q),
                                  )
                                  .toList();
                          if (filteredBookings.isEmpty) {
                            return EmptyStateWidget(
                              icon: LucideIcons.mail,
                              title: q.isEmpty
                                  ? 'لا توجد طلبات حجز واردة حالياً'
                                  : 'لا توجد طلبات مطابقة للبحث "$q"',
                              subtitle: q.isEmpty
                                  ? 'ستظهر طلبات الطلاب على وحداتك هنا لاعتمادها أو متابعة المصافحة الرقمية.'
                                  : 'جرب كلمات أخرى أو امسح مربع البحث.',
                            );
                          }
                          return Column(
                            children: filteredBookings
                                .map(
                                  (booking) => Padding(
                                    padding: const EdgeInsets.only(bottom: 12),
                                    child: _HostBookingTile(booking: booking),
                                  ),
                                )
                                .toList(),
                          );
                        },
                      ),
                    ] else ...[
                      const _HostInquiriesSection(),
                    ],
                    const SizedBox(height: 24),
                    const RahalGlobalFooter(),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _HostKpiChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;

  const _HostKpiChip({
    required this.icon,
    required this.label,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: color),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w800,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _HostPropertyTile extends StatelessWidget {
  final PropertyModel property;

  const _HostPropertyTile({required this.property});

  Future<void> _openEditPropertyDialog(BuildContext context) async {
    final titleCtrl = TextEditingController(text: property.title);
    final descCtrl = TextEditingController(text: property.description);
    final priceCtrl = TextEditingController(
      text: property.nightlyPrice.toStringAsFixed(0),
    );
    final depositCtrl = TextEditingController(
      text: property.securityDeposit.toStringAsFixed(0),
    );
    final occupantsCtrl = TextEditingController(
      text: property.maxOccupants.toString(),
    );
    bool isActive = property.isActive;
    final editImages = List<String>.from(property.images);
    bool isUploadingPhotos = false;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: const Text('تعديل بيانات الوحدة السكنية'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(labelText: 'عنوان الوحدة'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'وصف الوحدة'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: priceCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'سعر الليلة (ج.م)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: depositCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'التأمين المسترد (ج.م)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: occupantsCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'أقصى عدد نزلاء'),
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'معرض الصور (${editImages.length}/8)',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    if (editImages.length < 8)
                      TextButton.icon(
                        onPressed: isUploadingPhotos
                            ? null
                            : () async {
                                final remaining = 8 - editImages.length;
                                if (remaining <= 0) return;
                                try {
                                  final picker = ImagePicker();
                                  final picked = await picker.pickMultiImage(
                                    maxWidth: 1600,
                                    imageQuality: 85,
                                  );
                                  if (picked.isEmpty || !ctx.mounted) return;
                                  setDlgState(() => isUploadingPhotos = true);
                                  final payloads = <({Uint8List bytes, String filename})>[];
                                  for (final f in picked.take(remaining)) {
                                    payloads.add((
                                      bytes: await f.readAsBytes(),
                                      filename: f.name.isNotEmpty ? f.name : 'prop.jpg',
                                    ));
                                  }
                                  if (!context.mounted || !ctx.mounted) return;
                                  final urls = await context
                                      .read<HostRepository>()
                                      .uploadPropertyImages(payloads, prefix: 'prop');
                                  if (!ctx.mounted) return;
                                  setDlgState(() {
                                    editImages.addAll(urls);
                                    if (editImages.length > 8) {
                                      editImages.removeRange(8, editImages.length);
                                    }
                                    isUploadingPhotos = false;
                                  });
                                } catch (e) {
                                  if (ctx.mounted) {
                                    setDlgState(() => isUploadingPhotos = false);
                                  }
                                  if (context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: Text(DioClient.extractErrorMessage(e)),
                                        backgroundColor: AppTheme.errorColor,
                                      ),
                                    );
                                  }
                                }
                              },
                        icon: isUploadingPhotos
                            ? const SizedBox(
                                width: 14,
                                height: 14,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(LucideIcons.imagePlus, size: 15),
                        label: Text(isUploadingPhotos ? 'جارٍ الرفع...' : 'إضافة صور'),
                      ),
                  ],
                ),
                if (editImages.isNotEmpty)
                  SizedBox(
                    height: 76,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: editImages.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 8),
                      itemBuilder: (_, idx) => Stack(
                        children: [
                          SafeNetworkImage(
                            imagePath: editImages[idx],
                            width: 76,
                            height: 76,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          if (editImages.length > 1)
                            Positioned(
                              top: 2,
                              right: 2,
                              child: InkWell(
                                onTap: () => setDlgState(() => editImages.removeAt(idx)),
                                child: Container(
                                  padding: const EdgeInsets.all(3),
                                  decoration: const BoxDecoration(
                                    color: Colors.black87,
                                    shape: BoxShape.circle,
                                  ),
                                  child: const Icon(
                                    LucideIcons.x,
                                    size: 11,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                const SizedBox(height: 6),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('عرض الوحدة متاحة للحجز'),
                  value: isActive,
                  onChanged: (v) => setDlgState(() => isActive = v),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: isUploadingPhotos ? null : () => Navigator.of(ctx).pop(true),
              child: const Text('حفظ التعديلات'),
            ),
          ],
        ),
      ),
    );

    if (saved == true && context.mounted) {
      final title = titleCtrl.text.trim();
      final desc = descCtrl.text.trim();
      final price = double.tryParse(priceCtrl.text.trim());
      final deposit = double.tryParse(depositCtrl.text.trim());
      final occupants = int.tryParse(occupantsCtrl.text.trim());
      if (title.length < 5 ||
          desc.length < 10 ||
          price == null ||
          price <= 0 ||
          deposit == null ||
          deposit < 0 ||
          occupants == null ||
          occupants < 1) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('يرجى التأكد من صحة جميع الحقول المدخلة.'),
            backgroundColor: AppTheme.errorColor,
          ),
        );
      } else {
        final err = await context.read<HostCubit>().updateProperty(
              property.id,
              {
                'title': title,
                'description': desc,
                'nightlyPrice': price,
                'securityDeposit': deposit,
                'maxOccupants': occupants,
                'isActive': isActive,
                'isPaused': !isActive,
                if (editImages.isNotEmpty) 'images': editImages,
              },
            );
        if (err != null && context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(err),
              backgroundColor: AppTheme.errorColor,
            ),
          );
        }
      }
    }

    titleCtrl.dispose();
    descCtrl.dispose();
    priceCtrl.dispose();
    depositCtrl.dispose();
    occupantsCtrl.dispose();
  }

  Future<void> _openAvailabilityDialog(BuildContext context) async {
    final repo = context.read<PropertyRepository>();
    List<PropertyAvailabilityDay> days = const [];
    String? errorMsg;
    bool isSaving = false;

    try {
      days = await repo.getPropertyAvailability(property.id);
    } catch (e) {
      errorMsg = DioClient.extractErrorMessage(e);
    }
    if (!context.mounted) return;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) {
          final blockedDays = days
              .where((d) => d.status == 'BLOCKED_BY_HOST')
              .toList(growable: false);
          final bookedOrLockedDays = days
              .where(
                (d) => d.status == 'BOOKED' || d.status == 'PENDING_APPROVAL',
              )
              .toList(growable: false);

          Future<void> runUpdate(
            List<String> targetDates,
            String targetStatus,
          ) async {
            if (isSaving || targetDates.isEmpty) return;
            setDlgState(() {
              isSaving = true;
              errorMsg = null;
            });
            try {
              await repo.setAvailabilityBlock(
                propertyId: property.id,
                dates: targetDates,
                status: targetStatus,
              );
              final updated = await repo.getPropertyAvailability(property.id);
              if (ctx.mounted) {
                setDlgState(() => days = updated);
              }
            } catch (e) {
              if (ctx.mounted) {
                setDlgState(() => errorMsg = DioClient.extractErrorMessage(e));
              }
            } finally {
              if (ctx.mounted) {
                setDlgState(() => isSaving = false);
              }
            }
          }

          return AlertDialog(
            titlePadding: const EdgeInsets.fromLTRB(20, 18, 20, 8),
            contentPadding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
            actionsPadding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
            title: Row(
              children: [
                const Icon(
                  LucideIcons.calendarDays,
                  size: 20,
                  color: AppTheme.primaryColor,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'تقويم التواريخ — ${property.title}',
                    style: const TextStyle(
                      fontSize: 15.5,
                      fontWeight: FontWeight.w800,
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            content: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 540, maxHeight: 420),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (isSaving) ...[
                      const LinearProgressIndicator(minHeight: 2.5),
                      const SizedBox(height: 10),
                    ],
                    if (errorMsg != null) ...[
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: AppTheme.errorTint,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: AppTheme.errorColor.withValues(alpha: 0.35),
                          ),
                        ),
                        child: Text(
                          errorMsg!,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTheme.errorColor,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                    ],
                    if (blockedDays.isEmpty && bookedOrLockedDays.isEmpty)
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: AppTheme.successTint,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.successBorder),
                        ),
                        child: const Text(
                          'جميع التواريخ متاحة حالياً للحجز. يمكنك حظر يوم محدد أو نطاق تواريخ للصيانة أو الإشغال الشخصي.',
                          style: TextStyle(
                            fontSize: 12.5,
                            color: AppTheme.textPrimary,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    if (blockedDays.isNotEmpty) ...[
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              'التواريخ المحظورة (${blockedDays.length})',
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                                color: AppTheme.textPrimary,
                              ),
                            ),
                          ),
                          TextButton.icon(
                            onPressed: isSaving
                                ? null
                                : () => runUpdate(
                                      blockedDays
                                          .map((d) => d.date)
                                          .toList(growable: false),
                                      'AVAILABLE',
                                    ),
                            icon: const Icon(LucideIcons.rotateCcw, size: 14),
                            label: const Text(
                              'إلغاء حظر الكل',
                              style: TextStyle(fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: blockedDays.map((d) {
                          return InputChip(
                            backgroundColor: AppTheme.errorTint,
                            side: BorderSide(
                              color: AppTheme.errorColor.withValues(alpha: 0.3),
                            ),
                            deleteIcon: const Icon(
                              LucideIcons.x,
                              size: 15,
                              color: AppTheme.errorColor,
                            ),
                            deleteButtonTooltipMessage: 'إلغاء حظر التاريخ',
                            label: Text(
                              '${d.date} • محظور',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: AppTheme.errorColor,
                              ),
                            ),
                            onDeleted: isSaving
                                ? null
                                : () => runUpdate([d.date], 'AVAILABLE'),
                          );
                        }).toList(),
                      ),
                    ],
                    if (bookedOrLockedDays.isNotEmpty) ...[
                      if (blockedDays.isNotEmpty) const SizedBox(height: 14),
                      Text(
                        'تواريخ محجوزة عبر المنصة (${bookedOrLockedDays.length})',
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: bookedOrLockedDays.map((d) {
                          final isPendingLock = d.status == 'PENDING_APPROVAL';
                          return Chip(
                            backgroundColor: isPendingLock
                                ? AppTheme.warningTint
                                : AppTheme.iceBackground,
                            side: BorderSide(
                              color: isPendingLock
                                  ? AppTheme.warningBorder
                                  : AppTheme.borderSkyStrong,
                            ),
                            label: Text(
                              '${d.date} • ${isPendingLock ? 'مقفل لطلب حجز' : 'محجوز'}',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: isPendingLock
                                    ? AppTheme.warningColor
                                    : AppTheme.primaryDark,
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            actions: [
              TextButton.icon(
                onPressed: isSaving
                    ? null
                    : () async {
                        final now = DateTime.now();
                        final picked = await showDatePicker(
                          context: ctx,
                          initialDate: now.add(const Duration(days: 1)),
                          firstDate: now,
                          lastDate: now.add(const Duration(days: 365)),
                        );
                        if (picked == null) return;
                        final formatted =
                            DateFormat('yyyy-MM-dd').format(picked);
                        await runUpdate([formatted], 'BLOCKED_BY_HOST');
                      },
                icon: const Icon(LucideIcons.calendar, size: 17),
                label: const Text('حظر يوم'),
              ),
              TextButton.icon(
                onPressed: isSaving
                    ? null
                    : () async {
                        final now = DateTime.now();
                        final pickedRange = await showDateRangePicker(
                          context: ctx,
                          firstDate: now,
                          lastDate: now.add(const Duration(days: 365)),
                          saveText: 'حظر النطاق',
                          cancelText: 'إلغاء',
                          helpText: 'اختر فترة الحظر',
                        );
                        if (pickedRange == null) return;
                        final dates = <String>[];
                        var cursor = DateTime(
                          pickedRange.start.year,
                          pickedRange.start.month,
                          pickedRange.start.day,
                        );
                        final end = DateTime(
                          pickedRange.end.year,
                          pickedRange.end.month,
                          pickedRange.end.day,
                        );
                        while (!cursor.isAfter(end)) {
                          dates.add(DateFormat('yyyy-MM-dd').format(cursor));
                          cursor = cursor.add(const Duration(days: 1));
                        }
                        await runUpdate(dates, 'BLOCKED_BY_HOST');
                      },
                icon: const Icon(LucideIcons.calendarRange, size: 17),
                label: const Text('حظر فترة'),
              ),
              FilledButton(
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text('إغلاق'),
              ),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isApproved = property.isApproved && property.isActive;
    final badgeColor = property.moderationStatus.toUpperCase() == 'REJECTED'
        ? AppTheme.errorColor
        : isApproved
            ? AppTheme.successColor
            : AppTheme.warningColor;

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SafeNetworkImage(
                imagePath: property.primaryImage,
                width: 86,
                height: 86,
                borderRadius: BorderRadius.circular(16),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      property.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${property.governorateAr} • ${property.safeZoneName}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: AppTheme.iceBackground,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: AppTheme.borderSkyStrong),
                          ),
                          child: Text(
                            '${property.nightlyPrice.toStringAsFixed(0)} ج.م / ليلة',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 12,
                              color: AppTheme.primaryColor,
                            ),
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: badgeColor.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(
                              color: badgeColor.withValues(alpha: 0.35),
                            ),
                          ),
                          child: Text(
                            property.statusLabelAr,
                            style: TextStyle(
                              color: badgeColor,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          const Divider(height: 18),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: () => _openEditPropertyDialog(context),
                icon: const Icon(LucideIcons.pencil, size: 17),
                label: const Text('تعديل'),
              ),
              OutlinedButton.icon(
                onPressed: () => _openAvailabilityDialog(context),
                icon: const Icon(LucideIcons.calendarDays, size: 17),
                label: const Text('تقويم الإتاحة والحظر'),
              ),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => PropertyDetailsScreen(property: property),
                    ),
                  );
                },
                icon: const Icon(LucideIcons.eye, size: 17),
                label: const Text('معاينة'),
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppTheme.errorColor,
                  side: const BorderSide(color: AppTheme.errorBorder),
                ),
                onPressed: () async {
                  final confirm = await showDialog<bool>(
                    context: context,
                    builder: (ctx) => AlertDialog(
                      title: const Text('حذف الوحدة السكنية'),
                      content: Text(
                        'هل تريد حذف "${property.title}" من قائمة وحداتك؟',
                      ),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.of(ctx).pop(false),
                          child: const Text('إلغاء'),
                        ),
                        ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.errorColor,
                          ),
                          onPressed: () => Navigator.of(ctx).pop(true),
                          child: const Text('حذف'),
                        ),
                      ],
                    ),
                  );
                  if (confirm == true && context.mounted) {
                    await context.read<HostCubit>().deleteProperty(property.id);
                  }
                },
                icon: const Icon(LucideIcons.trash2, size: 17),
                label: const Text('حذف'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _HostBookingTile extends StatelessWidget {
  final BookingModel booking;

  const _HostBookingTile({required this.booking});

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      booking.propertyTitle,
                      style: const TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      'الطالب: ${booking.guestName.isNotEmpty ? booking.guestName : booking.guestId} • ${booking.checkInDate} → ${booking.checkOutDate}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTheme.textSecondary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
              RahalTrustBadge(
                variant: RahalBadgeVariant.safeZone,
                label: booking.statusLabelAr,
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (booking.canHostRespond) ...[
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.successColor,
                  ),
                  onPressed: () =>
                      context.read<HostCubit>().approveBooking(booking.id),
                  icon: const Icon(LucideIcons.circleCheck, size: 17),
                  label: const Text('موافقة على الطلب'),
                ),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.errorColor,
                  ),
                  onPressed: () =>
                      context.read<HostCubit>().rejectBooking(booking.id),
                  icon: const Icon(LucideIcons.circleX, size: 17),
                  label: const Text('رفض'),
                ),
              ],
              OutlinedButton.icon(
                onPressed: () async {
                  await Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => ActiveStayHubScreen(
                        initialBooking: booking,
                        isHostView: true,
                      ),
                    ),
                  );
                  if (context.mounted) {
                    context.read<HostCubit>().loadDashboard();
                  }
                },
                icon: const Icon(LucideIcons.qrCode, size: 17),
                label: const Text('إدارة الإقامة و QR / التلفيات'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _HostInquiriesSection extends StatelessWidget {
  const _HostInquiriesSection();

  Future<void> _openReplyDialog(
    BuildContext context, {
    required String propertyId,
    required String propertyTitle,
    required String recipientGuestId,
    required String recipientGuestName,
  }) async {
    final hostId = context.read<AuthCubit>().state is AuthAuthenticated
        ? (context.read<AuthCubit>().state as AuthAuthenticated).user.id
        : '';
    if (recipientGuestId.isEmpty || recipientGuestId == hostId) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('تعذر تحديد حساب المستأجر للرد عليه.'),
          backgroundColor: AppTheme.warningColor,
        ),
      );
      return;
    }

    final ctrl = TextEditingController();
    ChatSanitizationInspection inspection =
        const ChatSanitizationInspection(isClean: true);

    try {
      final sent = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlgState) => AlertDialog(
            title: Text('رد آمن على $recipientGuestName'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'الوحدة: $propertyTitle',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: ctrl,
                    maxLines: 3,
                    onChanged: (v) => setDlgState(
                      () => inspection = ChatSanitizer.inspectInquiryMessage(v),
                    ),
                    decoration: const InputDecoration(
                      hintText: 'اكتب ردك هنا (بدون أرقام هواتف أو روابط خارجية)...',
                    ),
                  ),
                  if (!inspection.isClean) ...[
                    const SizedBox(height: 8),
                    Text(
                      inspection.warningMessageAr ?? 'ممنوع مشاركة وسائل التواصل',
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.errorColor,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('إلغاء'),
              ),
              FilledButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('إرسال الرد'),
              ),
            ],
          ),
        ),
      );

      if (sent == true && ctrl.text.trim().isNotEmpty && context.mounted) {
        final rawReply = ctrl.text.trim();
        final replyInspection = ChatSanitizer.inspectInquiryMessage(rawReply);
        if (!replyInspection.isClean) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                replyInspection.warningMessageAr ??
                    'ممنوع مشاركة أرقام الهاتف أو الروابط الخارجية — يرجى تعديل الرد.',
              ),
              backgroundColor: AppTheme.warningColor,
            ),
          );
          return;
        }
        final err = await context.read<InquiryCubit>().sendInquiry(
              propertyId: propertyId,
              messageText: rawReply,
              receiverId: recipientGuestId,
              guestId: recipientGuestId,
            );
        if (!context.mounted) return;
        if (err != null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(err),
              backgroundColor: AppTheme.errorColor,
            ),
          );
        } else {
          await context.read<InquiryCubit>().loadHostInquiries(silent: true);
        }
      }
    } finally {
      ctrl.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final currentUserId =
        authState is AuthAuthenticated ? authState.user.id : '';

    return BlocBuilder<InquiryCubit, InquiryState>(
      builder: (context, state) {
        if (state is InquiryInitial || state is InquiryLoading) {
          return const LoadingWidget(message: 'جاري تحميل استفسارات الطلاب...');
        }
        if (state is InquiryError) {
          return ErrorStateWidget(
            message: state.message,
            onRetry: () => context.read<InquiryCubit>().loadHostInquiries(),
          );
        }
        if (state is InquiryEmpty) {
          return const EmptyStateWidget(
            icon: LucideIcons.messageCircle,
            title: 'لا توجد رسائل استفسار واردة حتى الآن',
            subtitle: 'ستظهر جميع أسئلة الطلاب حول وحداتك في هذا الصندوق.',
          );
        }

        final msgs = (state as InquirySuccess).messages;
        final threads = <String,
            ({
              String propertyId,
              String propertyTitle,
              String guestId,
              String guestName,
              List<InquiryMessageModel> messages,
            })>{};

        final chronologicalMsgs = msgs.reversed.toList();
        for (final m in chronologicalMsgs) {
          final counterpartGuestId = m.senderId != currentUserId
              ? m.senderId
              : m.receiverId != currentUserId
                  ? m.receiverId
                  : '';
          if (counterpartGuestId.isEmpty ||
              counterpartGuestId == currentUserId) {
            continue;
          }
          final key = '${m.propertyId}:$counterpartGuestId';
          final guestName = m.senderId == counterpartGuestId
              ? m.senderName
              : (m.receiverName ?? 'مستأجر');
          final existing = threads[key];
          if (existing == null) {
            threads[key] = (
              propertyId: m.propertyId,
              propertyTitle: m.propertyTitle,
              guestId: counterpartGuestId,
              guestName: guestName,
              messages: [m],
            );
          } else {
            existing.messages.add(m);
          }
        }

        if (threads.isEmpty) {
          return const EmptyStateWidget(
            icon: LucideIcons.messageCircle,
            title: 'لا توجد محادثات مستأجرين نشطة حتى الآن',
          );
        }

        return Column(
          children: threads.values.map((thread) {
            final latest = thread.messages.last;
            final hasFlagged = thread.messages.any((m) => m.isFlagged);
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(14),
                borderColor: hasFlagged ? AppTheme.errorBorder : null,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${thread.guestName} • ${thread.propertyTitle}',
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        if (hasFlagged)
                          const RahalTrustBadge(
                            variant: RahalBadgeVariant.error,
                            label: 'محجوبة',
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    ...thread.messages.map((m) {
                      final fromHost = m.senderId == currentUserId;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 6),
                        padding: const EdgeInsets.all(9),
                        decoration: BoxDecoration(
                          color: m.isFlagged
                              ? AppTheme.errorTint
                              : fromHost
                                  ? AppTheme.primaryLight
                                  : AppTheme.scaffoldBackground,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: m.isFlagged
                                ? AppTheme.errorBorder
                                : AppTheme.borderColor,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              fromHost ? 'أنت (${m.createdAt})' : '${m.senderName} (${m.createdAt})',
                              style: const TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: AppTheme.textSecondary,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              m.messageText,
                              style: const TextStyle(fontSize: 12.5, height: 1.45),
                            ),
                          ],
                        ),
                      );
                    }),
                    const SizedBox(height: 6),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${thread.messages.length} رسالة • آخر تحديث ${latest.createdAt}',
                          style: const TextStyle(
                            fontSize: 11,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                        TextButton.icon(
                          onPressed: () => _openReplyDialog(
                            context,
                            propertyId: thread.propertyId,
                            propertyTitle: thread.propertyTitle,
                            recipientGuestId: thread.guestId,
                            recipientGuestName: thread.guestName,
                          ),
                          icon: const Icon(LucideIcons.send, size: 17),
                          label: const Text('رد آمن'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          }).toList(),
        );
      },
    );
  }
}
