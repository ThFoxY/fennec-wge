/**
 * The compiler's entry points: compile an event sheet to a module, and check one for
 * `fennec check` and `fennec format` (docs/adr/0052 to 0060).
 */
import {
  createProblem,
  type EventsCheck,
  type EventsCheckResult,
  type Problem,
  SHARED_FUNCTIONS_PATH,
} from "@fennec-wge/format";
import type { BehaviorType, EventProvider, ObjectType } from "@fennec-wge/runtime";
import { checkNames, type EventSheetContext, type NameCheckOptions } from "./check-names.ts";
import { addEventIds, formatEventSheet } from "./format-sheet.ts";
import { generateModule, type ModuleLanguage } from "./generate.ts";
import type { EventSheetIssue } from "./issues.ts";
import { parseEventSheet } from "./parse.ts";
import { unknownIcons } from "./section-icons.ts";

/** The text of the project's shared functions (docs/adr/0060). */
export interface SharedFunctions {
  /** Its path in the project: `functions.events`. */
  readonly path: string;
  readonly text: string;
}

/** What `compileEventSheet` needs: the context, and the sheet's path in the project. */
export interface CompileOptions extends EventSheetContext {
  /** Path of the sheet in the project, such as `scenes/desert/desert.events`. */
  readonly path: string;
  /** The project's shared functions, which the sheet may call. */
  readonly functions?: SharedFunctions;
  /**
   * TypeScript by default; JavaScript to run the module where nothing strips its types, such as
   * a page (docs/adr/0076).
   */
  readonly language?: ModuleLanguage;
}

/** The module's code, or the mistakes that prevent it. */
export interface CompileResult {
  /** The code, in the language asked for, or undefined when an issue is found. */
  readonly code: string | undefined;
  /** Every mistake, sorted by line and column. */
  readonly issues: readonly EventSheetIssue[];
}

/**
 * Compiles an event sheet to a module that exports `createEventSystem`, with the
 * shared functions it may call. Mistakes in the shared functions carry their path.
 */
export function compileEventSheet(text: string, options: CompileOptions): CompileResult {
  const shared = parseShared(options.functions);
  if ("issues" in shared) return { code: undefined, issues: shared.issues };
  const parsed = parseEventSheet(text);
  if (parsed.issues.length > 0) return { code: undefined, issues: parsed.issues };
  const names = checkNames(parsed.sheet, options, shared);
  if (names.issues.length > 0) return { code: undefined, issues: sortIssues(names.issues) };
  const code = generateModule(parsed.sheet, names, options.path, options.language);
  return { code, issues: [] };
}

/** The mistakes in an event sheet, and its canonical text. */
export interface EventSheetCheck {
  readonly issues: readonly EventSheetIssue[];
  /**
   * The canonical text, with an ID for every event and section, or undefined when a syntax mistake
   * prevents formatting.
   */
  readonly formatted: string | undefined;
}

/** What else `checkEventSheet` needs to know (docs/adr/0060). */
export interface CheckOptions {
  /** The project's shared functions, which the sheet may call. */
  readonly functions?: SharedFunctions;
  /** True when the text is `functions.events` itself. */
  readonly isShared?: boolean;
}

/**
 * Checks an event sheet. `newId` gives the IDs of events that have none. Mistakes in the
 * shared functions carry their path.
 */
export function checkEventSheet(
  text: string,
  context: EventSheetContext,
  newId?: () => string,
  options: CheckOptions = {},
): EventSheetCheck {
  const parsed = parseEventSheet(text);
  if (parsed.issues.length > 0) return { issues: parsed.issues, formatted: undefined };
  // Syntax mistakes in the shared functions are reported when they are checked themselves;
  // the functions read without mistakes still resolve, so calls to them are not mistakes.
  const { functions } = options;
  const nameOptions: NameCheckOptions = {
    ...(functions === undefined
      ? {}
      : { shared: { path: functions.path, sheet: parseEventSheet(functions.text).sheet } }),
    isShared: options.isShared === true,
  };
  const names = checkNames(parsed.sheet, context, nameOptions);
  return {
    issues: sortIssues([...names.issues, ...unknownIcons(parsed.sheet)]),
    formatted: formatEventSheet(addEventIds(parsed.sheet, newId)),
  };
}

/** The plugins event sheets may use. */
export interface EventPlugins {
  readonly objectTypes: readonly ObjectType[];
  readonly behaviorTypes?: readonly BehaviorType[];
  readonly providers: readonly EventProvider[];
}

/**
 * The check `loadProject` runs on each event sheet, and on `functions.events` (its
 * `checkEvents` option): the issues become problems of the project, and the canonical text
 * is what `fennec format` writes. Mistakes in shared functions are reported once, with
 * `functions.events`, not with every scene.
 */
export function createEventsCheck(plugins: EventPlugins, newId?: () => string): EventsCheck {
  return (file, text, project, scene): EventsCheckResult => {
    const functions =
      scene === undefined || project.functions === undefined
        ? undefined
        : { path: SHARED_FUNCTIONS_PATH, text: project.functions };
    const checked = checkEventSheet(
      text,
      {
        ...plugins,
        objects: project.objects,
        gameVariables: project.manifest.variables,
        ...(scene === undefined ? {} : { sceneVariables: scene.definition.variables }),
      },
      newId,
      { ...(functions === undefined ? {} : { functions }), isShared: scene === undefined },
    );
    const { formatted } = checked;
    const issues = checked.issues.filter((issue) => issue.path === undefined);
    const problems: Problem[] = issues.map((issue) =>
      createProblem(issue.code, { file, line: issue.line, column: issue.column }, issue.message),
    );
    return formatted === undefined ? { problems } : { problems, formatted };
  };
}

/** The shared functions, parsed, or the syntax mistakes they have, with their path. */
function parseShared(
  functions: SharedFunctions | undefined,
): NameCheckOptions | { readonly issues: readonly EventSheetIssue[] } {
  if (functions === undefined) return {};
  const parsed = parseEventSheet(functions.text);
  if (parsed.issues.length > 0) {
    return { issues: parsed.issues.map((issue) => ({ ...issue, path: functions.path })) };
  }
  return { shared: { path: functions.path, sheet: parsed.sheet } };
}

function sortIssues(issues: readonly EventSheetIssue[]): EventSheetIssue[] {
  return [...issues].sort((a, b) => a.line - b.line || a.column - b.column);
}
