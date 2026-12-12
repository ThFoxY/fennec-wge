/**
 * Writes a syntax tree back as canonical text (docs/adr/0052): two spaces per level, one
 * space between words, `, ` between values, numbers and strings in one spelling, at most
 * one blank line in a row, LF line endings and a final newline. The same tree always
 * gives the same bytes, and formatting formatted text changes nothing.
 */
import { createId } from "@fennec-wge/format";
import type { BodyItem, CallNode, EventNode, EventSheet } from "./syntax-tree.ts";

/** An owner written without quotes: a word of letters, digits and `_`. */
const BARE_OWNER = /^[\p{L}_][\p{L}\p{N}_]*$/u;

/** Matches the ID of an event (docs/adr/0037). */
const EVENT_ID = /^[0-9a-z]{12}$/;
/** Matches the name of a condition or an action. */
const MEMBER = /^[a-z][A-Za-z0-9]*$/;

/**
 * Writes an event sheet in canonical form. An empty sheet gives an empty text. The tree
 * should come from `parseEventSheet`; a tree that would write text meaning something else,
 * such as a comment with a line break, throws a `TypeError`.
 */
export function formatEventSheet(sheet: EventSheet): string {
  const lines: string[] = [];
  const write = (item: BodyItem, depth: number): void => {
    if (item.blankLineBefore && lines.length > 0) lines.push("");
    const indentation = "  ".repeat(depth);
    switch (item.kind) {
      case "comment":
        if (/[\r\n\u2028\u2029]/.test(item.text)) {
          throw new TypeError(`A comment cannot hold a line break: ${JSON.stringify(item.text)}`);
        }
        lines.push(`${indentation}#${item.text === "" ? "" : ` ${item.text}`}`);
        break;
      case "condition":
        lines.push(`${indentation}when ${item.negated ? "not " : ""}${formatCall(item.call)}`);
        break;
      case "action":
        lines.push(`${indentation}do ${formatCall(item.call)}`);
        break;
      case "event":
        lines.push(indentation + formatHeader(item));
        for (const child of item.body) write(child, depth + 1);
        break;
    }
  };
  for (const item of sheet.items) write(item, 0);
  return lines.length === 0 ? "" : `${lines.join("\n")}\n`;
}

function formatHeader(event: EventNode): string {
  if (event.id !== undefined && !EVENT_ID.test(event.id)) {
    throw new TypeError(
      `An event ID is 12 characters from 0-9 and a-z, not ${JSON.stringify(event.id)}`,
    );
  }
  return [
    ...(event.disabled ? ["disabled"] : []),
    "event",
    ...(event.id === undefined ? [] : [event.id]),
    ...(event.name === undefined ? [] : [JSON.stringify(event.name)]),
  ].join(" ");
}

function formatCall(call: CallNode): string {
  if (!MEMBER.test(call.member)) {
    throw new TypeError(
      `A condition or an action has a camelCase name, not ${JSON.stringify(call.member)}`,
    );
  }
  const owner = BARE_OWNER.test(call.owner) ? call.owner : JSON.stringify(call.owner);
  const args = call.arguments.map(({ value }) =>
    typeof value === "string" ? JSON.stringify(value) : String(value),
  );
  return `${owner}.${call.member}(${args.join(", ")})`;
}

/**
 * Gives an ID to every event that has none, sub-events and disabled events included, so
 * `fennec format` can store them. New IDs never repeat an ID of the sheet.
 */
export function addEventIds(sheet: EventSheet, newId: () => string = createId): EventSheet {
  const used = new Set<string>();
  const collect = (item: BodyItem): void => {
    if (item.kind !== "event") return;
    if (item.id !== undefined) used.add(item.id);
    item.body.forEach(collect);
  };
  sheet.items.forEach(collect);
  const fill = <Item extends BodyItem>(item: Item): Item => {
    if (item.kind !== "event") return item;
    let id = item.id;
    while (id === undefined || (item.id === undefined && used.has(id))) id = newId();
    used.add(id);
    return { ...item, id, body: item.body.map(fill) };
  };
  return { items: sheet.items.map(fill) };
}
