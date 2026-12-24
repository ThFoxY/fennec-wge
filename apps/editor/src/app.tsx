/**
 * The editor's window: opens a project, shows what it holds and its problems, and saves it.
 */
import {
  DEFAULT_IMAGE_SETTINGS,
  formatProblem,
  type ImageSettings,
  type Project,
  type ProjectImage,
  readImageSize,
} from "@fennec-wge/format";
import { isTauri } from "@tauri-apps/api/core";
import { createSignal, For, flush, onSettled, Show } from "solid-js";
import { canPickFolder, download, guardClosing, pickFolder } from "./browser-files.ts";
import { type EditedImage, ImageDialog } from "./image-dialog.tsx";
import { suggestImagePath } from "./image-import.ts";
import {
  canSave,
  hasUnsavedChanges,
  isBlocked,
  type OpenProject,
  openProject,
  SaveError,
  saveProject,
  setImage,
} from "./open-project.ts";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";
import { readImageHeader } from "./read-project.ts";
import { zipStorage } from "./zip-storage.ts";

export function App() {
  const [open, setOpen] = createSignal<OpenProject | undefined>(undefined);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [status, setStatus] = createSignal("");
  const [edited, setEdited] = createSignal<EditedImage | undefined>(undefined);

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

  /**
   * Runs one action at a time, and shows its error. Buttons are disabled meanwhile, which
   * takes the focus away from them: it is given back, or goes to the status line.
   */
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
      flush();
      if (document.activeElement === document.body) {
        if (focused instanceof HTMLElement) focused.focus();
        if (document.activeElement === document.body) statusLine?.focus();
      }
    }
  };

  const openFrom = (pick: () => Promise<ProjectStorage | undefined>) =>
    run(async () => {
      // Asked after picking: browsers open the picker only just after a click.
      const storage = await pick();
      if (storage === undefined) return;
      // The desktop app answers later, with a promise, unlike browsers.
      const question = "Open another project and lose the unsaved changes?";
      if (unsaved() && !(await window.confirm(question))) return;
      setOpen(await openProject(storage));
    });

  const openZip = (file: File) =>
    openFrom(async () => zipStorage(file.name, new Uint8Array(await file.arrayBuffer()), download));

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

  const editImage = (image: ProjectImage) => {
    const content = open()?.current.images.get(image.path);
    setError("");
    if (content === undefined || image.width === undefined || image.height === undefined) return;
    setEdited({
      path: image.path,
      isNew: false,
      content,
      size: { width: image.width, height: image.height },
      settings: image.settings,
    });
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
        <Show when={canPickFolder()}>
          <button type="button" disabled={busy()} onClick={() => openFrom(pickFolder)}>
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
        {edited() === undefined ? error() : ""}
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
              <h2>Open a project to start</h2>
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
              <Problems open={current()} />
              <Show when={current().project}>
                {(project) => (
                  <Contents
                    project={project()}
                    busy={busy()}
                    onImport={importImage}
                    onEditImage={editImage}
                  />
                )}
              </Show>
            </>
          )}
        </Show>
      </main>
      <Show when={edited()}>
        {(image) => (
          <ImageDialog
            image={image()}
            error={error()}
            taken={open()?.current.files.keys() ?? []}
            onClose={() => setEdited(undefined)}
            onSubmit={(path, settings) => submitImage(path, image().content, settings)}
          />
        )}
      </Show>
    </>
  );
}

/** A button that opens the browser's file picker. */
function FileButton(props: {
  readonly label: string;
  readonly accept: string;
  readonly disabled: boolean;
  readonly onPick: (file: File) => void;
}) {
  let input: HTMLInputElement | undefined;
  return (
    <>
      <button type="button" disabled={props.disabled} onClick={() => input?.click()}>
        {props.label}
      </button>
      <input
        type="file"
        hidden
        accept={props.accept}
        aria-label={props.label}
        ref={(element) => {
          input = element;
        }}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // Emptied, so picking the same file again is still a change.
          event.currentTarget.value = "";
          if (file !== undefined) props.onPick(file);
        }}
      />
    </>
  );
}

function Problems(props: { readonly open: OpenProject }) {
  return (
    <section>
      <h2>Problems ({props.open.problems.length})</h2>
      <Show when={isBlocked(props.open)}>
        <p>
          {hasUnsavedChanges(props.open)
            ? "The project cannot be saved with these errors. If a change made here caused them, change it back."
            : "Fix the errors in these files, then open the project again: it cannot be saved yet."}
        </p>
      </Show>
      <Show when={props.open.problems.length > 0} fallback={<p>No problems found.</p>}>
        <ul class="problems">
          <For each={props.open.problems}>{(problem) => <li>{formatProblem(problem)}</li>}</For>
        </ul>
      </Show>
    </section>
  );
}

function Contents(props: {
  readonly project: Project;
  readonly busy: boolean;
  readonly onImport: (file: File) => void;
  readonly onEditImage: (image: ProjectImage) => void;
}) {
  const settings = () => props.project.manifest.settings;
  return (
    <>
      <section>
        <h2>{props.project.manifest.name}</h2>
        <p>
          {settings().width} × {settings().height} pixels, {settings().textureFiltering} textures
        </p>
      </section>
      <section>
        <h2>Scenes ({props.project.scenes.length})</h2>
        <ul>
          <For each={props.project.scenes}>
            {(scene) => (
              <li>
                {scene.definition.name}
                <span class="detail">{scene.instances.length} instances</span>
              </li>
            )}
          </For>
        </ul>
      </section>
      <section>
        <h2>Objects ({props.project.objects.length})</h2>
        <ul>
          <For each={props.project.objects}>
            {(object) => (
              <li>
                {object.name}
                <span class="detail">{object.type}</span>
              </li>
            )}
          </For>
        </ul>
      </section>
      <section>
        <h2>Images ({props.project.images.length})</h2>
        <FileButton
          label="Import image"
          accept=".png,.jpg,.jpeg,.webp"
          disabled={props.busy}
          onPick={props.onImport}
        />
        <ul>
          <For each={props.project.images}>
            {(image) => (
              <li>
                <button
                  type="button"
                  class="link"
                  data-image={image.path}
                  disabled={props.busy}
                  onClick={() => props.onEditImage(image)}
                >
                  {image.path}
                </button>
                <span class="detail">
                  {image.settings.grid === null
                    ? "plain image"
                    : `${image.settings.grid.columns} × ${image.settings.grid.rows} cells`}
                </span>
              </li>
            )}
          </For>
        </ul>
      </section>
    </>
  );
}
