import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/utils/app_helpers.dart';
import '../../../core/widgets/rahal_ui_components.dart';
import '../data/host_contracts_handover_data.dart';
import '../logic/host_contracts_handover_cubit.dart';

// --- Merged from sanitized_chat_widget.dart ---
// مكوّن واجهة مخصص لميزة الاستفسارات والشات المحمي قبل الحجز (SanitizedChatWidget): جزء منظم ومستقل لتسهيل قراءة الشاشات وصيانتها.



/// ودجت المحادثة المطهرة الآمنة قبل الحجز (`frontend/src/components/widgets/SanitizedChatWidget.tsx`).
/// Enforces real-time ChatSanitizer inspection blocking phone numbers & off-platform links.
class SanitizedChatWidget extends StatefulWidget {
  final String propertyId;
  final String hostId;
  final String hostName;
  final String currentUserId;

  const SanitizedChatWidget({
    super.key,
    required this.propertyId,
    required this.hostId,
    required this.hostName,
    required this.currentUserId,
  });

  @override
  State<SanitizedChatWidget> createState() => _SanitizedChatWidgetState();
}

class _SanitizedChatWidgetState extends State<SanitizedChatWidget> {
  final _msgCtrl = TextEditingController();
  late final InquiryCubit _chatCubit;
  Timer? _pollTimer;
  String? _selectedGuestId;
  bool _sending = false;
  ChatSanitizationInspection _inspection =
      const ChatSanitizationInspection(isClean: true);

  bool get _isHostViewer => widget.currentUserId == widget.hostId;

  @override
  void initState() {
    super.initState();
    _chatCubit = InquiryCubit(context.read<InquiryCubit>().repository);
    _chatCubit.loadPropertyInquiries(
      widget.propertyId,
      guestId: _selectedGuestId,
    );
    _pollTimer = Timer.periodic(
      const Duration(seconds: 15),
      (_) {
        if (!mounted) return;
        _chatCubit.loadPropertyInquiries(
          widget.propertyId,
          guestId: _selectedGuestId,
          silent: true,
        );
      },
    );
  }

