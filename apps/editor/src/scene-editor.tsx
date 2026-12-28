/**
 * The scene editor: shows a scene, and places, selects, moves and removes its instances, with
 * the pointer or the keyboard. Only the instances of one layer can be selected at a time.
 */
import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from "solid-js";
import { Icon, IconButton } from "./icon.tsx";
import { InstancePanel } from "./instance-panel.tsx";
import { LayersPanel } from "./layers-panel.tsx";
import { createImageUrls, Thumbnail } from "./object-thumbnail.tsx";
import { createSceneCanvas, type SceneCanvas } from "./scene-canvas.ts";
import { createSceneGestures } from "./scene-gestures.ts";
import { SceneOverlay } from "./scene-overlay.tsx";
import { createSceneState, type SceneEditorProps } from "./scene-state.ts";
import { fitView, sceneFrame } from "./scene-view.ts";

/** Largest step of the grid, in pixels. */
const MAX_GRID_STEP = 1024;

export function SceneEditor(props: SceneEditorProps) {
  const state = createSceneState(props);
  const { layer, objects, looks, placed, inLayer, selected, selection, setSelection } = state;
  const { placing, setPlacing, step, setStep, screen, setScreen, view, setView } = state;
  let area: HTMLElement | undefined;
  let canvasHolder: HTMLElement | undefined;
  const imageUrl = createImageUrls(props);
  const gestures = createSceneGestures(props, state, () => area);

  /** Made once the page has the element it draws in. */
  const [canvas, setCanvas] = createSignal<SceneCanvas | undefined>(undefined);
  const [drawn, setDrawn] = createSignal(false);
  const [drawError, setDrawError] = createSignal("");

  onSettled(() => {
    if (area === undefined || canvasHolder === undefined) return;
    const created = createSceneCanvas(canvasHolder);
    setCanvas(created);
    const element = area;
    const measure = () => {
      const size = { width: element.clientWidth, height: element.clientHeight };
      const first = untrack(screen).width === 0;
      setScreen(size);
      if (first && size.width > 0) setView(fitView(props.scene.definition, size));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // Not an attribute: the page must not scroll, which a passive listener cannot prevent.
    element.addEventListener("wheel", gestures.onWheel, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener("wheel", gestures.onWheel);
      created.destroy();
    };
  });

  const byName = createMemo(() =>
    props.project.objects.toSorted((a, b) => a.name.localeCompare(b.name)),
  );
  // The settings are read again at each edit: only a real change loads the images again.
  const imageSettings = createMemo(() =>
    JSON.stringify([props.project.images, props.project.manifest.settings]),
  );
  const images = createMemo(() => props.images);
  createEffect(
    () => ({ target: canvas(), pictures: images(), settings: imageSettings() }),
    ({ target, pictures }) => {
      target
        ?.load(
          untrack(() => props.project),
          pictures,
        )
        .then(
          (shown) => {
            if (!shown) return;
            setDrawn(true);
            setDrawError("");
          },
          (error: unknown) => {
            setDrawn(false);
            setDrawError(error instanceof Error ? error.message : String(error));
          },
        );
    },
  );
  createEffect(
    () => ({
      target: canvas(),
      frame: sceneFrame(props.scene, placed(), view()),
      shown: view(),
      size: screen(),
    }),
    ({ target, frame, shown, size }) => {
      if (size.width > 0) target?.show(frame, shown, size);
    },
  );

  /** The instance with size handles: none while placing objects, whose clicks go anywhere. */
  const sizing = () => {
    const shown = placing() === undefined ? state.single() : undefined;
    return shown?.look.kind === "sprite" && shown.look.resize !== undefined ? shown.at : undefined;
  };

  const describe = () => {
    const [first] = selected();
    if (first === undefined) return "Nothing selected";
    if (selected().length > 1) return `${selected().length} instances selected`;
    return `${objects().get(first.objectId)?.name} at ${first.x}, ${first.y}`;
  };

  return (
    <section class="scene-editor" aria-label="Scene editor">
      <div class="objects-bar">
        <h2 class="unseen">Objects to place</h2>
        <ul>
          <For each={byName()} keyed={(object) => object.id}>
            {(object) => (
              <li>
                <button
                  type="button"
                  title={`Place ${object().name}`}
                  aria-label={object().name}
                  aria-pressed={placing() === object().id ? "true" : "false"}
                  onClick={() => setPlacing(placing() === object().id ? undefined : object().id)}
                >
                  <Thumbnail
                    project={props.project}
                    object={object()}
                    look={looks().get(object().id)}
                    url={imageUrl}
                  />
                  <span>{object().name}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </div>
      <div class="scene-tools">
        <h2>{props.scene.definition.name}</h2>
        <IconButton icon="zoom-out" label="Zoom out" onClick={gestures.zoomOut} />
        <span class="zoom">{Math.round(view().zoom * 100)}%</span>
        <IconButton icon="zoom-in" label="Zoom in" onClick={gestures.zoomIn} />
        <IconButton icon="maximize" label="Show all" onClick={gestures.fit} />
        <label class="inline">
          <Icon name="grid-3x3" />
          Grid
          <input
            type="number"
            min={1}
            max={MAX_GRID_STEP}
            value={step()}
            onChange={(event) => {
              const value = Math.round(event.currentTarget.valueAsNumber);
              const next = Math.min(Math.max(Number.isNaN(value) ? 1 : value, 1), MAX_GRID_STEP);
              event.currentTarget.value = String(next);
              setStep(next);
            }}
          />
          px
        </label>
        <IconButton
          icon="trash-2"
          label="Remove selected"
          disabled={props.busy || selected().length === 0}
          onClick={gestures.remove}
        />
      </div>
      <div
        class={placing() === undefined ? "scene-view" : "scene-view placing"}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: role="application" takes the keyboard.
        tabindex={0}
        role="application"
        aria-label={`Scene ${props.scene.definition.name}`}
        aria-describedby="scene-help"
        ref={(element) => {
          area = element;
        }}
        onPointerDown={gestures.onPointerDown}
        onPointerMove={gestures.onPointerMove}
        onPointerUp={gestures.onPointerUp}
        onPointerCancel={gestures.onPointerCancel}
        onKeyDown={gestures.onKeyDown}
        onKeyUp={gestures.onKeyUp}
        onBlur={gestures.onBlur}
      >
        <div
          ref={(element) => {
            canvasHolder = element;
          }}
        />
        <SceneOverlay
          scene={props.scene}
          game={props.project.manifest.settings}
          layer={layer()}
          placed={placed()}
          selection={selection()}
          drawn={drawn()}
          sizing={sizing()}
          view={view()}
          screen={screen()}
          step={step()}
        />
      </div>
      <div class="scene-info">
        <p aria-live="polite">{describe()}</p>
        <Show when={drawError() !== ""}>
          <p class="error">The pictures cannot be shown, so boxes stand for them: {drawError()}</p>
        </Show>
      </div>
      <aside class="scene-side" aria-label="Properties">
        <Show when={state.single()}>
          {(shown) => (
            <InstancePanel
              project={props.project}
              imageUrl={imageUrl}
              scene={props.scene}
              shown={shown()}
              object={objects().get(shown().instance.objectId)}
              busy={props.busy}
              onEdit={props.onEdit}
              onEditObject={props.onEditObject}
              onLayer={(layerId) => {
                const { id } = shown().instance;
                state.pickLayer(layerId);
                setSelection(new Set([id]));
              }}
            />
          )}
        </Show>
        {/* Read out for the scene even when the settings of an instance take its place. */}
        <p id="scene-help" class="hint" hidden={state.single() !== undefined}>
          {placing() === undefined
            ? "Click an instance of the layer to select it, with Shift for several; drag it or use the arrow keys to move it, or drag a square around it to change its size. Drag beside it or scroll to move the view; Ctrl and scroll to zoom."
            : "Click in the scene to place the object, or press Enter to place it in the center. Escape to stop."}
        </p>
        <LayersPanel
          scene={props.scene}
          layer={layer()}
          busy={props.busy}
          onPick={state.pickLayer}
          onEdit={props.onEdit}
        />
        <label class="instances">
          Instances of {layer().name} ({inLayer().length})
          <select
            multiple
            size={6}
            disabled={props.busy}
            onChange={(event) =>
              setSelection(
                new Set([...event.currentTarget.selectedOptions].map((option) => option.value)),
              )
            }
            onKeyDown={(event) => {
              if (event.key === "Delete" || event.key === "Backspace") gestures.remove();
            }}
          >
            <For each={inLayer()} keyed={(instance) => instance.id}>
              {(instance) => (
                <option value={instance().id} selected={selection().has(instance().id)}>
                  {objects().get(instance().objectId)?.name} ({instance().x}, {instance().y})
                </option>
              )}
            </For>
          </select>
        </label>
      </aside>
    </section>
  );
}
