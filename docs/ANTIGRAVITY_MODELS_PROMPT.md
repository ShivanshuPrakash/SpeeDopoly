# Prompt: get real 3D car models for Speedopoly

Open the `speedopoly` project folder in Antigravity and paste the prompt below.

```
Goal: add real 3D car models (.glb) to my browser game. Read public/models/README.md first, it describes the
folder and the manifest format. Cars needed (id = file name): terzo (Lamborghini Terzo Millennio), sf90 (Ferrari SF90),
m3 (BMW M3), phantom (Rolls-Royce Phantom), gt3 (Porsche 911 GT3), agera (Koenigsegg Agera),
veyron (Bugatti Veyron), gt500 (Ford Mustang Shelby GT500), defender (Land Rover Defender).

1. Find ONE good free model per car (Sketchfab downloadable models, Poly Pizza, Free3D, CGTrader free, etc.).
   Prefer licences that allow use in a game (CC0 or CC-BY). If a site needs me to log in, stop and tell me which
   models to download by hand (give me the links) and wait. Never use paid or ripped game assets.
2. Save the originals in a temporary folder, NOT in the repo. Put the final files in public/models/<id>.glb.
3. Optimise each model so the file is under 5 MB: remove interior / hidden parts if easy, resize textures to 1024 px,
   and compress with Draco or Meshopt (for example with @gltf-transform/cli: npx gltf-transform optimize in.glb out.glb
   --texture-compress webp --texture-size 1024). Keep the result as a single .glb.
4. Check orientation: the front of the car should point along +X and wheels should touch the ground. If a model faces
   another way, do NOT edit the mesh; set "rotY" (radians) or "flip": true in the manifest instead.
5. Find the material name(s) of the car paint (body) in each model and list them as "bodyMaterials" in the manifest,
   so players can change the car colour. Leave windows, tyres and lights out of that list.
6. Write public/models/manifest.json (format in public/models/README.md) with one entry per car.
7. Create public/models/CREDITS.md listing for every model: car, author, source link and licence.
8. Test: run `npm install`, then `npm start`, open http://localhost:3000, create a room with two browser tabs,
   start the race, and check every car drives forward, is the right size and changes colour with the paint picker.
   Fix rotY / flip / scale problems in the manifest. Tell me which cars you could not find a good free model for.
```
