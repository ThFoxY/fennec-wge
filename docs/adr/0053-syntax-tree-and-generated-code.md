# ADR-0053: Compile each event sheet to one readable module that exports its system

- Status: Proposed
- Date: 2026-12-12
- Deciders: @ThFoxY

## Context

Events are compiled to TypeScript, and the code must be readable in a debugger
([ADR-0014](0014-events-compiled-to-typescript.md)). The editor (M10) and the formatter
need the same model as the compiler, comments included. Games must run the compiled code
in the browser and headless in Node.

## Decision

- **Syntax tree.** `parseEventSheet` gives an `EventSheet`: events and comments, each event
  with a body of conditions, actions, comments and sub-events in file order. Every node
  keeps its line, and calls keep the column of each part, for errors. Nodes record a blank
  line before them, so formatting keeps the layout. The parser reports every syntax
  mistake in one pass and never throws for bad text.
- **Checking.** `checkNames` resolves each owner to an object or a provider, each member to
  a declared condition or action, and checks the number, type and allowed values of the
  arguments. Problems use the project's problem codes, so `fennec check` reports them at
  their line, like any other problem.
- **Generated module.** One module per sheet. It imports types only and exports
  `EVENT_SHEET_PATH` and `createEventSystem(library): System`.
  - At creation it looks up every condition and action once, through the runtime's
    `EventLibrary`.
  - Each tick it runs each event in a block: one `if` joins the conditions with `&&`,
    then one line per action. Sub-events are nested blocks.
  - A comment gives the event's line in the sheet. Disabled events leave only that comment.
- **Build.** The compiler is pure: it reads no file and runs in Node or in the browser.
  Tools around it load the project. In M4 a small Vite plugin compiles `.events` imports
  for the demo, and tests strip the types and load the module. The export milestone
  (M12) brings the real build; in-page compilation for the preview is decided in M11.

Rejected alternatives:

- An interpreter of the tree at run time: slower and harder to debug (ADR-0014).
- Generated code that imports plugin functions directly: the compiler would need to know
  every plugin's module path. The library lookup keeps it data-driven.
- One module for every scene: a change in one sheet would rebuild them all.

## Consequences

- The generated code has no import at run time, so it can be loaded from a string.
- A module compiled for other plugins or another project fails when the game starts, with
  an `EventSheetError` that says to compile it again.
- The source map from generated lines to sheet lines is left to M10 (debugger).
