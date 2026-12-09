import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../core/network/dio_client.dart';
import '../data/wallet_disputes_verify_data.dart';

// --- Merged from wallet_cubit.dart ---
// --- Merged from wallet_state.dart ---
// حالات الواجهة (Sealed States) لميزة المحفظة المالية والإيداع والسحب (WalletState, WalletInitial, WalletLoading, WalletSuccess): Initial و Loading و Success و Empty و Error.

/// آلة الحالات الخماسية لوحدة المحفظة والضمان المالي:
/// Initial | Loading | Success | Empty | Error
sealed class WalletState {
  const WalletState();
}

class WalletInitial extends WalletState {
  const WalletInitial();
}

class WalletLoading extends WalletState {
  const WalletLoading();
}

class WalletSuccess extends WalletState {
  final WalletSummaryModel summary;
  final FinancialConfigModel? financialConfig;
  final String? actionMessage;
  final bool isActionError;

  const WalletSuccess({
    required this.summary,
    this.financialConfig,
    this.actionMessage,
    this.isActionError = false,
  });
}

class WalletEmpty extends WalletState {
  const WalletEmpty();
}

class WalletError extends WalletState {
  final String message;

  const WalletError(this.message);
}

// --- Merged from wallet_cubit.dart ---
// إدارة الحالة (Cubit) لميزة المحفظة المالية والإيداع والسحب (WalletCubit): بينسق التحميل والعمليات ويبعت الحالة الجديدة للشاشات.


/// Manages user wallet balance, escrow summary, deposit requests, and host payouts
/// using standard Cubit states (Initial -> Loading -> Success / Error).
class WalletCubit extends Cubit<WalletState> {
  final WalletRepository _repository;
  bool _isMutating = false;

  static const double minDepositEgp = 50.0;
  static const double maxDepositEgp = 200000.0;

  WalletCubit(this._repository) : super(const WalletInitial());

  @override
  void emit(WalletState state) {
    if (!isClosed) super.emit(state);
  }

  Future<void> loadWallet({String? actionMessage}) async {
    emit(const WalletLoading());
    try {
      final results = await Future.wait<dynamic>([
        _repository.getMyWallet(),
        _repository.getFinancialConfig(),
      ]);
      final summary = results[0] as WalletSummaryModel;
      final config = results[1] as FinancialConfigModel;

      emit(
        WalletSuccess(
          summary: summary,
          financialConfig: config,
          actionMessage: actionMessage,
        ),
      );
    } catch (e) {
      emit(WalletError(DioClient.extractErrorMessage(e)));
    }
  }

  Future<bool> _runMutation(
    Future<void> Function() action, {
    required String successMessage,
  }) async {
    if (_isMutating || state is WalletLoading) return false;
    _isMutating = true;
    final prev = state;
    emit(const WalletLoading());
    try {
      await action();
      if (isClosed) return false;
      await loadWallet(actionMessage: successMessage);
      return true;
    } catch (e) {
      if (prev is WalletSuccess) {
        emit(
          WalletSuccess(
            summary: prev.summary,
            financialConfig: prev.financialConfig,
            actionMessage: DioClient.extractErrorMessage(e),
            isActionError: true,
          ),
        );
      } else {
        emit(WalletError(DioClient.extractErrorMessage(e)));
      }
      return false;
    } finally {
      _isMutating = false;
    }
  }

  Future<bool> deposit({
    required double amountEgp,
    required String paymentMethod,
    String? referenceIdentifier,
    String? receiptUrl,
  }) async {
    final sender = (referenceIdentifier ?? '').trim();
    if (amountEgp < minDepositEgp || amountEgp > maxDepositEgp) {
      final prev = state;
      const msg = 'مبلغ طلب الإيداع يجب أن يكون بين 50 و 200,000 ج.م.';
      if (prev is WalletSuccess) {
        emit(
          WalletSuccess(
            summary: prev.summary,
            financialConfig: prev.financialConfig,
            actionMessage: msg,
            isActionError: true,
          ),
        );
      }
      return false;
    }
    if (sender.length < 3) {
      final prev = state;
      const msg = 'يرجى إدخال رقم الهاتف أو الحساب المحوّل منه لإتمام الطلب.';
      if (prev is WalletSuccess) {
        emit(
          WalletSuccess(
            summary: prev.summary,
            financialConfig: prev.financialConfig,
            actionMessage: msg,
            isActionError: true,
          ),
        );
      }
      return false;
    }
    return _runMutation(
      () => _repository.deposit(
        amountEgp: amountEgp,
        paymentMethod: paymentMethod,
        referenceIdentifier: sender,
        receiptUrl: receiptUrl,
      ),
      successMessage:
          'تم عمل طلب إيداع بمبلغ ${amountEgp.toStringAsFixed(0)} ج.م بنجاح',
    );
  }

  Future<bool> requestPayout({
    required double amountEgp,
    required String method,
    required String accountIdentifier,
  }) async {
    final prev = state;
    final minPayout = prev is WalletSuccess
        ? (prev.financialConfig?.minPayoutAmountEgp ?? 100.0)
        : 100.0;
    if (amountEgp < minPayout || accountIdentifier.trim().isEmpty) {
      if (prev is WalletSuccess) {
        emit(
          WalletSuccess(
            summary: prev.summary,
            financialConfig: prev.financialConfig,
            actionMessage:
                'أدخل مبلغ سحب لا يقل عن ${minPayout.toStringAsFixed(0)} ج.م وبيانات الحساب المستلم.',
            isActionError: true,
          ),
        );
      }
      return false;
    }
    if (prev is WalletSuccess && amountEgp > prev.summary.availableBalance) {
      emit(
        WalletSuccess(
          summary: prev.summary,
          financialConfig: prev.financialConfig,
          actionMessage: 'مبلغ السحب يتجاوز الرصيد المتاح في المحفظة.',
          isActionError: true,
        ),
      );
      return false;
    }
    return _runMutation(
      () => _repository.requestPayout(
        amountEgp: amountEgp,
        method: method,
        accountIdentifier: accountIdentifier,
      ),
      successMessage:
          'تم عمل طلب سحب بمبلغ ${amountEgp.toStringAsFixed(0)} ج.م بنجاح',
    );
  }

  void clear() => emit(const WalletInitial());
}
