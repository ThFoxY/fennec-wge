import { describe, expect, it } from "vitest";
import { fitScreen } from "./screen.ts";

const GAME = { gameWidth: 320, gameHeight: 180, devicePixelRatio: 1 };

describe("fitScreen", () => {
  it("fills the space when the proportions match", () => {
    expect(
      fitScreen({ ...GAME, availableWidth: 1280, availableHeight: 720, pixel: false }),
    ).toEqual({ left: 0, top: 0, width: 1280, height: 720, scale: 4, devicePixelRatio: 1 });
  });

  it("keeps proportions, with bars on the sides or above and below", () => {
    expect(
      fitScreen({ ...GAME, availableWidth: 1000, availableHeight: 360, pixel: false }),
    ).toEqual({ left: 180, top: 0, width: 640, height: 360, scale: 2, devicePixelRatio: 1 });
    expect(
      fitScreen({ ...GAME, availableWidth: 640, availableHeight: 1000, pixel: false }),
    ).toEqual({ left: 0, top: 320, width: 640, height: 360, scale: 2, devicePixelRatio: 1 });
  });

  it("scales smooth games by any factor", () => {
    const fit = fitScreen({ ...GAME, availableWidth: 800, availableHeight: 800, pixel: false });
    expect(fit.scale).toBe(2.5);
    expect(fit.width).toBe(800);
  });

  it("scales pixel games by a whole number of device pixels", () => {
    expect(fitScreen({ ...GAME, availableWidth: 800, availableHeight: 800, pixel: true })).toEqual({
      left: 80,
      top: 220,
      width: 640,
      height: 360,
      scale: 2,
      devicePixelRatio: 1,
    });
    // At 1.5 device pixels per CSS pixel, 800 CSS pixels are 1200 device pixels: × 3.
    const fit = fitScreen({
      ...GAME,
      availableWidth: 800,
      availableHeight: 800,
      devicePixelRatio: 1.5,
      pixel: true,
    });
    expect(fit.scale * 1.5).toBe(3);
    expect(fit.devicePixelRatio).toBe(1.5);
    expect(fit.left * 1.5).toBe(Math.floor(fit.left * 1.5));
  });

  it("shrinks a pixel game by any factor when the space is smaller than the game", () => {
    const fit = fitScreen({ ...GAME, availableWidth: 160, availableHeight: 160, pixel: true });
    expect(fit.scale).toBe(0.5);
  });

  it("gives an empty screen for no space, and treats a bad pixel ratio as 1", () => {
    expect(fitScreen({ ...GAME, availableWidth: 0, availableHeight: 100, pixel: true }).width).toBe(
      0,
    );
    expect(
      fitScreen({ ...GAME, availableWidth: -5, availableHeight: 100, pixel: false }).scale,
    ).toBe(0);
    expect(
      fitScreen({
        ...GAME,
        availableWidth: 640,
        availableHeight: 360,
        devicePixelRatio: 0,
        pixel: true,
      }),
    ).toMatchObject({ scale: 2, devicePixelRatio: 1 });
  });
});
