/** The panels that show what a project holds, and its problems. */
import { formatProblem, type Project, type ProjectImage } from "@fennec-wge/format";
import { type Element, For, Show } from "solid-js";
import { Icon, IconButton, type IconName } from "./icon.tsx";
import { ObjectTree, type ObjectTreeActions } from "./object-tree.tsx";
import { hasUnsavedChanges, isBlocked, type OpenProject } from "./open-project.ts";
import { SceneList } from "./scene-list.tsx";

/** A button that opens the browser's file picker. */
export function FileButton(props: {
  readonly icon: IconName;
  readonly label: string;
  readonly showLabel?: boolean;
  readonly accept: string;
  readonly disabled: boolean;
  readonly onPick: (file: File) => void;
}) {
  let input: HTMLInputElement | undefined;
  return (
    <>
      <IconButton
        icon={props.icon}
        label={props.label}
        showLabel={props.showLabel ?? false}
        disabled={props.disabled}
        onClick={() => input?.click()}
      />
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

/** The problems of the project, folded while there are none. */
export function Problems(props: { readonly open: OpenProject }) {
  const count = () => props.open.problems.length;
  return (
    <section class="problems-panel">
      <details open={count() > 0}>
        <summary>
          <Icon name={isBlocked(props.open) ? "circle-alert" : "list-checks"} />
          <h2>Problems ({count()})</h2>
          <Show when={count() === 0}>
            <span class="detail">No problems found.</span>
          </Show>
        </summary>
        <Show when={isBlocked(props.open)}>
          <p>
            {hasUnsavedChanges(props.open)
              ? "The project cannot be saved with these errors. If a change made here caused them, change it back."
              : "Fix the errors in these files, then open the project again: it cannot be saved yet."}
          </p>
        </Show>
        <ul class="problems">
          <For each={props.open.problems}>{(problem) => <li>{formatProblem(problem)}</li>}</For>
        </ul>
      </details>
    </section>
  );
}

function describeGrid({ settings: { grid } }: ProjectImage): string {
  return grid === null ? "plain image" : `${grid.columns} × ${grid.rows} cells`;
}

/** A part of the project that folds, with a button to add to it. */
function Group(props: {
  readonly title: string;
  readonly add: Element;
  readonly children: Element;
}) {
  return (
    <section class="group">
      <details open>
        <summary>
          <Icon name="chevron-right" />
          <h2>{props.title}</h2>
        </summary>
        {props.children}
      </details>
      {/* Beside the title: a button inside would fold the part too. */}
      <span class="adds">{props.add}</span>
    </section>
  );
}

/** The project tree: its scenes, its objects and its images. */
export function Contents(
  props: ObjectTreeActions & {
    readonly project: Project;
    /** ID of the scene in the scene editor. */
    readonly sceneId: string | undefined;
    readonly busy: boolean;
    readonly onOpenScene: (sceneId: string) => void;
    readonly onImport: (file: File) => void;
    readonly onEditImage: (image: ProjectImage) => void;
    readonly onGameVariables: () => void;
    readonly onPicture: () => void;
    readonly onNewScene: () => void;
    readonly onEditScene: (sceneId: string) => void;
    readonly onMoveScene: (sceneId: string, place: number) => void;
    /** Creates an object with a picture, or a text or a counter. */
    readonly onNewObject: (image?: ProjectImage) => void;
  },
) {
  return (
    <aside class="tree" aria-label="Project">
      <header>
        <h2>{props.project.manifest.name}</h2>
        <IconButton
          icon="variable"
          label="Game variables"
          disabled={props.busy}
          onClick={() => props.onGameVariables()}
        />
        <IconButton
          icon="image"
          label="Picture of the project"
          disabled={props.busy}
          onClick={() => props.onPicture()}
        />
      </header>
      <Group
        title={`Scenes (${props.project.scenes.length})`}
        add={
          <IconButton
            icon="plus"
            label="New scene"
            disabled={props.busy}
            onClick={() => props.onNewScene()}
          />
        }
      >
        <SceneList
          scenes={props.project.scenes}
          sceneId={props.sceneId}
          busy={props.busy}
          onOpen={props.onOpenScene}
          onEdit={props.onEditScene}
          onMove={props.onMoveScene}
        />
      </Group>
      <Group
        title={`Objects (${props.project.objects.length})`}
        add={
          <>
            <IconButton
              icon="folder-plus"
              label="New folder"
              disabled={props.busy}
              onClick={() => props.onEditFolder({ isNew: true, inside: "" })}
            />
            <IconButton
              icon="plus"
              label="New text or counter"
              disabled={props.busy}
              onClick={() => props.onNewObject()}
            />
          </>
        }
      >
        <Show when={props.project.objects.length === 0}>
          <p class="hint">
            For an object with a picture, import an image, then choose New object beside it.
          </p>
        </Show>
        <ObjectTree
          project={props.project}
          busy={props.busy}
          onEditObject={props.onEditObject}
          onMoveObject={props.onMoveObject}
          onEditFolder={props.onEditFolder}
          onRemoveFolder={props.onRemoveFolder}
        />
      </Group>
      <Group
        title={`Images (${props.project.images.length})`}
        add={
          <FileButton
            icon="image-up"
            label="Import image"
            accept=".png,.jpg,.jpeg,.webp"
            disabled={props.busy}
            onPick={props.onImport}
          />
        }
      >
        <ul>
          <For each={props.project.images} keyed={(image) => image.path}>
            {(image) => (
              <li>
                <button
                  type="button"
                  class="row"
                  data-image={image().path}
                  aria-label={image().path}
                  title={`${image().path}, ${describeGrid(image())}`}
                  disabled={props.busy}
                  onClick={() => props.onEditImage(image())}
                >
                  <Icon name="image" />
                  <span>{image().path.split("/").at(-1)}</span>
                </button>
                <IconButton
                  icon="plus"
                  label={`New object from ${image().path}`}
                  disabled={props.busy}
                  onClick={() => props.onNewObject(image())}
                />
              </li>
            )}
          </For>
        </ul>
      </Group>
    </aside>
  );
}
