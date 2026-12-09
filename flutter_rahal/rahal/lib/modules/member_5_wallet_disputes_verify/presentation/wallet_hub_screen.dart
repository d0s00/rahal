import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../../member_1_auth_kyc_notifications/logic/auth_kyc_notifications_cubit.dart';
import '../../member_2_properties_discovery/data/properties_discovery_data.dart';
import '../../member_2_properties_discovery/logic/properties_discovery_cubit.dart';
import '../data/wallet_disputes_verify_data.dart';
import '../logic/wallet_disputes_verify_cubit.dart';

// --- Merged from wallet_hub_screen.dart ---
// شاشة في ميزة المحفظة المالية والإيداع والسحب (WalletHubScreen): بتعرض الواجهة للمستخدم وتربط أفعاله بالـ Cubit والـ Repository.



/// شاشة المحفظة المالية وسجل القيود وسحب الأرباح (`frontend/src/app/wallet/page.tsx`).
/// User Wallet Hub with Available/Escrow KPIs, Top-Up Deposit, Host Payouts & Double-Entry Ledger.
class WalletHubScreen extends StatefulWidget {
  final bool showAppBar;

  const WalletHubScreen({super.key, this.showAppBar = true});

  @override
  State<WalletHubScreen> createState() => _WalletHubScreenState();
}

class _WalletHubScreenState extends State<WalletHubScreen> {
  final _depositAmountCtrl = TextEditingController();
  final _depositRefCtrl = TextEditingController();
  String _depositMethod = 'INSTAPAY';
  Uint8List? _depositReceiptBytes;
  String? _depositReceiptDataUri;

