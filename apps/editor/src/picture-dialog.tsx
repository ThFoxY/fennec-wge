/** The picture that shows a project on the home page, and the dialog that changes it. */
import { readImageSize } from "@fennec-wge/format";
import { createMemo, createSignal, onCleanup, Show, untrack } from "solid-js";
import { FormDialog } from "./form-dialog.tsx";
import { Icon, type IconName } from "./icon.tsx";
import type { PictureChange } from "./manage-project.ts";
import { readImageHeader } from "./read-project.ts";

/** Most pixels of a picture: a larger one would leave little room for those of the game. */
const MAX_PIXELS = 3840 * 2160;

/** Shows a picture whole, over a blurred copy of it when it is not 16:9. */
export function ProjectPicture(props: {
  readonly picture: Blob | undefined;
  /** Shown while there is no picture. */
  readonly icon: IconName;
}) {
  const url = createMemo(() => {
    const { picture } = props;
    if (picture === undefined) return undefined;
    const made = URL.createObjectURL(picture);
    onCleanup(() => URL.revokeObjectURL(made));
    return made;
  });
  return (
    <span class="project-picture">
      <Show when={url()} fallback={<Icon name={props.icon} />}>
        {(address) => (
          <>
            <img class="behind" src={address()} alt="" />
            <img src={address()} alt="" />
          </>
        )}
      </Show>
    </span>
  );
}

/** Lets the author choose the picture of a project. */
export function PictureDialog(props: {
  /** The picture chosen before. */
  readonly picture: Blob | undefined;
  readonly isAutomatic: boolean;
  readonly icon: IconName;
  readonly error: string;
  readonly onSubmit: (change: PictureChange) => Promise<boolean>;
  readonly onClose: () => void;
}) {
  const before = untrack(() => ({ picture: props.picture, isAutomatic: props.isAutomatic }));
  const [chosen, setChosen] = createSignal<File | undefined>(undefined);
  const [isAutomatic, setAutomatic] = createSignal(before.isAutomatic);
  const [refusal, setRefusal] = createSignal("");
  const [isOver, setOver] = createSignal(false);
  const shown = () => chosen() ?? before.picture;

  const choose = async (file: File | undefined) => {
    if (file === undefined) return;
    const size = readImageSize(await readImageHeader(file));
    const isLarge = size !== undefined && size.width * size.height > MAX_PIXELS;
    setRefusal(
      size === undefined
        ? `${file.name} is not a PNG, JPEG or WebP image`
        : isLarge
          ? `${file.name} is too large: use 1280 × 720 pixels, and 3840 × 2160 at most`
          : "",
    );
    if (size !== undefined && !isLarge) setChosen(file);
  };

  return (
    <FormDialog
      title="Picture of the project"
      class="picture-dialog"
      submitLabel={chosen() === undefined ? "Apply" : "Use this picture"}
      submitDisabled={chosen() === undefined && isAutomatic() === before.isAutomatic}
      error={refusal() || props.error}
      removeLabel="Remove the picture"
      onRemove={
        before.picture === undefined
          ? undefined
          : () => props.onSubmit({ picture: "none", isAutomatic: isAutomatic() })
      }
      onClose={props.onClose}
      onSubmit={() => {
        const content = chosen();
        return props.onSubmit({
          picture: content === undefined ? "kept" : { name: content.name, content },
          isAutomatic: isAutomatic(),
        });
      }}
    >
      <label
        class={`drop-zone ${isOver() ? "over" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void choose(event.dataTransfer?.files[0]);
        }}
      >
        <Icon name="upload" />
        <strong>Drop a picture here</strong>
        <span>or click to choose a file</span>
        <span class="detail">PNG, JPEG or WebP, 1280 × 720 pixels recommended</span>
        <input
          class="unseen"
          type="file"
          accept=".png,.jpg,.jpeg,.webp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void choose(file);
          }}
        />
      </label>
      <figure class="picture-preview">
        <ProjectPicture picture={shown()} icon={props.icon} />
        <figcaption class="detail">
          <Show
            when={shown()}
            fallback="No picture chosen: the home page shows the scene, or the icon of its style."
          >
            As the home page shows it. A picture that is not 16:9 stays whole, over a blurred copy.
          </Show>
        </figcaption>
      </figure>
      <label class="check">
        <input
          type="checkbox"
          checked={isAutomatic()}
          disabled={shown() !== undefined}
          aria-describedby="automatic-picture"
          onChange={(event) => setAutomatic(event.currentTarget.checked)}
        />
        Take a picture of the scene when I save
      </label>
      <p id="automatic-picture" class="detail">
        Stops as soon as you choose your own picture.
      </p>
    </FormDialog>
  );
}
