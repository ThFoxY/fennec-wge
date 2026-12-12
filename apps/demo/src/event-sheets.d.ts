/** Event sheets import as compiled modules (event-sheets-plugin.ts, docs/adr/0053). */
declare module "*.events" {
  import type { EventSystemFactory } from "@fennec-wge/runtime";

  /** The sheet's path in its project, such as `scenes/desert/desert.events`. */
  export const EVENT_SHEET_PATH: string;
  /** Creates the system that runs the sheet once per tick. */
  export const createEventSystem: EventSystemFactory;
}