  Future<void> _pickDepositReceipt() async {
    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 1200,
        imageQuality: 78,
      );
      if (picked == null || !mounted) return;
      final bytes = await picked.readAsBytes();
      if (!mounted) return;
      final lower = picked.name.toLowerCase();
      final sub = lower.endsWith('.png')
          ? 'png'
          : lower.endsWith('.webp')
              ? 'webp'
              : 'jpeg';
      setState(() {
        _depositReceiptBytes = bytes;
        _depositReceiptDataUri = 'data:image/$sub;base64,${base64Encode(bytes)}';
      });
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر اختيار صورة الإيصال من الجهاز')),
      );
    }
  }

  final _payoutAmountCtrl = TextEditingController();
  final _payoutAccountCtrl = TextEditingController();
  String _payoutMethod = 'INSTAPAY';

  @override
  void initState() {
    super.initState();
    context.read<WalletCubit>().loadWallet();
  }

  @override
  void dispose() {
    _depositAmountCtrl.dispose();
    _depositRefCtrl.dispose();
    _payoutAmountCtrl.dispose();
    _payoutAccountCtrl.dispose();
    super.dispose();
  }

  String _formatEgp(double value) =>
      value == value.roundToDouble()
          ? value.toStringAsFixed(0)
          : value.toStringAsFixed(2);

  String _ledgerTypeLabelAr(String rawType) {
    switch (rawType.toUpperCase()) {
      case 'WALLET_DEPOSIT':
        return 'شحن وإيداع رصيد في المحفظة';
      case 'ESCROW_HOLD':
        return 'حجز مبدئي للإيجار والتأمين بالضمان';
      case 'ESCROW_CAPTURE':
        return 'تثبيت الأموال في الضمان';
      case 'RENT_RELEASE_TO_HOST':
        return 'تحرير صافي الإيجار لمحفظة المضيف';
      case 'PLATFORM_COMMISSION':
        return 'عمولة المنصة ورسوم الخدمة';
      case 'DEPOSIT_RELEASE_TO_GUEST':
        return 'رد مبلغ التأمين لمحفظة الضيف';
      case 'DEPOSIT_CLAIM_AWARD':
        return 'تعويض تلفيات من التأمين لصالح المضيف';
      case 'DISPUTE_SETTLEMENT':
        return 'تسوية نزاع من حساب الضمان';
      case 'ESCROW_REFUND':
        return 'رد مبالغ الضمان لمحفظة الضيف';
      case 'PAYOUT_WITHDRAWAL':
        return 'سحب أرباح من المحفظة';
      default:
        return rawType;
    }
  }

  String _requestStatusLabelAr(String status) {
    switch (status.toUpperCase()) {
      case 'PENDING':
        return 'تم عمل الطلب (قيد التنفيذ)';
      case 'PAID':
      case 'APPROVED':
        return 'تم التحويل بنجاح';
      case 'REJECTED':
        return 'مرفوض';
      default:
        return 'تم عمل الطلب (قيد التنفيذ)';
    }
  }

  Future<void> _submitDeposit() async {
    final amount = double.tryParse(_depositAmountCtrl.text.trim()) ?? 0;
    final sender = _depositRefCtrl.text.trim();
    if (amount < WalletCubit.minDepositEgp ||
        amount > WalletCubit.maxDepositEgp) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('أدخل مبلغ إيداع صحيح بين 50 و 200,000 ج.م'),
          backgroundColor: AppTheme.errorColor,
        ),
      );
      return;
    }
    if (sender.length < 3) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('يرجى إدخال رقم الهاتف أو الحساب المحوّل منه لإتمام الطلب'),
          backgroundColor: AppTheme.errorColor,
        ),
      );
      return;
    }
    final ok = await context.read<WalletCubit>().deposit(
          amountEgp: amount,
          paymentMethod: _depositMethod,
          referenceIdentifier: sender,
          receiptUrl: _depositReceiptDataUri,
        );
    if (ok && mounted) {
      _depositAmountCtrl.clear();
      _depositRefCtrl.clear();
      setState(() {
        _depositReceiptBytes = null;
        _depositReceiptDataUri = null;
      });
    }
  }

  Future<void> _submitPayout() async {
    final walletState = context.read<WalletCubit>().state;
    final minPayout = walletState is WalletSuccess
        ? (walletState.financialConfig?.minPayoutAmountEgp ?? 100.0)
        : 100.0;
    final availableBalance = walletState is WalletSuccess
        ? walletState.summary.availableBalance
        : double.infinity;
    final amount = double.tryParse(_payoutAmountCtrl.text.trim()) ?? 0;
    final account = _payoutAccountCtrl.text.trim();
    if (amount < minPayout || account.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'أدخل مبلغ سحب لا يقل عن ${minPayout.toStringAsFixed(0)} ج.م وبيانات الحساب المستلم',
          ),
          backgroundColor: AppTheme.errorColor,
        ),
      );
      return;
    }
    if (amount > availableBalance) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('مبلغ السحب يتجاوز الرصيد المتاح في المحفظة'),
          backgroundColor: AppTheme.errorColor,
        ),
      );
      return;
    }
    final ok = await context.read<WalletCubit>().requestPayout(
          amountEgp: amount,
          method: _payoutMethod,
          accountIdentifier: account,
        );
    if (ok && mounted) {
      _payoutAmountCtrl.clear();
      _payoutAccountCtrl.clear();
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = context.watch<AuthCubit>().state;
    final canRequestPayout = authState is AuthAuthenticated;

    return Scaffold(
      appBar: widget.showAppBar
          ? AppBar(
              title: const Text('المحفظة المالية وحساب الضمان'),
              actions: [
                IconButton(
                  tooltip: 'تحديث الأرصدة',
                  onPressed: () => context.read<WalletCubit>().loadWallet(),
                  icon: const Icon(
                    LucideIcons.refreshCw,
                    color: AppTheme.primaryColor,
                  ),
                ),
              ],
            )
          : null,
      body: ResponsiveConstrainedBox(
        maxWidth: 960,
        child: BlocConsumer<WalletCubit, WalletState>(
          listener: (context, state) {
            if (state is WalletSuccess && state.actionMessage != null) {
              if (!state.isActionError) {
                context.read<AuthCubit>().refreshProfileSilently();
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
            if (state is WalletInitial || state is WalletLoading) {
              return const LoadingWidget(
                message: 'جاري جلب الأرصدة ودفتر القيود من الخادم...',
              );
            }
            if (state is WalletError) {
              return ErrorStateWidget(
                message: state.message,
                onRetry: () => context.read<WalletCubit>().loadWallet(),
              );
            }
            if (state is WalletEmpty) {
              return EmptyStateWidget(
                icon: LucideIcons.wallet,
                title: 'لا توجد بيانات محفظة بعد',
                actionLabel: 'تحديث',
                onAction: () => context.read<WalletCubit>().loadWallet(),
              );
            }

            final success = state as WalletSuccess;
            final summary = success.summary;

            return RefreshIndicator(
              color: AppTheme.primaryColor,
              onRefresh: () => context.read<WalletCubit>().loadWallet(),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  const RahalHeaderBanner(
                    badgeText: 'حماية مالية بنظام القيد المزدوج Double-Entry Escrow',
                    badgeIcon: LucideIcons.wallet,
                    badgeAccentColor: Color(0xFF6EE7B7),
                    title: 'محفظة رحال وإدارة الضمان المالي',
                    subtitle:
                        'تابع رصيدك المتاح، المبالغ المحمية داخل الضمان، وعمليات الشحن وطلبات سحب الأرباح عبر InstaPay وفودافون كاش.',
                  ),
                  const SizedBox(height: 16),
                  _buildBalanceGrid(summary),
                  if (summary.pendingDepositsTotal > 0) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: AppTheme.warningTint,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: AppTheme.warningColor.withValues(alpha: 0.35),
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            LucideIcons.clock,
                            color: AppTheme.warningColor,
                            size: 18,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'طلبات إيداع قيد التنفيذ: ${_formatEgp(summary.pendingDepositsTotal)} ج.م (سيتم إضافتها لرصيدك المتاح فور اكتمال التنفيذ)',
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                color: AppTheme.textPrimary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  _buildDepositCard(),
                  if (canRequestPayout) ...[
                    const SizedBox(height: 16),
                    _buildPayoutRequestCard(success.financialConfig),
                  ],
                  if (summary.depositRequests.isNotEmpty) ...[
                    const SizedBox(height: 20),
                    _buildDepositHistorySection(summary.depositRequests),
                  ],
                  if (summary.payoutRequests.isNotEmpty) ...[
                    const SizedBox(height: 20),
                    _buildPayoutHistorySection(summary.payoutRequests),
                  ],
                  const SizedBox(height: 20),
                  _buildLedgerSection(summary.ledgerEntries),
                  const SizedBox(height: 24),
                  const RahalGlobalFooter(),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildBalanceGrid(WalletSummaryModel summary) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final cols = constraints.maxWidth >= 680 ? 3 : 1;
        final cards = [
          _WalletKpiTile(
            label: 'الرصيد المتاح للاستخدام / السحب',
            value: '${_formatEgp(summary.availableBalance)} ج.م',
            icon: LucideIcons.wallet,
            color: AppTheme.successColor,
            bg: AppTheme.successTint,
          ),
          _WalletKpiTile(
            label: 'المبالغ المجمدة في الضمان (Escrow)',
            value: '${_formatEgp(summary.escrowHeldBalance)} ج.م',
            icon: LucideIcons.lock,
            color: AppTheme.primaryColor,
            bg: AppTheme.iceBackground,
          ),
          _WalletKpiTile(
            label: 'طلبات السحب قيد التنفيذ',
            value: '${_formatEgp(summary.pendingPayoutsTotal)} ج.م',
            icon: LucideIcons.hourglass,
            color: AppTheme.warningColor,
            bg: AppTheme.warningTint,
          ),
        ];

        if (cols == 1) {
          return Column(
            children: cards
                .map(
                  (c) => Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: c,
                  ),
                )
                .toList(),
          );
        }

        return Row(
          children: [
            Expanded(child: cards[0]),
            const SizedBox(width: 12),
            Expanded(child: cards[1]),
            const SizedBox(width: 12),
            Expanded(child: cards[2]),
          ],
        );
      },
    );
  }

  Widget _buildDepositCard() {
    MetaOptionsModel? metaOptions;
    try {
      metaOptions = context.watch<MetaCubit>().state.maybeOptions;
    } catch (_) {}
    final quickPresets = metaOptions?.quickDepositPresets ?? const <int>[];
    final depositMethods = metaOptions?.depositMethods ?? const [];
    final safeDepositMethod = depositMethods.any((m) => m.value == _depositMethod)
        ? _depositMethod
        : (depositMethods.isNotEmpty ? depositMethods.first.value : null);

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Row(
            children: [
              Icon(LucideIcons.creditCard, color: AppTheme.primaryColor),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'طلب إيداع رصيد في المحفظة',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          const Text(
            'أدخل المبلغ ورقم الهاتف أو الحساب المحوّل منه ثم اضغط "تم" لتسجيل طلب الإيداع.',
            style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
          ),
          if (quickPresets.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: quickPresets.map((preset) {
                final isSelected =
                    _depositAmountCtrl.text.trim() == preset.toString();
                return ChoiceChip(
                  selected: isSelected,
                  showCheckmark: false,
                  backgroundColor: AppTheme.iceBackground,
                  selectedColor: AppTheme.primaryColor,
                  side: BorderSide(
                    color: isSelected
                        ? AppTheme.primaryColor
                        : AppTheme.borderSkyStrong,
                  ),
                  label: Text(
                    '+$preset ج.م',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: isSelected ? Colors.white : AppTheme.primaryDark,
                    ),
                  ),
                  onSelected: (_) {
                    setState(() {
                      _depositAmountCtrl.text = preset.toString();
                    });
                  },
                );
              }).toList(),
            ),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              SizedBox(
                width: 180,
                child: TextField(
                  controller: _depositAmountCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'المبلغ (ج.م)',
                    hintText: '500',
                    isDense: true,
                  ),
                ),
              ),
              SizedBox(
                width: 220,
                child: DropdownButtonFormField<String>(
                  initialValue: safeDepositMethod,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'وسيلة الإيداع',
                    isDense: true,
                  ),
                  hint: const Text('جاري التحميل...'),
                  items: depositMethods
                      .map(
                        (m) => DropdownMenuItem<String>(
                          value: m.value,
                          child: Text(m.labelAr),
                        ),
                      )
                      .toList(),
                  onChanged: depositMethods.isEmpty
                      ? null
                      : (v) => setState(() => _depositMethod = v ?? _depositMethod),
                ),
              ),
              SizedBox(
                width: 240,
                child: TextField(
                  controller: _depositRefCtrl,
                  decoration: const InputDecoration(
                    labelText: 'رقم الهاتف أو الحساب المحوّل منه *',
                    hintText: 'مثال: 01012345678 أو user@instapay',
                    isDense: true,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 10,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              OutlinedButton.icon(
                onPressed: _pickDepositReceipt,
                icon: const Icon(LucideIcons.imagePlus, size: 16),
                label: Text(
                  _depositReceiptBytes != null
                      ? 'تغيير صورة إيصال التحويل ✓'
                      : 'إرفاق صورة إيصال التحويل (اختياري)',
                ),
              ),
              if (_depositReceiptBytes != null) ...[
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: Image.memory(
                    _depositReceiptBytes!,
                    width: 44,
                    height: 44,
                    fit: BoxFit.cover,
                  ),
                ),
                IconButton(
                  tooltip: 'إزالة الإيصال',
                  onPressed: () => setState(() {
                    _depositReceiptBytes = null;
                    _depositReceiptDataUri = null;
                  }),
                  icon: const Icon(LucideIcons.x, size: 16),
                ),
              ],
            ],
          ),
          const SizedBox(height: 12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: RahalGradientButton(
              label: 'تم — إرسال طلب الإيداع',
              icon: LucideIcons.checkCircle,
              onPressed: _submitDeposit,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPayoutRequestCard(FinancialConfigModel? config) {
    final minAmt = config?.minPayoutAmountEgp ?? 100;
    MetaOptionsModel? metaOptions;
    try {
      metaOptions = context.watch<MetaCubit>().state.maybeOptions;
    } catch (_) {}
    final payoutMethods = metaOptions?.payoutMethods ?? const [];
    final safePayoutMethod = payoutMethods.any((m) => m.value == _payoutMethod)
        ? _payoutMethod
        : (payoutMethods.isNotEmpty ? payoutMethods.first.value : null);

    return RahalLuxuryCard(
      padding: const EdgeInsets.all(16),
      borderColor: AppTheme.successBorder,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(LucideIcons.arrowUpRight, color: AppTheme.successColor),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'طلب سحب رصيد من المحفظة (الحد الأدنى ${minAmt.toStringAsFixed(0)} ج.م)',
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          const Text(
            'أدخل المبلغ ورقم الهاتف أو الحساب المراد التحويل إليه ثم اضغط "تم" لتسجيل طلب السحب.',
            style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              SizedBox(
                width: 180,
                child: TextField(
                  controller: _payoutAmountCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'مبلغ السحب (ج.م)',
                    hintText: '1000',
                    isDense: true,
                  ),
                ),
              ),
              SizedBox(
                width: 220,
                child: DropdownButtonFormField<String>(
                  initialValue: safePayoutMethod,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'طريقة السحب',
                    isDense: true,
                  ),
                  hint: const Text('جاري التحميل...'),
                  items: payoutMethods
                      .map(
                        (m) => DropdownMenuItem<String>(
                          value: m.value,
                          child: Text(m.labelAr),
                        ),
                      )
                      .toList(),
                  onChanged: payoutMethods.isEmpty
                      ? null
                      : (v) => setState(() => _payoutMethod = v ?? _payoutMethod),
                ),
              ),
              SizedBox(
                width: 240,
                child: TextField(
                  controller: _payoutAccountCtrl,
                  decoration: const InputDecoration(
                    labelText: 'حساب التحويل / الهاتف',
                    hintText: 'name@instapay أو 010...',
                    isDense: true,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: RahalGradientButton(
              label: 'تم — إرسال طلب السحب',
              icon: LucideIcons.send,
              gradient: AppTheme.brandAccentGradient,
              onPressed: _submitPayout,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLedgerSection(List<WalletLedgerEntryModel> entries) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'سجل القيود المالية (${entries.length})',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 10),
        if (entries.isEmpty)
          const EmptyStateWidget(
            icon: LucideIcons.receiptText,
            title: 'لا توجد قيود محاسبية مسجلة حتى الآن',
          )
        else
          ...entries.map(
            (e) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: RahalLuxuryCard(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      decoration: BoxDecoration(
                        color: e.isCredit
                            ? AppTheme.successTint
                            : AppTheme.errorTint,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(
                        e.isCredit
                            ? LucideIcons.arrowDownLeft
                            : LucideIcons.arrowUpRight,
                        color: e.isCredit
                            ? AppTheme.successColor
                            : AppTheme.errorColor,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            e.descriptionAr.isNotEmpty
                                ? e.descriptionAr
                                : _ledgerTypeLabelAr(e.type),
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            '${e.createdAt} • الرصيد بعد العملية: ${_formatEgp(e.balanceAfterEgp)} ج.م',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '${e.isCredit ? '+' : '-'}${_formatEgp(e.amountEgp)} ج.م',
                      style: TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w800,
                        color: e.isCredit
                            ? AppTheme.successColor
                            : AppTheme.errorColor,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildDepositHistorySection(List<WalletDepositRequestModel> deposits) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'سجل طلبات الإيداع (${deposits.length})',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 10),
        ...deposits.map(
          (d) => Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: RahalLuxuryCard(
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '+${_formatEgp(d.amountEgp)} ج.م • ${d.method}',
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '${d.senderIdentifier} • ${d.createdAt}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                        if ((d.adminNotes ?? '').isNotEmpty)
                          Text(
                            'ملاحظة التنفيذ: ${d.adminNotes}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.primaryDark,
                            ),
                          ),
                      ],
                    ),
                  ),
                  RahalTrustBadge(
                    variant: d.status == 'PAID' || d.status == 'APPROVED'
                        ? RahalBadgeVariant.verified
                        : d.status == 'REJECTED'
                            ? RahalBadgeVariant.error
                            : RahalBadgeVariant.warning,
                    label: _requestStatusLabelAr(d.status),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPayoutHistorySection(List<WalletPayoutRequestModel> payouts) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'سجل طلبات السحب (${payouts.length})',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 10),
        ...payouts.map(
          (p) => Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: RahalLuxuryCard(
              padding: const EdgeInsets.all(14),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${_formatEgp(p.amountEgp)} ج.م • ${p.method}',
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '${p.accountIdentifier} • ${p.createdAt}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTheme.textSecondary,
                          ),
                        ),
                        if ((p.adminNotes ?? '').isNotEmpty)
                          Text(
                            'ملاحظة التنفيذ: ${p.adminNotes}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppTheme.primaryDark,
                            ),
                          ),
                      ],
                    ),
                  ),
                  RahalTrustBadge(
                    variant: p.status == 'PAID' || p.status == 'APPROVED'
                        ? RahalBadgeVariant.verified
                        : p.status == 'REJECTED'
                            ? RahalBadgeVariant.error
                            : RahalBadgeVariant.warning,
                    label: _requestStatusLabelAr(p.status),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _WalletKpiTile extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color color;
  final Color bg;

  const _WalletKpiTile({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
    required this.bg,
  });

  @override
  Widget build(BuildContext context) {
    return RahalLuxuryCard(
      padding: const EdgeInsets.all(14),
      backgroundColor: bg,
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: color, size: 22),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: AppTheme.textSecondary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  value,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: color,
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
