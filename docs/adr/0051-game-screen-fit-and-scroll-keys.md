# ADR-0051: Fit the game screen with bars, whole pixel scales, and no page scrolling

- Status: Proposed, changed in part by [ADR-0090](0090-game-window-settings.md)
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

A project has a resolution, such as 320×180 for pixel art or 1280×720 or 1920×1080 for
HD art; a scene has its own size, larger for a scrolling level. Players' windows have
any size and pixel density. Pixel art scaled by 2.5 has pixels of unequal size. Games
embedded in a web page, as on jam sites, receive arrow and Space keys that also scroll
the page (Q9 in the roadmap).

## Decision

- **Fit.** The screen keeps the game's proportions, is as large as the space allows, and
  is centered, with bars filling the rest. The game always sees its own resolution.
- **Pixel mode.** When the project filters as pixels, the scale is a whole number of
  device pixels per game pixel, so every game pixel has the same size. When the space is
  smaller than the game, it shrinks by any factor rather than overflow. The screen's
  corner sits on a whole device pixel.
- **Smooth mode** uses the largest scale that fits, of any value.
- **Scene and camera.** A scene larger than the resolution scrolls through its camera
  ([ADR-0046](0046-renderer-interface.md)).
- **Scroll keys.** While no other element of the page has focus, the browser host
  prevents the default action of the arrows, Space, Page Up, Page Down, Home and End, so
  they no longer scroll the page. Keys sent to the page itself or to a canvas go to the
  game; a focused text field, button, link or other element keeps them, so it still
  works. Other keys keep their effect, so browser shortcuts still work. `SCROLL_KEYS`
  lists the keys.

Rejected alternatives:

- Stretching to fill: distorts the art.
- Resizing the game's resolution to the window: games would see different screens, and
  logic would depend on the player's window.
- Preventing every key: breaks browser shortcuts and accessibility tools.

## Consequences

- Layouts for very wide or tall screens can come later as an option (such as extending
  the view instead of bars).
- The desktop player (M12) needs a window size; that is an open question in the roadmap.
- An exported game page must give the game focus (click or autofocus) for keys to reach
  it.
