/**
 * The Backdrop object (`fennec.backdrop`): a still picture, such as scenery or a tile.
 */
import { type ObjectType, Sprite } from "@fennec-wge/runtime";
import {
  INSTANCE_ACTIONS,
  POSITION_ACTIONS,
  POSITION_CONDITIONS,
  POSITION_VALUES,
} from "./position-events.ts";
import { IssueList, type Picture, readPicture } from "./properties.ts";

/**
 * Properties of a Backdrop: its picture, a plain image or a cell of a grid.
 * `{ "image": "assets/sky.png" }` or `{ "image": "assets/tiles.png", "cell": 4 }`.
 */
export type BackdropProperties = Picture;

/** The Backdrop object type. */
export const BackdropObject: ObjectType<BackdropProperties> = {
  type: "fennec.backdrop",
  resize: "repeat",
  parse(properties, { images }) {
    const issues = new IssueList();
    const picture = readPicture(properties, [], images, issues);
    return picture === undefined
      ? { ok: false, issues: issues.issues }
      : { ok: true, properties: picture };
  },
  create(world, entity, properties) {
    world.add(entity, Sprite, { image: properties.image, cell: properties.cell, flipX: false });
  },
  conditions: POSITION_CONDITIONS,
  actions: { ...POSITION_ACTIONS, ...INSTANCE_ACTIONS },
  values: POSITION_VALUES,
};
