/**
 * Reads the text of an event sheet into its syntax tree (docs/adr/0052, docs/adr/0053).
 * Never throws for bad text: each line with a mistake is reported and skipped, and reading
 * goes on. The lines under a broken event line may get follow-up mistakes.
 */
import { ID_PATTERN } from "@fennec-wge/format";
import type { ValueType } from "@fennec-wge/runtime";
import type { EventSheetIssue } from "./issues.ts";
import {
  LineError,
  LineReader,
  readConditionTest,
  readObjectName,
  readStatement,
  readValue,
} from "./parse-expression.ts";
import type {
  ActionNode,
  BodyItem,
  CommentNode,
  ConditionNode,
  EventNode,
  EventSheet,
  ForEachNode,
  FunctionDeclarationNode,
  OrNode,
  ParameterNode,
  ReturnNode,
  SectionColors,
  SectionItem,
  SectionNode,
  SheetItem,
  SourcePosition,
} from "./syntax-tree.ts";

/** The syntax tree, and the mistakes found while reading it. */
export interface ParseResult {
  readonly sheet: EventSheet;
  /** Syntax mistakes, by line. The tree leaves out the lines they are on. */
  readonly issues: readonly EventSheetIssue[];
}

/** An event, a function or a section while it is read: its body grows, and its phase moves on. */
interface OpenBlock {
  readonly body: (BodyItem | SectionItem)[];
  readonly isSection: boolean;
  /** 0 while conditions may come, 1 after an action, 2 after a sub-event. */
  phase: 0 | 1 | 2;
}

const ID_RUN = /[0-9A-Za-z_]+/y;
const ICON_NAME = /[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?=[ \t]|$)/y;
const COLOR = /#[0-9A-Fa-f]{6}(?=[ \t]|$)/y;
const PARAMETER_TYPE = /number|string|boolean/y;
/** Event function names are camelCase, so they make valid code (docs/adr/0060). */
const FUNCTION_NAME = /^[a-z][A-Za-z0-9]*$/;

