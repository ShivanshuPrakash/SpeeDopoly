# Real 3D car models

The 3D board uses stylised stand-in cars until you add real models here.
Drop one `.glb` per car and describe them in `manifest.json`. Cars without an entry keep the stand-in.

Car ids: `terzo`, `sf90`, `m3`, `phantom`, `gt3`, `agera`, `veyron`, `gt500`, `defender`

```json
{
  "sf90":     { "file": "sf90.glb", "bodyMaterials": ["Body", "Paint"] },
  "defender": { "file": "defender.glb", "rotY": 1.5708 },
  "gt500":    { "file": "gt500.glb", "flip": true }
}
```

- `file`: the .glb in this folder (default `<id>.glb`).
- `bodyMaterials`: names of the materials that should change colour when a player picks a paint colour.
  If omitted, materials whose name contains body / paint / carpaint / exterior / shell are tinted.
- `rotY`: extra rotation in radians about the vertical axis, if the model is turned the wrong way.
- `flip`: `true` turns the model 180 degrees (use when the car drives backwards).

The loader automatically scales each car to about one tile long, centres it and puts the wheels on the ground.
For best results the front of the car should point along +X (or use `rotY` / `flip`), and keep each file under ~5 MB
(compress textures to 1024 px, use Draco or Meshopt).
Make sure you are allowed to use each model (check its licence).
