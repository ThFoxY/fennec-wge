# ADR-0077: Show events as a grid, with list and text views

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)
- Supersedes: ADR-0026

## Context

[ADR-0026](0026-event-editor-list-layout.md) lays the event editor out as a list, conditions
left, actions right. In use, a list hides what each object does: to know what happens to an
object, one reads every event. A grid of events against objects answers at a glance, and is a
general idea shared by event-based tools
([ADR-0005](0005-independence-from-clickteam.md)). Its known weakness is that it does not show
the order in which the actions of an event run, although the order can change the result:
"remove a life, then show the lives" shows the right number, the reverse does not.

## Decision

- **Three views of one sheet**: Grid, the default, List and Text. All are views of the syntax
  tree, as in [ADR-0075](0075-event-editor-edits-the-syntax-tree.md): no view stores anything.
- **Grid.** One row per event, with its conditions on the left. One column per group of the
  game (Scene, Time, Keyboard, Variables, Functions…), then one per object of the scene.
- **A cell** shows the icon of its action. From two actions, it shows "…" and their number. It
  never shows an order.
- **The order** shows in the List view and in the panel of the selected event, where actions
  are written from first to last and can be dragged. A new action goes last.
- **Conditions show pictures.** An object is shown by its image, with its name on hover and for
  screen readers. Values are edited in place; a double-click changes the whole condition.
- **Event numbers** are whole numbers, in the order of the sheet, and are not stored.

Rejected alternatives:

- A list only: see the context.
- Order numbers in the cells: they look like counts, and matter only when a result is wrong.
- Numbers such as 8.1 for sub-events: indentation already shows what belongs to what.

## Consequences

- The grid scrolls sideways when a scene has many objects; the conditions stay in view.
- Actions of one event that alternate between objects cannot be told from the grid alone.
- The scope of M10 in the roadmap, "list view", changes with this decision.
