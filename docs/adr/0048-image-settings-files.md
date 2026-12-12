# ADR-0048: Keep each image's settings in a file beside it

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

Jam games mix pixel art, which needs sharp "nearest" filtering, and smooth art, which
needs linear filtering. [ADR-0027](0027-texture-filtering.md) sets filtering per project,
overridable per asset; this ADR says where the per-asset setting lives. A developer imports an image either as one picture or as a sprite
sheet or tileset: a grid of cells, with a cell size, columns, rows, a margin and spacing,
as other 2D tools offer. Animations may use cells of one sheet or one image per frame.
The project format keeps one file per entity and must merge well
([ADR-0036](0036-project-layout-and-file-naming.md),
[ADR-0008](0008-merge-friendly-text-format.md)). Format v1 is a draft until v0.1.0, so
it may change without a migration ([ADR-0039](0039-format-versioning-and-migrations.md)).

## Decision

- **Images** are PNG, JPEG or WebP files anywhere under `assets/` (16 folder levels at
  most). Each has a settings file beside it, named after it plus `.json`:
  `assets/sprites/hero.png.json`.
- **Settings**, in canonical JSON:
  - `filtering`: `"project"` (follow the project's `textureFiltering`), `"smooth"` or
    `"pixel"`;
  - `grid`: `null` for a plain image, or a grid with `cellWidth`, `cellHeight`,
    `columns`, `rows`, `offsetX`, `offsetY` (the margin before the first cell),
    `spacingX` and `spacingY` (the gap between cells). Cells are numbered from 0, left to
    right, then top to bottom.
- **Pictures.** An object refers to a picture as `{ "image": path, "cell": n }` for a
  grid cell, or `{ "image": path }` for a plain image. The check reports a missing image,
  a cell on a plain image, a missing cell on a grid, and a cell outside the grid, at the
  file and line.
- **Checking.** An image with no settings file is a fixable problem: `fennec format`
  writes the defaults (plain image, project filtering). Objects that use it are checked
  once it has settings, so a cell is never reported against the default plain image. A settings file with no image is
  an error. The backend checks at load time that the grid fits in the image.
- This changes format v1 in place, as ADR-0039 allows before v0.1.0; the fixtures change
  with it.

Rejected alternatives:

- Settings inside the manifest: every import would touch one shared file, and
  concurrent imports would conflict.
- Settings in each object that uses the image: the same sheet would be described several
  times, and the copies could disagree.
- Grids guessed from the image size: wrong for sheets with margins or spacing.

## Consequences

- Moving or renaming an image means moving its settings file too; the editor will do
  both (M8).
- Images are listed as project files but not read as text by the format package. Their
  pixel sizes are only known to the backend, so a grid too large for its image is caught
  when the game loads, not by `fennec check`.
- The editor's import dialog (M8) writes these files, with a preview of the grid.