/** Reads an event sheet. Lines may end with LF or CRLF. */
export function parseEventSheet(text: string): ParseResult {
  const issues: EventSheetIssue[] = [];
  const items: SheetItem[] = [];
  const open: OpenBlock[] = [];
  /** True while the outermost open block is a function. */
  let inFunction = false;
  let pending: { readonly comment: CommentNode; readonly level: number }[] = [];
  let blank = false;
  /** Puts the comments read before a line with it: one by one, as there may be too many to spread. */
  const moveComments = (nodes: (BodyItem | SheetItem)[]): void => {
    for (const { comment } of pending) nodes.push(comment);
    pending = [];
  };
  /**
   * Ends the blocks deeper than a level. The comments left last in a section stay in it: their
   * indentation says so. Elsewhere, comments are about what follows them.
   */
  const closeTo = (level: number): void => {
    let deepest = open.length;
    let moved = 0;
    for (const { comment, level: own } of pending) {
      deepest = Math.min(deepest, own);
      while (deepest > level && open[deepest - 1]?.isSection !== true) deepest--;
      if (deepest <= level) break;
      open[deepest - 1]?.body.push(comment);
      moved++;
    }
    pending = pending.slice(moved);
    open.length = level;
  };

  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  lines.forEach((raw, index) => {
    const line = index + 1;
    const content = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (content.trim() === "") {
      blank = true;
      return;
    }
    const blankLineBefore = blank;
    blank = false;
    const indentation = /^[ \t]*/.exec(content)?.[0] ?? "";
    const rest = content.slice(indentation.length);
    if (rest.startsWith("#")) {
      const after = rest.slice(1);
      const text = (after.startsWith(" ") ? after.slice(1) : after).trimEnd();
      const broken = /[\r\u2028\u2029]/.exec(text);
      if (broken !== null) {
        const message = "A comment holds a line break: write its text on two lines, each with #";
        issues.push({ code: "event-syntax", line, column: content.indexOf("#") + 1, message });
        return;
      }
      const comment: CommentNode = { kind: "comment", text, line, blankLineBefore };
      pending.push({ comment, level: Math.floor(indentation.length / 2) });
      return;
    }
    try {
      const tab = indentation.indexOf("\t");
      if (tab >= 0) throw new LineError(tab + 1, "Indent with spaces, not tabs: two per level");
      if (indentation.length % 2 !== 0) {
        throw new LineError(
          1,
          `Indent with two spaces per level: this line has ${indentation.length}`,
        );
      }
      const level = indentation.length / 2;
      const column = indentation.length + 1;
      const reader = new LineReader(rest, line, column);
      const keyword = reader.peekWord();
      if (keyword === "function") {
        if (level > 0) {
          throw new LineError(
            1,
            "A function is declared at the top level, not inside an event or a section",
          );
        }
        const node = readFunctionHeader(reader, line, blankLineBefore);
        closeTo(0);
        inFunction = true;
        moveComments(items);
        items.push(node);
        open.push({ body: node.body as BodyItem[], isSection: false, phase: 0 });
        return;
      }
      if (keyword === "event" || keyword === "section" || keyword === "disabled") {
        const node = readHeader(reader, line, blankLineBefore);
        const isSection = node.kind === "section";
        if (level > open.length) {
          throw tooFar(level, open.length, isSection ? "A section" : "A sub-event");
        }
        if (isSection && level > 0 && open[level - 1]?.isSection !== true) {
          throw new LineError(
            column,
            "A section is at the top level or in another section, never in an event or a function",
          );
        }
        closeTo(level);
        const parent = open.at(-1);
        if (parent === undefined) inFunction = false;
        const container: (BodyItem | SheetItem)[] = parent === undefined ? items : parent.body;
        if (parent !== undefined) parent.phase = 2;
        moveComments(container);
        container.push(node);
        open.push({ body: node.body as OpenBlock["body"], isSection, phase: 0 });
        return;
      }
      const what = LINE_KINDS.get(keyword ?? "");
      if (what === undefined) {
        throw new LineError(
          column,
          "A line starts with event, section, function, when, or, xor, for, do, return or #. Check the spelling of the first word",
        );
      }
      if (level === 0 || open[level - 1]?.isSection === true) {
        throw new LineError(
          1,
          `${what} belongs to an event: indent it by two spaces under its event line`,
        );
      }
      if (level > open.length) throw tooFar(level, open.length, what);
      const owner = open[level - 1] as OpenBlock;
      const node = readBodyLine(keyword as string, reader, line, blankLineBefore);
      place(node, owner, inFunction, column);
      closeTo(level);
      moveComments(owner.body);
      owner.body.push(node);
    } catch (error) {
      if (!(error instanceof LineError)) throw error;
      issues.push({ code: "event-syntax", line, column: error.column, message: error.message });
    }
  });
  closeTo(0);
  moveComments(items);
  return { sheet: { items }, issues };
}

/** What each body line is called in errors, by its first word. */
const LINE_KINDS: ReadonlyMap<string, string> = new Map([
  ["when", "A condition"],
  ["or", "An or line"],
  ["xor", "An xor line"],
  ["for", "A for each line"],
  ["do", "An action"],
  ["return", "A return line"],
]);

function readBodyLine(
  keyword: string,
  reader: LineReader,
  line: number,
  blankLineBefore: boolean,
): BodyItem {
  switch (keyword) {
    case "when":
    case "or":
    case "xor":
      return readCondition(keyword, reader, line, blankLineBefore);
    case "for":
      return readForEach(reader, line, blankLineBefore);
    case "return":
      return readReturn(reader, line, blankLineBefore);
    default:
      return readAction(reader, line, blankLineBefore);
  }
}

/** Checks that a line comes where it may in its event or function. */
function place(node: BodyItem, owner: OpenBlock, inFunction: boolean, column: number): void {
  const last = owner.body.findLast((item) => item.kind !== "comment");
  switch (node.kind) {
    case "forEach":
      if (last !== undefined) {
        throw new LineError(column, "Put for each first in its event, before its conditions");
      }
      return;
    case "condition":
    case "or":
    case "xor":
      if (owner.phase > 0) {
        throw new LineError(
          column,
          "Put the conditions of an event before its actions and sub-events",
        );
      }
      if (node.kind === "condition" || last?.kind === "condition" || last?.kind === node.kind) {
        return;
      }
      if (last?.kind === "or" || last?.kind === "xor") {
        throw new LineError(
          column,
          "One group has or lines, or xor lines, not both: start another group with when",
        );
      }
      throw new LineError(
        column,
        `An ${node.kind} line comes right after a when line, or another ${node.kind} line`,
      );
    case "return":
      if (!inFunction) throw new LineError(column, "return belongs to a function");
      break;
  }
  if (owner.phase === 2) {
    throw new LineError(column, "Put the actions of an event before its sub-events");
  }
  owner.phase = 1;
}

