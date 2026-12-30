/**
 * The editor's window: opens a project, shows what it holds and its problems, and saves it.
 */
import {
  createId,
  DEFAULT_IMAGE_SETTINGS,
  type ImageSettings,
  MANIFEST_PATH,
  type ObjectDefinition,
  type ProjectImage,
  type ProjectScene,
  readImageSize,
  toPrintable,
  type Variables,
} from "@fennec-wge/format";
import { createMemo, createSignal, flush, onSettled, Show } from "solid-js";
import {
  canPickFolder,
  download,
  guardClosing,
  pickFolder,
  pickLocation,
  pickZip,
} from "./browser-files.ts";
import { LabelDialog, ObjectDialog, SceneDialog } from "./create-dialogs.tsx";
import {
  addLabel,
  addObject,
  addScene,
  createProject,
  type NewLabel,
  type NewObject,
  type NewProject,
  type NewScene,
} from "./create-project.ts";
import { EventEditor } from "./event-editor.tsx";
import type { EventLayout } from "./event-tools.tsx";
import { type EditedFolder, FolderDialog } from "./folder-dialog.tsx";
import {
  moveObject,
  objectsWithin,
  removeFolder,
  removeFolderWithContent,
  setFolder,
} from "./folder-edits.ts";
import { folderPaths } from "./folders.ts";
import { Home } from "./home.tsx";
import { Icon, IconButton } from "./icon.tsx";
import { type EditedImage, ImageDialog } from "./image-dialog.tsx";
import { suggestImagePath } from "./image-import.ts";
import { readKit, STYLES } from "./kits.ts";
import {
  changeGameVariables,
  changeObject,
  changePicture,
  changeScene,
  moveScene,
  type PictureChange,
  removeObject,
  removeScene,
  renewId,
} from "./manage-project.ts";
import { NewProjectDialog, type PickedLocation } from "./new-project.tsx";
import { ObjectSettingsDialog } from "./object-dialog.tsx";
import { isTooLarge, toChange } from "./object-draft.ts";
import {
  canSave,
  hasUnsavedChanges,
  isBlocked,
  type OpenProject,
  openProject,
  redo,
  SaveError,
  saveProject,
  setImage,
  undo,
} from "./open-project.ts";
import { PictureDialog } from "./picture-dialog.tsx";
import { PlayDialog } from "./play-dialog.tsx";
import { gameToPlay } from "./play-game.ts";
import type { PlayGame } from "./play-message.ts";
import { Contents, Problems } from "./project-panels.tsx";
import { findOriginal, keepPicture } from "./project-places.ts";
import {
  type ProjectLocation,
  type ProjectStorage,
  ProjectStorageError,
} from "./project-storage.ts";
import { readImageHeader } from "./read-project.ts";
import { createRecentList } from "./recent-list.ts";
import { type RecentProject, showPlace } from "./recent-projects.ts";
import { SceneEditor } from "./scene-editor.tsx";
import { checkImagePixels } from "./scene-view.ts";
import { GameVariablesDialog } from "./variable-fields.tsx";
import { MAX_ROWS } from "./variable-rows.ts";
import { Toolbar, type View } from "./window-frame.tsx";
import { newZipStorage, zipStorage } from "./zip-storage.ts";

/** What a dialog creates, an object with a picture being given by its image, or changes. */
type Creating = "project" | "scene" | "label" | "variables" | EditedImage | undefined;

/** The image an object is being created from. */
const imageOf = (what: Creating) => (typeof what === "object" ? what : undefined);

/** Fields where Ctrl+Z belongs to the browser. */
const TEXT_FIELDS = "input:not([type=checkbox], [type=radio])";

