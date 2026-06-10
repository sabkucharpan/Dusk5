# Dusk — a quiet arcade (V3, flat / no folders)

A serene two-player **Scramble** word game with a vs-Computer mode. Every file sits at the
top level — NO subfolders — so you can upload them all at once on GitHub.

## What's new in V3
- Soundtracks now actually play (audio unlocks on your first tap; pick one in Settings).
- Theme & soundtrack pickers fixed and live-applying.
- Swap reworked: **3 swaps per player per game** — tap Swap, tap the tiles to trade, confirm.
- The turn indicator is now a soft accent on the active player's card (no more hiding behind
  the menu button), and the menu button has its own place in the header.
- Calmer, more cohesive look: refined borders, depth, and typography; a nicer board.

## Play locally
Double-click `index.html`. No server or build step.

## Deploy on GitHub Pages
1. Create a new repository.
2. **Add file → Upload files**, then select ALL of these loose files and drag them in:
   `index.html`, `style.css`, `dict-data.js`, `engine.js`, `ai.js`, `audio.js`, `game.js`
   (and `.nojekyll` if your picker shows dotfiles — optional).
3. Commit to **main**.
4. **Settings → Pages → Source: Deploy from a branch → main → / (root) → Save.**
5. Wait ~1 minute and open the URL GitHub gives you.

If it loads unstyled, make sure `style.css` is in the repo root next to `index.html`
(all lowercase, same place as every other file).

## Saved games
Auto-saves in the browser and survives refreshes/revisits, including on your live URL.

## Files (all at root level)
```
index.html     hub + every screen
style.css      themes (Dusk / Midnight / Ember) + layout
dict-data.js   ~417,000-word dictionary (places, names & languages included)
engine.js      board rules, validation, scoring (unit-tested)
ai.js          computer opponent (easy / medium / hard)
audio.js       sound effects + four soundtracks (Embers/Chimes/Tide/Dusk)
game.js        navigation, modes, drag-and-drop, saves, settings
.nojekyll      optional; serve files as-is on GitHub Pages
```
