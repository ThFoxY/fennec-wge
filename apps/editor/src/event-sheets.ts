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

/** Most lines the event editor shows: more would freeze the page. */
const MAX_LINES = 5000;

const sceneOf = (project: Project, sceneId: string) =>
  project.scenes.find(({ definition }) => definition.id === sceneId);

/** The text of a sheet; empty when it has no file. */
export function sheetText(project: Project, sceneId: string | undefined): string {
  return (sceneId === undefined ? project.functions : sceneOf(project, sceneId)?.events) ?? "";
}

/** What the event editor shows: a sheet, or why it does not show all of it. */
export function readSheet(text: string): { readonly sheet: EventSheet; readonly note: string } {
  let lines = 0;
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) lines++;
  if (lines > MAX_LINES) {
    return {
      sheet: { items: [] },
      note: `These events have more than ${MAX_LINES} lines, too many to show here: change their file instead`,
    };
  }
  const { sheet, issues } = parseEventSheet(text);
  return {
    sheet,
    note: issues.length === 0 ? "" : "Lines with a mistake are not shown here: see Problems",
  };
}

const functionsIn = ({ items }: EventSheet) =>
  items.filter((item) => item.kind === "functionDeclaration");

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
    const text = formatEventSheet(addEventIds(change(sheet)));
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
