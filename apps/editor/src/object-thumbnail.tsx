/** What stands for an object in lists: its picture, or the icon of its type. */
import type { ObjectDefinition, Project } from "@fennec-wge/format";
import { cellRegion } from "@fennec-wge/renderer";
import { createMemo, onCleanup, Show } from "solid-js";
import { Icon, type IconName } from "./icon.tsx";
import { checkImagePixels, type Look } from "./scene-view.ts";

interface TypeLook {
  readonly label: string;
  readonly icon: IconName;
}

const TYPES: Readonly<Record<string, TypeLook>> = {
  "fennec.active": { label: "Active object", icon: "ghost" },
  "fennec.backdrop": { label: "Backdrop", icon: "mountain" },
  "fennec.text": { label: "Text", icon: "type" },
  "fennec.counter": { label: "Counter", icon: "hash" },
};

/** The name and icon of a type; a type the editor does not know has its own name. */
export const typeLook = (type: string): TypeLook =>
  Object.hasOwn(TYPES, type) ? (TYPES[type] as TypeLook) : { label: type, icon: "puzzle" };

/** The icon of the type of an object, in its color. */
export function TypeIcon(props: { readonly type: string }) {
  return (
    <span class={`type-icon ${typeLook(props.type).icon}`}>
      <Icon name={typeLook(props.type).icon} />
    </span>
  );
}

/** Gives the address of an image, for the page; undefined for one that cannot be shown. */
export type ImageUrl = (path: string) => string | undefined;

/** Gives the images of a project addresses, until the images change. */
export function createImageUrls(props: {
  readonly project: Project;
  readonly images: ReadonlyMap<string, Blob>;
}): ImageUrl {
  const isDrawable = createMemo(() => {
    try {
      checkImagePixels(props.project.images);
      return true;
    } catch {
      // The scene says why.
      return false;
    }
  });
  const contents = createMemo(() => props.images);
  const urls = createMemo(() => {
    const blobs = contents();
    const made = new Map<string, string>();
    onCleanup(() => {
      for (const url of made.values()) URL.revokeObjectURL(url);
    });
    return { blobs, made };
  });
  return (path) => {
    if (!isDrawable()) return undefined;
    const { blobs, made } = urls();
    const blob = blobs.get(path);
    if (blob !== undefined && !made.has(path)) made.set(path, URL.createObjectURL(blob));
    return made.get(path);
  };
}

/** The first picture of an object, or the icon of its type. */
export function Thumbnail(props: {
  readonly project: Project;
  readonly object: ObjectDefinition;
  readonly look: Look | undefined;
  readonly url: ImageUrl;
}) {
  const picture = () => {
    const { look } = props;
    if (look?.kind !== "sprite") return undefined;
    const image = props.project.images.find(({ path }) => path === look.image);
    const href = props.url(look.image);
    if (href === undefined || image?.width === undefined || image.height === undefined) {
      return undefined;
    }
    const { width, height, settings } = image;
    const { grid } = settings;
    const area = grid === null ? { x: 0, y: 0, width, height } : cellRegion(grid, look.cell ?? 0);
    return { href, width, height, area };
  };
  return (
    <span class="thumbnail">
      <Show when={picture()} fallback={<TypeIcon type={props.object.type} />}>
        {(shown) => (
          <svg
            aria-hidden="true"
            viewBox={`${shown().area.x} ${shown().area.y} ${shown().area.width} ${shown().area.height}`}
          >
            <image href={shown().href} width={shown().width} height={shown().height} />
          </svg>
        )}
      </Show>
    </span>
  );
}
