/**
 * Reads the text of an event sheet into its syntax tree (docs/adr/0052, docs/adr/0053).
 * Never throws for bad text: each line with a mistake is reported and skipped, and reading
 * goes on. The lines under a broken event line may get follow-up mistakes.
 */
import { ID_PATTERN } from "@fennec-wge/format";
import type { EventValue } from "@fennec-wge/runtime";
import type { EventSheetIssue } from "./issues.ts";
import type {
  ActionNode,
  ArgumentNode,
  BodyItem,
  CallNode,
  CommentNode,
  ConditionNode,
  EventNode,
  EventSheet,
  SourcePosition,
} from "./syntax-tree.ts";

/** The syntax tree, and the mistakes found while reading it. */
export interface ParseResult {
  readonly sheet: EventSheet;
  /** Syntax mistakes, by line. The tree leaves out the lines they are on. */
  readonly issues: readonly EventSheetIssue[];
}

/** An event while it is read: its body grows, and its phase moves on. */
interface OpenEvent {
  readonly node: EventNode;
  readonly body: BodyItem[];
  /** 0 while conditions may come, 1 after an action, 2 after a sub-event. */
  phase: 0 | 1 | 2;
}

/** A mistake on one line, thrown inside the line reader and reported by the loop. */
class LineError extends Error {
  readonly column: number;
  constructor(column: number, message: string) {
    super(message);
    this.column = column;
  }
}

const WORD = /[\p{L}_][\p{L}\p{N}_]*/uy;
/** Condition and action names are camelCase (docs/adr/0055), so they make valid code. */
const MEMBER = /^[a-z][A-Za-z0-9]*$/;
const ID_RUN = /[0-9A-Za-z_]+/y;
const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const VALUE_HINT = 'a number such as 90, a string such as "run", true or false';

/** Reads an event sheet. Lines may end with LF or CRLF. */
export function parseEventSheet(text: string): ParseResult {
  const issues: EventSheetIssue[] = [];
  const items: (EventNode | CommentNode)[] = [];
  const open: OpenEvent[] = [];
  let pending: CommentNode[] = [];
  let blank = false;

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
      pending.push({ kind: "comment", text, line, blankLineBefore });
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
      const reader = new LineReader(rest, line, indentation.length + 1);
      const keyword = reader.peekWord();
      if (keyword === "event" || keyword === "disabled") {
        const node = readEventHeader(reader, line, blankLineBefore);
        if (level > open.length) throw tooFar(level, open.length, "A sub-event");
        open.length = level;
        const parent = open.at(-1);
        const container: BodyItem[] = parent === undefined ? items : parent.body;
        if (parent !== undefined) parent.phase = 2;
        container.push(...pending, node);
        pending = [];
        open.push({ node, body: node.body as BodyItem[], phase: 0 });
        return;
      }
      if (keyword !== "when" && keyword !== "do") {
        throw new LineError(
          indentation.length + 1,
          "A line starts with event, when, do or #. Check the spelling of the first word",
        );
      }
      const what = keyword === "when" ? "A condition" : "An action";
      if (level === 0) {
        throw new LineError(
          1,
          `${what} belongs to an event: indent it by two spaces under its event line`,
        );
      }
      if (level > open.length) throw tooFar(level, open.length, what);
      const node =
        keyword === "when"
          ? readCondition(reader, line, blankLineBefore)
          : readAction(reader, line, blankLineBefore);
      open.length = level;
      const owner = open[level - 1] as OpenEvent;
      if (node.kind === "condition" && owner.phase > 0) {
        throw new LineError(
          indentation.length + 1,
          "Put the conditions of an event before its actions and sub-events",
        );
      }
      if (node.kind === "action") {
        if (owner.phase === 2) {
          throw new LineError(
            indentation.length + 1,
            "Put the actions of an event before its sub-events",
          );
        }
        owner.phase = 1;
      }
      owner.body.push(...pending, node);
      pending = [];
    } catch (error) {
      if (!(error instanceof LineError)) throw error;
      issues.push({ code: "event-syntax", line, column: error.column, message: error.message });
    }
  });
  items.push(...pending);
  return { sheet: { items }, issues };
}

function tooFar(level: number, allowed: number, what: string): LineError {
  return new LineError(
    allowed * 2 + 1,
    `${what} is indented too far: ${level * 2} spaces, where at most ${allowed * 2} fit here`,
  );
}

function readEventHeader(reader: LineReader, line: number, blankLineBefore: boolean): EventNode {
  let disabled = false;
  if (reader.peekWord() === "disabled") {
    reader.word();
    disabled = true;
    reader.spaces();
    if (reader.peekWord() !== "event") {
      throw reader.error("Write disabled event, then the event's ID and name");
    }
  }
  reader.word();
  let id: string | undefined;
  let idAt: SourcePosition | undefined;
  let name: string | undefined;
  if (!reader.atEnd() && reader.spaces() === 0) {
    throw reader.error("Put a space after event");
  }
  if (!reader.atEnd() && reader.peek() !== '"') {
    idAt = reader.position();
    const run = reader.match(ID_RUN);
    if (run === undefined || !ID_PATTERN.test(run)) {
      throw new LineError(
        idAt.column,
        'An event ID is 12 characters from 0-9 and a-z, such as k3x9w2a7p1qd. Put the name in quotes: "Walk right"',
      );
    }
    id = run;
    reader.spaces();
  }
  if (!reader.atEnd()) {
    if (reader.peek() !== '"') throw reader.error('Put the event\'s name in quotes: "Walk right"');
    name = reader.string();
    reader.spaces();
  }
  if (!reader.atEnd()) throw reader.error("Nothing comes after the event's name on its line");
  return { kind: "event", id, idAt, name, disabled, body: [], line, blankLineBefore };
}

