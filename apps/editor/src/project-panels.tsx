/** The panels that show what a project holds, and its problems. */
import { formatProblem, type Project, type ProjectImage } from "@fennec-wge/format";
import { For, Show } from "solid-js";
import { hasUnsavedChanges, isBlocked, type OpenProject } from "./open-project.ts";

/** A button that opens the browser's file picker. */
export function FileButton(props: {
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

export function Problems(props: { readonly open: OpenProject }) {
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

function describeGrid({ settings: { grid } }: ProjectImage): string {
  return grid === null ? "plain image" : `${grid.columns} × ${grid.rows} cells`;
}

export function Contents(props: {
  readonly project: Project;
  /** ID of the scene in the scene editor. */
  readonly sceneId: string | undefined;
  readonly busy: boolean;
  readonly onOpenScene: (sceneId: string) => void;
  readonly onImport: (file: File) => void;
  readonly onEditImage: (image: ProjectImage) => void;
  readonly onGameVariables: () => void;
  readonly onNewScene: () => void;
  readonly onEditScene: (sceneId: string) => void;
  readonly onNewObject: (image: ProjectImage) => void;
}) {
  const settings = () => props.project.manifest.settings;
  return (
    <>
      <section>
        <h2>{props.project.manifest.name}</h2>
        <p>
          {settings().width} × {settings().height} pixels, {settings().textureFiltering} textures
        </p>
        <button type="button" disabled={props.busy} onClick={() => props.onGameVariables()}>
          Game variables
        </button>
      </section>
      <section>
        <h2>Scenes ({props.project.scenes.length})</h2>
        <button type="button" disabled={props.busy} onClick={() => props.onNewScene()}>
          New scene
        </button>
        <ul>
          {/* Rows stay from one edit to the next, with the focus. */}
          <For each={props.project.scenes} keyed={(scene) => scene.definition.id}>
            {(scene) => (
              <li>
                <button
                  type="button"
                  class="link"
                  aria-current={scene().definition.id === props.sceneId ? "true" : undefined}
                  onClick={() => props.onOpenScene(scene().definition.id)}
                >
                  {scene().definition.name}
                </button>
                <span class="detail">
                  {scene().instances.length} instances
                  {scene().definition.id === props.project.manifest.startSceneId ? ", start" : ""}
                </span>
                <button
                  type="button"
                  class="link detail"
                  aria-label={`Settings of the scene ${scene().definition.name}`}
                  disabled={props.busy}
                  onClick={() => props.onEditScene(scene().definition.id)}
                >
                  Settings
                </button>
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
          <For each={props.project.images} keyed={(image) => image.path}>
            {(image) => (
              <li>
                <button
                  type="button"
                  class="link"
                  data-image={image().path}
                  disabled={props.busy}
                  onClick={() => props.onEditImage(image())}
                >
                  {image().path}
                </button>
                <span class="detail">{describeGrid(image())}</span>
                <button
                  type="button"
                  class="link detail"
                  aria-label={`New object from ${image().path}`}
                  disabled={props.busy}
                  onClick={() => props.onNewObject(image())}
                >
                  New object
                </button>
              </li>
            )}
          </For>
        </ul>
      </section>
    </>
  );
}
