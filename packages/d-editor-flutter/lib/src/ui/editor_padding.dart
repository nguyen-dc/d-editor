import 'package:flutter/widgets.dart';

/// Default minimum container width (in logical pixels) for the medium padding
/// tier. Mirrors Web `DEFAULT_EDITOR_PADDING_BREAKPOINTS.medium`.
const double defaultEditorPaddingMediumBreakpoint = 640.0;

/// Default minimum container width (in logical pixels) for the wide padding
/// tier. Mirrors Web `DEFAULT_EDITOR_PADDING_BREAKPOINTS.wide`.
const double defaultEditorPaddingWideBreakpoint = 960.0;

/// Default minimum container width (in logical pixels) for the extra-wide
/// padding tier. Mirrors Web `DEFAULT_EDITOR_PADDING_BREAKPOINTS.extraWide`.
const double defaultEditorPaddingExtraWideBreakpoint = 1300.0;

/// Default outer padding for compact containers (`< 640px`).
const EdgeInsets defaultEditorPaddingCompact = EdgeInsets.symmetric(
  vertical: 16,
  horizontal: 32,
);

/// Default outer padding for medium containers (`640px–959px`).
const EdgeInsets defaultEditorPaddingMedium = EdgeInsets.symmetric(
  vertical: 24,
  horizontal: 40,
);

/// Default outer padding for wide containers (`960px–1299px`).
const EdgeInsets defaultEditorPaddingWide = EdgeInsets.symmetric(
  vertical: 32,
  horizontal: 64,
);

/// Default outer padding for extra-wide containers (`>= 1300px`).
const EdgeInsets defaultEditorPaddingExtraWide = EdgeInsets.symmetric(
  vertical: 40,
  horizontal: 112,
);

/// Outer padding configuration for [DEditorView] and [DEditorViewer].
///
/// By default ([DEditorPadding.defaults]), padding adapts to the widget's
/// available container width across four balanced tiers (with enough
/// horizontal room for the floating 6-dot and delete controls in edit mode):
/// - Compact (`< 640`): `EdgeInsets.symmetric(vertical: 16, horizontal: 32)`
/// - Medium (`640..959`): `EdgeInsets.symmetric(vertical: 24, horizontal: 40)`
/// - Wide (`960..1299`): `EdgeInsets.symmetric(vertical: 32, horizontal: 64)`
/// - Extra-wide (`>= 1300`): `EdgeInsets.symmetric(vertical: 40, horizontal: 112)`
@immutable
final class DEditorPadding {
  /// Creates a container-width responsive padding configuration.
  ///
  /// Any omitted tier falls back to the built-in balanced default for that
  /// tier.
  const DEditorPadding.responsive({
    this.compact = defaultEditorPaddingCompact,
    this.medium = defaultEditorPaddingMedium,
    this.wide = defaultEditorPaddingWide,
    this.extraWide = defaultEditorPaddingExtraWide,
    this.mediumBreakpoint = defaultEditorPaddingMediumBreakpoint,
    this.wideBreakpoint = defaultEditorPaddingWideBreakpoint,
    this.extraWideBreakpoint = defaultEditorPaddingExtraWideBreakpoint,
  }) : assert(mediumBreakpoint > 0, 'mediumBreakpoint must be positive'),
       assert(
         wideBreakpoint >= mediumBreakpoint,
         'wideBreakpoint must be >= mediumBreakpoint',
       ),
       assert(
         extraWideBreakpoint >= wideBreakpoint,
         'extraWideBreakpoint must be >= wideBreakpoint',
       );

  /// Creates a fixed padding applied identically across all container widths.
  const DEditorPadding.fixed(EdgeInsetsGeometry padding)
    : compact = padding,
      medium = padding,
      wide = padding,
      extraWide = padding,
      mediumBreakpoint = defaultEditorPaddingMediumBreakpoint,
      wideBreakpoint = defaultEditorPaddingWideBreakpoint,
      extraWideBreakpoint = defaultEditorPaddingExtraWideBreakpoint;

  /// Uniform fixed padding on all four sides.
  factory DEditorPadding.all(double value) =>
      DEditorPadding.fixed(EdgeInsets.all(value));

  /// Symmetric fixed padding.
  factory DEditorPadding.symmetric({
    double vertical = 0.0,
    double horizontal = 0.0,
  }) => DEditorPadding.fixed(
    EdgeInsets.symmetric(vertical: vertical, horizontal: horizontal),
  );

  /// Fixed per-side padding.
  factory DEditorPadding.only({
    double left = 0.0,
    double top = 0.0,
    double right = 0.0,
    double bottom = 0.0,
  }) => DEditorPadding.fixed(
    EdgeInsets.only(left: left, top: top, right: right, bottom: bottom),
  );

  /// Disables built-in outer padding completely.
  static const DEditorPadding zero = DEditorPadding.fixed(EdgeInsets.zero);

  /// Default balanced container-width responsive padding.
  static const DEditorPadding defaults = DEditorPadding.responsive();

  final EdgeInsetsGeometry compact;
  final EdgeInsetsGeometry medium;
  final EdgeInsetsGeometry wide;
  final EdgeInsetsGeometry extraWide;
  final double mediumBreakpoint;
  final double wideBreakpoint;
  final double extraWideBreakpoint;

  /// Whether this configuration varies across container widths.
  bool get isResponsive =>
      compact != medium || medium != wide || wide != extraWide;

  /// Resolves the active padding for a given available container [width].
  EdgeInsetsGeometry resolveForWidth(double width) {
    if (width >= extraWideBreakpoint) {
      return extraWide;
    }
    if (width >= wideBreakpoint) {
      return wide;
    }
    if (width >= mediumBreakpoint) {
      return medium;
    }
    return compact;
  }

  /// Returns a copy with any provided tier or breakpoint replaced.
  DEditorPadding copyWith({
    EdgeInsetsGeometry? compact,
    EdgeInsetsGeometry? medium,
    EdgeInsetsGeometry? wide,
    EdgeInsetsGeometry? extraWide,
    double? mediumBreakpoint,
    double? wideBreakpoint,
    double? extraWideBreakpoint,
  }) {
    return DEditorPadding.responsive(
      compact: compact ?? this.compact,
      medium: medium ?? this.medium,
      wide: wide ?? this.wide,
      extraWide: extraWide ?? this.extraWide,
      mediumBreakpoint: mediumBreakpoint ?? this.mediumBreakpoint,
      wideBreakpoint: wideBreakpoint ?? this.wideBreakpoint,
      extraWideBreakpoint: extraWideBreakpoint ?? this.extraWideBreakpoint,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other is DEditorPadding &&
            other.compact == compact &&
            other.medium == medium &&
            other.wide == wide &&
            other.extraWide == extraWide &&
            other.mediumBreakpoint == mediumBreakpoint &&
            other.wideBreakpoint == wideBreakpoint &&
            other.extraWideBreakpoint == extraWideBreakpoint);
  }

  @override
  int get hashCode => Object.hash(
    compact,
    medium,
    wide,
    extraWide,
    mediumBreakpoint,
    wideBreakpoint,
    extraWideBreakpoint,
  );

  @override
  String toString() {
    if (!isResponsive) {
      return 'DEditorPadding.fixed($compact)';
    }
    return 'DEditorPadding.responsive('
        'compact: $compact, '
        'medium: $medium (>= $mediumBreakpoint), '
        'wide: $wide (>= $wideBreakpoint), '
        'extraWide: $extraWide (>= $extraWideBreakpoint))';
  }
}
