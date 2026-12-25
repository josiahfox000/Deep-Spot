# Deep Spot

A family diving party game. The laptop shows the game on the TV, and everyone plays on their phones. The rarer your answer, the deeper you dive.

## Playing (host)
1. Open the game website on the laptop and cast that tab to the TV (or use an HDMI cable, so sound comes through the TV).
2. Click **OPEN THE HATCH**.
3. Everyone scans the QR code (or types the 4-letter code) and picks a name, wetsuit and helmet.
4. Pick a category, then click **START DIVE**.

Host keys: **Space** skips ahead, **P** pauses, appeals are voted on by the players on their phones (majority wins; **Space** closes voting early), **M** turns music on or off, **K** kicks a player. Move the mouse to show the buttons; Skip, Kick and New Room are hold-to-confirm.

## One-time setup: Firebase (free, about 5 minutes)
Firebase is what keeps everyone's phones in sync.
1. Go to console.firebase.google.com and sign in with a Google account.
2. **Create a project** named `deep-spot`, and turn off Google Analytics.
3. **Build → Authentication → Get started → Anonymous → Enable**.
4. **Build → Realtime Database → Create database**, pick the US location, then **Start in locked mode**.
5. On the database's **Rules** tab, paste the contents of `database.rules.json` and click **Publish**.
6. Go to **Project settings** (gear icon) → **Your apps** → click the web icon `</>`, name it `deep-spot`, and skip hosting. Copy the `firebaseConfig` block it shows.
7. Paste that config into `src/firebase-config.js` in place of `null`, then rebuild (`npm run build`).

The config values are meant to be public. The database rules are what keep the game safe.

## Developer notes
- `npm run build` builds the site into `dist/`; `npm test` runs the unit and content tests; `npm run e2e` plays a full game with 6 simulated phones.
- Add `?net=local` to the URL to play without Firebase (every phone has to be a tab in the same browser).
- Content lives in `content/*.json` (format: `content/FORMAT.md`). After each game night, add answers that got red X'd or won an appeal.
