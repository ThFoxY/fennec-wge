/** The home page: the projects opened on this device (docs/adr/0085), and how to open others. */
import { toPrintable } from "@fennec-wge/format";
import { isTauri } from "@tauri-apps/api/core";
import { createMemo, createSignal, For, Show } from "solid-js";
import { canPickFolder } from "./browser-files.ts";
import { Icon, IconButton, type IconName } from "./icon.tsx";
import { GAME_TYPES, STYLES } from "./kits.ts";
import { Links } from "./links.tsx";
import { MenuButton, type MenuItem } from "./menu.tsx";
import { ProjectPicture } from "./picture-dialog.tsx";
import {
  describeMoment,
  type RecentOrder,
  type RecentProject,
  showPlace,
  sortRecent,
} from "./recent-projects.ts";
import { MARK, type OpenActions, OpenButtons } from "./window-frame.tsx";

/** What the home page does with the projects it lists. */
export interface RecentActions {
  /** Undefined until the list is read. */
  readonly recent: readonly RecentProject[] | undefined;
  readonly onOpen: (project: RecentProject) => void;
  /** Looks for a project whose folder moved. */
  readonly onLocate: (project: RecentProject) => void;
  readonly onPin: (project: RecentProject) => void;
  /** Takes it out of the list only. */
  readonly onForget: (project: RecentProject) => void;
  /** Moves its folder to the trash, after a question. */
  readonly onDelete: (project: RecentProject) => void;
  readonly onShowFolder: (project: RecentProject) => void;
  readonly onChangePicture: (project: RecentProject) => void;
  readonly onRemovePicture: (project: RecentProject) => void;
}

type Actions = OpenActions & RecentActions;

const NO_FOLDER_HERE =
  "A Fennec project is a folder. This browser does not let Fennec save into one, so open a zip of it instead; saving downloads a new zip. To work directly in the folder, use Chrome or Edge.";

const styleOf = ({ style }: RecentProject) => STYLES.find(({ id }) => id === style);

/** How the page was last shown on this device; the first choice when nothing says it. */
function keptChoice<T extends string>(key: string, choices: readonly [T, ...T[]]): T {
  try {
    const kept = localStorage.getItem(`fennec.home.${key}`);
    return choices.find((choice) => choice === kept) ?? choices[0];
  } catch {
    // The user may forbid sites to keep data.
    return choices[0];
  }
}

function keepChoice(key: string, choice: string): void {
  try {
    localStorage.setItem(`fennec.home.${key}`, choice);
  } catch {
    // As above: the choice lasts until the page closes.
  }
}

/** The window before a project is open. */
export function Home(props: Actions) {
  return (
    <main class="home">
      <nav aria-label="Fennec">
        <h1>
          <img src={MARK} alt="" />
          Fennec
        </h1>
        <OpenButtons {...props} showLabel />
        <Links />
      </nav>
      <Show when={props.recent}>
        {(recent) => (
          <Show when={recent().length > 0} fallback={<Welcome />}>
            <Projects {...props} recent={recent()} />
          </Show>
        )}
      </Show>
    </main>
  );
}

/** Nothing to show yet, and how to start. */
function Welcome() {
  return (
    <section class="welcome">
      <Icon name="folder-open" />
      <h2>Create or open a project to start</h2>
      <p>
        {canPickFolder()
          ? "A Fennec project is a folder: pick the one that holds fennec.json."
          : NO_FOLDER_HERE}
      </p>
    </section>
  );
}

function Projects(props: Actions & { readonly recent: readonly RecentProject[] }) {
  const [search, setSearch] = createSignal("");
  const [order, setOrder] = createSignal<RecentOrder>(keptChoice("order", ["opened", "name"]));
  const [layout, setLayout] = createSignal<"list" | "grid">(keptChoice("layout", ["list", "grid"]));
  const changeOrder = (next: RecentOrder) => {
    setOrder(next);
    keepChoice("order", next);
  };
  const changeLayout = (next: "list" | "grid") => {
    setLayout(next);
    keepChoice("layout", next);
  };
  const found = createMemo(() => sortRecent(props.recent, order(), search()));
  const pinned = createMemo(() => found().filter(({ isPinned }) => isPinned));
  const others = createMemo(() => found().filter(({ isPinned }) => !isPinned));

  const group = (title: string, icon: IconName, projects: () => readonly RecentProject[]) => (
    <Show when={projects().length > 0}>
      <h3>
        <Icon name={icon} />
        {title}
      </h3>
      <ul class={`projects ${layout()}`} aria-label={title}>
        <For each={projects()} keyed={({ id }) => id}>
          {(project) => <ProjectItem {...props} project={project()} />}
        </For>
      </ul>
    </Show>
  );

  return (
    <section class="projects-page" aria-label="Projects">
      <header>
        <h2>Projects</h2>
        <label class="search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Search projects"
            placeholder="Search projects"
            value={search()}
            onInput={(event) => setSearch(event.currentTarget.value)}
          />
        </label>
        <label>
          Sort by
          <select onChange={(event) => changeOrder(event.currentTarget.value as RecentOrder)}>
            <option value="opened" selected={order() === "opened"}>
              Last opened
            </option>
            <option value="name" selected={order() === "name"}>
              Name
            </option>
          </select>
        </label>
        <fieldset class="views">
          <legend class="unseen">Show as</legend>
          <LayoutButton
            icon="list"
            label="List"
            isOn={layout() === "list"}
            onPick={() => changeLayout("list")}
          />
          <LayoutButton
            icon="layout-grid"
            label="Grid"
            isOn={layout() === "grid"}
            onPick={() => changeLayout("grid")}
          />
        </fieldset>
      </header>
      <Show when={!canPickFolder()}>
        <p class="banner">
          <Icon name="info" />
          {NO_FOLDER_HERE}
        </p>
      </Show>
      {group("Pinned", "pin", pinned)}
      {group("Recent", "clock", others)}
      <Show when={found().length === 0}>
        <p class="detail">No project has these words in its name or its folder.</p>
      </Show>
    </section>
  );
}

