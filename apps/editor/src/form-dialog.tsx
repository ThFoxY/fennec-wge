/** The frame every dialog shares: a title, its fields, an error, and two buttons. */
import { type Element, onSettled, Show } from "solid-js";
import { IconButton } from "./icon.tsx";

export function FormDialog(props: {
  readonly title: string;
  readonly class?: string;
  readonly submitLabel: string;
  readonly submitDisabled?: boolean;
  /** Adds a button that removes what the dialog changes, and closes as `onSubmit` does. */
  readonly onRemove?: (() => unknown) | undefined;
  /** What that button says, when `Remove` is not clear. */
  readonly removeLabel?: string;
  /** Why the last submit failed, or `""`. */
  readonly error: string;
  /** Closes the dialog when it gives `true`: the browser then gives the focus back. */
  readonly onSubmit: () => unknown;
  readonly onClose: () => void;
  readonly children: Element;
}) {
  let dialog: HTMLDialogElement | undefined;
  onSettled(() => dialog?.showModal());

  return (
    <dialog
      class={props.class ?? ""}
      aria-labelledby="dialog-title"
      ref={(element) => {
        dialog = element;
      }}
      onClose={() => props.onClose()}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if ((await props.onSubmit()) === true) dialog?.close();
        }}
      >
        <h2 id="dialog-title">{props.title}</h2>
        {props.children}
        <footer>
          <p role="alert" class="error">
            {props.error}
          </p>
          <div class="buttons">
            <Show when={props.onRemove}>
              {(remove) => (
                <button
                  type="button"
                  class="remove"
                  onClick={async () => {
                    if ((await remove()()) === true) dialog?.close();
                  }}
                >
                  {props.removeLabel ?? "Remove"}
                </button>
              )}
            </Show>
            <button type="button" onClick={() => dialog?.close()}>
              Cancel
            </button>
            <button type="submit" class="primary" disabled={props.submitDisabled ?? false}>
              {props.submitLabel}
            </button>
          </div>
        </footer>
        {/* Last, though shown at the top: the first field gets the focus. */}
        <IconButton icon="x" label="Close" class="close" onClick={() => dialog?.close()} />
      </form>
    </dialog>
  );
}
