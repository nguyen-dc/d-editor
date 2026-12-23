import 'package:flutter/material.dart';
import 'package:widgetbook/widgetbook.dart';

import 'editor_sandbox_shell.dart';
import 'fixtures.dart';

void main() {
  runApp(const DEditorWidgetbookApp());
}

/// Isolated Widgetbook sandbox backed by `spec/fixtures/valid/` presets.
class DEditorWidgetbookApp extends StatelessWidget {
  const DEditorWidgetbookApp({super.key});

  @override
  Widget build(BuildContext context) {
    return Widgetbook.material(
      addons: <WidgetbookAddon<Object?>>[
        ViewportAddon(Viewports.all),
        MaterialThemeAddon(
          themes: <WidgetbookTheme<ThemeData>>[
            WidgetbookTheme<ThemeData>(
              name: 'Light',
              data: ThemeData.light(useMaterial3: true),
            ),
            WidgetbookTheme<ThemeData>(
              name: 'Dark',
              data: ThemeData.dark(useMaterial3: true),
            ),
          ],
        ),
        TextScaleAddon(),
      ],
      directories: <WidgetbookNode>[
        WidgetbookCategory(
          name: 'Editor',
          children: <WidgetbookNode>[
            WidgetbookComponent(
              name: 'DEditorView (Edit Mode)',
              useCases: validFixturePresets
                  .map(
                    (preset) => WidgetbookUseCase(
                      name: preset.name,
                      builder: (context) => EditorSandboxShell(preset: preset),
                    ),
                  )
                  .toList(growable: false),
            ),
            WidgetbookComponent(
              name: 'DEditorViewer (Read-Only)',
              useCases: validFixturePresets
                  .map(
                    (preset) => WidgetbookUseCase(
                      name: preset.name,
                      builder: (context) => EditorSandboxShell(
                        preset: preset,
                        initialMode: SandboxMode.readOnly,
                      ),
                    ),
                  )
                  .toList(growable: false),
            ),
          ],
        ),
      ],
    );
  }
}
