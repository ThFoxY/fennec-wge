/**
 * The editor's window: opens a project, shows what it holds and its problems, and saves it.
 */
import {
  createId,
  DEFAULT_IMAGE_SETTINGS,
  type ImageSettings,
  type ProjectImage,
  type ProjectSettings,
  readImageSize,
} from "@fennec-wge/format";
import { isTauri } from "@tauri-apps/api/core";
import { createMemo, createSignal, flush, onSettled, Show } from "solid-js";
import { canPickFolder, download, guardClosing, pickFolder } from "./browser-files.ts";
import { ObjectDialog, ProjectDialog, SceneDialog } from "./create-dialogs.tsx";
import {
  addObject,
  addScene,
  createProject,
  type NewObject,
  type NewScene,
  zipFolder,
} from "./create-project.ts";
import { type EditedImage, ImageDialog } from "./image-dialog.tsx";
import { suggestImagePath } from "./image-import.ts";
import {
  canSave,
  hasUnsavedChanges,
  type OpenProject,
  openProject,
  redo,
  SaveError,
  saveProject,
  setImage,
  undo,
} from "./open-project.ts";
import { Contents, FileButton, Problems } from "./project-panels.tsx";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";
import { readImageHeader } from "./read-project.ts";
import { SceneEditor } from "./scene-editor.tsx";
import { newZipStorage, zipStorage } from "./zip-storage.ts";

/** The image an object is being created from. */
const imageOf = (what: "project" | "scene" | EditedImage | undefined) =>
  typeof what === "object" ? what : undefined;

/** Fields where Ctrl+Z belongs to the browser. */
const TEXT_FIELDS = "input:not([type=checkbox], [type=radio])";

