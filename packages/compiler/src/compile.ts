/**
 * The compiler's entry points: compile an event sheet to a module, and check one for
 * `fennec check` and `fennec format` (docs/adr/0052 to 0057).
 */
import {
  createProblem,
  type EventsCheck,
  type EventsCheckResult,
  type Problem,
} from "@fennec-wge/format";
import type { EventProvider, ObjectType } from "@fennec-wge/runtime";
import { checkNames, type EventSheetContext } from "./check-names.ts";
import { addEventIds, formatEventSheet } from "./format-sheet.ts";
import { generateModule } from "./generate.ts";
import type { EventSheetIssue } from "./issues.ts";
import { parseEventSheet } from "./parse.ts";

/** What `compileEventSheet` needs: the context, and the sheet's path in the project. */
export interface CompileOptions extends EventSheetContext {
  /** Path of the sheet in the project, such as `scenes/desert/desert.events`. */
  readonly path: string;
}

/** The module's code, or the mistakes that prevent it. */
export interface CompileResult {
  /** TypeScript code, or undefined when an issue is found. */
  readonly code: string | undefined;
  /** Every mistake, sorted by line and column. */
  readonly issues: readonly EventSheetIssue[];
}

/** Compiles an event sheet to a TypeScript module that exports `createEventSystem`. */
export function compileEventSheet(text: string, options: CompileOptions): CompileResult {
  const parsed = parseEventSheet(text);
  if (parsed.issues.length > 0) return { code: undefined, issues: parsed.issues };
  const names = checkNames(parsed.sheet, options);
  if (names.issues.length > 0) return { code: undefined, issues: sortIssues(names.issues) };
  return { code: generateModule(parsed.sheet, names, options.path), issues: [] };
}

/** The mistakes in an event sheet, and its canonical text. */
export interface EventSheetCheck {
  readonly issues: readonly EventSheetIssue[];
  /**
   * The canonical text, with an ID for every event, or undefined when a syntax mistake
   * prevents formatting.
   */
  readonly formatted: string | undefined;
}

/** Checks an event sheet. `newId` gives the IDs of events that have none. */
export function checkEventSheet(
  text: string,
  context: EventSheetContext,
  newId?: () => string,
): EventSheetCheck {
  const parsed = parseEventSheet(text);
  if (parsed.issues.length > 0) return { issues: parsed.issues, formatted: undefined };
  const names = checkNames(parsed.sheet, context);
  return {
    issues: sortIssues(names.issues),
    formatted: formatEventSheet(addEventIds(parsed.sheet, newId)),
  };
}

/** The plugins event sheets may use. */
export interface EventPlugins {
  readonly objectTypes: readonly ObjectType[];
  readonly providers: readonly EventProvider[];
}

/**
 * The check `loadProject` runs on each event sheet (its `checkEvents` option): the issues
 * become problems of the project, and the canonical text is what `fennec format` writes.
 */
export function createEventsCheck(plugins: EventPlugins, newId?: () => string): EventsCheck {
  return (file, text, project, scene): EventsCheckResult => {
    const { issues, formatted } = checkEventSheet(
      text,
      {
        ...plugins,
        objects: project.objects,
        gameVariables: project.manifest.variables,
        sceneVariables: scene.definition.variables,
      },
      newId,
    );
    const problems: Problem[] = issues.map((issue) =>
      createProblem(issue.code, { file, line: issue.line, column: issue.column }, issue.message),
    );
    return formatted === undefined ? { problems } : { problems, formatted };
  };
}

function sortIssues(issues: readonly EventSheetIssue[]): EventSheetIssue[] {
  return [...issues].sort((a, b) => a.line - b.line || a.column - b.column);
}
