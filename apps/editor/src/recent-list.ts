/** What the app does with the projects opened on this device (docs/adr/0085, 0086). */
import type { ProjectScene } from "@fennec-wge/format";
import { createSignal } from "solid-js";
import { pickFolder } from "./browser-files.ts";
import { type OpenProject, openProject } from "./open-project.ts";
import {
  findProject,
  forgetProject,
  keepPicture,
  readProjectId,
  rememberProject,
} from "./project-places.ts";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";
import {
  listRecent,
  type RecentProject,
  removeRecent,
  showPlace,
  updateRecent,
} from "./recent-projects.ts";

/** What the list asks of the app. */
interface RecentApp {
  /** Runs one action at a time, and shows its error. */
  readonly run: (action: () => Promise<void>) => Promise<void>;
  readonly openFrom: (
    pick: () => Promise<ProjectStorage | undefined>,
    read: (storage: ProjectStorage) => Promise<OpenProject>,
  ) => Promise<boolean>;
}

export function createRecentList(app: RecentApp) {
  /** Undefined until it is read. */
  const [recent, setRecent] = createSignal<readonly RecentProject[] | undefined>(undefined);

  const reload = async () => {
    try {
      setRecent(await listRecent());
    } catch (error) {
      // Some browsers have no database in a private window: projects still open.
      console.error(error);
      setRecent([]);
    }
  };

  /**
   * Remembers a project just opened or saved, and takes its picture from `scene`. It comes after,
   * and never fails what it follows.
   */
  const remember = async (open: OpenProject, scene?: ProjectScene) => {
    try {
      await rememberProject(open);
      const isChosen = open.project?.manifest.picture !== undefined;
      if (isChosen || scene !== undefined) await keepPicture(open, scene);
    } catch (error) {
      console.error(error);
    }
    await reload();
  };

  /** Finds the folder of a project, or says in the list that it is gone. */
  const find = async (project: RecentProject): Promise<ProjectStorage> => {
    const storage = await findProject(project);
    if (storage !== undefined) return storage;
    await updateRecent(project.id, (before) => before && { ...before, isMissing: true });
    await reload();
    throw new ProjectStorageError(
      `The folder of ${project.name} is not there anymore. If it moved, look for it from the list`,
    );
  };

  /** Opens a folder only when it holds this project. */
  const openSame = (id: string) => async (storage: ProjectStorage) => {
    const open = await openProject(storage);
    if (readProjectId(open) === id) return open;
    throw new ProjectStorageError(`${storage.name} holds another project: its ID is not the same`);
  };

  const change = (action: () => Promise<void>) =>
    app.run(async () => {
      await action();
      await reload();
    });

  return {
    recent,
    reload,
    remember,
    /** Not for a zip, which the user picks again. */
    open: (project: RecentProject) => app.openFrom(() => find(project), openSame(project.id)),
    locate: (project: RecentProject) => app.openFrom(pickFolder, openSame(project.id)),
    /** Reads a project without showing it, to change its picture. */
    read: async (project: RecentProject) => openSame(project.id)(await find(project)),
    pin: ({ id, isPinned }: RecentProject) =>
      change(() => updateRecent(id, (before) => before && { ...before, isPinned: !isPinned })),
    forget: (project: RecentProject) => change(() => forgetProject(project)),
    /** Desktop only: browsers cannot reach the trash. */
    trash: (project: RecentProject) =>
      change(async () => {
        const question = `Move ${showPlace(project)} to the trash? The whole folder goes, with every file in it.`;
        // The desktop app answers later, with a promise, unlike browsers.
        if (!(await window.confirm(question))) return;
        const { deleteDesktopProject } = await import("./desktop-folder.ts");
        await deleteDesktopProject(project.id);
        await removeRecent(project.id);
      }),
    showFolder: ({ id }: RecentProject) =>
      app.run(async () => {
        const { showDesktopProject } = await import("./desktop-folder.ts");
        await showDesktopProject(id);
      }),
  };
}
