---
"@fennec-wge/renderer": minor
---

Add the renderer: `Renderer` reads the game state after each tick and draws between the last two ticks, by layer then creation order, through the scene's camera, with sprites on whole pixels in pixel mode. `fitScreen` fits the game's resolution to the page with bars, at whole scales for pixel art. `ScreenFit` carries the device pixel ratio it was made for, and backends draw at that density. The PixiJS v8 backend (`@fennec-wge/renderer/pixi`) uses WebGPU, or WebGL2 when WebGPU is missing or fails to start or to take the images, can be forced to either, loads the project's images with their filtering, frees them all when one fails to load, and draws grid cells. It loads none of PixiJS's DOM, events or accessibility extensions.