function tooFar(level: number, allowed: number, what: string): LineError {
  return new LineError(
    allowed * 2 + 1,
    `${what} is indented too far: ${level * 2} spaces, where at most ${allowed * 2} fit here`,
  );
}

/** Reads the first line of an event or a section. */
function readHeader(
  reader: LineReader,
  line: number,
  blankLineBefore: boolean,
): EventNode | SectionNode {
  let disabled = false;
  if (reader.peekWord() === "disabled") {
    reader.word();
    disabled = true;
    reader.spaces();
    if (reader.peekWord() !== "event" && reader.peekWord() !== "section") {
      throw reader.error("Write disabled event or disabled section, then its ID and name");
    }
  }
  const kind = reader.word() as "event" | "section";
  let id: string | undefined;
  let idAt: SourcePosition | undefined;
  let name: string | undefined;
  if (!reader.atEnd() && reader.spaces() === 0) {
    throw reader.error(`Put a space after ${kind}`);
  }
  if (!reader.atEnd() && reader.peek() !== '"') {
    idAt = reader.position();
    const run = reader.match(ID_RUN);
    if (run === undefined || !ID_PATTERN.test(run)) {
      throw new LineError(
        idAt.column,
        kind === "event"
          ? 'An event ID is 12 characters from 0-9 and a-z, such as k3x9w2a7p1qd. Put the name in quotes: "Walk right"'
          : 'A section ID is 12 characters from 0-9 and a-z, such as k3x9w2a7p1qd. Put the name in quotes: "Gems"',
      );
    }
    id = run;
    reader.spaces();
  }
  if (kind === "section") {
    if (reader.peek() !== '"') throw reader.error('Give the section a name, in quotes: "Gems"');
    const at = reader.position();
    name = reader.string();
    if (name.trim() === "") throw new LineError(at.column, "Give the section a name");
    const look = readSectionLook(reader);
    return { kind, id, idAt, name, disabled, ...look, body: [], line, blankLineBefore };
  }
  if (!reader.atEnd()) {
    if (reader.peek() !== '"') throw reader.error('Put the event\'s name in quotes: "Walk right"');
    name = reader.string();
    reader.spaces();
  }
  if (!reader.atEnd()) throw reader.error("Nothing comes after the event's name on its line");
  return { kind, id, idAt, name, disabled, body: [], line, blankLineBefore };
}

/** Reads `[icon name] [colors background text]`, up to the end of the line. */
function readSectionLook(reader: LineReader): Pick<SectionNode, "icon" | "colors"> {
  let icon: SectionNode["icon"];
  let colors: SectionColors | undefined;
  const isNext = (word: string) => reader.spaces() > 0 && reader.peekWord() === word;
  const start = reader.save();
  if (isNext("icon")) {
    reader.word();
    reader.spaces();
    const at = reader.position();
    const name = reader.match(ICON_NAME);
    if (name === undefined) throw reader.error("Write the name of an icon after icon, such as gem");
    icon = { name, at };
  } else reader.restore(start);
  const color = (): string => {
    reader.spaces();
    const found = reader.match(COLOR);
    if (found === undefined) {
      throw reader.error(
        "Write two colors after colors, for the background and the text, such as #6b5430 #f4f2ea",
      );
    }
    return found.toLowerCase();
  };
  if (isNext("colors")) {
    reader.word();
    colors = { background: color(), text: color() };
  }
  reader.spaces();
  if (!reader.atEnd()) {
    throw reader.error("Only icon, then colors, may come after the section's name on its line");
  }
  return { icon, colors };
}

function readCondition(
  keyword: "when" | "or" | "xor",
  reader: LineReader,
  line: number,
  blankLineBefore: boolean,
): ConditionNode | OrNode {
  reader.word();
  if (reader.spaces() === 0) throw reader.error(`Put a space after ${keyword}`);
  let negated = false;
  if (reader.peekWord() === "not" && /^[ \t]$/.test(reader.peekAfterWord())) {
    reader.word();
    reader.spaces();
    negated = true;
  }
  const test = readConditionTest(reader);
  return { kind: keyword === "when" ? "condition" : keyword, negated, test, line, blankLineBefore };
}

