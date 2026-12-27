/**
 * The event sheets of an open project (docs/adr/0075): the one of each scene, and the functions
 * every scene shares. A sheet is named by the ID of its scene, or undefined for the functions.
 */
import { EVENT_PLUGINS } from "@fennec-wge/cli/project-rules";
import {
  addEventIds,
  type EventSheet,
  formatEventSheet,
  parseEventSheet,
} from "@fennec-wge/compiler";
import type { Project } from "@fennec-wge/format";
import type { SheetContext } from "./event-members.ts";
import { editProject, type OpenProject } from "./open-project.ts";
import { ProjectStorageError } from "./project-storage.ts";

/** What the event editor shows at most: more would freeze the page, or overflow it. */
const MAX_LINES = 5000;
const MAX_CHARACTERS = 1_000_000;
/** Most events inside each other. */
const MAX_LEVELS = 32;
/** Most values of a function that menus offer: each has a field. */
const MAX_PARAMETERS = 20;

const sceneOf = (project: Project, sceneId: string) =>
  project.scenes.find(({ definition }) => definition.id === sceneId);

/** The text of a sheet; empty when it has no file. */
export function sheetText(project: Project, sceneId: string | undefined): string {
  return (sceneId === undefined ? project.functions : sceneOf(project, sceneId)?.events) ?? "";
}

/** What the event editor shows: a sheet, or why it does not show all of it. */
export function readSheet(text: string): {
  readonly sheet: EventSheet;
  readonly note: string;
  /** True when the sheet is not shown at all. */
  readonly isTooLong: boolean;
} {
  if (isTooLong(text)) {
    return {
      sheet: { items: [] },
      note: `This is too long to show here, with more than ${MAX_LINES} lines or ${MAX_LEVELS} events inside each other: change the file instead`,
      isTooLong: true,
    };
  }
  const { sheet, issues } = parseEventSheet(text);
  return {
    sheet,
    note: issues.length === 0 ? "" : "Lines with a mistake are not shown here: see Problems",
    isTooLong: false,
  };
}

function isTooLong(text: string): boolean {
  if (text.length > MAX_CHARACTERS) return true;
  const lines = text.split("\n");
  // Two spaces per level, and one level for the lines of the last event.
  const deepest = "  ".repeat(MAX_LEVELS + 1);
  return lines.length > MAX_LINES + 1 || lines.some((line) => line.startsWith(deepest));
}

const functionsIn = ({ items }: EventSheet) =>
  items
    .filter((item) => item.kind === "functionDeclaration")
    .filter(({ parameters }) => parameters.length <= MAX_PARAMETERS);

/** What the events of a sheet may use. */
export function sheetContext(
  project: Project,
  sceneId: string | undefined,
  sheet: EventSheet,
): SheetContext {
  const shared = sceneId === undefined ? [] : functionsIn(readSheet(project.functions ?? "").sheet);
  return {
    ...EVENT_PLUGINS,
    objects: project.objects,
    gameVariables: project.manifest.variables,
    sceneVariables:
      sceneId === undefined ? {} : (sceneOf(project, sceneId)?.definition.variables ?? {}),
    functions: [...functionsIn(sheet), ...shared],
  };
}

/** Changes a sheet, as one edit. New events get their IDs; a sheet left empty has no file. */
export function editSheet(
  open: OpenProject,
  sceneId: string | undefined,
  change: (sheet: EventSheet) => EventSheet,
): OpenProject {
  return editProject(open, (project) => {
    if (sceneId !== undefined && sceneOf(project, sceneId) === undefined) {
      throw new ProjectStorageError("This scene is no longer here");
    }
    const { sheet } = parseEventSheet(sheetText(project, sceneId));
    const written = formatEventSheet(addEventIds(change(sheet)));
    // A comment left last in an event is about what comes after it: reading puts it there.
    const again = parseEventSheet(written);
    // Reading leaves out a line with a mistake: keep it, so that the edit is refused.
    const text = again.issues.length === 0 ? formatEventSheet(again.sheet) : written;
    if (sceneId === undefined) {
      const { functions: _, ...rest } = project;
      return text === "" ? rest : { ...rest, functions: text };
    }
    return {
      ...project,
      scenes: project.scenes.map((scene) => {
        if (scene.definition.id !== sceneId) return scene;
        const { events: _, ...rest } = scene;
        return text === "" ? rest : { ...rest, events: text };
      }),
    };
  });
}
