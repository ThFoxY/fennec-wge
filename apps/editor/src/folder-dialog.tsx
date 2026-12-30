/** The dialog that creates or changes a folder of objects (docs/adr/0089). */
import type { FolderDefinition } from "@fennec-wge/format";
import { createSignal, For, untrack } from "solid-js";
import { type DialogProps, NameField } from "./create-dialogs.tsx";
import { folderName, isWithin, parentFolder } from "./folders.ts";
import { FormDialog } from "./form-dialog.tsx";
import { Icon } from "./icon.tsx";

const COLORS = [
  ["No color", undefined],
  ["Blue", "#a7b7e0"],
  ["Sand", "#c4ae90"],
  ["Pink", "#cfabd0"],
  ["Cyan", "#93c2ca"],
  ["Red", "#e59a9a"],
  ["Green", "#9cc79f"],
  ["Yellow", "#d8c47e"],
] as const;

/** What the dialog starts from: a folder to change, or the folder the new one goes in. */
export type EditedFolder =
  | { readonly isNew: true; readonly inside: string }
  | ({ readonly isNew: false } & FolderDefinition);

/** The folder icon, in the color of the folder. */
export function FolderIcon(props: { readonly color: string | undefined }) {
  return (
    <span
      class={`folder-icon ${props.color === undefined ? "" : "colored"}`}
      style={{ "--folder": props.color }}
    >
      <Icon name="folder" />
    </span>
  );
}

export function FolderDialog(
  props: DialogProps<[folder: FolderDefinition]> & {
    readonly folder: EditedFolder;
    /** The paths of every folder of the project. */
    readonly folders: readonly string[];
  },
) {
  // The dialog is made anew for each folder: it starts from it, then keeps its own values.
  const folder = untrack(() => props.folder);
  const [name, setName] = createSignal(folder.isNew ? "" : folderName(folder.path));
  const [inside, setInside] = createSignal(
    folder.isNew ? folder.inside : parentFolder(folder.path),
  );
  const before = folder.isNew ? undefined : folder.color;
  const [color, setColor] = createSignal(before);
  // One written by hand in the file stays among the choices.
  const colors = COLORS.some(([, value]) => value === before)
    ? COLORS
    : [...COLORS, ["As in its file", before] as const];
  const places = () => props.folders.filter((path) => folder.isNew || !isWithin(path, folder.path));

  return (
    <FormDialog
      title={folder.isNew ? "New folder" : `Folder ${folder.path}`}
      submitLabel={folder.isNew ? "Create" : "Apply"}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => {
        const path = inside() === "" ? name() : `${inside()}/${name()}`;
        const chosen = color();
        return props.onSubmit(chosen === undefined ? { path } : { path, color: chosen });
      }}
    >
      <div class="on-one-line">
        <NameField value={name()} onInput={setName} />
        <FolderField label="Inside" folder={inside()} folders={places()} onPick={setInside} />
      </div>
      <fieldset class="swatches">
        <legend>Color</legend>
        <For each={colors}>
          {([label, value]) => (
            <label title={label}>
              <input
                class="unseen"
                type="radio"
                name="folder-color"
                aria-label={label}
                checked={color() === value}
                onChange={() => setColor(() => value)}
              />
              <FolderIcon color={value} />
            </label>
          )}
        </For>
      </fieldset>
      <p class="detail">Folders only sort objects: moving one never changes how the game works.</p>
    </FormDialog>
  );
}

/** Chooses a folder of the project, or none. */
export function FolderField(props: {
  readonly label: string;
  readonly folder: string;
  readonly folders: readonly string[];
  readonly onPick: (folder: string) => void;
}) {
  return (
    <label>
      {props.label}
      <select onChange={(event) => props.onPick(event.currentTarget.value)}>
        <For each={["", ...props.folders]}>
          {(path) => (
            <option value={path} selected={path === props.folder}>
              {path === "" ? "Top level" : path}
            </option>
          )}
        </For>
      </select>
    </label>
  );
}
