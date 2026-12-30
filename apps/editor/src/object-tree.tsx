/** The objects of the project tree, in their folders (docs/adr/0089). */
import type { ObjectDefinition, Project } from "@fennec-wge/format";
import { createMemo, createSignal, For, Show } from "solid-js";
import { type EditedFolder, FolderIcon } from "./folder-dialog.tsx";
import { type FolderNode, folderTree } from "./folders.ts";
import { Icon } from "./icon.tsx";
import { MenuButton, type MenuItem } from "./menu.tsx";
import { TypeIcon } from "./object-thumbnail.tsx";

/** What the tree does with objects and folders. */
export interface ObjectTreeActions {
  readonly onEditObject: (objectId: string) => void;
  readonly onMoveObject: (objectId: string, folder: string) => void;
  /** Creates a folder in another, or changes one. */
  readonly onEditFolder: (folder: EditedFolder) => void;
  readonly onRemoveFolder: (path: string, withContent: boolean) => void;
}

/** What each level of the tree shares. */
interface Level extends ObjectTreeActions {
  readonly node: FolderNode;
  readonly busy: boolean;
  /** Path of the folder an object is dragged over. */
  readonly over: string | undefined;
  readonly onDrag: (objectId: string | undefined) => void;
  readonly onOver: (path: string, event: DragEvent) => void;
  readonly onDrop: (path: string, event: DragEvent) => void;
}

export function ObjectTree(
  props: ObjectTreeActions & { readonly project: Project; readonly busy: boolean },
) {
  const root = createMemo(() => folderTree(props.project));
  const [dragged, setDragged] = createSignal<string | undefined>(undefined);
  const [over, setOver] = createSignal<string | undefined>(undefined);
  const onDrag = (objectId: string | undefined) => {
    setDragged(objectId);
    setOver(undefined);
  };
  return (
    <Content
      {...props}
      node={root()}
      over={over()}
      onDrag={onDrag}
      onOver={(path, event) => {
        if (dragged() === undefined) return;
        // The folder pointed at, not those it is in.
        event.stopPropagation();
        event.preventDefault();
        setOver(path);
      }}
      onDrop={(path, event) => {
        const objectId = dragged();
        if (objectId === undefined) return;
        event.stopPropagation();
        event.preventDefault();
        onDrag(undefined);
        props.onMoveObject(objectId, path);
      }}
    />
  );
}

/** Objects in no folder come first. */
function Content(props: Level) {
  return (
    <ul
      class={props.over === props.node.path ? "drop-inside" : ""}
      onDragOver={(event) => props.onOver(props.node.path, event)}
      onDrop={(event) => props.onDrop(props.node.path, event)}
    >
      <Show when={props.node.path === ""}>
        <Objects {...props} />
      </Show>
      <For each={props.node.folders} keyed={({ path }) => path}>
        {(folder) => <Folder {...props} node={folder()} />}
      </For>
      <Show when={props.node.path !== ""}>
        <Objects {...props} />
      </Show>
    </ul>
  );
}

function Folder(props: Level) {
  const isEmpty = () => props.node.folders.length + props.node.objects.length === 0;
  const items = (): MenuItem[] => {
    const { path, color } = props.node;
    const remove = (label: string, withContent: boolean): MenuItem => ({
      icon: withContent ? "trash-2" : "x",
      label,
      onPick: () => props.onRemoveFolder(path, withContent),
    });
    return [
      {
        icon: "folder-plus",
        label: "New folder inside…",
        onPick: () => props.onEditFolder({ isNew: true, inside: path }),
      },
      {
        icon: "pencil",
        label: "Name, place and color…",
        onPick: () =>
          props.onEditFolder({ isNew: false, path, ...(color === undefined ? {} : { color }) }),
      },
      ...(isEmpty()
        ? [remove("Delete", false)]
        : [remove("Delete, keep its content", false), remove("Delete with its content…", true)]),
    ];
  };
  return (
    <li
      class="folder"
      onDragOver={(event) => props.onOver(props.node.path, event)}
      onDrop={(event) => props.onDrop(props.node.path, event)}
    >
      <details open>
        <summary>
          <Icon name="chevron-right" />
          <FolderIcon color={props.node.color} />
          <h3>{props.node.name}</h3>
        </summary>
        <Content {...props} />
      </details>
      <MenuButton
        label={`More actions for the folder ${props.node.path}`}
        items={items()}
        disabled={props.busy}
      />
    </li>
  );
}

function Objects(props: Level) {
  return (
    <For each={props.node.objects} keyed={({ id }) => id}>
      {(object) => <ObjectRow {...props} object={object()} />}
    </For>
  );
}

function ObjectRow(props: Level & { readonly object: ObjectDefinition }) {
  return (
    <li
      draggable={props.busy ? "false" : "true"}
      onDragStart={(event) => {
        // Firefox drags nothing without data.
        event.dataTransfer?.setData("text/plain", "");
        props.onDrag(props.object.id);
      }}
      onDragEnd={() => props.onDrag(undefined)}
    >
      <button
        type="button"
        class="row"
        aria-label={`Settings of the object ${props.object.name}`}
        title={`Settings of the object ${props.object.name}`}
        disabled={props.busy}
        onClick={() => props.onEditObject(props.object.id)}
      >
        <TypeIcon type={props.object.type} />
        <span>{props.object.name}</span>
      </button>
    </li>
  );
}
