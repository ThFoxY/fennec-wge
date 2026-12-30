/** The New project window (docs/adr/0084, docs/adr/0088): the project, a style and a type. */
import {
  MAX_LINE_LENGTH,
  type ProjectSettings,
  slugError,
  TEXTURE_FILTERING_MODES,
  type TextureFiltering,
} from "@fennec-wge/format";
import { createMemo, createSignal, For, Show } from "solid-js";
import { type DialogProps, SizeFields } from "./create-dialogs.tsx";
import { freeSlug, type NewProject, suggestSlug } from "./create-project.ts";
import { FormDialog } from "./form-dialog.tsx";
import { Icon, IconButton } from "./icon.tsx";
import { type Choice, GAME_TYPES, kitFolders, STYLES } from "./kits.ts";
import type { ProjectLocation } from "./project-storage.ts";

/** Where to create the project, with the names already taken there. */
export interface PickedLocation {
  readonly location: ProjectLocation;
  readonly taken: ReadonlySet<string>;
}

/** Largest side of the game's screen, in pixels. */
const MAX_RESOLUTION = 16_384;

const RESOLUTIONS = [
  { width: 256, height: 224, ratio: "8:7" },
  { width: 320, height: 180, ratio: "16:9" },
  { width: 480, height: 270, ratio: "16:9" },
  // The first choice: it fits 1280 × 720 and 1920 × 1080 screens exactly, without blur.
  { width: 640, height: 360, ratio: "16:9" },
  { width: 1280, height: 720, ratio: "16:9" },
  { width: 1920, height: 1080, ratio: "16:9" },
];
const DEFAULT_RESOLUTION = { width: 640, height: 360 };

const TEXTURE_LABELS: Readonly<Record<TextureFiltering, string>> = {
  pixel: "Pixel art",
  smooth: "Smooth",
};

/** Most folders shown: the kits of a community may have many. */
const MAX_FOLDERS = 7;

const toText = ({ width, height }: { width: number; height: number }) => `${width} × ${height}`;

/** Cards to pick one from. The arrow keys go from one to the next. */
function Cards(props: {
  readonly name: string;
  readonly choices: readonly Choice[];
  readonly picked: string;
  readonly onPick: (id: string) => void;
}) {
  return (
    <div class={`cards ${props.name}`} role="radiogroup" aria-labelledby={`${props.name}-title`}>
      <For each={props.choices}>
        {(choice) => (
          <label class="card">
            <input
              type="radio"
              class="unseen"
              name={props.name}
              value={choice.id}
              checked={choice.id === props.picked}
              disabled={choice.isReady !== true}
              onChange={() => props.onPick(choice.id)}
            />
            <Icon name={choice.icon} />
            <span class="card-name">{choice.name}</span>
            <Show when={choice.isReady !== true}>
              <span class="badge">Coming soon</span>
            </Show>
            <Show when={props.name === "style"}>
              <span class="detail">{choice.description}</span>
            </Show>
          </label>
        )}
      </For>
    </div>
  );
}

