# ADR-0090: Let a project choose its window, and how the game fills it

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

[ADR-0051](0051-game-screen-fit-and-scroll-keys.md) fits the screen with bars and rejects
stretching. The size of the desktop window is open (question Q11). Developers expect to choose
both, and the maintainer wants stretching to stay possible, although not advised.

## Decision

This replaces the "Fit" rule of ADR-0051 by a choice, whose default is the same. Its other rules
stay.

- **`fit` in the settings of the project:**

  | Value       | Effect                                                            |
  | ----------- | ----------------------------------------------------------------- |
  | `"bars"`    | Default: as large as it fits, with bars. The rules of ADR-0051    |
  | `"whole"`   | Whole multiples only, in smooth mode too                          |
  | `"cover"`   | Fills the window; the edges are cut                               |
  | `"fixed"`   | Never scaled                                                      |
  | `"stretch"` | Fills the window and distorts the game. Marked "Not advised"      |

- **Bars** have a color, or a picture.
- **`window`, for the desktop player:** state at the start (window, maximized, full screen,
  borderless); size, as a multiple of the resolution or in pixels; smallest size; whether it can be
  resized, maximized, minimized and closed. By default: a window that can be resized, at the
  largest whole multiple that fits the screen.
- **When the game is not in front**, or is minimized, the project says whether it goes on, pauses or
  goes silent. In a browser, a hidden page always pauses.
- **The game never knows.** It always sees its own resolution, and the mouse is given in its
  pixels, whatever the fit. The runtime's state and replays do not depend on these settings.

Rejected alternatives:

- Only bars: some games are made for a window of any shape.
- A game that reads the size of its window: its logic would depend on the player's screen.

## Consequences

- Answers question Q11. The desktop part comes with the player (M12).
- In pixel mode, `"bars"` already uses whole scales, so `"whole"` changes nothing: the editor says so.
- With `"cover"`, scores near the edges may be hidden: the editor should show the safe area.
- With `"stretch"`, pixels are no longer square, even in pixel mode.
