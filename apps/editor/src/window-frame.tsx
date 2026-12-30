/** What is around the project: the home page, and the bar at the top (docs/adr/0093). */
import { isTauri } from "@tauri-apps/api/core";
import { For, Show } from "solid-js";
import { canPickFolder } from "./browser-files.ts";
import { Icon, IconButton } from "./icon.tsx";
import { canSave, type OpenProject } from "./open-project.ts";
import { FileButton } from "./project-panels.tsx";

/** What the main part of the window edits. */
const VIEWS = [
  { view: "scene", label: "Scene", icon: "clapperboard" },
  { view: "events", label: "Events", icon: "table-2" },
  { view: "functions", label: "Functions", icon: "square-function" },
] as const;
export type View = (typeof VIEWS)[number]["view"];

interface OpenActions {
  readonly busy: boolean;
  readonly onNew: () => void;
  readonly onOpenFolder: () => void;
  readonly onOpenZip: (file: File) => void;
}

const MARK = `${import.meta.env.BASE_URL}icon.svg`;

/** The buttons that open a project, on the home page or in the bar. */
function OpenButtons(props: OpenActions & { readonly showLabel: boolean }) {
  return (
    <>
      <IconButton
        icon="plus"
        label="New project"
        showLabel={props.showLabel}
        class={props.showLabel ? "primary" : ""}
        disabled={props.busy}
        onClick={props.onNew}
      />
      <Show when={canPickFolder()}>
        <IconButton
          icon="folder-open"
          label="Open folder"
          showLabel={props.showLabel}
          disabled={props.busy}
          onClick={props.onOpenFolder}
        />
      </Show>
      <Show when={!isTauri()}>
        <FileButton
          icon="file-archive"
          label="Open zip"
          showLabel={props.showLabel}
          accept=".zip"
          disabled={props.busy}
          onPick={props.onOpenZip}
        />
      </Show>
    </>
  );
}

/** The window before a project is open. */
export function Home(props: OpenActions) {
  return (
    <main class="home">
      <nav aria-label="Projects">
        <h1>
          <img src={MARK} alt="" />
          Fennec
        </h1>
        <OpenButtons {...props} showLabel />
      </nav>
      <section class="welcome">
        <Icon name="folder-open" />
        <h2>Create or open a project to start</h2>
        <p>
          {canPickFolder()
            ? "A Fennec project is a folder: pick the one that holds fennec.json."
            : "A Fennec project is a folder. This browser does not let Fennec save into one, so open a zip of it instead; saving downloads a new zip. To work directly in the folder, use Chrome or Edge."}
        </p>
      </section>
    </main>
  );
}

/** The bar at the top: projects at the left, what is edited at the center, playing at the right. */
export function Toolbar(
  props: OpenActions & {
    readonly open: OpenProject;
    readonly view: View;
    readonly onView: (view: View) => void;
    readonly onUndo: () => void;
    readonly onRedo: () => void;
    readonly onSave: () => void;
    /** Plays the scene shown, or the game from its first scene. */
    readonly onPlayScene: () => void;
    readonly onPlayGame: () => void;
  },
) {
  /** A project with errors has none to show, but its button says what to fix. */
  const hasNoScene = () => props.open.project?.scenes.length === 0;
  return (
    <header class="toolbar">
      <div class="tools">
        <h1>
          <img src={MARK} alt="Fennec" />
        </h1>
        <OpenButtons {...props} showLabel={false} />
        <p class="detail">{props.open.storage.name}</p>
      </div>
      <Show when={props.open.project}>
        <fieldset class="views">
          <legend class="unseen">Edit</legend>
          <For each={VIEWS}>
            {({ view, label, icon }) => (
              <button
                type="button"
                aria-pressed={props.view === view ? "true" : "false"}
                onClick={() => props.onView(view)}
              >
                <Icon name={icon} />
                {label}
              </button>
            )}
          </For>
        </fieldset>
      </Show>
      <div class="tools">
        <IconButton
          icon="undo-2"
          label="Undo"
          disabled={props.busy || props.open.past.length === 0}
          onClick={props.onUndo}
        />
        <IconButton
          icon="redo-2"
          label="Redo"
          disabled={props.busy || props.open.future.length === 0}
          onClick={props.onRedo}
        />
        <IconButton
          icon="save"
          label={props.open.storage.saveLabel}
          disabled={props.busy || !canSave(props.open)}
          onClick={props.onSave}
        />
        <IconButton
          icon="clapperboard"
          label="Play scene"
          showLabel
          class="round"
          disabled={props.busy || hasNoScene()}
          onClick={props.onPlayScene}
        />
        <IconButton
          icon="play"
          label="Play game"
          showLabel
          class="round play-game"
          disabled={props.busy || hasNoScene()}
          onClick={props.onPlayGame}
        />
      </div>
    </header>
  );
}
