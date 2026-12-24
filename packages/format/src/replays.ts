/**
 * Replay files: a recorded play session, replayed to the same state hashes
 * (docs/adr/0064). The format only stores and checks them; the runtime replays them.
 */
import * as v from "valibot";
import { IdSchema, jsonObject } from "./schemas.ts";

/** A keyboard event of a replay, as the runtime takes it (docs/adr/0045). */
export interface ReplayEvent {
  readonly device: "keyboard";
  readonly type: "down" | "up";
  readonly code: string;
  readonly key: string;
}

/** The input events of one tick, counted from 0. */
export interface ReplayInput {
  readonly tick: number;
  readonly events: readonly ReplayEvent[];
}

/** The content of a replay file. */
export interface ReplayDefinition {
  /** The random generator's seed. */
  readonly seed: number;
  /** The scene the game starts in. */
  readonly sceneId: string;
  /** How many ticks it runs. */
  readonly ticks: number;
  /** The ticks that have input events, in order. */
  readonly inputs: readonly ReplayInput[];
  /** The state hash after every `REPLAY_CHECKPOINT_TICKS`th tick, before the last tick. */
  readonly checkpoints: readonly string[];
  /** The state hash after the last tick, or null before `fennec test --update` computes it. */
  readonly hash: string | null;
}

/** The longest replay: an hour at 60 ticks per second. */
export const MAX_REPLAY_TICKS = 216_000;

/** A replay keeps the state hash after every this many ticks. */
export const REPLAY_CHECKPOINT_TICKS = 60;

/** Most events in one tick of a replay. */
export const MAX_REPLAY_EVENTS = 256;

/** How many checkpoints a replay of this many ticks has: those before its last tick. */
export function checkpointCount(ticks: number): number {
  return Math.max(0, Math.floor((ticks - 1) / REPLAY_CHECKPOINT_TICKS));
}

/** A replay's name, from its file name: lower-case letters, digits and single hyphens. */
export const REPLAY_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const HashSchema = v.pipe(
  v.string(),
  v.regex(/^[0-9a-f]{64}$/, "Expected a state hash: 64 characters from 0-9 and a-f"),
);

const KeyTextSchema = v.pipe(
  v.string(),
  v.minLength(1, "Expected a non-empty string"),
  v.maxLength(64, "Expected at most 64 characters"),
);

const wholeNumber = (min: number, max: number, what: string) =>
  v.pipe(
    v.number(),
    v.integer("Expected a whole number"),
    v.minValue(min, `Expected ${what} from ${min} to ${max}`),
    v.maxValue(max, `Expected ${what} from ${min} to ${max}`),
  );

/** Schema of a replay file. */
export const ReplayDefinitionSchema: v.GenericSchema<unknown, ReplayDefinition> = v.pipe(
  jsonObject({
    seed: wholeNumber(0, 2 ** 32 - 1, "a seed"),
    sceneId: IdSchema,
    ticks: wholeNumber(1, MAX_REPLAY_TICKS, "a number of ticks"),
    inputs: v.array(
      jsonObject({
        tick: wholeNumber(0, MAX_REPLAY_TICKS - 1, "a tick"),
        events: v.pipe(
          v.array(
            jsonObject({
              device: v.literal("keyboard", 'Expected "keyboard"'),
              type: v.picklist(["down", "up"], 'Expected "down" or "up"'),
              code: KeyTextSchema,
              key: KeyTextSchema,
            }),
          ),
          v.minLength(1, "Expected at least one event: leave out ticks without input"),
          v.maxLength(MAX_REPLAY_EVENTS, `Expected at most ${MAX_REPLAY_EVENTS} events`),
        ),
      }),
    ),
    checkpoints: v.array(HashSchema),
    hash: v.nullable(HashSchema),
  }),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const replay = dataset.value;
    const at = (key: string, value: unknown) =>
      ({ type: "object", origin: "value", input: replay, key, value }) as const;
    let previous = -1;
    replay.inputs.forEach((input, index) => {
      if (input.tick > previous && input.tick < replay.ticks) {
        previous = input.tick;
        return;
      }
      addIssue({
        message:
          input.tick >= replay.ticks
            ? `Expected a tick before ${replay.ticks}: the replay runs ticks 0 to ${replay.ticks - 1}`
            : "Expected a tick after the one before: one entry per tick, in order",
        path: [
          at("inputs", replay.inputs),
          { type: "array", origin: "value", input: replay.inputs, key: index, value: input },
          { type: "object", origin: "value", input, key: "tick", value: input.tick },
        ],
      });
    });
    const expected = replay.hash === null ? 0 : checkpointCount(replay.ticks);
    if (replay.checkpoints.length !== expected) {
      addIssue({
        message:
          replay.hash === null
            ? "Expected no checkpoints while the hash is null"
            : `Expected ${expected} checkpoints for ${replay.ticks} ticks: one every ${REPLAY_CHECKPOINT_TICKS} ticks before the last`,
        path: [at("checkpoints", replay.checkpoints)],
      });
    }
  }),
);
