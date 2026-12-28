/** The layers of a scene: which one is edited, their order and their settings. */
import type { Layer, ProjectScene } from "@fennec-wge/format";
import { createId } from "@fennec-wge/format";
import { For } from "solid-js";
import { IconButton } from "./icon.tsx";
import type { OpenProject } from "./open-project.ts";
import { addLayer, changeLayer, moveLayer, removeLayer } from "./scene-edits.ts";

export function LayersPanel(props: {
  readonly scene: ProjectScene;
  /** The layer being edited. */
  readonly layer: Layer;
  readonly busy: boolean;
  readonly onPick: (layerId: string) => void;
  /** Makes an edit; false when it is refused. */
  readonly onEdit: (change: (open: OpenProject) => OpenProject) => boolean;
}) {
  const sceneId = () => props.scene.definition.id;
  const layers = () => props.scene.definition.layers;
  const place = () => layers().findIndex(({ id }) => id === props.layer.id);

  const add = () => {
    const names = new Set(layers().map(({ name }) => name));
    let number = layers().length + 1;
    while (names.has(`Layer ${number}`)) number++;
    const id = createId();
    if (props.onEdit((open) => addLayer(open, sceneId(), `Layer ${number}`, id))) props.onPick(id);
  };
  const move = (step: 1 | -1) =>
    props.onEdit((open) => moveLayer(open, sceneId(), props.layer.id, step));

  return (
    <fieldset class="layers" disabled={props.busy}>
      <legend>Layers, front to back</legend>
      <div class="buttons">
        <IconButton
          icon="arrow-up"
          label="Forward"
          disabled={place() === layers().length - 1}
          onClick={() => move(1)}
        />
        <IconButton
          icon="arrow-down"
          label="Backward"
          disabled={place() === 0}
          onClick={() => move(-1)}
        />
        <IconButton
          icon="trash-2"
          label="Remove layer"
          disabled={layers().length === 1}
          onClick={() => props.onEdit((open) => removeLayer(open, sceneId(), props.layer.id))}
        />
        <IconButton icon="plus" label="Add layer" onClick={add} />
      </div>
      <ul>
        <For each={layers().toReversed()} keyed={(layer) => layer.id}>
          {(layer) => (
            <li>
              <label class="check">
                <input
                  type="radio"
                  name="layer"
                  checked={layer().id === props.layer.id}
                  onChange={() => props.onPick(layer().id)}
                />
                {layer().name}
              </label>
            </li>
          )}
        </For>
      </ul>
      <label>
        Layer name
        <input
          type="text"
          value={props.layer.name}
          onChange={(event) => {
            const input = event.currentTarget;
            const { id } = props.layer;
            const name = input.value;
            if (!props.onEdit((open) => changeLayer(open, sceneId(), id, { name }))) {
              input.value = props.layer.name;
            }
          }}
        />
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={!props.layer.followsCamera}
          onChange={(event) => {
            const input = event.currentTarget;
            const { id } = props.layer;
            const followsCamera = !input.checked;
            if (!props.onEdit((open) => changeLayer(open, sceneId(), id, { followsCamera }))) {
              input.checked = !props.layer.followsCamera;
            }
          }}
        />
        Fixed to the screen
      </label>
    </fieldset>
  );
}
