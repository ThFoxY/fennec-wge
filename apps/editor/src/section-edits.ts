/** Edits of the sections of an event sheet (docs/adr/0078), and what goes in or out of them. */
import type { CommentNode, EventSheet, SectionNode } from "@fennec-wge/compiler";
import { addBlock, addSubEvent, type Edited, NEW_EVENT, removeItem } from "./event-edits.ts";
import {
  changeNodes,
  type Item,
  isBlock,
  itemAt,
  nodesIn,
  nodesOf,
  type Path,
  splitPath,
  unitAt,
  withBlank,
} from "./event-tree.ts";

/** What the dialog of a section changes. */
export type SectionSettings = Pick<SectionNode, "name" | "colors"> & {
  readonly icon: string | undefined;
};

/** A section of a sheet, and its place. */
export interface PlacedSection {
  readonly path: Path;
  readonly section: SectionNode;
}

const isSection = (item: Item | undefined): item is SectionNode => item?.kind === "section";
const isSame = (one: Path, other: Path): boolean => one.join() === other.join();

/** Every section, from top to bottom: one comes before those inside it. */
export function sectionsOf(sheet: EventSheet): PlacedSection[] {
  const found: PlacedSection[] = [];
  const visit = (items: readonly Item[], container: Path): void => {
    items.forEach((section, index) => {
      if (!isSection(section)) return;
      const path = [...container, index];
      found.push({ path, section });
      visit(section.body, path);
    });
  };
  visit(sheet.items, []);
  return found;
}

/** How many events a section holds, with those inside others. */
export const countEvents = (item: Item): number =>
  isBlock(item)
    ? item.body.reduce(
        (count, child) => count + countEvents(child) + (child.kind === "event" ? 1 : 0),
        0,
      )
    : 0;

/** The path of what holds an item at the top level, or straight in a section. */
export function outerPath(sheet: EventSheet, path: Path): Path {
  let depth = 1;
  while (depth < path.length && isSection(itemAt(sheet, path.slice(0, depth)))) depth += 1;
  return path.slice(0, depth);
}

/** Adds an event in the section selected, or after what is selected. */
export function addEvent(sheet: EventSheet, selected?: Path): Edited {
  if (selected === undefined) return addBlock(sheet, NEW_EVENT);
  return isSection(itemAt(sheet, selected))
    ? addSubEvent(sheet, selected)
    : addBlock(sheet, NEW_EVENT, outerPath(sheet, selected));
}

const toNode = ({ name, icon, colors }: SectionSettings) => ({
  name: name.trim(),
  icon: icon === undefined ? undefined : { name: icon, at: { line: 0, column: 0 } },
  colors,
});

/** Adds an empty section at the end of another, or after what is selected. */
export function addSection(
  sheet: EventSheet,
  settings: SectionSettings,
  place: { readonly inside?: Path; readonly after?: Path | undefined },
): Edited {
  const section: SectionNode = {
    kind: "section",
    id: undefined,
    idAt: undefined,
    disabled: false,
    body: [],
    line: 0,
    blankLineBefore: true,
    ...toNode(settings),
  };
  const { inside, after } = place;
  if (inside !== undefined) {
    return insertAt(sheet, inside, nodesOf(sheet, inside).length, [section]);
  }
  return addBlock(sheet, section, after && outerPath(sheet, after));
}

function changeOne(
  sheet: EventSheet,
  path: Path,
  change: (section: SectionNode) => readonly Item[],
): Edited {
  const [container, index] = splitPath(path);
  const next = changeNodes(sheet, container, (nodes) =>
    nodes.flatMap((node, place) => (place === index && isSection(node) ? change(node) : [node])),
  );
  return { sheet: next, path };
}

export const changeSection = (sheet: EventSheet, path: Path, settings: SectionSettings): Edited =>
  changeOne(sheet, path, (section) => [{ ...section, ...toNode(settings) }]);

export const turnSection = (sheet: EventSheet, path: Path, disabled: boolean): Edited =>
  changeOne(sheet, path, (section) => [{ ...section, disabled }]);

