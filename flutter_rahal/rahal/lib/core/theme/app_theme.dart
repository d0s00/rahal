// نظام الهوية البصرية والألوان لتطبيق رحال: بيوحد خط Cairo، الظلال، الأزرار،
// وحقول الإدخال لكل الشاشات بطابع نظيف ومتجاوب متوافق مع العربية (RTL).
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// نظام التصميم الموحد لتطبيق رحال — مستخرج بدقة من واجهة React (`frontend/tailwind.config.ts`).
/// Exact design system tokens extracted from the Rahal Next.js/Tailwind frontend.
class AppTheme {
  AppTheme._();

  // -------------------- Brand & Semantic Palette --------------------
  /// rahal.sky (`#0284C7`)
  static const Color primaryColor = Color(0xFF0284C7);

  /// rahal.ocean (`#0369A1`)
  static const Color primaryDark = Color(0xFF0369A1);

  /// rahal.deep (`#075985`)
  static const Color primaryDeep = Color(0xFF075985);

  /// rahal.ice (`#F0F9FF`)
  static const Color iceBackground = Color(0xFFF0F9FF);

  /// rahal.mint / sky-100 (`#E0F2FE`)
  static const Color primaryLight = Color(0xFFE0F2FE);

  /// sky-200 (`#BAE6FD`)
  static const Color borderSkyStrong = Color(0xFFBAE6FD);

  /// sky-300 / sky-400 accent (`#38BDF8`)
  static const Color skyAccent = Color(0xFF38BDF8);

  /// rahal.charcoal (`#0F172A`)
  static const Color textPrimary = Color(0xFF0F172A);

  /// rahal.slate (`#64748B`)
  static const Color textSecondary = Color(0xFF64748B);

  /// Body background (`#F8FAFC`)
  static const Color scaffoldBackground = Color(0xFFF8FAFC);

  /// Card surface (`#FFFFFF`)
  static const Color surfaceColor = Color(0xFFFFFFFF);

  /// Default card border (`sky-100`: `#E0F2FE`)
  static const Color borderColor = Color(0xFFE0F2FE);

  /// Subtle slate border (`#E2E8F0`)
  static const Color slateBorder = Color(0xFFE2E8F0);

  /// Refined signature tokens (Apple HIG + Material 3 Expressive)
  static const Color brandMidnight = Color(0xFF0B1120);
  static const Color brandIndigo = Color(0xFF0C4A6E);
  static const Color brandTeal = Color(0xFF0D9488);
  static const Color surfaceSubtle = Color(0xFFF1F5F9);

  /// Unified Design System Radius Scale
  static const double radiusSm = 12.0;
  static const double radiusMd = 14.0;
  static const double radiusLg = 16.0;
  static const double radiusXl = 24.0;
  static const double radiusPill = 999.0;

  // -------------------- Status Colors --------------------
  /// rahal.emerald (`#059669`)
  static const Color successColor = Color(0xFF059669);
  static const Color successTint = Color(0xFFECFDF5);
  static const Color successBorder = Color(0xFFA7F3D0);

  /// rahal.amber (`#D97706`)
  static const Color warningColor = Color(0xFFD97706);
  static const Color warningTint = Color(0xFFFFFBEB);
  static const Color warningBorder = Color(0xFFFDE68A);

  /// rose-600 (`#E11D48`)
  static const Color errorColor = Color(0xFFE11D48);
  static const Color errorTint = Color(0xFFFFF1F2);
  static const Color errorBorder = Color(0xFFFECDD3);

  // -------------------- Gradients & Shadows --------------------
  static const LinearGradient headerBannerGradient = LinearGradient(
    colors: [brandMidnight, brandIndigo, primaryDark],
    stops: [0.0, 0.55, 1.0],
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
  );

  static const LinearGradient heroGradient = LinearGradient(
    colors: [Color(0xFFE0F2FE), Color(0xFFF0F9FF), scaffoldBackground],
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
  );

  static const LinearGradient primaryButtonGradient = LinearGradient(
    colors: [Color(0xFF0EA5E9), primaryColor, primaryDark],
    stops: [0.0, 0.45, 1.0],
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
  );

  static const LinearGradient brandAccentGradient = LinearGradient(
    colors: [Color(0xFF0EA5E9), primaryColor, successColor],
    stops: [0.0, 0.5, 1.0],
    begin: Alignment.centerRight,
    end: Alignment.centerLeft,
  );

  static const LinearGradient brandEmblemGradient = LinearGradient(
    colors: [Color(0xFF0EA5E9), primaryColor, brandTeal],
    stops: [0.0, 0.52, 1.0],
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
  );

  /// Dual-layer Apple/Stripe surface elevation (tight contact + soft ambient)
  static List<BoxShadow> get luxuryShadow => [
        BoxShadow(
          color: textPrimary.withValues(alpha: 0.035),
          blurRadius: 8,
          offset: const Offset(0, 2),
        ),
        BoxShadow(
          color: primaryColor.withValues(alpha: 0.075),
          blurRadius: 26,
          spreadRadius: -4,
          offset: const Offset(0, 12),
        ),
      ];