export function NewProjectDialog(
  props: DialogProps<[project: NewProject]> & {
    readonly busy: boolean;
    /** False when the project is downloaded as a zip: there is no location to pick. */
    readonly inFolder: boolean;
    readonly place: PickedLocation | undefined;
    readonly onPickLocation: () => void;
  },
) {
  const [name, setName] = createSignal("My Game");
  /** The slug the user typed; undefined while it follows the name. */
  const [ownSlug, setOwnSlug] = createSignal<string | undefined>(undefined);
  const [preset, setPreset] = createSignal(toText(DEFAULT_RESOLUTION));
  const [size, setSize] = createSignal(DEFAULT_RESOLUTION);
  const [filtering, setFiltering] = createSignal<ProjectSettings["textureFiltering"]>("pixel");
  const [author, setAuthor] = createSignal("");
  const [description, setDescription] = createSignal("");
  const [gameType, setGameType] = createSignal("platformer");

  const slug = () => ownSlug() ?? suggestSlug(name());
  const isTaken = () => props.place?.taken.has(slug()) === true;
  const slugProblem = () => {
    const error = slugError(slug());
    if (error !== undefined) return `This name ${error}`;
    return isTaken() ? `${props.place?.location.pathOf(slug())} already exists` : undefined;
  };
  const type = createMemo(() => GAME_TYPES.find(({ id }) => id === gameType()));
  const folders = createMemo(() => kitFolders(gameType()));

  return (
    <FormDialog
      title="New project"
      class="new-project"
      submitLabel="Create project"
      submitDisabled={
        props.busy || slugProblem() !== undefined || (props.inFolder && props.place === undefined)
      }
      error={props.error}
      onClose={props.onClose}
      onSubmit={() =>
        props.onSubmit({
          name: name().trim(),
          slug: slug(),
          author: author().trim(),
          description: description().trim(),
          gameType: gameType(),
          settings: { ...size(), textureFiltering: filtering() },
        })
      }
    >
      <div class="new-project-columns">
        <section>
          <h3>Project</h3>
          <p class="detail">
            Everything here can change later in fennec.json, except the name of the folder.
          </p>
          <label>
            Name of the game
            <input
              type="text"
              required
              maxlength={64}
              value={name()}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <div>
            <label>
              Name of the folder and the repository
              <input
                type="text"
                required
                maxlength={64}
                spellcheck={false}
                autocapitalize="none"
                aria-invalid={slugProblem() === undefined ? "false" : "true"}
                aria-describedby="slug-note"
                value={slug()}
                onInput={(event) => setOwnSlug(event.currentTarget.value)}
              />
            </label>
            <p id="slug-note" class={slugProblem() === undefined ? "note" : "note error"}>
              <Icon name={slugProblem() === undefined ? "lock" : "circle-alert"} />
              {slugProblem() ?? "Cannot change after the project is created"}
            </p>
            <Show when={isTaken() ? props.place : undefined}>
              {(place) => (
                <button type="button" onClick={() => setOwnSlug(freeSlug(slug(), place().taken))}>
                  Use {freeSlug(slug(), place().taken)}
                </button>
              )}
            </Show>
          </div>
          <Show
            when={props.inFolder}
            fallback={<p class="detail">Saving downloads the project as a zip.</p>}
          >
            <div>
              <div class="location">
                <label>
                  Location
                  <input
                    type="text"
                    readonly
                    placeholder="Pick the folder that holds your games"
                    aria-describedby="location-note"
                    value={props.place?.location.path ?? ""}
                  />
                </label>
                <IconButton
                  icon="folder-open"
                  label="Browse"
                  showLabel
                  disabled={props.busy}
                  onClick={() => props.onPickLocation()}
                />
              </div>
              <p id="location-note" class="note">
                {props.place === undefined
                  ? "Fennec creates the folder of the project inside"
                  : slugProblem() === undefined
                    ? `Creates ${props.place.location.pathOf(slug())}`
                    : ""}
              </p>
            </div>
          </Show>
          <div class="pair">
            <label>
              Resolution
              <select
                onChange={(event) => {
                  const picked = event.currentTarget.value;
                  setPreset(picked);
                  const found = RESOLUTIONS.find((resolution) => toText(resolution) === picked);
                  if (found !== undefined) setSize({ width: found.width, height: found.height });
                }}
              >
                <For each={RESOLUTIONS}>
                  {(resolution) => (
                    <option
                      value={toText(resolution)}
                      selected={toText(resolution) === toText(DEFAULT_RESOLUTION)}
                    >
                      {toText(resolution)} ({resolution.ratio})
                    </option>
                  )}
                </For>
                <option value="custom">Custom</option>
              </select>
            </label>
            <label>
              Rendering
              <select
                onChange={(event) => setFiltering(event.currentTarget.value as TextureFiltering)}
              >
                <For each={TEXTURE_FILTERING_MODES}>
                  {(mode) => (
                    <option value={mode} selected={mode === "pixel"}>
                      {TEXTURE_LABELS[mode]}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </div>
          <Show when={preset() === "custom"}>
            <SizeFields
              legend="Resolution, in pixels"
              max={MAX_RESOLUTION}
              size={size()}
              onInput={setSize}
            />
          </Show>
          <label>
            Author
            <input
              type="text"
              maxlength={MAX_LINE_LENGTH}
              placeholder="Your name or team"
              value={author()}
              onInput={(event) => setAuthor(event.currentTarget.value)}
            />
          </label>
          <label>
            Description
            <input
              type="text"
              maxlength={MAX_LINE_LENGTH}
              placeholder="What is the game about?"
              value={description()}
              onInput={(event) => setDescription(event.currentTarget.value)}
            />
          </label>
        </section>
        <section>
          <h3 id="style-title">Style of the first scene</h3>
          <p class="detail">
            Each scene has its own style. It cannot change once the scene is created.
          </p>
          <Cards name="style" choices={STYLES} picked="2d" onPick={() => undefined} />
        </section>
        <section>
          <h3 id="type-title">Type of game</h3>
          <p class="detail">
            A starting kit: folders, objects and events. It never limits the objects you can add
            later.
          </p>
          <Cards name="type" choices={GAME_TYPES} picked={gameType()} onPick={setGameType} />
          <div class="kit" aria-live="polite">
            <h4>{type()?.name}</h4>
            <p class="detail">{type()?.description}</p>
            <Show when={folders().length > 0}>
              <p class="detail">Folders created with the project</p>
              <ul>
                <For each={folders().slice(0, MAX_FOLDERS)}>
                  {(folder) => (
                    <li>
                      <Icon name="folder" />
                      {folder}
                    </li>
                  )}
                </For>
                <Show when={folders().length > MAX_FOLDERS}>
                  <li>+{folders().length - MAX_FOLDERS}</li>
                </Show>
              </ul>
            </Show>
          </div>
        </section>
      </div>
    </FormDialog>
  );
}
