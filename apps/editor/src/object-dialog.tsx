/** The dialog that changes an object: its look, its animations, its behaviors and variables. */
import type { ObjectDefinition } from "@fennec-wge/format";
import { CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";
import { createSignal, flush, Show, untrack } from "solid-js";
import { AnimationFields } from "./animation-fields.tsx";
import { BehaviorFields } from "./behavior-fields.tsx";
import { type DialogProps, LabelFields, type LabelLook, NameField } from "./create-dialogs.tsx";
import { FormDialog } from "./form-dialog.tsx";
import type { EditedImage } from "./image-dialog.tsx";
import { type ObjectDraft, toDraft } from "./object-draft.ts";
import { createPictureSource, describePicture, Picture, PicturePicker } from "./pictures.tsx";
import { VariableFields } from "./variable-fields.tsx";

export function ObjectSettingsDialog(
  props: DialogProps<[draft: ObjectDraft]> & {
    readonly object: ObjectDefinition;
    /** The images of the project; none when they are too large to show. */
    readonly images: readonly EditedImage[];
    readonly onRemove: () => unknown;
  },
) {
  // The dialog is made anew for each object: it starts from it, then keeps its own values.
  const object = untrack(() => props.object);
  const source = createPictureSource(untrack(() => props.images));
  const [draft, setDraft] = createSignal<ObjectDraft>(toDraft(object));
  /** Applies a change at once: the next one of the same event must start from it. */
  const change = (values: Partial<ObjectDraft>) => {
    setDraft((now) => ({ ...now, ...values }));
    flush();
  };
  const isText = object.type === "fennec.text";
  /** What a Text or a Counter shows, with the defaults its file leaves out. */
  const look = () => {
    const parsed = CORE_OBJECT_TYPES.find(({ type }) => type === object.type)?.parse(
      draft().properties,
      { images: new Map() },
    );
    return parsed?.ok ? (parsed.properties as LabelLook) : undefined;
  };

  return (
    <FormDialog
      title={`Object ${object.name}`}
      submitLabel="Apply"
      error={props.error}
      onClose={props.onClose}
      onRemove={props.onRemove}
      onSubmit={() => props.onSubmit(draft())}
    >
      <NameField value={draft().name} onInput={(name) => change({ name })} />
      <p>Events follow new names: those of the object, of its animations and variables.</p>
      <Show when={object.type === "fennec.active"}>
        <AnimationFields
          source={source}
          animations={draft().animations}
          start={draft().start}
          onChange={(animations) => change({ animations })}
          onStart={(start) => change({ start })}
        />
      </Show>
      <Show when={draft().picture}>
        {(picture) => (
          <fieldset class="rows">
            <legend>Picture</legend>
            <Picture
              source={source}
              picture={picture()}
              label={`Now: ${describePicture(picture())}`}
            />
            <PicturePicker
              source={source}
              first={picture().image}
              several={false}
              submitLabel="Use this picture"
              onPick={([next]) => change({ picture: next })}
            />
          </fieldset>
        )}
      </Show>
      <Show when={isText || object.type === "fennec.counter" ? look() : undefined}>
        {(shown) => (
          <LabelFields
            isText={isText}
            look={shown()}
            onChange={(values) => change({ properties: { ...draft().properties, ...values } })}
          />
        )}
      </Show>
      <BehaviorFields
        behaviors={draft().behaviors}
        onChange={(behaviors) => change({ behaviors })}
      />
      <VariableFields rows={draft().variables} onChange={(variables) => change({ variables })} />
    </FormDialog>
  );
}
