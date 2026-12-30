/**
 * Mistakes found in an event sheet. Their codes are problem codes of the project format, so
 * `fennec check` reports them like any other problem (docs/reference/cli.md).
 */
import type { ProblemCode } from "@fennec-wge/format";

/** The problem codes an event sheet can have. */
export type EventSheetIssueCode = Extract<
  ProblemCode,
  "event-syntax" | "event-reference" | "invalid-value" | "duplicate-id" | "unknown-icon"
>;

/** One mistake in an event sheet, at its line and column. */
export interface EventSheetIssue {
  readonly code: EventSheetIssueCode;
  readonly line: number;
  readonly column: number;
  /** What is wrong and how to fix it, as one sentence with no final period. */
  readonly message: string;
  /** The file it is in, when not the sheet checked: `functions.events` for shared functions. */
  readonly path?: string;
}
