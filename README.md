# Nıshan — AR laser tag with AI person detection

Shoot your friends through your phone camera. The phone camera finds people with AI (TensorFlow.js COCO-SSD),
reads the shirt color of the person under your crosshair, and the server turns that into a hit on the player
wearing that color.

## Run it
1. Install Node.js (nodejs.org), open a terminal in this folder.
2. `npm install` then `npm start` → http://localhost:3000
3. **Phones need HTTPS for the camera.** Easiest ways:
   - Deploy free on Render/Railway (build: `npm install`, start: `npm start`) — you get an https link.
   - Or run `npx cloudflared tunnel --url http://localhost:3000` (or ngrok) and open the https link on every phone.

## How to play
- Everyone opens the link, enters a name and picks the color of the shirt they are actually wearing (each color once per room).
- One player creates a room; others join with the 4-letter code. Host presses Start (min. 2 players).
- Aim the crosshair at a person (red = locked on) and press the red button. 4 hits = knocked out, respawn after 5 s with a 3 s shield.
- Hit = 10 points, knock-out = +50. Round = 3 minutes.

## Tips / limits
- Detection works best in good light, 2–15 m away, with plain, clearly different shirt colors (avoid gray/mixed patterns).
- If the AI model can't load, the game falls back to picking your target by name.
- The server decides health and score. A modified phone could still lie about who it hit — fine for friends, not for tournaments.
- Karakalpak texts are in `public/app.js` (`T.kaa`) — please proofread them.
- Safety: only play with friends who agreed, in an open space; never aim at strangers; don't run while watching the screen.

## Settings
Damage, fire rate, round length: top of `server.js` (`CFG`). Test the server logic: `npm test`.

## Ideas for next versions
Team mode, ammo/reload, power-ups, a map via GPS, unique 4-word room codes, accounts and a global leaderboard.