export function App() {
  const [open, setOpen] = createSignal<OpenProject | undefined>(undefined);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [status, setStatus] = createSignal("");
  /** What the last edit changed that the user may not expect: "Undo" stands beside it. */
  const [notice, setNotice] = createSignal("");
  const [edited, setEdited] = createSignal<EditedImage | undefined>(undefined);
  const [creating, setCreating] = createSignal<Creating>(undefined);
  /** The scene or object whose settings are open, as it was when they opened. */
  const [sceneSettings, setSceneSettings] = createSignal<ProjectScene | undefined>(undefined);
  const [objectSettings, setObjectSettings] = createSignal<ObjectDefinition | undefined>(undefined);
  /** The folder being created or changed. */
  const [folder, setFolderDialog] = createSignal<EditedFolder | undefined>(undefined);
  const [view, setView] = createSignal<View>("scene");
  const [eventLayout, setEventLayout] = createSignal<EventLayout>("grid");
  const [inEvents, setInEvents] = createSignal(false);
  /** Where new projects go, until the window closes. */
  const [place, setPlace] = createSignal<PickedLocation | undefined>(undefined);
  const [playing, setPlaying] = createSignal<PlayGame | undefined>(undefined);
  /** The project whose picture is being changed: the one open, or one of the home page. */
  const [pictured, setPictured] = createSignal<OpenProject | undefined>(undefined);
  /** A dialog shows its own errors, over the window. */
  const inDialog = () =>
    inEvents() ||
    [edited(), creating(), sceneSettings(), objectSettings(), playing(), pictured(), folder()].some(
      (what) => what !== undefined,
    );

  const [pickedScene, setPickedScene] = createSignal<string | undefined>(undefined);
  /** The scene in the scene editor: the one picked, or the first one. */
  const scene = createMemo(() => {
    const project = open()?.project;
    const find = (id: string | undefined) =>
      project?.scenes.find(({ definition }) => definition.id === id);
    return find(pickedScene()) ?? project?.scenes[0];
  });

  let statusLine: HTMLElement | undefined;

  const unsaved = () => {
    const current = open();
    return current !== undefined && hasUnsavedChanges(current);
  };

  /** Tells whether files are being written, which can be formatting fixes without edits. */
  const saving = () => {
    const current = open();
    return busy() && current !== undefined && canSave(current);
  };

  onSettled(() =>
    guardClosing(() =>
      unsaved() || saving() ? "Close Fennec and lose the unsaved changes?" : undefined,
    ),
  );

  /** Gives the focus back when a button was disabled with it, or to the status line. */
  const restoreFocus = (focused: Element | null) => {
    flush();
    // A button just disabled stays the active element until the page is next drawn.
    const isLost = () =>
      document.activeElement === document.body || document.activeElement?.matches(":disabled");
    if (!isLost()) return;
    // Not a scroll to the top of the page for each edit.
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    if (isLost()) statusLine?.focus({ preventScroll: true });
  };

  /** Runs one action at a time, and shows its error. Buttons are disabled meanwhile. */
  const run = async (action: () => Promise<void>): Promise<void> => {
    if (busy()) return;
    const focused = document.activeElement;
    setBusy(true);
    setError("");
    setStatus("");
    setNotice("");
    try {
      await action();
    } catch (caught) {
      if (!(caught instanceof ProjectStorageError)) console.error(caught);
      if (caught instanceof SaveError) setOpen(caught.open);
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
      restoreFocus(focused);
    }
  };

  /** Makes an edit at once; false when it is refused, with the reason shown. */
  const edit = (change: (open: OpenProject) => OpenProject): boolean => {
    const current = open();
    // Saving ends with the project it started from: an edit made meanwhile would be lost.
    if (busy() || current === undefined) return false;
    const focused = document.activeElement;
    setStatus("");
    setNotice("");
    try {
      setOpen(change(current));
      setError("");
      return true;
    } catch (caught) {
      if (!(caught instanceof ProjectStorageError)) console.error(caught);
      // It may hold names of the project, with characters that reorder the text.
      setError(toPrintable(caught instanceof Error ? caught.message : String(caught)));
      return false;
    } finally {
      // Also applies the edit: the next one of the same event must start from it. With no focus
      // before, it is on its way from one field to another: the browser gives it next.
      if (focused === document.body) flush();
      else restoreFocus(focused);
    }
  };

  onSettled(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || inDialog()) return;
      // Text fields undo what is typed in them.
      if (event.target instanceof Element && event.target.matches(TEXT_FIELDS)) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      edit(key === "y" || event.shiftKey ? redo : undo);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Opens what the user picks. Gives true once it is open. */
  const openFrom = async (
    pick: () => Promise<ProjectStorage | undefined>,
    read: (storage: ProjectStorage) => Promise<OpenProject> = openProject,
  ) => {
    let opened = false;
    await run(async () => {
      // Asked after picking: browsers open the picker only just after a click.
      const storage = await pick();
      if (storage === undefined) return;
      // The desktop app answers later, with a promise, unlike browsers.
      const question = "Open another project and lose the unsaved changes?";
      if (unsaved() && !(await window.confirm(question))) return;
      const project = await read(storage);
      const original = await findOriginal(project);
      if (original !== undefined && (await window.confirm(copyQuestion(original)))) {
        setOpen(renewId(project));
        setStatus("This copy has a new ID: save it to keep it");
      } else {
        setOpen(project);
        // A new zip is nowhere yet: saving it downloads it.
        if (project.saved.files.has(MANIFEST_PATH)) void recentList.remember(project);
      }
      opened = true;
    });
    return opened;
  };

  const copyQuestion = (project: RecentProject) =>
    `${toPrintable(project.name)} is already in ${showPlace(project)}, with the same ID. Is the folder you open a copy of it? Fennec then gives the copy an ID of its own. Cancel if both are the same project.`;

  const recentList = createRecentList({ run, openFrom });
  onSettled(() => void recentList.reload());

  const goHome = async () => {
    const question = "Close the project and lose the unsaved changes?";
    if (busy() || (unsaved() && !(await window.confirm(question)))) return;
    setOpen(undefined);
    setPickedScene(undefined);
    setError("");
    setStatus("");
    setNotice("");
    await recentList.reload();
  };

  /** Changes the picture of the project open, or of one of the home page, saved at once. */
  const submitPicture = async (target: OpenProject, change: PictureChange) => {
    let isDone = false;
    await run(async () => {
      const changed = await changePicture(target, change);
      if (target === open()) setOpen(changed);
      else {
        const saved = await saveProject(changed);
        await keepPicture(saved, saved.project?.scenes[0]);
        await recentList.reload();
        setStatus(`Changed the picture of ${saved.storage.name}`);
      }
      isDone = true;
    });
    return isDone;
  };

  const recentActions = {
    get recent() {
      return recentList.recent();
    },
    onOpen: (project: RecentProject) => {
      if (project.place.kind === "zip") pickZip(openZip);
      else void recentList.open(project);
    },
    onLocate: recentList.locate,
    onPin: recentList.pin,
    onForget: recentList.forget,
    onDelete: recentList.trash,
    onShowFolder: recentList.showFolder,
    onChangePicture: (project: RecentProject) =>
      run(async () => {
        setPictured(await recentList.read(project));
      }),
    onRemovePicture: (project: RecentProject) =>
      run(async () => {
        const target = await recentList.read(project);
        const isAutomatic = target.project?.manifest.automaticPicture !== false;
        const saved = await saveProject(
          await changePicture(target, { picture: "none", isAutomatic }),
        );
        await keepPicture(saved, saved.project?.scenes[0]);
        await recentList.reload();
      }),
  };

  const openZip = (file: File) =>
    openFrom(async () => zipStorage(file.name, new Uint8Array(await file.arrayBuffer()), download));

  const setLocation = async (location: ProjectLocation) =>
    setPlace({ location, taken: await location.list() });

  /** Reads the names there again: other programs also make and remove folders. */
  const refreshLocation = async () => {
    const location = place()?.location;
    // It may be gone: the user picks another.
    if (location !== undefined) await setLocation(location).catch(() => setPlace(undefined));
  };

  const chooseLocation = () =>
    run(async () => {
      const location = await pickLocation();
      if (location !== undefined) await setLocation(location);
    });

  /** Creates a project: at once in its own folder, or in a zip that saving downloads. */
  const newProject = async (project: NewProject) => {
    const location = place()?.location;
    const created = await openFrom(
      async () => newZipStorage(project.slug, download),
      async (zip) => {
        const files = await createProject(zip, project, await readKit(project.gameType));
        if (location === undefined) return files;
        // Last: a project that cannot be made leaves no folder behind.
        return saveProject({ ...files, storage: await location.create(project.slug) });
      },
    );
    if (!created) {
      await refreshLocation();
      return false;
    }
    setPickedScene(undefined);
    const current = open();
    if (location !== undefined && current !== undefined) {
      void recentList.remember(current, current.project?.scenes[0]);
    }
    setStatus(`Created ${location?.pathOf(project.slug) ?? project.name}`);
    return true;
  };

  const newScene = (scene: NewScene) => {
    const id = createId();
    const created = edit((current) => addScene(current, scene, id));
    if (created) setPickedScene(id);
    return created;
  };

  const added = (name: string) =>
    setStatus(`Added ${name}: pick it in Objects to place it in the scene`);

  const newObject = (object: NewObject) => {
    const created = edit((current) => addObject(current, object));
    if (created) added(object.name);
    return created;
  };

  const newLabel = (label: NewLabel) => {
    const created = edit((current) => addLabel(current, label));
    if (created) added(label.name);
    return created;
  };

  const startCreating = (what: Creating) => {
    if (what === "variables" && isRefused(open()?.project?.manifest.variables)) return;
    setError("");
    setCreating(what);
  };

  /** The browser says that a dialog closed a moment after: another may already be open. */
  const stopCreating = (what: Creating) => {
    if (creating() === what) startCreating(undefined);
  };

  /** Tells whether errors must be fixed first: the dialogs show what plugins accept only. */
  const isRefused = (variables: Variables = {}, object?: ObjectDefinition) => {
    const current = open();
    if (current === undefined || isBlocked(current)) {
      setError("Fix the errors of the project first, then change it");
      return true;
    }
    const tooMany = Object.keys(variables).length > MAX_ROWS;
    if (!tooMany && (object === undefined || !isTooLarge(object))) return false;
    setError("This holds too much to show here: change its file instead");
    return true;
  };

  /** Opens the settings of a scene or an object, or closes them. */
  const showSettings = (scene?: ProjectScene, object?: ObjectDefinition) => {
    const isOpening = scene !== undefined || object !== undefined;
    if (isOpening && isRefused(scene?.definition.variables, object)) return;
    setError("");
    setSceneSettings(scene);
    setObjectSettings(object);
    // What had the focus may be gone, with the scene or the object removed.
    if (!isOpening) restoreFocus(null);
  };

  const editObject = (id: string) =>
    showSettings(
      undefined,
      open()?.project?.objects.find((object) => object.id === id),
    );

  /** Removes something after a question; a refusal comes before it, with its reason. */
  const removeAfter = async (
    question: string,
    change: (open: OpenProject) => OpenProject,
    name: string,
  ) => {
    const isAllowed = edit((current) => {
      change(current);
      return current;
    });
    // The desktop app answers later, with a promise, unlike browsers.
    if (!isAllowed || !(await window.confirm(question)) || !edit(change)) return false;
    setStatus(`Removed ${name}`);
    return true;
  };

  const removeObjectAfter = ({ id, name }: ObjectDefinition) => {
    const count = (open()?.project?.scenes ?? [])
      .flatMap(({ instances }) => instances)
      .filter(({ objectId }) => objectId === id).length;
    const instances = count === 0 ? "" : `, and its ${count} instance${count === 1 ? "" : "s"}`;
    return removeAfter(
      `Remove the object "${toPrintable(name)}"${instances}? Undo brings it back.`,
      (current) => removeObject(current, id),
      name,
    );
  };

  const removeSceneAfter = ({ definition: { id, name } }: ProjectScene) => {
    const scenes = open()?.project?.scenes ?? [];
    const next = scenes[1]?.definition.name;
    const effect =
      scenes[0]?.definition.id !== id
        ? ""
        : next === undefined
          ? " Without a scene, the game cannot be played."
          : ` The game will start with "${toPrintable(next)}".`;
    return removeAfter(
      `Remove the scene "${toPrintable(name)}", with its instances and its events?${effect} Undo brings it back.`,
      (current) => removeScene(current, id),
      name,
    );
  };

  const editFolder = (edited: EditedFolder) => {
    if (isRefused()) return;
    setError("");
    setFolderDialog(edited);
  };

  const removeFolderAfter = async (path: string, withContent: boolean) => {
    const name = toPrintable(path);
    if (!withContent) {
      if (edit((current) => removeFolder(current, path))) setStatus(`Deleted the folder ${name}`);
      return;
    }
    const names = objectsWithin(open()?.project ?? { objects: [] }, path).map((object) =>
      toPrintable(object.name),
    );
    const more = names.length > 10 ? ` and ${names.length - 10} more` : "";
    const count = `${names.length} object${names.length === 1 ? "" : "s"}`;
    const content = names.length === 0 ? "" : `: ${names.slice(0, 10).join(", ")}${more}`;
    await removeAfter(
      `Delete the folder "${name}" with its ${count}${content}? Their instances go too. Undo brings everything back.`,
      (current) => removeFolderWithContent(current, path),
      name,
    );
  };

  const putInFolder = (id: string, path: string) => {
    const before = open();
    if (!edit((current) => moveObject(current, id, path)) || open() === before) return;
    const name = open()?.project?.objects.find((object) => object.id === id)?.name ?? "";
    setStatus(path === "" ? `Moved ${name} to the top level` : `Moved ${name} to ${path}`);
  };

  const reorderScene = (id: string, place: number) => {
    const before = open();
    if (!edit((current) => moveScene(current, id, place)) || open() === before) return;
    const scenes = open()?.project?.scenes ?? [];
    const index = scenes.findIndex(({ definition }) => definition.id === id);
    const name = scenes[index]?.definition.name ?? "";
    setStatus(`Moved ${name} to ${index + 1}`);
    setNotice(
      index === 0
        ? `${name} moved to 1: the game now starts with it.`
        : `${name} moved to ${index + 1}. The order decides which scene comes next in the game.`,
    );
  };

  const save = () =>
    run(async () => {
      const current = open();
      if (current === undefined) return;
      const shown = scene();
      const saved = await saveProject(current);
      setOpen(saved);
      setStatus(`Saved ${current.storage.name}`);
      // After the save, which it can neither delay nor fail.
      void recentList.remember(saved, shown);
    });

  /** Plays from the beginning of a scene. */
  const play = (sceneId: string | undefined) => {
    const current = open();
    if (current === undefined || sceneId === undefined) return;
    try {
      setPlaying(gameToPlay(current, sceneId));
      setError("");
    } catch (caught) {
      if (!(caught instanceof ProjectStorageError)) console.error(caught);
      setError(toPrintable(caught instanceof Error ? caught.message : String(caught)));
    }
  };

  const importImage = (file: File) =>
    run(async () => {
      const size = readImageSize(await readImageHeader(file));
      if (size === undefined) {
        throw new ProjectStorageError(`${file.name} is not a PNG, JPEG or WebP image`);
      }
      setEdited({
        path: suggestImagePath(file.name),
        isNew: true,
        // A copy: the file picked still follows the one on disk, which may change or go.
        content: new Blob([await file.arrayBuffer()]),
        size,
        settings: DEFAULT_IMAGE_SETTINGS,
      });
    });

  /** An image of the project, for a dialog; undefined when it cannot be read. */
  const toEdited = ({ path, width, height, settings }: ProjectImage): EditedImage | undefined => {
    const content = open()?.current.images.get(path);
    if (content === undefined || width === undefined || height === undefined) return undefined;
    return { path, isNew: false, content, size: { width, height }, settings };
  };

  /** The images of the project, for a dialog that draws them; undefined when too large. */
  const shownImages = (): EditedImage[] | undefined => {
    const images = open()?.project?.images ?? [];
    try {
      checkImagePixels(images);
    } catch {
      // The scene editor says why, and what is wrong.
      return undefined;
    }
    return images.flatMap((image) => toEdited(image) ?? []);
  };

  const editImage = (image: ProjectImage) => {
    setError("");
    setEdited(toEdited(image));
  };

  const submitImage = async (path: string, content: Blob, settings: ImageSettings) => {
    await run(async () => {
      const current = open();
      if (current !== undefined) setOpen(await setImage(current, path, content, settings));
      setEdited(undefined);
    });
    // The dialog is gone, with the focus: go to the image it changed.
    if (edited() !== undefined) return;
    for (const button of document.querySelectorAll<HTMLElement>("button[data-image]")) {
      if (button.dataset["image"] === path) button.focus();
    }
  };

  const openActions = {
    get busy() {
      return busy();
    },
    onNew: () => {
      startCreating("project");
      void refreshLocation();
    },
    onOpenFolder: () => openFrom(pickFolder),
    onOpenZip: openZip,
  };

  return (
    <>
      <Show when={open()} fallback={<Home {...openActions} {...recentActions} />}>
        {(current) => (
          <>
            <Toolbar
              {...openActions}
              open={current()}
              view={view()}
              onView={setView}
              onHome={goHome}
              onUndo={() => edit(undo)}
              onRedo={() => edit(redo)}
              onSave={save}
              onPlayScene={() => play(scene()?.definition.id)}
              onPlayGame={() => play(current().project?.scenes[0]?.definition.id)}
            />
            <main class={`workspace ${current().project === undefined ? "broken" : view()}`}>
              <Show when={current().project}>
                {(project) => (
                  <Contents
                    project={project()}
                    sceneId={scene()?.definition.id}
                    busy={busy()}
                    onOpenScene={setPickedScene}
                    onImport={importImage}
                    onEditImage={editImage}
                    onGameVariables={() => startCreating("variables")}
                    onPicture={() => {
                      setError("");
                      setPictured(current());
                    }}
                    onNewScene={() => startCreating("scene")}
                    onEditScene={(id) =>
                      showSettings(project().scenes.find(({ definition }) => definition.id === id))
                    }
                    onMoveScene={reorderScene}
                    onNewObject={(image) =>
                      startCreating(image === undefined ? "label" : toEdited(image))
                    }
                    onEditObject={editObject}
                    onMoveObject={putInFolder}
                    onEditFolder={editFolder}
                    onRemoveFolder={removeFolderAfter}
                  />
                )}
              </Show>
              <Show when={view() === "scene" ? undefined : current().project}>
                {(project) => (
                  <Show
                    when={view() === "events" ? (scene()?.definition.id ?? "") : "functions"}
                    keyed
                  >
                    {(_sheet) => (
                      <EventEditor
                        project={project()}
                        sceneId={view() === "events" ? scene()?.definition.id : undefined}
                        title={
                          view() === "events"
                            ? `Events of ${scene()?.definition.name}`
                            : "Functions every scene can call"
                        }
                        images={current().current.images}
                        layout={eventLayout()}
                        onLayout={setEventLayout}
                        busy={busy()}
                        error={error()}
                        onEdit={edit}
                        onDialog={(isOpen) => {
                          setError("");
                          setInEvents(isOpen);
                        }}
                      />
                    )}
                  </Show>
                )}
              </Show>
              <Show when={view() === "scene" ? scene()?.definition.id : undefined} keyed>
                {(_sceneId) => (
                  <Show when={scene()}>
                    {(shown) => (
                      <Show when={current().project}>
                        {(project) => (
                          <SceneEditor
                            project={project()}
                            images={current().current.images}
                            scene={shown()}
                            busy={busy()}
                            onEdit={edit}
                            onEditObject={editObject}
                          />
                        )}
                      </Show>
                    )}
                  </Show>
                )}
              </Show>
              <Show when={view() !== "functions" && current().project?.scenes.length === 0}>
                <section class="no-scene">
                  <Icon name="clapperboard" />
                  <h2>This project has no scene</h2>
                  <p>A game needs at least one: it starts with the first.</p>
                  <IconButton
                    icon="plus"
                    label="Create a scene"
                    showLabel
                    class="primary"
                    disabled={busy()}
                    onClick={() => startCreating("scene")}
                  />
                </section>
              </Show>
              <Problems open={current()} />
            </main>
          </>
        )}
      </Show>
      <div class="toast">
        <Icon name="circle-alert" />
        <p role="alert" class="error">
          {inDialog() ? "" : error()}
        </p>
        <IconButton icon="x" label="Close the message" onClick={() => setError("")} />
      </div>
      {/* The status line says it to screen readers. */}
      <Show when={notice()}>
        <div class="toast notice">
          <Icon name="info" />
          <p>{notice()}</p>
          <IconButton icon="undo-2" label="Undo" showLabel onClick={() => edit(undo)} />
          <IconButton icon="x" label="Close the message" onClick={() => setNotice("")} />
        </div>
      </Show>
      <footer class="status-bar">
        <p
          role="status"
          tabindex={-1}
          ref={(element) => {
            statusLine = element;
          }}
        >
          {status()}
        </p>
        <Show when={unsaved()}>
          <span>Unsaved changes</span>
        </Show>
        <Show when={open()?.project?.manifest.settings}>
          {(settings) => (
            <span class="game-size">
              Game: {settings().width} × {settings().height} pixels, {settings().textureFiltering}{" "}
              textures
            </span>
          )}
        </Show>
      </footer>
      <Show when={playing()} keyed>
        {(game) => (
          <PlayDialog
            game={game}
            onClose={() => setPlaying((now) => (now === game ? undefined : now))}
          />
        )}
      </Show>
      <Show when={creating() === "project"}>
        <NewProjectDialog
          busy={busy()}
          inFolder={canPickFolder()}
          place={place()}
          onPickLocation={chooseLocation}
          error={error()}
          onClose={() => stopCreating("project")}
          onSubmit={newProject}
        />
      </Show>
      <Show when={pictured()} keyed>
        {(target) => {
          const { picture, automaticPicture } = target.project?.manifest ?? {};
          const style = target.project?.scenes[0]?.definition.style;
          return (
            <PictureDialog
              picture={picture === undefined ? undefined : target.current.images.get(picture)}
              isAutomatic={automaticPicture !== false}
              icon={STYLES.find(({ id }) => id === style)?.icon ?? "image"}
              error={error()}
              onClose={() => setPictured((now) => (now === target ? undefined : now))}
              onSubmit={(change) => submitPicture(target, change)}
            />
          );
        }}
      </Show>
      <Show when={creating() === "scene" ? open()?.project : undefined}>
        {(project) => (
          <SceneDialog
            size={project().manifest.settings}
            error={error()}
            onClose={() => stopCreating("scene")}
            onSubmit={newScene}
          />
        )}
      </Show>
      <Show when={folder()} keyed>
        {(shown) => (
          <FolderDialog
            folder={shown}
            folders={folderPaths(open()?.project ?? { objects: [] })}
            error={error()}
            onClose={() => setFolderDialog((now) => (now === shown ? undefined : now))}
            onSubmit={(chosen) =>
              edit((current) => setFolder(current, chosen, shown.isNew ? undefined : shown.path))
            }
          />
        )}
      </Show>
      <Show when={creating() === "label"}>
        <LabelDialog error={error()} onClose={() => stopCreating("label")} onSubmit={newLabel} />
      </Show>
      <Show when={creating() === "variables" ? open()?.project : undefined}>
        {(project) => (
          <GameVariablesDialog
            variables={project().manifest.variables}
            error={error()}
            onClose={() => stopCreating("variables")}
            onSubmit={(rows) => edit((current) => changeGameVariables(current, rows))}
          />
        )}
      </Show>
      <Show when={sceneSettings()} keyed>
        {(shown) => (
          <SceneDialog
            scene={shown.definition}
            size={shown.definition}
            isStart={open()?.project?.scenes[0]?.definition.id === shown.definition.id}
            error={error()}
            onClose={() => {
              if (sceneSettings() === shown) showSettings();
            }}
            onRemove={() => removeSceneAfter(shown)}
            onSubmit={(scene, isStart, variables) =>
              edit((current) =>
                changeScene(current, shown.definition.id, scene, isStart, variables),
              )
            }
          />
        )}
      </Show>
      <Show when={objectSettings()} keyed>
        {(shown) => (
          <ObjectSettingsDialog
            object={shown}
            images={shownImages()}
            folders={folderPaths(open()?.project ?? { objects: [] })}
            error={error()}
            onClose={() => {
              if (objectSettings() === shown) showSettings();
            }}
            onRemove={() => removeObjectAfter(shown)}
            onSubmit={(draft) =>
              edit((current) => changeObject(current, shown.id, toChange(draft, shown)))
            }
          />
        )}
      </Show>
      <Show when={imageOf(creating())} keyed>
        {(image) => (
          <ObjectDialog
            image={image}
            error={error()}
            onClose={() => stopCreating(image)}
            onSubmit={newObject}
          />
        )}
      </Show>
      <Show when={edited()} keyed>
        {(image) => (
          <ImageDialog
            image={image}
            error={error()}
            taken={open()?.current.files.keys() ?? []}
            // The browser says so a moment after: another image may already be open.
            onClose={() => setEdited((now) => (now === image ? undefined : now))}
            onSubmit={(path, settings) => submitImage(path, image.content, settings)}
          />
        )}
      </Show>
    </>
  );
}
