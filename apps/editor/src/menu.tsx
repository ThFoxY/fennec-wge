/** A button that opens a menu. The browser closes it on Escape or a click elsewhere. */
import { createUniqueId, For } from "solid-js";
import { Icon, type IconName } from "./icon.tsx";

/** One line of a menu. */
export interface MenuItem {
  readonly icon: IconName;
  readonly label: string;
  readonly onPick: () => void;
}

/** Space between the button and its menu, and around it, in pixels. */
const GAP = 4;

/** Three dots that open a menu. `label` says what the menu is about. */
export function MenuButton(props: {
  readonly label: string;
  readonly items: readonly MenuItem[];
  readonly disabled: boolean;
}) {
  const id = `menu-${createUniqueId()}`;
  let button: HTMLButtonElement | undefined;
  let menu: HTMLElement | undefined;
  const lines = () => [...(menu?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];

  /** Under the button, or above it at the bottom of the window. */
  const place = () => {
    if (button === undefined || menu === undefined) return;
    const { left, right, top, bottom } = button.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = menu;
    const isAbove = bottom + GAP + height > window.innerHeight && top - GAP - height > 0;
    menu.style.top = `${isAbove ? top - GAP - height : bottom + GAP}px`;
    menu.style.left = `${Math.max(GAP, right - width > 0 ? right - width : left)}px`;
  };

  const onKey = (event: KeyboardEvent) => {
    const all = lines();
    const index = all.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (index + 1) % all.length,
      ArrowUp: (index - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    all[next]?.focus();
  };

  return (
    <>
      <button
        type="button"
        class="icon-only"
        aria-label={props.label}
        aria-haspopup="menu"
        title="More actions"
        popovertarget={id}
        disabled={props.disabled}
        ref={(element) => {
          button = element;
        }}
      >
        <Icon name="ellipsis" />
      </button>
      <div
        id={id}
        class="menu"
        role="menu"
        tabindex={-1}
        aria-label={props.label}
        popover="auto"
        ref={(element) => {
          menu = element;
          element.addEventListener("toggle", (event) => {
            if ((event as ToggleEvent).newState === "open") place();
          });
        }}
        onKeyDown={onKey}
      >
        <For each={props.items}>
          {(item, index) => (
            <button
              type="button"
              role="menuitem"
              tabindex={-1}
              // The browser gives it the focus as it opens the menu; "toggle" comes too late.
              autofocus={index() === 0}
              onClick={() => {
                menu?.hidePopover();
                item.onPick();
              }}
            >
              <Icon name={item.icon} />
              {item.label}
            </button>
          )}
        </For>
      </div>
    </>
  );
}
