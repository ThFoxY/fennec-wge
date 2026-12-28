# ADR-0093: Give the editor the Graphite look, with Lucide icons

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

The editor grew screen by screen, with the font of the system, a red accent and amber errors. The
maintainer finds it too uneven to use. Four palettes were compared on the same screen, then every
screen was drawn in the one chosen.

## Decision

- **Graphite.** The grays of the logo, close to neutral, with ivory for what is selected. Colors are
  rare and each has one meaning: green plays the game, red is an error or a deletion. This
  replaces amber for errors.
- **Dark and light**, following the system unless the user chooses.
- **Icons from [Lucide](https://lucide.dev/license) only.** The ones used are copied into the
  repository as SVG, with their license, and need no package. Fennec draws none of its own, except
  its mark. A button with an icon alone always has a name, for the pointer and for screen readers.
- **Inter** for the text and JetBrains Mono for code, both under the SIL Open Font License, shipped
  with the editor. Nothing is loaded from a font service.
- **One layout for the web and the desktop:** modes at the top center, Play at the right, the project
  tree on the left, properties on the right as folding sections.
- **Contrast** of at least 4.5:1 for text, and never a color alone to say something.
- **[DESIGN.md](https://github.com/ThFoxY/fennec-wge/blob/main/DESIGN.md)** holds the rules for fields, dialogs and messages.

Rejected alternatives:

- Midnight, Carbon and Slate, the other palettes: bluer, blacker or lighter; Graphite is the
  closest to the logo.
- Amber errors: they looked like warnings. Since the accent is no longer red, red is free.
- The font of the system: free to load, but widths differ on each OS, and dense panels need them
  equal.
- Icons drawn for Fennec: slow to make, and uneven.

## Consequences

- Every screen of the editor changes. Tests that look for texts and roles stay valid; those that
  look for colors do not.
- The fonts add to the size of the editor, not to the games.
- Panels that can be moved and docked may come later; they start fixed, with a size the user can
  change.