  @override
  void didUpdateWidget(covariant SanitizedChatWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.propertyId != widget.propertyId ||
        oldWidget.currentUserId != widget.currentUserId) {
      _selectedGuestId = null;
      _chatCubit.loadPropertyInquiries(widget.propertyId);
    }
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _msgCtrl.dispose();
    _chatCubit.close();
    super.dispose();
  }

  void _onTextChanged(String val) {
    final result = ChatSanitizer.inspectInquiryMessage(val);
    setState(() => _inspection = result);
  }

  String? _resolveReceiverId(List<InquiryMessageModel> msgs) {
    if (!_isHostViewer) {
      return widget.hostId;
    }
    if (_selectedGuestId != null &&
        _selectedGuestId!.isNotEmpty &&
        _selectedGuestId != widget.currentUserId) {
      return _selectedGuestId;
    }
    for (final m in msgs.reversed) {
      if (m.senderId.isNotEmpty && m.senderId != widget.hostId) {
        return m.senderId;
      }
      if (m.receiverId.isNotEmpty && m.receiverId != widget.hostId) {
        return m.receiverId;
      }
    }
    return null;
  }

  Future<void> _send() async {
    final txt = _msgCtrl.text.trim();
    if (txt.isEmpty || _sending) return;
    final currentMsgs = _chatCubit.state is InquirySuccess
        ? (_chatCubit.state as InquirySuccess).messages
        : const <InquiryMessageModel>[];
    final receiverId = _resolveReceiverId(currentMsgs);
    if (_isHostViewer && (receiverId == null || receiverId.isEmpty)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('اختر محادثة مستأجر أولاً قبل إرسال الرد.'),
          backgroundColor: AppTheme.warningColor,
        ),
      );
      return;
    }

    final check = ChatSanitizer.inspectInquiryMessage(txt);
    setState(() {
      _inspection = check;
    });
    if (!check.isClean) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              check.warningMessageAr ??
                  'ممنوع مشاركة أرقام الهاتف أو الروابط الخارجية في المحادثة قبل الحجز — يرجى تعديل نص الرسالة.',
            ),
            backgroundColor: AppTheme.warningColor,
          ),
        );
      return;
    }
    setState(() => _sending = true);

    try {
      final err = await _chatCubit.sendInquiry(
        propertyId: widget.propertyId,
        messageText: txt,
        receiverId: receiverId,
        guestId: _isHostViewer ? null : widget.currentUserId,
      );
      if (!mounted) return;
      if (err != null) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(err),
              backgroundColor: AppTheme.errorColor,
            ),
          );
        return;
      }
      _msgCtrl.clear();
      setState(() => _inspection = const ChatSanitizationInspection(isClean: true));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider<InquiryCubit>.value(
      value: _chatCubit,
      child: RahalLuxuryCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(LucideIcons.shieldCheck, color: AppTheme.primaryColor),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _isHostViewer
                            ? 'صندوق محادثات المستأجرين لهذه الوحدة'
                            : 'محادثة استفسار آمنة مع ${widget.hostName}',
                        style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const Text(
                        'محمية بجدار حماية يمنع تداول أرقام الهواتف أو التحويلات الخارجية قبل تأكيد الحجز',
                        style: TextStyle(
                          fontSize: 11,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'تحديث الرسائل',
                  onPressed: () => _chatCubit.loadPropertyInquiries(
                    widget.propertyId,
                    guestId: _selectedGuestId,
                  ),
                  icon: const Icon(LucideIcons.refreshCw, size: 20),
                ),
              ],
            ),
            const Divider(height: 18),
            BlocBuilder<InquiryCubit, InquiryState>(
              builder: (context, state) {
                if (state is InquiryInitial || state is InquiryLoading) {
                  return const Padding(
                    padding: EdgeInsets.symmetric(vertical: 16),
                    child: LoadingWidget(message: 'جاري تحميل الرسائل...'),
                  );
                }
                if (state is InquiryError) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: ErrorStateWidget(
                      message: state.message,
                      onRetry: () => _chatCubit.loadPropertyInquiries(
                        widget.propertyId,
                        guestId: _selectedGuestId,
                      ),
                    ),
                  );
                }
                if (state is InquiryEmpty) {
                  return const Padding(
                    padding: EdgeInsets.symmetric(vertical: 14),
                    child: Text(
                      'لا توجد رسائل استفسار بعد. اسأل المضيف عن التفاصيل المتاحة بأمان.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12.5,
                        color: AppTheme.textSecondary,
                      ),
                    ),
                  );
                }

                final msgs = (state as InquirySuccess).messages;
                final guestThreads = <String, String>{};
                if (_isHostViewer) {
                  for (final m in msgs) {
                    final gid = m.senderId != widget.hostId
                        ? m.senderId
                        : m.receiverId != widget.hostId
                            ? m.receiverId
                            : '';
                    if (gid.isEmpty) continue;
                    guestThreads[gid] ??=
                        m.senderId == gid ? m.senderName : (m.receiverName ?? 'مستأجر');
                  }
                }
                final activeGuestId = _isHostViewer
                    ? (_selectedGuestId != null && guestThreads.containsKey(_selectedGuestId)
                        ? _selectedGuestId
                        : (guestThreads.isNotEmpty ? guestThreads.keys.first : null))
                    : null;
                final visibleMsgs = _isHostViewer && activeGuestId != null
                    ? msgs
                        .where(
                          (m) =>
                              m.senderId == activeGuestId ||
                              m.receiverId == activeGuestId,
                        )
                        .toList()
                    : msgs;

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_isHostViewer && guestThreads.isNotEmpty) ...[
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: guestThreads.entries.map((entry) {
                          return ChoiceChip(
                            label: Text(entry.value),
                            selected: activeGuestId == entry.key,
                            onSelected: (_) {
                              setState(() => _selectedGuestId = entry.key);
                              _chatCubit.loadPropertyInquiries(
                                widget.propertyId,
                                silent: true,
                              );
                            },
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 10),
                    ],
                    ...visibleMsgs.map((m) {
                      final isMe = m.senderId == widget.currentUserId;
                      return Align(
                        alignment: isMe
                            ? AlignmentDirectional.centerEnd
                            : AlignmentDirectional.centerStart,
                        child: Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(11),
                          constraints: const BoxConstraints(maxWidth: 480),
                          decoration: BoxDecoration(
                            color: m.isFlagged
                                ? AppTheme.errorTint
                                : isMe
                                    ? AppTheme.primaryLight
                                    : AppTheme.scaffoldBackground,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: m.isFlagged
                                  ? AppTheme.errorBorder
                              : isMe
                                  ? AppTheme.borderSkyStrong
                                  : AppTheme.slateBorder,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${m.senderName} • ${m.createdAt}',
                            style: const TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.textSecondary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            m.messageText,
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                              color: m.isFlagged
                                  ? AppTheme.errorColor
                                  : AppTheme.textPrimary,
                            ),
                          ),
                          if (m.isFlagged && (m.flaggedReason ?? '').isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                'تم التصفية: ${m.flaggedReason}',
                                style: const TextStyle(
                                  fontSize: 10.5,
                                  color: AppTheme.errorColor,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  );
                }),
                  ],
                );
              },
            ),
          if (!_inspection.isClean) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: AppTheme.errorTint,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppTheme.errorBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _inspection.warningTitleAr ?? 'مخالفة سياسة التراسل الآمن',
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: AppTheme.errorColor,
                    ),
                  ),
                  if ((_inspection.warningMessageAr ?? '').isNotEmpty) ...[
                    const SizedBox(height: 3),
                    Text(
                      _inspection.warningMessageAr!,
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _msgCtrl,
                  enabled: !_sending,
                  onChanged: _onTextChanged,
                  onSubmitted: (_) => _send(),
                  decoration: const InputDecoration(
                    hintText: 'اكتب استفسارك حول الغرفة أو المرافق...',
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton.icon(
                onPressed: _sending ? null : _send,
                icon: _sending
                    ? const SizedBox(
                        width: 15,
                        height: 15,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(LucideIcons.send, size: 17),
                label: Text(_sending ? 'جارٍ...' : 'إرسال'),
              ),
            ],
          ),
        ],
      ),
      ),
    );
  }
}
