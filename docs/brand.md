# Brand Guidelines

## Colors

**One token, one source of truth.**

Our primary brand color is **#2563EB**. It should be used exclusively across all components, config files (like `app.json`), and the UI.

Previous conflicting colors (`#667eea`, `#6366f1`) have been deprecated and should not be reintroduced.

## App artwork

The [brand folder](brand/) contains the [master SVG](brand/logo-master.svg),
lockups, [rationale](brand/rationale.md) and [size previews](brand/legibility-test.html).
The viewBox centers the full stroke, including the lower arrow tip.

On Windows, run `./docs/brand/render.ps1` from PowerShell to rebuild the Expo
assets in [App/assets](../App/assets/). After rendering, check the PNGs against
the size previews to make sure the lower arrow tip is visible.

The launcher icon and favicon have opaque blue backgrounds. The splash
and Android layers use transparency. Both Android layers keep every painted
pixel inside the central 66 dp circle on a 108 dp canvas.
