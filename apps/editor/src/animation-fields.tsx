/** The animations of an Active in its dialog: their settings, their frames, and a preview. */
import { MAX_ANIMATION_FPS } from "@fennec-wge/plugins-core";
import { createEffect, createSignal, For, flush, Show } from "solid-js";
import { CheckField, NumberField } from "./fields.tsx";
import type { AnimationRow } from "./object-draft.ts";
import { describePicture, Picture, PicturePicker, type PictureSource } from "./pictures.tsx";
import { freeName } from "./variable-rows.ts";

const NEW_ANIMATION = { fps: 10, loop: true, frames: [] };

export function AnimationFields(props: {
  readonly source: PictureSource;
  readonly animations: readonly AnimationRow[];
  /** Key of the animation instances start with. */
  readonly start: string | undefined;
  readonly onChange: (animations: readonly AnimationRow[]) => void;
  readonly onStart: (key: string) => void;
}) {
  const [picked, setPicked] = createSignal<string | undefined>(undefined);
  let nameField: HTMLInputElement | undefined;
  const shown = () =>
    props.animations.find(({ key }) => key === picked()) ??
    props.animations.find(({ key }) => key === props.start) ??
    props.animations[0];
  const change = (key: string, values: Partial<AnimationRow>) =>
    props.onChange(props.animations.map((row) => (row.key === key ? { ...row, ...values } : row)));
  const add = () => {
    const key = crypto.randomUUID();
    const name = freeName(props.animations, "animation");
    props.onChange([...props.animations, { ...NEW_ANIMATION, key, from: undefined, name }]);
    setPicked(key);
    flush();
    nameField?.select();
  };
  const remove = (key: string) => {
    const left = props.animations.filter((row) => row.key !== key);
    props.onChange(left);
    if (key === props.start && left[0] !== undefined) props.onStart(left[0].key);
    flush();
    nameField?.focus();
  };

  return (
    <fieldset class="rows">
      <legend>Animations ({props.animations.length})</legend>
      <div class="add-row">
        <label>
          Animation
          <select onChange={(event) => setPicked(event.currentTarget.value)}>
            <For each={props.animations} keyed={(row) => row.key}>
              {(row) => (
                <option value={row().key} selected={row().key === shown()?.key}>
                  {row().name}
                </option>
              )}
            </For>
          </select>
        </label>
        <button type="button" onClick={add}>
          Add animation
        </button>
      </div>
      <Show when={shown()}>
        {(row) => (
          <>
            <label>
              Animation name
              <input
                type="text"
                required
                maxlength={64}
                value={row().name}
                ref={(element) => {
                  nameField = element;
                }}
                onInput={(event) => change(row().key, { name: event.currentTarget.value })}
              />
            </label>
            <NumberField
              label="Frames per second"
              value={row().fps}
              min={0}
              max={MAX_ANIMATION_FPS}
              onChange={(fps) => change(row().key, { fps })}
            />
            <CheckField
              label="Starts over at the end"
              checked={row().loop}
              onChange={(loop) => change(row().key, { loop })}
            />
            <Show when={row().key} keyed>
              {(key) => (
                <>
                  <Player source={props.source} animation={row()} />
                  <Frames
                    source={props.source}
                    animation={row()}
                    onChange={(frames) => change(key, { frames })}
                  />
                </>
              )}
            </Show>
            <Show when={props.animations.length > 1}>
              <button type="button" onClick={() => remove(row().key)}>
                Remove this animation
              </button>
            </Show>
          </>
        )}
      </Show>
      <label>
        Played when the object appears
        <select onChange={(event) => props.onStart(event.currentTarget.value)}>
          <For each={props.animations} keyed={(row) => row.key}>
            {(row) => (
              <option value={row().key} selected={row().key === props.start}>
                {row().name}
              </option>
            )}
          </For>
        </select>
      </label>
    </fieldset>
  );
}

/** Plays an animation as the game does. */
function Player(props: { readonly source: PictureSource; readonly animation: AnimationRow }) {
  const [playing, setPlaying] = createSignal(
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [frame, setFrame] = createSignal(0);
  const count = () => props.animation.frames.length;
  createEffect(
    () => ({ on: playing(), fps: props.animation.fps, loop: props.animation.loop, all: count() }),
    ({ on, fps, loop, all }) => {
      if (!on || all < 2) return;
      let request = 0;
      let start: number | undefined;
      const show = (now: number) => {
        start ??= now;
        const reached = Math.floor(((now - start) / 1000) * fps);
        setFrame(loop ? reached % all : Math.min(reached, all - 1));
        if (!loop && reached >= all) setPlaying(false);
        else request = requestAnimationFrame(show);
      };
      request = requestAnimationFrame(show);
      return () => cancelAnimationFrame(request);
    },
  );
  const picture = () => props.animation.frames[Math.min(frame(), count() - 1)];

  return (
    <Show when={picture()}>
      {(shown) => (
        <div class="player">
          <Picture
            source={props.source}
            picture={shown()}
            label={`Preview of ${props.animation.name}`}
          />
          <Show when={count() > 1}>
            <button type="button" onClick={() => setPlaying(!playing())}>
              {playing() ? "Pause" : "Play"}
            </button>
          </Show>
        </div>
      )}
    </Show>
  );
}

function Frames(props: {
  readonly source: PictureSource;
  readonly animation: AnimationRow;
  readonly onChange: (frames: AnimationRow["frames"]) => void;
}) {
  const [picked, setPicked] = createSignal(0);
  const frames = () => props.animation.frames;
  /** The frame picked: the last one when it was after it, -1 when there is none. */
  const index = () => Math.min(picked(), frames().length - 1);
  // The buttons below stay enabled at the ends: disabled, they would lose the focus.
  const move = (step: 1 | -1) => {
    const next = [...frames()];
    const to = index() + step;
    const [moved] = next.splice(index(), 1);
    if (moved === undefined || to < 0 || to > next.length) return;
    next.splice(to, 0, moved);
    props.onChange(next);
    setPicked(to);
  };

  return (
    <>
      <fieldset class="frames">
        <legend>Frames ({frames().length})</legend>
        <For each={frames()} keyed={false}>
          {(picture, at) => (
            <label>
              <input
                type="radio"
                name="frame"
                checked={at === index()}
                onChange={() => setPicked(at)}
              />
              <Picture
                source={props.source}
                picture={picture()}
                label={`Frame ${at + 1}: ${describePicture(picture())}`}
              />
            </label>
          )}
        </For>
      </fieldset>
      <div class="add-row">
        <button type="button" onClick={() => move(-1)}>
          Move earlier
        </button>
        <button type="button" onClick={() => move(1)}>
          Move later
        </button>
        <button
          type="button"
          onClick={() => props.onChange(frames().filter((_, at) => at !== index()))}
        >
          Remove frame
        </button>
        <p role="status">
          {frames().length === 0 ? "No frame" : `Frame ${index() + 1} of ${frames().length}`}
        </p>
      </div>
      <PicturePicker
        source={props.source}
        first={frames().at(-1)?.image}
        several
        submitLabel="Add frames"
        onPick={(pictures) => {
          props.onChange([...frames(), ...pictures]);
          setPicked(Number.POSITIVE_INFINITY);
        }}
      />
    </>
  );
}
