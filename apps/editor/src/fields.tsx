/** Fields that several panels and dialogs share. */

/**
 * A field for a number. It shows the value kept, which may not be the one typed. An arrow key
 * held down makes one change, when it is released.
 */
export function NumberField(props: {
  readonly label: string;
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly onChange: (value: number) => void;
}) {
  let stepping = false;
  const commit = (input: HTMLInputElement) => {
    stepping = false;
    const value = input.valueAsNumber + 0;
    if (Number.isFinite(value) && value !== props.value) props.onChange(value);
    input.value = String(props.value);
  };

  return (
    <label>
      {props.label}
      <input
        type="number"
        step="any"
        min={props.min}
        max={props.max}
        value={props.value}
        onChange={(event) => {
          if (!stepping) commit(event.currentTarget);
        }}
        onKeyDown={({ key }) => {
          if (key === "ArrowUp" || key === "ArrowDown") stepping = true;
        }}
        onKeyUp={(event) => {
          if (stepping) commit(event.currentTarget);
        }}
        onBlur={(event) => {
          if (stepping) commit(event.currentTarget);
        }}
      />
    </label>
  );
}

/** A box to check, with its label. */
export function CheckField(props: {
  readonly label: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label class="check">
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled ?? false}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
      />
      {props.label}
    </label>
  );
}
