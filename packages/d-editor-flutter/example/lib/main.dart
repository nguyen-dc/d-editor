import 'package:material_ui/material_ui.dart';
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
    return Widgetbook(
      appBuilder: (context, child) =>
          MaterialApp(debugShowCheckedModeBanner: false, home: child),
      addons: <WidgetbookAddon<Object?>>[
        ViewportAddon(Viewports.all),
        ThemeAddon<ThemeData>(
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
          themeBuilder: (context, theme, child) =>
              Theme(data: theme, child: child),
        ),
        TextScaleAddon(),
      ],
      directories: <WidgetbookNode>[
        WidgetbookCategory(
          name: 'Editor',
          children: <WidgetbookNode>[
            WidgetbookComponent(
              name: 'DEditorView (Edit Mode)',
              useCases: <WidgetbookUseCase>[
                ...validFixturePresets.map(
                  (preset) => WidgetbookUseCase(
                    name: preset.name,
                    builder: (context) => EditorSandboxShell(preset: preset),
                  ),
                ),
                WidgetbookUseCase(
                  name: 'Empty Document (Auto-create First Block)',
                  builder: (context) => EditorSandboxShell(
                    preset: validFixturePresets.firstWhere(
                      (preset) => preset.fileName == 'empty-document.v1.json',
                    ),
                    autoCreateFirstBlock: true,
                  ),
                ),
                WidgetbookUseCase(
                  name: 'Empty Document (Feature Enabled)',
                  builder: (context) => EditorSandboxShell(
                    preset: validFixturePresets.firstWhere(
                      (preset) => preset.fileName == 'empty-document.v1.json',
                    ),
                    enableFeature: true,
                  ),
                ),
              ],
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