function readCondition(reader: LineReader, line: number, blankLineBefore: boolean): ConditionNode {
  reader.word();
  if (reader.spaces() === 0) throw reader.error("Put a space after when");
  let negated = false;
  if (reader.peekWord() === "not" && /^[ \t]$/.test(reader.peekAfterWord())) {
    reader.word();
    reader.spaces();
    negated = true;
  }
  return { kind: "condition", negated, call: readCall(reader), line, blankLineBefore };
}

function readAction(reader: LineReader, line: number, blankLineBefore: boolean): ActionNode {
  reader.word();
  if (reader.spaces() === 0) throw reader.error("Put a space after do");
  return { kind: "action", call: readCall(reader), line, blankLineBefore };
}

function readCall(reader: LineReader): CallNode {
  const ownerAt = reader.position();
  let owner: string;
  if (reader.peek() === '"') {
    owner = reader.string();
  } else {
    const word = reader.match(WORD);
    if (word === undefined) {
      throw reader.error(
        'Expected an object or a built-in, such as Fennec or Keyboard, or a name in quotes: "Big coin"',
      );
    }
    owner = word;
  }
  if (reader.peek() !== ".") {
    throw reader.error(
      `Expected a dot after ${owner}, then a condition or an action: ${owner}.name()`,
    );
  }
  reader.next();
  const memberAt = reader.position();
  const member = reader.match(WORD);
  if (member === undefined)
    throw reader.error("Expected the name of a condition or an action after the dot");
  if (!MEMBER.test(member)) {
    throw new LineError(
      memberAt.column,
      "A condition or an action has a camelCase name: letters and digits, starting with a lower-case letter",
    );
  }
  reader.spaces();
  const openAt = reader.position();
  if (reader.peek() !== "(")
    throw reader.error(`Expected ( after ${member}: write ${member}() when it takes no value`);
  reader.next();
  const args: ArgumentNode[] = [];
  reader.spaces();
  if (reader.peek() === ")") {
    reader.next();
  } else {
    for (;;) {
      args.push(readArgument(reader));
      reader.spaces();
      const separator = reader.peek();
      if (separator === ")") {
        reader.next();
        break;
      }
      if (separator !== ",")
        throw reader.error("Expected a comma between values, or ) after the last one");
      reader.next();
      reader.spaces();
    }
  }
  reader.spaces();
  if (!reader.atEnd()) {
    throw reader.error(
      "Nothing comes after the closing ). A comment goes on its own line, starting with #",
    );
  }
  return { owner, ownerAt, member, memberAt, arguments: args, openAt };
}

function readArgument(reader: LineReader): ArgumentNode {
  const at = reader.position();
  let value: EventValue;
  if (reader.peek() === '"') {
    value = reader.string();
  } else if (reader.peekWord() === "true" || reader.peekWord() === "false") {
    value = reader.word() === "true";
  } else {
    const text = reader.match(NUMBER);
    if (text === undefined) throw reader.error(`Expected a value: ${VALUE_HINT}`);
    value = Number(text);
    if (!Number.isFinite(value)) throw new LineError(at.column, "This number is too large");
  }
  return { value, at };
}

/** Reads the tokens of one line, after its indentation. */
class LineReader {
  private readonly text: string;
  private readonly line: number;
  private readonly firstColumn: number;
  private index = 0;

  constructor(text: string, line: number, firstColumn: number) {
    this.text = text;
    this.line = line;
    this.firstColumn = firstColumn;
  }

  atEnd(): boolean {
    return this.index >= this.text.length;
  }

  peek(): string {
    return this.text.charAt(this.index);
  }

  next(): void {
    this.index++;
  }

  position(): SourcePosition {
    return { line: this.line, column: this.firstColumn + this.index };
  }

  error(message: string): LineError {
    return new LineError(this.firstColumn + this.index, message);
  }

  /** Skips spaces and tabs; returns how many. */
  spaces(): number {
    const start = this.index;
    while (this.peek() === " " || this.peek() === "\t") this.index++;
    return this.index - start;
  }

  /** Reads text matching a sticky pattern, or nothing. */
  match(pattern: RegExp): string | undefined {
    pattern.lastIndex = this.index;
    const found = pattern.exec(this.text)?.[0];
    if (found !== undefined) this.index += found.length;
    return found;
  }

  peekWord(): string | undefined {
    WORD.lastIndex = this.index;
    return WORD.exec(this.text)?.[0];
  }

  /** The character after the word here. */
  peekAfterWord(): string {
    return this.text.charAt(this.index + (this.peekWord()?.length ?? 0));
  }

  word(): string {
    return this.match(WORD) ?? "";
  }

  /** Reads a string in double quotes, with JSON escapes such as \" and \n. */
  string(): string {
    const start = this.index;
    this.index++;
    while (!this.atEnd() && this.peek() !== '"') {
      this.index += this.peek() === "\\" ? 2 : 1;
    }
    if (this.atEnd()) {
      throw new LineError(this.firstColumn + start, "This string has no closing quote");
    }
    this.index++;
    try {
      return JSON.parse(this.text.slice(start, this.index)) as string;
    } catch {
      throw new LineError(
        this.firstColumn + start,
        'This string is not valid: write \\" for a quote, \\\\ for a backslash and \\n for a new line',
      );
    }
  }
}
