# Lantern Days

A cozy December life sim set in Victoria, British Columbia. She walks a stylized 3D Chinatown: Fisgard’s lanterns and the Gate of Harmonious Interest, narrow Fan Tan and Dragon Alleys, and her home — a five-storey loft on the Chatham side, pale metal above striped brick, with a blank gate and no street number. Claremont, PACE, the ballet academy, the malls, and Value Village are down the road, or a bus ride away. All 24 December chapters are playable.

## Location reference pass (December 5, 2026)

The three priority places are home, Claremont Secondary, and Victoria Academy of Ballet. Home retains the supplied stylized five-storey loft and blank gate. Claremont now has a pale stepped frontage, glass entrance, covered approach, and flagpoles inspired by the [Saanich School District arrival guide](https://sisp.saanichschools.ca/sites/sisp.saanichschools.ca/files/assets/files/Student%20Documents/Student%20Arrival%20Guide%20-%2026-27_0.pdf). Its public address is [4980 Wesley Road](https://claremont.saanichschools.ca/). The ballet zone now has taller studio glazing, entrance canopy, mirrors, and barre, based on the academy's [current location and facilities](https://vaballet.ca/facilities/) at 2713 Quadra Street. All added surfaces are code geometry and procedural textures; no external photographs or generated images are included. These are recognizable cues, not surveyed models or accurate travel distances. The game map compresses separate Victoria and Saanich locations into one walkable world.

The extracted TypeScript source is now the main project. A separate earlier visual study exists in `../lantern-days-upgrade`; it does not share saves or game logic with this source. Future visual work belongs here.

## Walkability pass (December 5, 2026)

The home ground-floor facade has a visible, unobstructed doorway matching its collision gap, with ironwork beside the entrance. The camera holds a chosen view briefly, recenters gradually, and looks down toward the street when pulled back outdoors. Exiting home faces the open street route. Brick, paving, and road textures have deterministic wear and grain drawn in code, with no image files. These changes preserve the authored day scripts and save format.

## Phone memory pass (December 23, 2026)

iPhone Safari was crashing on open because the tab ran out of memory. A 2048×2048 RGBA map plus mipmaps is about 22 MB of GPU memory, and the hero, the dog, and twelve story NPCs each carry three of those maps. Day 1 can keep the hero, the dog, June Lau, Walter Leung, and Jamal Wright resident at once. The downtown city model adds 38 maps, including four at 2048×2048, about 267 MB of GPU memory with mipmaps. iPhone Safari does not expose `navigator.deviceMemory`, so a six-core phone previously started on Medium graphics, with shadow maps and bloom render targets.

Phones now start on Low graphics. Character maps are downscaled at runtime to 1024×1024, and city, landmark, bus, and interior maps to 512×512. Desktop keeps the original maps. Story NPCs unload after the player walks 90 metres away, and the cached model is freed when no nearby character still needs that file. Delilah and Jay use that same character loader, so phones still downscale their maps and unload them after 90 metres. Map data credit remains © OpenStreetMap contributors.

## Downtown street life (December 21, 2026)

Victoria's outdoor streets now carry ambient traffic and sidewalk life. Sedans, hatchbacks, wagons, pickups, cargo vans, and unmarked municipal buses follow downtown lanes on Douglas Street, Government Street, Fisgard Street, Store Street, Pandora Avenue, Herald Street, Johnson Street, Wharf Street, and Fort Street. Wheels turn, headlights stay warm, and tail lights brighten when a vehicle yields. Cyclists use the bike corridors, skateboarders carve plazas and the Inner Harbour promenade, and e-scooter riders take the downtown lanes. Walkers and joggers wear December coats, beanies, scarves, backpacks, and rain umbrellas, with animated strides rather than static poses. Counts scale with the Low, Medium, and High graphics tiers. Outdoor traffic and sidewalk life pause and hide in the apartment, Voice Studio, Claremont, PACE, ballet, thrift, food court, and story bus interiors. Map data credit remains © OpenStreetMap contributors.

## Store Street thrift shop facade (December 21, 2026)

The blank grey extrusion at 1810 Store Street is replaced with a hand-built thrift shop storefront on the OSM footprint. The east Store Street face and the north Herald Street face have banded stucco, brick pilasters, a parapet cornice, warm display windows with rack and mannequin silhouettes, a striped entrance canopy, a donations bay, and sconces that read at day and lantern hour. Signs use generic copy only: STORE ST. THRIFT, THRIFT SHOP, DONATIONS, and OPEN DAILY. The Day 9 interior quest spots stay in the off-map shop room. A decorative outdoor marker sits on the Store Street sidewalk in front of the new doors. Map data credit remains © OpenStreetMap contributors.

## Street facade pass (December 6, 2026)

The Chinatown blocks now have framed window bays, glass highlights, sills, roof trim, and small awnings on both street faces. The geometry is merged into existing material buckets to limit draw calls. The follow camera stays in the player's current zone, so it no longer passes through the home doorway into the building when the player faces the street outside. These are stylized code-built details rather than photo models; actual device frame rates still need checking on the target MacBook and iPhone.

## Shadow refresh pass (December 6, 2026)

The sun's shadow map now refreshes when its view moves about three world units or when graphics quality changes. Scenery and props cast fixed shadows; animated characters use their existing contact shadows. This avoids redrawing the static shadow pass every frame while walking or standing still. A local Chromium debug walk held a 16.7 ms median frame interval over 2.5 seconds, but that is not a frame rate result for the target MacBook Neo or iPhone 14.

Repeated street-tree trunks and crowns now use three instanced meshes. In the same local Chromium view, the debug draw-call count dropped from 138 to 120. Medium and High graphics also lower pixel density once after sustained slow active frames; a pause or background tab is ignored. The actual performance benefit still needs a run on the target MacBook Neo and iPhone 14.

## Character motion pass (December 6, 2026)

The player's shoes and socks now move with hip-pivoted legs, and the arm swing and body bob ease in and out with the stride. The tee has a rounder torso and small sleeves. Casual and rain outfits show blue jeans, rehearsal shows dark leggings, and the stage and dress outfits leave the legs skin coloured. The animation uses a frame-rate-independent blend and adds no extra shoe or leg meshes.

## Outdoor framing pass (December 6, 2026)

Outdoor play starts with the follow camera 9.5 world units back on a wide play area and 7.5 on a narrow one, with a lower camera height and shorter forward look. Resize updates this default until the player manually scrolls to zoom; a chosen zoom then stays in place for that session. The apartment still keeps its close camera limit. The hanging lantern directly over the home doorway route was removed so the closer camera has a clear sightline; neighbouring spans retain their lanterns.

## Day 4 (December 5, 2026)

“Barre before dinner” is playable. The bus now serves the academy, Ms. Pell runs a short barre scene with two approaches, the studio mirror adds a journal reflection, and the return ride and sleep close the day. The story tests play the full route and check the early-sleep gate.

## Day 5 (December 5, 2026)

“Mayfair, Saturday” is playable. The bus serves Mayfair; the coat window and pretzel stand tell a small Saturday story, with a choice to spend or save money. The return bus and sleep close the day. The story tests cover the complete route and early-exit gates.

## Days 6–8 (December 5, 2026)

The second PACE rehearsal adds Ren's held beat and a quiet work-light scene. Uptown adds a food-court choice and rainy-window journal entry. The second Dragon Alley voice lesson connects that beat to the piano phrase and alley lamp. Each chapter has a guided route, a return home, and a sleep gate. The route board's optional visits to school, PACE, the academy, and both malls now have working exits on other days.

## Days 9–11 (December 5, 2026)

Value Village has a long-rack scene and an optional secondhand cardigan, with enough money checks to complete the day without buying it. Claremont's winter assembly has a two-way participation choice and a folded program. Fan Tan has a short evening walk through the alley, a kitchen window, and the Gate. Each day has a full return route and an early-sleep gate. Optional bus travel no longer awards another day's destination objective or library clue.

## Days 12–14 (December 5, 2026)

The second ballet class lets her tell Ms. Pell about a tired ankle and adapt the variation. The next academy visit adds four pencilled notes to the mirror, copies them into the journal and clue list, and tries them at the studio piano. On Day 14 the first Mayfair bus leaves without her; interacting with the stop again boards the next one. The mall canopy and return ride finish that rainy chapter. Story tests cover the full routes and their order gates.

## Days 15–18 (December 5, 2026)

The Claremont donation cart reveals a bridge page, and Mr. Alvarez explains its provenance. Uptown adds a jacket-window choice and a bench reflection without a purchase. At PACE, Sam gives the full ghost-light explanation. The home stairwell chapter writes and keeps a crossed-out last line. Clues are added to the ongoing song mystery; later chapters also work when opened before earlier days.

## Days 19–21 (December 5, 2026)

The Dragon Alley voice lesson tries the parts of the Lantern Song she knows without inventing missing bars. Day 20 now has three physical poster spaces on the bedroom wall; older two-poster saves gain an empty third slot, and the day also works from a fresh save. At PACE, a costume tag carries an almost-erased H, and Ren explains what is known about the rail without turning the mark into proof of a ghost.

The apartment camera stays inside the room when facing the poster wall. Existing saves retain the player's previous facing; a first visit to Day 20 starts toward the wall.

## Days 22–24 (December 5, 2026)

Ren brings the final sixteen bars to PACE, with their authorship left open. Dress rehearsal brings Sam, Ren, and the work light back together. On Christmas Eve, the player sings the complete Lantern Song and receives the gift clue from `finalReveal` in `src/content/config.ts`. Set that clue to the real hiding place before sharing the game.

She plays as herself: a stylized toon girl with a blonde ponytail, in a dusty-pink tee and jeans. Three more outfits unlock as she finishes days 1–3 (floral tea dress, propeller stage kit, rehearsal pink). The dog follows her through the city. Energy, mood, and money change when she has tea, a mocha, or an energy drink. Three coffees or energy drinks in one day and she gets jittery.

## New Year's Eve birthday

The calendar's birthday lantern opens on December 31 and stays available for catch-up after New Year's Day. She can choose a quiet wish, call everyone in, or take one more walk. The chosen memory goes into her journal once for that birthday year. Her fifteenth birthday is December 31, 2026; later years show the corresponding age. This chapter does not depend on the real gift clue. `?day=31` previews it, while `?day=30` leaves it locked.

There is a light mystery — a shy ghost, an unfinished song — and no jump scares.

## Victoria Hunt (December 6, 2026)

The calendar links to a four-stop route through public Victoria landmarks: the [Gate of Harmonious Interest](https://www.tourismvictoria.com/statues-landmarks/gate-of-harmonious-interest), [Fan Tan Alley](https://www.tourismvictoria.com/plan-your-trip/neighbourhoods/chinatown), the [Parliament Buildings](https://www.leg.bc.ca/learn-about-us/visiting-the-legislature/), and the [Inner Harbour Lower Causeway](https://gvha.ca/marinas-facilities/causeway-inner-harbour/). The harbour stop uses an approximate public-path waypoint and a 65-metre check radius, with self check-in available. The Greater Victoria Harbour Authority describes the Lower Causeway as a public pedestrian route built away from Government Street traffic. The hunt opens after December 24, or as soon as she completes the final chapter. Each stop has a place question, an official place link, a collectible lantern mark, and a short journal scene. An older three-stop save resumes at the new harbour stop. These are public exterior stops; the route does not use the family's home, school grounds, or ballet studio as physical check-in targets.

On a secure web page, **Check location** asks for one GPS position and compares it on the device with the stop. Only the stop ID, timestamp, and check-in method are saved; raw coordinates are never stored or sent by the game. **I'm here · self check-in** keeps the standalone HTML usable without location access and is clearly recorded as self-reported. Maps open in a separate tab.

### Family rooms on the same Wi-Fi

The source project includes a temporary family room server. On the MacBook, after `npm install`:

```bash
npm run build
npm run party
```

Keep that terminal open. Open `http://<MacBook-LAN-IP>:8735/` on the MacBook and on each iPhone connected to the same Wi-Fi (find the MacBook's current IP with `ipconfig getifaddr en0`). One player creates a room and copies the invite link shown in the hunt panel. Guests open that link, enter their own name, then join with the prefilled room code. The link contains only the room code, never a private player key. If the host opens the game at `localhost`, the panel offers the eight-character code instead; open the MacBook's LAN address to get a link that works on other devices. The hunt panel updates everyone's stop counts about every five seconds and shows a shared next stop once every current room member has checked in. Joining later starts that shared progress from the new member's first stop; individual check-ins remain intact. Each player keeps their own December save and check-ins.

The server keeps room membership, nicknames, and stop IDs in memory for up to twelve hours of inactivity; restarting the server clears the room. It does not receive exact location. A plain `http://` LAN page generally cannot use browser GPS on iPhone, so use the marked self check-in there. GPS check-ins need an HTTPS host. The standalone HTML remains a solo game. Family rooms have been checked locally in two browser sessions; an actual iPhone and MacBook LAN run remains to be checked.

## Play

```bash
npm install
npm run dev
```

Open the URL Vite prints (the dev server uses port **8734**). On a phone, use the single-file build below.

- **Move:** WASD or arrows. On a phone, the virtual joystick varies walking speed with how far it is pushed. The HUD's Gentle / Standard / Fast button changes walking speed, acceleration, camera drag, and follow speed; Gentle is the default and the choice is saved in this browser. Sideways and backward input keep a straight camera-relative course while held; the camera follows again after the input settles. Drag to swing the camera. Scroll to step back and see more of a building.
- **Look:** after dragging, the camera holds its angle briefly and returns gradually. Nearby walls shorten the camera distance rather than letting it pass through them.
- **Look / talk:** Space, Enter, E, or the Look button. Walk up to a glowing mark.
- **Graphics:** the Gfx button cycles Low, Medium, and High. Phones and computers start on Medium unless a lower-spec phone needs Low; a saved choice is respected. Low renders at native CSS resolution without shadows or live lantern lights; Medium caps pixel density at 1.25× with a smaller shadow map and two live lantern lights; High caps at 1.75× with four live lantern lights. On Medium or High, sustained frame rates below about 47 fps lower pixel density by 20% for that play session. A one-off pause or an inactive tab does not trigger it; changing the Gfx setting resets it. The camera eases through turns and changes height gradually near buildings.
- **Journal:** J, or the Journal button. Quests, clues, notes.
- **Choices:** tap one, or press 1–9.
- **Sound:** M. Original chiptune, nothing you already know. It stays off until the first tap.

Progress saves in the browser automatically.
The place label, game clock, and nearby Look prompt update while walking without redrawing the full quest and journal UI.

## The calendar

In December, door N opens on December N. Earlier doors stay open so she can catch up. From December 25 through the next November, every door is open.

Hidden test switches (not shown in the game):

| URL | What it does |
| --- | --- |
| `?day=3` | Pretend today is December 3. Doors 1–3 only. |
| `?day=31` | Preview the New Year's Eve birthday lantern; all 24 doors are open. |
| `?unlock=all` | Open all 24 doors and the Victoria Hunt for testing. |
| `?reveal=1` | Show the December 24 gift line on the calendar, for you, not for her. |
| `?debug=1` | Show the map coordinates. |
| `?minigame=ferry` | Open MV Salish Crossing on this screen. |
| `?minigame=ferry&mode=solo` | Start Solo Practice with simulated crewmates. |
| `?minigame=ferry&room=EVND` | Join a ferry room from a phone or QR scan. |

`?day=` replaces the real date. It does not stack on top of it.

## Extend the story

1. Add a new day to `src/content/days.ts` with `playable: true`, a `start` (usually `APARTMENT_START`), `opening`, `quests`, `guides`, `golden`, and `wrap`.
2. Write the conversations in `src/content/scripts.ts`. `{{name}}` and `{{dog}}` are filled in when the line plays. `onDay({ 4: [ ... ] })` runs on that day only. Anything **after** a `choose` runs no matter which option they pick — put option-specific effects inside the option.
3. New place in the city? Add a doorway and a `ROOMS` point in `src/world/city.ts`. `src/content/maps.ts` re-exports those points.
4. New clue? Add it to `CLUES` in `src/content/config.ts`, then `clue("your-id")` from a script. That also checks off the matching mystery objective.
5. `npm test` plays days 1–24 by itself and checks that you can walk to everything. Point `golden` at the object ids, in order, choosing the first option each time.

Quest flags look like `d4.library`. Setting an objective sets that flag.

## Real-world quests

The corkboard in her room, the Journal button **Real-world quests**, and the gear in the corner open the same board. She marks a chore done. It waits. A parent approves it with a 4-digit PIN on her phone, and she gets Lantern Tokens. Tokens open a lantern (the odds are printed on it; a duplicate keepsake turns back into tokens) or buy a reward outright from the shop. A voucher stays in her bag until a parent redeems it with the same PIN.

The written list is `src/content/realworld.ts`: quest name, description, token reward, XP, and daily or weekly. Rewards and their prices are in that file too. Parent mode can change them on the device without editing code. **Restore the written list** copies this file back over those edits.

The PIN is saved as a hash, not the digits. Change it inside Parent mode. If it is forgotten, on the PIN screen type the reset word `lantern` and clear it. That is written in the log, so you can see if it happened. Parent mode also shows a save code. Copy it to move her December, tokens, and vouchers to another browser. Paste it there and import.

## The real present

December 24 is playable. Its ending shows this string after the song:

```ts
// src/content/config.ts
export const finalReveal = "Your actual gift hiding place goes here."
```

Keep it out of the calendar teasers. Those are visible in the game. `?reveal=1` previews the sentence on the calendar without opening day 24.

## One file for a phone

```bash
npm run build
```

`dist/index.html` is the whole game, including Three.js: script and style inlined, no server. AirDrop it, or put it somewhere she can open in a browser. It saves in that browser.

The city uses procedural textures and restrained polygon counts so a mid-range phone can hold a steady frame. The home interior has code-drawn plaster, floorboards, layered furniture, warm desk lighting, and framed four-square colour tests. No generated images or external photos are used. The player and dog use lightweight contact shadows, and flat ground surfaces do not enter the moving shadow pass. Low graphics disables shadows; Medium and High use smaller and larger shadow maps. Pixel density is capped, and fog hides the far edge of the map.

```bash
npm test
```