function LayoutButton(props: {
  readonly icon: IconName;
  readonly label: string;
  readonly isOn: boolean;
  readonly onPick: () => void;
}) {
  return (
    <button
      type="button"
      class="icon-only"
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.isOn ? "true" : "false"}
      onClick={() => props.onPick()}
    >
      <Icon name={props.icon} />
    </button>
  );
}

function ProjectItem(props: Actions & { readonly project: RecentProject }) {
  // It comes from a file someone else may have written.
  const name = () => toPrintable(props.project.name);
  const picture = createMemo(() => {
    const { picture } = props.project;
    return picture && new Blob([picture.bytes], { type: picture.type });
  });
  const kind = () => {
    const { gameType } = props.project;
    const type = GAME_TYPES.find(({ id }) => id === gameType)?.name.toLowerCase();
    return `${styleOf(props.project)?.name}, ${type ?? toPrintable(gameType)}`;
  };
  const pin = (): MenuItem => ({
    icon: props.project.isPinned ? "pin-off" : "pin",
    label: props.project.isPinned ? "Unpin" : "Pin to the top",
    onPick: () => props.onPin(props.project),
  });
  const items = (): MenuItem[] => {
    const { place, isPictureChosen } = props.project;
    const hasFolder = place.kind !== "zip";
    return [
      pin(),
      ...(hasFolder
        ? [
            {
              icon: "image-up",
              label: "Change the picture…",
              onPick: () => props.onChangePicture(props.project),
            } as const,
          ]
        : []),
      ...(hasFolder && isPictureChosen
        ? [
            {
              icon: "image-off",
              label: "Remove the picture",
              onPick: () => props.onRemovePicture(props.project),
            } as const,
          ]
        : []),
      ...(isTauri() && place.kind === "desktop"
        ? [
            {
              icon: "folder-open",
              label: "Show in its folder",
              onPick: () => props.onShowFolder(props.project),
            } as const,
          ]
        : []),
      {
        icon: "x",
        label: "Remove from the list",
        onPick: () => props.onForget(props.project),
      },
      ...(isTauri() && place.kind === "desktop"
        ? [
            {
              icon: "trash-2",
              label: "Delete project…",
              onPick: () => props.onDelete(props.project),
            } as const,
          ]
        : []),
    ];
  };
  return (
    <li class={props.project.isMissing ? "missing" : ""}>
      <button
        type="button"
        class="open"
        disabled={props.busy || props.project.isMissing}
        onClick={() => props.onOpen(props.project)}
      >
        <ProjectPicture picture={picture()} icon={styleOf(props.project)?.icon ?? "image"} />
        <span class="names">
          <strong>{name()}</strong>
          <span class="detail">{showPlace(props.project)}</span>
        </span>
      </button>
      <span class="kind">{kind()}</span>
      <Show
        when={props.project.isMissing}
        fallback={<span class="moment">{describeMoment(props.project.openedAt, Date.now())}</span>}
      >
        <span class="moment error">Folder not found</span>
      </Show>
      <span class="actions">
        <Show
          when={props.project.isMissing}
          fallback={
            <>
              <IconButton
                icon={pin().icon}
                label={`${pin().label}: ${name()}`}
                disabled={props.busy}
                onClick={pin().onPick}
              />
              <MenuButton
                label={`More actions for ${name()}`}
                items={items()}
                disabled={props.busy}
              />
            </>
          }
        >
          <IconButton
            icon="folder-search"
            label={`Look for the folder of ${name()}`}
            disabled={props.busy}
            onClick={() => props.onLocate(props.project)}
          />
          <IconButton
            icon="x"
            label={`Remove ${name()} from the list`}
            disabled={props.busy}
            onClick={() => props.onForget(props.project)}
          />
        </Show>
      </span>
    </li>
  );
}
