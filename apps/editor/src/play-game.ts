/** Prepares a scene to be played, with its edits, saved or not (docs/adr/0076). */
import { compileScene } from "@fennec-wge/cli/project-rules";
import { isBlocked, type OpenProject } from "./open-project.ts";
import type { PlayGame } from "./play-message.ts";
import { ProjectStorageError } from "./project-storage.ts";
import { checkImagePixels } from "./scene-view.ts";

/** Gives the game of a scene, or throws the reason why it cannot be played. */
export function gameToPlay(open: OpenProject, sceneId: string): PlayGame {
  const { project } = open;
  if (project === undefined || isBlocked(open)) {
    throw new ProjectStorageError("Fix the errors of the project first, then play");
  }
  checkImagePixels(project.images);
  return {
    project,
    sceneId,
    images: open.current.images,
    events: compileScene(project, sceneId),
  };
}