export function App() {
  const [open, setOpen] = createSignal<OpenProject | undefined>(undefined);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [status, setStatus] = createSignal("");
  const [edited, setEdited] = createSignal<EditedImage | undefined>(undefined);
  /** What is being created, an object being given by its image. */
  const [creating, setCreating] = createSignal<"project" | "scene" | EditedImage | undefined>(
    undefined,
  );
  /** A dialog shows its own errors, over the window. */
  const inDialog = () => edited() !== undefined || creating() !== undefined;

  const [pickedScene, setPickedScene] = createSignal<string | undefined>(undefined);
  /** The scene in the scene editor: the one picked, or the one the game starts with. */
  const scene = createMemo(() => {
    const project = open()?.project;
    const find = (id: string | undefined) =>
      project?.scenes.find(({ definition }) => definition.id === id);
    return find(pickedScene()) ?? find(project?.manifest.startSceneId);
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
    try {
      setOpen(change(current));
      setError("");
      return true;
    } catch (caught) {
      if (!(caught instanceof ProjectStorageError)) console.error(caught);
      setError(caught instanceof Error ? caught.message : String(caught));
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
    /** Reads the project; undefined when the user cancelled in the meantime. */
    read: (storage: ProjectStorage) => Promise<OpenProject | undefined> = openProject,
  ) => {
    let opened = false;
    await run(async () => {
      // Asked after picking: browsers open the picker only just after a click.
      const storage = await pick();
      if (storage === undefined) return;
      // The desktop app answers later, with a promise, unlike browsers.
      const question = "Open another project and lose the unsaved changes?";
      if (unsaved() && !(await window.confirm(question))) return;
      const next = await read(storage);
      if (next === undefined) return;
      setOpen(next);
      opened = true;
    });
    return opened;
  };

  const openZip = (file: File) =>
    openFrom(async () => zipStorage(file.name, new Uint8Array(await file.arrayBuffer()), download));

  const newProject = (name: string, settings: ProjectSettings) =>
    openFrom(
      async () =>
        canPickFolder()
          ? pickFolder("Pick an empty folder for the project")
          : newZipStorage(zipFolder(name), download),
      async (storage) => {
        const created = await createProject(storage, name, settings);
        return creating() === "project" ? created : undefined;
      },
    );

  const newScene = (scene: NewScene) => {
    const id = createId();
    const created = edit((current) => addScene(current, scene, id));
    if (created) setPickedScene(id);
    return created;
  };

  const newObject = (object: NewObject) => {
    const created = edit((current) => addObject(current, object));
    if (created) setStatus(`Added ${object.name}: pick it in Objects to place it in the scene`);
    return created;
  };

  const startCreating = (what: "project" | "scene" | EditedImage | undefined) => {
    setError("");
    setCreating(what);
  };

  const save = () =>
    run(async () => {
      const current = open();
      if (current === undefined) return;
      setOpen(await saveProject(current));
      setStatus(`Saved ${current.storage.name}`);
    });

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

  return (
    <>
      <header class="toolbar">
        <h1>Fennec</h1>
        <button type="button" disabled={busy()} onClick={() => startCreating("project")}>
          New project
        </button>
        <Show when={canPickFolder()}>
          <button
            type="button"
            disabled={busy()}
            onClick={() => openFrom(() => pickFolder("Open a Fennec project"))}
          >
            Open folder
          </button>
        </Show>
        <Show when={!isTauri()}>
          <FileButton label="Open zip" accept=".zip" disabled={busy()} onPick={openZip} />
        </Show>
        <Show when={open()}>
          {(current) => (
            <>
              <p class="project-name">
                {current().storage.name}
                <Show when={unsaved()}>
                  <span class="unsaved">Unsaved changes</span>
                </Show>
              </p>
              <button
                type="button"
                disabled={busy() || current().past.length === 0}
                onClick={() => edit(undo)}
              >
                Undo
              </button>
              <button
                type="button"
                disabled={busy() || current().future.length === 0}
                onClick={() => edit(redo)}
              >
                Redo
              </button>
              <button
                type="button"
                class="primary"
                disabled={busy() || !canSave(current())}
                onClick={save}
              >
                {current().storage.saveLabel}
              </button>
            </>
          )}
        </Show>
      </header>
      <p role="alert" class="error">
        {inDialog() ? "" : error()}
      </p>
      <p
        role="status"
        tabindex={-1}
        ref={(element) => {
          statusLine = element;
        }}
      >
        {status()}
      </p>
      <main>
        <Show
          when={open()}
          fallback={
            <section class="welcome">
              <h2>Create or open a project to start</h2>
              <p>
                {canPickFolder()
                  ? "A Fennec project is a folder: pick the one that holds fennec.json."
                  : "A Fennec project is a folder. This browser does not let Fennec save into one, so open a zip of it instead; saving downloads a new zip. To work directly in the folder, use Chrome or Edge."}
              </p>
            </section>
          }
        >
          {(current) => (
            <>
              <Show when={scene()?.definition.id} keyed>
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
                          />
                        )}
                      </Show>
                    )}
                  </Show>
                )}
              </Show>
              <Problems open={current()} />
              <Show when={current().project}>
                {(project) => (
                  <Contents
                    project={project()}
                    sceneId={scene()?.definition.id}
                    busy={busy()}
                    onOpenScene={setPickedScene}
                    onImport={importImage}
                    onEditImage={editImage}
                    onNewScene={() => startCreating("scene")}
                    onNewObject={(image) => startCreating(toEdited(image))}
                  />
                )}
              </Show>
            </>
          )}
        </Show>
      </main>
      <Show when={creating() === "project"}>
        <ProjectDialog
          inFolder={canPickFolder()}
          error={error()}
          onClose={() => startCreating(undefined)}
          onSubmit={newProject}
        />
      </Show>
      <Show when={creating() === "scene" ? open()?.project : undefined}>
        {(project) => (
          <SceneDialog
            size={project().manifest.settings}
            error={error()}
            onClose={() => startCreating(undefined)}
            onSubmit={newScene}
          />
        )}
      </Show>
      <Show when={imageOf(creating())} keyed>
        {(image) => (
          <ObjectDialog
            image={image}
            error={error()}
            onClose={() => {
              // As below: another dialog may already be open.
              if (creating() === image) startCreating(undefined);
            }}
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