/** Removes a section, and leaves what it holds in its place. What did not run still does not. */
export function removeSection(sheet: EventSheet, path: Path): Edited {
  const edited = changeOne(sheet, path, ({ body, disabled, blankLineBefore }) =>
    body.map((item, index) => {
      const kept = disabled && item.kind !== "comment" ? { ...item, disabled } : item;
      return index === 0 ? withBlank(kept, blankLineBefore) : kept;
    }),
  );
  const [container, index] = splitPath(path);
  const left = nodesOf(edited.sheet, container).length;
  if (left > 0) return { ...edited, path: [...container, Math.min(index, left - 1)] };
  return { ...edited, path: container.length === 0 ? undefined : container };
}

/** Puts items at a place of a container, with a blank line around them. */
function insertAt(
  sheet: EventSheet,
  container: Path,
  index: number,
  added: readonly Item[],
): Edited {
  const next = changeNodes(sheet, container, (nodes) => [
    ...nodes.slice(0, index),
    ...added.map((node, place) => (place === 0 ? withBlank(node, index > 0) : node)),
    ...nodes.slice(index).map((node, place) => (place === 0 ? withBlank(node, true) : node)),
  ]);
  return { sheet: next, path: [...container, index + added.length - 1] };
}

/** Adds a comment about a section, first in it and apart from its events. */
export function addSectionComment(sheet: EventSheet, section: Path, text: string): Edited {
  if (text.trim() === "") return { sheet, path: section };
  const comments = text
    .trimEnd()
    .split(/\r\n|[\r\n\u2028\u2029]/)
    .map(
      (line): CommentNode => ({
        kind: "comment",
        text: line.trimEnd(),
        line: 0,
        blankLineBefore: false,
      }),
    );
  return { ...insertAt(sheet, section, 0, comments), path: [...section, 0] };
}

/** True for an event or a section that can go in another section: not for a sub-event. */
export function canMove(sheet: EventSheet, path: Path): boolean {
  const item = itemAt(sheet, path);
  return (item?.kind === "event" || isSection(item)) && isSame(outerPath(sheet, path), path);
}

/** Moves an event or a section, with its comments, to a place of a container. */
function moveInto(sheet: EventSheet, from: Path, container: Path, index: number): Edited {
  const [source, place] = splitPath(from);
  const unit = unitAt(nodesOf(sheet, source), place);
  // Not in itself.
  const isInside =
    container.length > source.length && isSame(container.slice(0, from.length), from);
  if (unit === undefined || isInside || !canMove(sheet, from)) return { sheet, path: from };
  const nodes = nodesIn(unit);
  // Once it is out, what follows it comes up.
  const shifted = [...container, index];
  const level = source.length;
  const following = shifted[level];
  if (
    isSame(shifted.slice(0, level), source) &&
    following !== undefined &&
    following > unit.start
  ) {
    shifted[level] = following - nodes.length;
  }
  const [target, at] = splitPath(shifted);
  return insertAt(removeItem(sheet, from).sheet, target, at, nodes);
}

/** Moves an event or a section at the end of a section, or just before something else. */
export function moveTo(sheet: EventSheet, from: Path, target: Path): Edited {
  const to = outerPath(sheet, target);
  if (isSame(to, from)) return { sheet, path: from };
  if (isSection(itemAt(sheet, to))) return moveInto(sheet, from, to, nodesOf(sheet, to).length);
  const [container, index] = splitPath(to);
  const unit = unitAt(nodesOf(sheet, container), index);
  return moveInto(sheet, from, container, unit?.start ?? index);
}

/** Moves an event or a section to another section, or out of all of them, just after. */
export function moveToSection(sheet: EventSheet, from: Path, section: Path | undefined): Edited {
  if (isSame(from.slice(0, -1), section ?? [])) return { sheet, path: from };
  if (section !== undefined) return moveTo(sheet, from, section);
  return moveInto(sheet, from, [], (from[0] ?? 0) + 1);
}