function readForEach(reader: LineReader, line: number, blankLineBefore: boolean): ForEachNode {
  reader.word();
  reader.spaces();
  const eachAt = reader.position();
  if (reader.word() !== "each") {
    throw new LineError(eachAt.column, "Write for each, then an object's name");
  }
  if (reader.spaces() === 0) throw reader.error("Put a space after each");
  const at = reader.position();
  const { owner, quoted } = readObjectName(reader);
  return { kind: "forEach", owner, quoted, at, line, blankLineBefore };
}

function readReturn(reader: LineReader, line: number, blankLineBefore: boolean): ReturnNode {
  const at = reader.position();
  reader.word();
  if (reader.atEnd()) return { kind: "return", value: undefined, at, line, blankLineBefore };
  if (reader.spaces() === 0) throw reader.error("Put a space after return");
  return { kind: "return", value: readValue(reader), at, line, blankLineBefore };
}

function readFunctionHeader(
  reader: LineReader,
  line: number,
  blankLineBefore: boolean,
): FunctionDeclarationNode {
  reader.word();
  if (reader.spaces() === 0) throw reader.error("Put a space after function");
  const nameAt = reader.position();
  const name = reader.word();
  if (!FUNCTION_NAME.test(name)) {
    throw new LineError(
      nameAt.column,
      "A function has a camelCase name: letters and digits, starting with a lower-case letter",
    );
  }
  reader.spaces();
  if (reader.peek() !== "(") throw reader.error(`Expected ( after ${name}, then its parameters`);
  reader.next();
  const parameters: ParameterNode[] = [];
  reader.spaces();
  while (reader.peek() !== ")") {
    if (parameters.length > 0) {
      if (reader.peek() !== ",") {
        throw reader.error("Expected a comma between parameters, or ) after the last one");
      }
      reader.next();
      reader.spaces();
    }
    const at = reader.position();
    const parameter = reader.word();
    if (!FUNCTION_NAME.test(parameter)) {
      throw new LineError(
        at.column,
        "A parameter has a camelCase name, then its type: points: number",
      );
    }
    parameters.push({ name: parameter, type: readType(reader), at });
    reader.spaces();
  }
  reader.next();
  reader.spaces();
  let returns: ValueType | undefined;
  if (reader.peek() === ":") returns = readType(reader);
  reader.spaces();
  if (!reader.atEnd()) {
    throw reader.error("Nothing comes after a function's parameters but : and the type it returns");
  }
  return {
    kind: "functionDeclaration",
    name,
    nameAt,
    parameters,
    returns,
    body: [],
    line,
    blankLineBefore,
  };
}

/** Reads `: type`, from the colon. */
function readType(reader: LineReader): ValueType {
  reader.spaces();
  if (reader.peek() !== ":") throw reader.error("Expected : and a type: number, string or boolean");
  reader.next();
  reader.spaces();
  const at = reader.position();
  const type = reader.match(PARAMETER_TYPE);
  if (type === undefined || /[\p{L}\p{N}_]/u.test(reader.peek())) {
    throw new LineError(at.column, "Expected a type: number, string or boolean");
  }
  return type as ValueType;
}

function readAction(reader: LineReader, line: number, blankLineBefore: boolean): ActionNode {
  reader.word();
  if (reader.spaces() === 0) throw reader.error("Put a space after do");
  return { kind: "action", statement: readStatement(reader), line, blankLineBefore };
}

/** What one line of an event may be, without the lines that start or loop an event. */
export type EventLine = ConditionNode | OrNode | ActionNode | ReturnNode;

/**
 * Reads one line of an event on its own, such as `when Gem.isNear(Fennec, 12)`: what an editor
 * puts in a sheet. Gives the line, or the mistake it holds; its positions mean nothing.
 */
export function parseEventLine(
  text: string,
): { readonly line: EventLine } | { readonly error: string } {
  const only = "Write one line that starts with when, or, xor, do or return";
  if (/[\r\n]/.test(text)) return { error: only };
  // In a function, every line is allowed; after a condition, or and xor are too.
  const { sheet, issues } = parseEventSheet(`function line()\n  when true\n  ${text.trim()}\n`);
  if (issues[0] !== undefined) return { error: issues[0].message };
  const [declaration] = sheet.items;
  const line = declaration?.kind === "functionDeclaration" ? declaration.body[1] : undefined;
  switch (line?.kind) {
    case "condition":
    case "or":
    case "xor":
    case "action":
    case "return":
      return { line };
    default:
      return { error: only };
  }
}
