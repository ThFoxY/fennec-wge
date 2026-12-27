/**
 * What a dialog edits as a list of rows, such as variables: each row remembers the name it
 * had, so that events can follow a new one (docs/adr/0074).
 */
import type { Variables, VariableValue } from "@fennec-wge/format";
import { ProjectStorageError } from "./project-storage.ts";

/** A row with a name that can change. */
export interface NamedRow {
  /** Tells rows apart while their names change. */
  readonly key: string;
  /** The name in the project; undefined for a row just added. */
  readonly from: string | undefined;
  readonly name: string;
}

/** A variable in a dialog. */
export interface VariableRow extends NamedRow {
  readonly value: VariableValue;
}

/** Most rows, and pictures of an animation, a dialog shows: more would freeze the page. */
export const MAX_ROWS = 5000;

/** The rows of the variables of a project. */
export function toRows(variables: Variables): VariableRow[] {
  return Object.entries(variables)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, value]) => ({ key: name, from: name, name, value }));
}

/** Refuses two rows with one name, of which only one would be kept. */
export function refuseSameNames(rows: readonly NamedRow[], what: string): void {
  const names = new Set<string>();
  for (const { name } of rows) {
    if (names.has(name)) throw new ProjectStorageError(`Two ${what} are named "${name}"`);
    names.add(name);
  }
}

/** The variables that rows stand for. */
export function toVariables(rows: readonly VariableRow[]): Variables {
  refuseSameNames(rows, "variables");
  return Object.fromEntries(rows.map(({ name, value }) => [name, value]));
}

/**
 * The new names, by the names they replace. Refuses the name of a row removed in the same edit:
 * the events that use it would silently take the renamed one.
 */
export function renamedRows(
  rows: readonly NamedRow[],
  before: readonly string[],
): ReadonlyMap<string, string> {
  const kept = new Set(rows.map(({ from }) => from));
  const removed = new Set(before.filter((name) => !kept.has(name)));
  for (const { from, name } of rows) {
    if (from !== undefined && removed.has(name)) {
      throw new ProjectStorageError(
        `"${name}" is the name of one you removed. Apply the removal first, then rename "${from}"`,
      );
    }
  }
  return new Map(
    rows.flatMap(({ from, name }) =>
      from === undefined || from === name ? [] : [[from, name] as const],
    ),
  );
}

/** A name for a new row that no other has: `score`, then `score2`. */
export function freeName(rows: readonly NamedRow[], base: string): string {
  const names = new Set(rows.map(({ name }) => name));
  let number = 1;
  while (names.has(number === 1 ? base : `${base}${number}`)) number++;
  return number === 1 ? base : `${base}${number}`;
}
