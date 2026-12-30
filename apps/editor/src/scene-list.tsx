/** The scenes of the project tree, in the order of the game (docs/adr/0087). */
import type { ProjectScene } from "@fennec-wge/format";
import { createSignal, For, Show } from "solid-js";
import { Icon, IconButton } from "./icon.tsx";

export function SceneList(props: {
  readonly scenes: readonly ProjectScene[];
  /** ID of the scene in the scene editor. */
  readonly sceneId: string | undefined;
  readonly busy: boolean;
  readonly onOpen: (sceneId: string) => void;
  readonly onEdit: (sceneId: string) => void;
  /** Puts a scene at a place, from 0. */
  readonly onMove: (sceneId: string, place: number) => void;
}) {
  const [dragged, setDragged] = createSignal<string | undefined>(undefined);
  const [over, setOver] = createSignal<string | undefined>(undefined);
  const placeOf = (id: string) => props.scenes.findIndex(({ definition }) => definition.id === id);
  const stop = () => {
    setDragged(undefined);
    setOver(undefined);
  };
  return (
    <ul class="scene-list">
      {/* Rows stay from one edit to the next, with the focus. */}
      <For each={props.scenes} keyed={(scene) => scene.definition.id}>
        {(scene, index) => (
          <li
            class={
              over() !== scene().definition.id || dragged() === scene().definition.id
                ? ""
                : placeOf(dragged() ?? "") < index()
                  ? "drop-after"
                  : "drop-before"
            }
            draggable={props.busy ? "false" : "true"}
            onDragStart={(event) => {
              // Firefox drags nothing without data.
              event.dataTransfer?.setData("text/plain", "");
              setDragged(scene().definition.id);
            }}
            onDragEnd={stop}
            onDragOver={(event) => {
              if (dragged() === undefined) return;
              event.preventDefault();
              setOver(scene().definition.id);
            }}
            onDrop={(event) => {
              const id = dragged();
              if (id === undefined) return;
              event.preventDefault();
              stop();
              props.onMove(id, index());
            }}
          >
            <button
              type="button"
              class="row"
              title="Drag, or press Alt and an arrow, to change the order"
              aria-current={scene().definition.id === props.sceneId ? "true" : undefined}
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              onClick={() => props.onOpen(scene().definition.id)}
              onKeyDown={(event) => {
                const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
                if (!event.altKey || step === undefined || props.busy) return;
                event.preventDefault();
                props.onMove(scene().definition.id, index() + step);
              }}
            >
              <Icon name="image" />
              {/* Screen readers already say the place in the list. */}
              <span class="place" aria-hidden="true">
                {index() + 1}
              </span>
              <span>{scene().definition.name}</span>
            </button>
            <Show when={index() === 0}>
              <span class="start-scene" title="The game starts with this scene">
                <Icon name="house" />
                <span class="unseen">, the game starts with it</span>
              </span>
            </Show>
            <IconButton
              icon="sliders-horizontal"
              label={`Settings of the scene ${scene().definition.name}`}
              disabled={props.busy}
              onClick={() => props.onEdit(scene().definition.id)}
            />
          </li>
        )}
      </For>
    </ul>
  );
}
