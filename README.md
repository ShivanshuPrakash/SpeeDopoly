# Speedopoly

A multiplayer Monopoly-style game where every player drives a car around a race-track board.
Pick a car, paint it, add a spoiler or underglow, then race your friends to own the circuits.

## Run it

```bash
npm install
npm start          # http://localhost:3000
```

Open the page, create a room, and send friends the invite link (or the 4-letter code).
Everyone on the same network can join with `http://<your-ip>:3000`.

## Hosting

This is a Node.js app with a WebSocket server, so it needs a host that runs Node.
**GitHub Pages cannot run it.** Push this repo to GitHub, then connect it to
Render, Railway, Fly.io or similar:

- Build command: `npm install`
- Start command: `npm start`
- The app reads the `PORT` environment variable automatically.
- Health check path: `/healthz`

## How to play

- 2 to 8 drivers. Everyone starts with $1,500.
- Roll two dice and your car drives that many tiles around the board.
- Buy circuits, garages and fuel stations. Rent is charged when others land on them.
- Own a whole colour set to build houses (up to a hotel) and raise the rent.
- Passing START pays $200. Three doubles, the Go to Jail tile, or certain cards send you to Jail.
- In Jail: roll doubles, pay $50, or use a Get Out of Jail Free card (3 turns max).
- Out of cash? Houses are sold and circuits mortgaged automatically. If that is still not enough, you are bankrupt.
- Last driver standing wins.

## Project layout

```
server.js        HTTP + WebSocket server, rooms, reconnects
game.js          Authoritative rules (turns, rent, cards, jail, bankruptcy)
public/
  shared.js      Board layout, car list, rules helpers (used by server and browser)
  cars.js        Top-down SVG police car used in the jail animation
  cars/          Real car photos (transparent PNG)
  client.js      Lobby, 3D board, dice, driving and jail animations, UI
  sound.js       Synthesized sound effects (no audio files)
  style.css, index.html
test/game.test.js  Random bot games that check the rules engine
```

Run the rules tests with `npm test`.

## Easy things to change

- Board tiles, prices and card text: `public/shared.js` and the card lists at the top of `game.js`.
- Starting cash, GO bonus, jail fine: `LIMITS` in `shared.js`.

Car names are used as a fun theme for a private game. If you ever make this public or commercial, swap the brand names for generic ones.

## New in v0.3

- Nine real car photos (transparent cutouts in `public/cars/`): Lamborghini Terzo Millennio, Ferrari SF90, BMW M3, Rolls-Royce Phantom, Porsche 911 GT3, Koenigsegg Agera, Bugatti Veyron, Ford Mustang GT500, Land Rover Defender.
- Cars flip to face the direction they drive, bob while moving and cast a shadow.
- Customization: car paint tint (or the original colour), underglow, and a separate team colour used on owned properties.
- Add or swap a car: put a transparent PNG in `public/cars/`, then add an entry (`id`, `name`, `facing`, `w`, `h`, `speed`) to `CARS` in `public/shared.js`.

## New in v0.2

- Join page rebuilt: shows connection status, large code box, invite links pre-fill the code.
- Host race settings in the lobby: turn timer (Off/15/30/45/60/90s), manual or automatic end of turn, starting cash.
- Rules slideshow shown to everyone before the race (also under the Rules / How to play buttons). The race starts when all players press Ready.
- Camera follows the active car and zooms to its tile, with a "Miami / Singapore / ..." location banner. Switch to Full board or 3D any time.
- Chance and Pit Stop cards flip over full-screen and show exactly what you got.
- Properties panel: plain-language Build / Sell / Mortgage / Redeem buttons with reasons when disabled.

## Not built yet

Trading between players, property auctions, chat/emotes.
