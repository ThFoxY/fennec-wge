/** Links to the pages of Fennec on the web. */
import { isTauri } from "@tauri-apps/api/core";
import { For } from "solid-js";
import { Icon } from "./icon.tsx";

// The desktop app has its own copy of these addresses, in pages.rs: it takes none from the page.
const PAGES = [
  {
    page: "documentation",
    label: "Documentation",
    icon: "file-text",
    address: "https://thfoxy.github.io/fennec-wge/",
  },
  {
    page: "help",
    label: "Help and discussions",
    icon: "circle-help",
    address: "https://github.com/ThFoxY/fennec-wge/discussions",
  },
  {
    page: "source",
    label: "Source code on GitHub",
    icon: "git-branch",
    address: "https://github.com/ThFoxY/fennec-wge",
  },
] as const;

export function Links() {
  return (
    <ul class="links">
      <For each={PAGES}>
        {({ page, label, icon, address }) => (
          <li>
            <a
              href={address}
              target="_blank"
              rel="noreferrer"
              onClick={async (event) => {
                // The window of the desktop app never leaves the editor.
                if (!isTauri()) return;
                event.preventDefault();
                const { openDesktopPage } = await import("./desktop-folder.ts");
                await openDesktopPage(page).catch(console.error);
              }}
            >
              <Icon name={icon} />
              {label}
              <Icon name="arrow-up-right" />
            </a>
          </li>
        )}
      </For>
    </ul>
  );
}
