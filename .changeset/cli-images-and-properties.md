---
"@fennec-wge/cli": minor
---

`fennec check` and `fennec format` read image settings files under `assets/` (up to 16 folder levels), list images without reading them, and check the properties of the built-in objects (Backdrop, Active) at their line. `fennec format` writes default settings for images that have none. An object type in the built-in `fennec.` namespace that no built-in has, such as a typo, is an error.
