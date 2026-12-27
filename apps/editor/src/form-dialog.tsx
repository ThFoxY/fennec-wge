/** The frame every dialog shares: a title, its fields, an error, and two buttons. */
import { type Element, onSettled } from "solid-js";

export function FormDialog(props: {
  readonly title: string;
  readonly submitLabel: string;
  readonly submitDisabled?: boolean;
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
        <p role="alert" class="error">
          {props.error}
        </p>
        <div class="buttons">
          <button type="button" onClick={() => dialog?.close()}>
            Cancel
          </button>
          <button type="submit" class="primary" disabled={props.submitDisabled ?? false}>
            {props.submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
