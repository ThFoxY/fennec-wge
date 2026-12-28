/** Icons from Lucide (docs/adr/0093): their license is in public/licenses/lucide.txt. */
import arrowDown from "./icons/arrow-down.svg?raw";
import arrowUp from "./icons/arrow-up.svg?raw";
import chevronRight from "./icons/chevron-right.svg?raw";
import circleAlert from "./icons/circle-alert.svg?raw";
import clapperboard from "./icons/clapperboard.svg?raw";
import copy from "./icons/copy.svg?raw";
import cornerDownRight from "./icons/corner-down-right.svg?raw";
import fileArchive from "./icons/file-archive.svg?raw";
import folderOpen from "./icons/folder-open.svg?raw";
import ghost from "./icons/ghost.svg?raw";
import grid3x3 from "./icons/grid-3x3.svg?raw";
import hash from "./icons/hash.svg?raw";
import house from "./icons/house.svg?raw";
import image from "./icons/image.svg?raw";
import imageUp from "./icons/image-up.svg?raw";
import layers from "./icons/layers.svg?raw";
import listChecks from "./icons/list-checks.svg?raw";
import maximize from "./icons/maximize.svg?raw";
import messageSquare from "./icons/message-square.svg?raw";
import mountain from "./icons/mountain.svg?raw";
import move from "./icons/move.svg?raw";
import pencil from "./icons/pencil.svg?raw";
import play from "./icons/play.svg?raw";
import plus from "./icons/plus.svg?raw";
import puzzle from "./icons/puzzle.svg?raw";
import redo2 from "./icons/redo-2.svg?raw";
import rotateCcw from "./icons/rotate-ccw.svg?raw";
import save from "./icons/save.svg?raw";
import slidersHorizontal from "./icons/sliders-horizontal.svg?raw";
import square from "./icons/square.svg?raw";
import squareFunction from "./icons/square-function.svg?raw";
import table2 from "./icons/table-2.svg?raw";
import trash2 from "./icons/trash-2.svg?raw";
import type from "./icons/type.svg?raw";
import undo2 from "./icons/undo-2.svg?raw";
import variable from "./icons/variable.svg?raw";
import x from "./icons/x.svg?raw";
import zoomIn from "./icons/zoom-in.svg?raw";
import zoomOut from "./icons/zoom-out.svg?raw";

const ICONS = {
  "arrow-down": arrowDown,
  "arrow-up": arrowUp,
  "chevron-right": chevronRight,
  "circle-alert": circleAlert,
  clapperboard,
  copy,
  "corner-down-right": cornerDownRight,
  "file-archive": fileArchive,
  "folder-open": folderOpen,
  ghost,
  "grid-3x3": grid3x3,
  hash,
  house,
  "image-up": imageUp,
  image,
  layers,
  "list-checks": listChecks,
  maximize,
  "message-square": messageSquare,
  mountain,
  move,
  pencil,
  play,
  plus,
  puzzle,
  "redo-2": redo2,
  "rotate-ccw": rotateCcw,
  save,
  "sliders-horizontal": slidersHorizontal,
  "square-function": squareFunction,
  square,
  "table-2": table2,
  "trash-2": trash2,
  type,
  "undo-2": undo2,
  variable,
  x,
  "zoom-in": zoomIn,
  "zoom-out": zoomOut,
} as const;

export type IconName = keyof typeof ICONS;

/** An icon, for the eyes only: what it is on or beside has a name. */
export function Icon(props: { readonly name: IconName }) {
  // The files of this folder, not text of a project.
  return <span class="icon" aria-hidden="true" innerHTML={ICONS[props.name]} />;
}

/** A button with an icon. Its label is a text beside the icon, or a name to hover or read out. */
export function IconButton(props: {
  readonly icon: IconName;
  readonly label: string;
  readonly showLabel?: boolean;
  readonly class?: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={`${props.showLabel ? "" : "icon-only"} ${props.class ?? ""}`}
      aria-label={props.showLabel ? undefined : props.label}
      title={props.showLabel ? undefined : props.label}
      disabled={props.disabled ?? false}
      onClick={() => props.onClick()}
    >
      <Icon name={props.icon} />
      {props.showLabel ? props.label : undefined}
    </button>
  );
}
