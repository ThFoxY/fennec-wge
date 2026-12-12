---
"@fennec-wge/format": minor
---

Add images to the project format (version 1 draft): PNG, JPEG and WebP files under `assets/`, each with a settings file beside it (`hero.png.json`) that says whether it is a plain image or a grid of cells (sprite sheet, tileset) and how it is filtered. `loadProject` reports images without settings (fixable: `formatProject` writes the defaults) and settings without an image, and takes a `checkProperties` option to check object properties with plugins, with problems at their line. Objects that use an image without settings are checked once `formatProject` has written them, so a cell of a grid is not reported against the default plain image. The generated `.gitattributes` block keeps image settings files LF, and matches asset extensions in any case.
