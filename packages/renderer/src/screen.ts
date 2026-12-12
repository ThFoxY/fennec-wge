/**
 * Fits the game's screen into the space a page gives it (docs/adr/0051): as large as
 * possible, proportions kept, centered, with bars around. In pixel mode the scale is a
 * whole number of device pixels per game pixel, so every pixel has the same size.
 */

/** What `fitScreen` needs. */
export interface ScreenSpace {
  /** Game resolution, in game pixels. */
  readonly gameWidth: number;
  readonly gameHeight: number;
  /** Space available, in CSS pixels. */
  readonly availableWidth: number;
  readonly availableHeight: number;
  /** Device pixels per CSS pixel: `window.devicePixelRatio`. */
  readonly devicePixelRatio: number;
  /** True for pixel-perfect filtering, which needs a whole scale. */
  readonly pixel: boolean;
}

/** Where the screen goes, in CSS pixels. */
export interface ScreenFit {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** CSS pixels per game pixel. */
  readonly scale: number;
  /** Device pixels per CSS pixel the fit was made for: the backend draws at this density. */
  readonly devicePixelRatio: number;
}

/**
 * Fits the screen into the space available. In pixel mode, when the space is smaller than
 * the game, the screen shrinks by any factor rather than overflow.
 */
export function fitScreen(space: ScreenSpace): ScreenFit {
  const ratio = space.devicePixelRatio > 0 ? space.devicePixelRatio : 1;
  const largest = Math.max(
    0,
    Math.min(space.availableWidth / space.gameWidth, space.availableHeight / space.gameHeight),
  );
  const whole = Math.floor(largest * ratio);
  const scale = space.pixel && whole >= 1 ? whole / ratio : largest;
  const width = space.gameWidth * scale;
  const height = space.gameHeight * scale;
  // Whole device pixels, so that pixel art is not shifted by half a pixel.
  const snap = (value: number): number => Math.floor(value * ratio) / ratio;
  return {
    left: snap((space.availableWidth - width) / 2),
    top: snap((space.availableHeight - height) / 2),
    width,
    height,
    scale,
    devicePixelRatio: ratio,
  };
}