  /// Elevated hover / interactive card shadow
  static List<BoxShadow> get elevatedShadow => [
        BoxShadow(
          color: textPrimary.withValues(alpha: 0.05),
          blurRadius: 12,
          offset: const Offset(0, 4),
        ),
        BoxShadow(
          color: primaryColor.withValues(alpha: 0.13),
          blurRadius: 32,
          spreadRadius: -4,
          offset: const Offset(0, 16),
        ),
      ];

  /// Crisp oceanic glow for primary CTA buttons
  static List<BoxShadow> get buttonGlowShadow => [
        BoxShadow(
          color: primaryDark.withValues(alpha: 0.22),
          blurRadius: 14,
          spreadRadius: -2,
          offset: const Offset(0, 6),
        ),
        BoxShadow(
          color: textPrimary.withValues(alpha: 0.06),
          blurRadius: 4,
          offset: const Offset(0, 2),
        ),
      ];

  static ThemeData get lightTheme {
    final base = ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: primaryColor,
        primary: primaryColor,
        secondary: primaryDark,
        surface: surfaceColor,
        error: errorColor,
        brightness: Brightness.light,
      ),
      scaffoldBackgroundColor: scaffoldBackground,
    );

    final textTheme = GoogleFonts.cairoTextTheme(base.textTheme).apply(
      bodyColor: textPrimary,
      displayColor: textPrimary,
    );

    return base.copyWith(
      canvasColor: surfaceColor,
      textTheme: textTheme,
      primaryTextTheme: textTheme,
      iconTheme: const IconThemeData(color: textPrimary),
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
      dropdownMenuTheme: DropdownMenuThemeData(
        textStyle: GoogleFonts.cairo(
          fontSize: 13.5,
          fontWeight: FontWeight.w700,
          color: textPrimary,
        ),
        menuStyle: MenuStyle(
          backgroundColor: WidgetStateProperty.all(surfaceColor),
          surfaceTintColor: WidgetStateProperty.all(Colors.transparent),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: surfaceColor,
        surfaceTintColor: Colors.transparent,
        textStyle: GoogleFonts.cairo(
          fontSize: 13.5,
          fontWeight: FontWeight.w700,
          color: textPrimary,
        ),
      ),
      listTileTheme: ListTileThemeData(
        textColor: textPrimary,
        iconColor: textPrimary,
        titleTextStyle: GoogleFonts.cairo(
          fontSize: 14,
          fontWeight: FontWeight.w700,
          color: textPrimary,
        ),
        subtitleTextStyle: GoogleFonts.cairo(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: textSecondary,
        ),
      ),
      datePickerTheme: DatePickerThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        headerBackgroundColor: primaryColor,
        headerForegroundColor: Colors.white,
        dayForegroundColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return Colors.white;
          if (states.contains(WidgetState.disabled)) {
            return textSecondary.withValues(alpha: 0.45);
          }
          return textPrimary;
        }),
        yearForegroundColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return Colors.white;
          return textPrimary;
        }),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: surfaceColor,
        foregroundColor: textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0.5,
        surfaceTintColor: Colors.transparent,
        centerTitle: false,
        titleTextStyle: GoogleFonts.cairo(
          fontSize: 17,
          fontWeight: FontWeight.w800,
          color: textPrimary,
        ),
        iconTheme: const IconThemeData(color: textPrimary),
      ),
      cardTheme: CardThemeData(
        color: surfaceColor,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(radiusXl),
          side: const BorderSide(color: slateBorder, width: 1.0),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        isDense: true,
        fillColor: surfaceColor,
        hoverColor: iceBackground.withValues(alpha: 0.45),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusMd),
          borderSide: const BorderSide(color: slateBorder, width: 1.2),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusMd),
          borderSide: const BorderSide(color: slateBorder, width: 1.2),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusMd),
          borderSide: const BorderSide(color: primaryColor, width: 2.0),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusMd),
          borderSide: const BorderSide(color: errorColor, width: 1.3),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(radiusMd),
          borderSide: const BorderSide(color: errorColor, width: 2.0),
        ),
        labelStyle: GoogleFonts.cairo(
          color: textPrimary,
          fontSize: 13,
          fontWeight: FontWeight.w700,
        ),
        hintStyle: GoogleFonts.cairo(
          color: textSecondary.withValues(alpha: 0.78),
          fontSize: 12.5,
          fontWeight: FontWeight.w500,
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primaryColor,
          foregroundColor: Colors.white,
          disabledBackgroundColor: slateBorder,
          disabledForegroundColor: textSecondary,
          elevation: 0,
          shadowColor: primaryColor.withValues(alpha: 0.25),
          minimumSize: const Size(0, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusMd),
          ),
          textStyle: GoogleFonts.cairo(
            fontSize: 13.5,
            fontWeight: FontWeight.w800,
          ),
        ).copyWith(
          overlayColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.pressed)) {
              return Colors.white.withValues(alpha: 0.16);
            }
            if (states.contains(WidgetState.hovered)) {
              return Colors.white.withValues(alpha: 0.08);
            }
            return null;
          }),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: textPrimary,
          disabledForegroundColor: textSecondary.withValues(alpha: 0.55),
          side: const BorderSide(color: slateBorder, width: 1.3),
          backgroundColor: surfaceColor,
          minimumSize: const Size(0, 46),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusMd),
          ),
          textStyle: GoogleFonts.cairo(
            fontSize: 13,
            fontWeight: FontWeight.w700,
          ),
        ).copyWith(
          side: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) {
              return BorderSide(color: slateBorder.withValues(alpha: 0.7));
            }
            if (states.contains(WidgetState.hovered) ||
                states.contains(WidgetState.focused)) {
              return const BorderSide(color: primaryColor, width: 1.4);
            }
            return const BorderSide(color: borderSkyStrong, width: 1.25);
          }),
          overlayColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.pressed)) {
              return primaryColor.withValues(alpha: 0.08);
            }
            if (states.contains(WidgetState.hovered)) {
              return iceBackground.withValues(alpha: 0.85);
            }
            return null;
          }),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: primaryColor,
          foregroundColor: Colors.white,
          disabledBackgroundColor: slateBorder,
          disabledForegroundColor: textSecondary,
          elevation: 0,
          minimumSize: const Size(0, 46),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusMd),
          ),
          textStyle: GoogleFonts.cairo(
            fontSize: 13.5,
            fontWeight: FontWeight.w800,
          ),
        ).copyWith(
          overlayColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.pressed)) {
              return Colors.white.withValues(alpha: 0.16);
            }
            if (states.contains(WidgetState.hovered)) {
              return Colors.white.withValues(alpha: 0.08);
            }
            return null;
          }),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: primaryDark,
          minimumSize: const Size(0, 40),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          textStyle: GoogleFonts.cairo(
            fontSize: 13,
            fontWeight: FontWeight.w700,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radiusSm),
          ),
        ),
      ),
      chipTheme: base.chipTheme.copyWith(
        backgroundColor: surfaceColor,
        selectedColor: primaryColor,
        secondarySelectedColor: primaryColor,
        disabledColor: surfaceSubtle,
        surfaceTintColor: Colors.transparent,
        checkmarkColor: Colors.white,
        iconTheme: const IconThemeData(color: primaryColor, size: 15),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        labelPadding: const EdgeInsets.symmetric(horizontal: 4),
        labelStyle: GoogleFonts.cairo(
          fontSize: 12,
          fontWeight: FontWeight.w700,
          color: WidgetStateColor.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) {
              return textSecondary.withValues(alpha: 0.65);
            }
            if (states.contains(WidgetState.selected)) {
              return Colors.white;
            }
            return textPrimary;
          }),
        ),
        secondaryLabelStyle: GoogleFonts.cairo(
          fontSize: 12,
          fontWeight: FontWeight.w800,
          color: Colors.white,
        ),
        side: const BorderSide(color: borderSkyStrong),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            return states.contains(WidgetState.selected)
                ? primaryColor
                : surfaceColor;
          }),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            return states.contains(WidgetState.selected)
                ? Colors.white
                : textPrimary;
          }),
          side: WidgetStateProperty.all(
            const BorderSide(color: borderSkyStrong, width: 1.2),
          ),
          textStyle: WidgetStateProperty.all(
            GoogleFonts.cairo(fontSize: 12.5, fontWeight: FontWeight.w700),
          ),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: const BorderSide(color: borderColor),
        ),
        titleTextStyle: GoogleFonts.cairo(
          fontSize: 18,
          fontWeight: FontWeight.w800,
          color: textPrimary,
        ),
        contentTextStyle: GoogleFonts.cairo(
          fontSize: 13.5,
          fontWeight: FontWeight.w500,
          color: textSecondary,
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: textPrimary,
        contentTextStyle: GoogleFonts.cairo(
          fontSize: 13,
          fontWeight: FontWeight.w700,
          color: Colors.white,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        indicatorColor: primaryLight,
        elevation: 0,
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final isSelected = states.contains(WidgetState.selected);
          return IconThemeData(
            color: isSelected ? primaryColor : textSecondary,
          );
        }),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final isSelected = states.contains(WidgetState.selected);
          return GoogleFonts.cairo(
            fontSize: 10.5,
            fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
            color: isSelected ? primaryColor : textSecondary,
          );
        }),
      ),
      dividerTheme: const DividerThemeData(color: borderColor, thickness: 1),
    );
  }
}
