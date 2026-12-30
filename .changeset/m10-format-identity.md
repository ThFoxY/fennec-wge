---
"@fennec-wge/format": minor
---

`fennec.json` says who the project is: `id`, `slug`, `author`, `description`, `version`, `copyright`, `gameType` and `multiplayer`. `scene.json` gains `style` (`"2d"`) and `order`, and loses `folder`; `startSceneId` goes away, since the game starts with the first scene. A project without a scene is valid, with the new warning `no-scene`. `slugError` checks a slug.
