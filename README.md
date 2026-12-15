# Tacmap

A tactical map for play-by-week wargames. You own the map. Players get an invite link, draft their moves for the turn, and see nothing of each other's drafts. Once a week you lock the turn, review every draft on the map, and push. Viewers get read-only links.

This folder is the whole site, already built. There is nothing to compile and no command line.

| File | What it is |
| --- | --- |
| `index.html` | The owner's editor (you sign in with email and password) |
| `play.html` | The player page (opened through an invite link) |
| `view.html` | The read-only viewer (opened through a share link) |
| `config.js` | Two settings you edit once: your Supabase URL and public key |
| `setup.sql` | The whole database. Paste it into Supabase once, and again after an upgrade |
| `assets/` | The app's code. Do not edit |
| `.nojekyll` | Tells GitHub Pages to serve the folder as is |
| `.github/workflows/keepalive.yml` | Optional: keeps the free Supabase project awake |

## Setup checklist

About 15 minutes, all clicks. You need a GitHub account and a Supabase account, both free.

**GitHub**

1. Create a repository: github.com > **New repository**. Name it anything. Set it to **Public** and tick **Add a README file** so the `main` branch exists. On a free GitHub account Pages only works for public repositories. That is safe here: the repository holds no data and no secrets. The key in `config.js` is the public key that every visitor's browser needs anyway, and the database decides what each visitor may do (row level security).
2. Upload the site: in the repository, **Add file > Upload files**. Open this `release` folder on your computer, select everything inside it (not the folder itself) and drag it in. Click **Commit changes**.
3. Check the hidden files. Drag-and-drop often skips names that start with a dot. Look at the repository's file list:
   - If `.nojekyll` is missing: **Add file > Create new file**, type `.nojekyll` as the name, type a single space as the content, **Commit changes**.
   - If you want the keep-alive (recommended, see below) and `.github` is missing: **Add file > Create new file**, type `.github/workflows/keepalive.yml` as the name (typing the slashes creates the folders), paste the content of that file from this folder, **Commit changes**.
4. Turn on Pages: **Settings > Pages > Build and deployment**. Source: **Deploy from a branch**. Branch: **main**, folder **/ (root)**. Save. After a minute the page shows your address, `https://<you>.github.io/<repo>/`.

**Supabase**

5. Create a project: supabase.com > **New project**. Pick any name and region, let it generate a database password (you will not need it), and wait for it to finish.
6. Create the database: **SQL Editor > New query**. Open `setup.sql`, copy all of it, paste, click **Run**. It ends with "Success".
7. Allow players to join: **Authentication > Sign In / Providers**. Turn on **Allow anonymous sign-ins**. Leave **Allow new users to sign up** on.
8. Tell Supabase where the site lives: **Authentication > URL Configuration**. Set **Site URL** to your address from step 4, including the final slash. This is where confirmation and password-reset emails send you back to.
9. Copy two values from **Project Settings > API**: the **Project URL** and the **anon** (also called publishable) key. Never the `service_role` or secret key.

**Connect the two**

10. Edit `config.js`: in the GitHub repository click `config.js`, then the pencil. Replace the two placeholder values with what you copied in step 9. **Commit changes**. Wait a minute for Pages to republish.
11. Claim ownership: open your site address. The first-run page checks the connection, the database version and the anonymous sign-in setting, and tells you what to fix if something is off. Create an account with your email and a password, confirm the email if Supabase asks, sign in, and click **Claim ownership of this installation**. Do this before you give the address to anyone: the first account to claim is the owner, and after that the claim screen is gone.

That is the last time you need Supabase or GitHub to run a game.

**Optional: keep-alive.** Supabase pauses free projects after about a week with no database activity. If `.github/workflows/keepalive.yml` is in the repository, GitHub pings the database every three days. Start it once by hand: repository > **Actions** > **Keep alive** > **Run workflow**. Each run also commits a one-line timestamp file, because GitHub switches scheduled workflows off in repositories with no activity for 60 days. The last ping shows in the app under Manage > Diagnostics.

## Running a game

1. **Build the map.** Place units and graphics, draw control measures. Upload your own graphics with the Graphics tool (G).
2. **Players** (top bar): create an invite per player with a name, team and colour. Send each player their link. Optionally set a 4-digit PIN and tell them the PIN some other way.
3. **Assign units.** Select units on the map (shift-click or box-select for several) and pick the player under "Assigned to".
4. **Turn** (top bar): open turn 1. Set the deadline, the move radius, the conflict distance, and any reinforcements. To limit where reinforcements may be placed, draw a polygon or circle, select it, and click "Use selected shape".
5. During the week players drag their units inside the range circle, place reinforcements, set headings and orders, and mark their draft ready. It all saves by itself. After the deadline their drafts freeze.
6. **Lock for review.** Every draft appears on your map as ghosts in the player's colour. Drafts not marked ready are flagged "not ready"; you decide whether to accept them. Untick a change to reject it, "Edit on map" to adjust a draft, add a note per player. Conflicts (units of different players ending closer than your conflict distance) are listed and ringed in red.
7. **Push turn.** The accepted changes land on the live map in one step, the turn is stored in the history, and the next turn opens with the same settings. Only now do players and viewers see anything.

### Tech tree, points and purchases

Players can buy their own reinforcements instead of you allocating them.

- **Tech** (top bar) > **Tech tree** is a flowchart. "New item" or "New building" adds a box; drag boxes anywhere. Click a box and use its arrow buttons (→+ ↓+ ←+ ↑+) to add a new item in that direction that requires it. Drag one of a box's blue dots onto another box to make that one require it; select a box and click ✕ on an arrow to remove the link. − / + / Fit zoom, drag the background to pan.
- Each item has a research cost (0 = available from the start), a **move range per turn** for its units (blank = the turn's move radius; a per-unit override in the Turn panel still wins), prerequisites, and, if players can buy it, a unit (NATO symbol or graphic) and a spawn cost. An item can also pay **income** (spawn and/or research points per turn for every unit of it on the map) and be a **spawn point** (bought units may be placed within its radius).
- **Production buildings** ("New building", or the Kind switch on any item): players build them with spawn points at the cost you set, they cannot be moved once placed (untick "Players can move it once placed" to allow it), and units are placed within their radius. For a unit, "Produced at" limits it to certain buildings (a tank only at a Factory); tick nothing to allow any spawn point. A box grown from a building is a unit made there.
- **Where bought units and buildings may go**, per item: near one of the player's own spawn points, inside a spawn zone, either, or anywhere.
- **Tech > Spawn zones**: add a whole **country** (type its name), or click "Draw a zone on the map", draw a polygon or circle, and the window comes back to add it. Each zone is for one player, a team or everyone; rename or reassign it in the list. Zones show on your map as dotted outlines.
- **Tech > Player points**: set each player's spawn and research points, hand out points to everyone or a team, and grant or remove research by hand.
- To make a unit you placed yourself earn income or act as a spawn point, select it and pick its **Tech type** in the properties panel (it must also be assigned to a player).
- Players research and buy inside their weekly draft. Nothing is charged until you push; a rejected purchase or research costs nothing. A player can research a whole chain in one turn (if they have the points) and buy its units in the same draft. Rejecting a research in review also rejects the research and purchases that depend on it.
- **Release by turn**: give an item "Released on turn N". Players do not see it, and cannot research or (if free) buy it, before turn N. You always see the whole tree; boxes show "turn N". Income is paid at each push, for the units each player owns after the turn's moves.
- Balances are stored with every turn, so a rollback restores them. Manual reinforcements (Turn > Reinforcements) still work alongside the tree.

### Ground combat

Units fight when they have a **unit template** (Combat > Unit templates): max strength, armor, category, and one or more **weapons**
(Combat > Weapons: attacks, AP, range, indirect). A unit gets its template from its properties ("Unit template"), from its tech item, or by
matching the template's NATO symbol or graphic. Ships (naval templates) fight in the same engine: engagements and indirect
fire against ships and the shore, coastal batteries against ships, with no terrain and never dug in. Squadrons fight in the air phase.

- **Real-world presets:** Combat > Unit templates > "Start from a real unit…" (tanks, IFVs, infantry, artillery, rocket and missile
  launchers, air defence, early-warning radars, air bases, carriers, destroyers) fills the template and creates the weapons it carries;
  Combat > Weapons > "Start from a real weapon…" for a single weapon. Rounded public figures on the game's scale (a battalion = 1000
  strength, armor 1 for infantry to ~32 for the best tanks), all editable. Several share a NATO symbol, so link them through tech items.
- **Players** pick a target per weapon on their own units (unit details > Pick target, then click the enemy), or leave it empty to return fire
  when attacked. An engaged unit cannot move; ticking **Retreat** lets it leave after one parting round of enemy fire.
- **Damage** per weapon per round: `Attacks − Armor × (Armor − AP) / AP` (armor 0 = attacks; AP 0 = 0; kept between 0 and 1.5 × attacks),
  then × attacker stationary, target stationary, target dug in, attacker strength ratio, terrain at the target, flank, veteran bonus and a
  variance roll, rounded up. Every number is in Combat > Settings.
- **Turn order at push:** movement, then combat on the final positions: indirect fire first, then each engagement. A new engagement's first
  round lets the attacker fire first (both at once if both sides declared on each other); later rounds are simultaneous. Rounds per turn:
  1 on first contact, +1 per turn engaged, at most 3. Engagements carry on until a unit is destroyed, a unit retreats, or a round deals no damage.
- **Review:** Turn > Combat > "Resolve combat (preview)" computes everything without applying it and shows each round and shot: base damage,
  every multiplier, the roll and the result. Type over any number to hand-edit it, re-roll one engagement or all. Push applies exactly the
  saved preview (it is recomputed first if anything changed since), and the full log is stored with the turn's snapshot.
- **Intel:** players see exact numbers for their own units only. Other units within the intel range (100 km) of any of their units show an
  estimate: fresh, damaged, heavily damaged or critical. Beyond that range nothing is sent at all. Each push gives every player a combat report.
- **Recovery:** a unit that stays put and is not engaged regains 10% of max strength per turn.
- **Settings are versioned:** saving applies from the current turn on; earlier turns keep the numbers they were played with.
- **Sandbox** (Combat > Sandbox): pick attacker, defender and conditions and see the full breakdown, for balancing.
- **Terrain** (Combat > Terrain > Generate terrain): pick the campaign area (current view, a selected shape or a country). The app downloads
  OpenStreetMap land use for that area only, keeps large cities (from 25 km²) and large forests (from 50 km²), merges neighbours, simplifies, and
  stores the zones once (PostGIS). Coverage (open / urban / forest %) shows afterwards; change a threshold and regenerate in one click. Urban takes
  ×0.7 and forest ×0.8 damage by default. Everyone can switch the terrain overlay on ("Terrain" button) with a legend.

### Air combat

Squadrons are units on the map. Each is either **landed** at one of its player's airbases or carriers, or **airborne** at a
map position. Strength is the number of aircraft; damage accumulates, and every full airframe HP of it downs one aircraft.

- **Owner setup (Air window):**
  1. Combat > Unit templates: give the airbase template an **air capacity** (squadrons it holds; a naval template makes it a carrier,
     a base that moves) and, for radars, a **radar / early warning range**. Place units with it.
  2. Air > Missiles: "Add IR, ARH, HARM and AGM families", then "Add real-world missiles" (AIM-9M/9X, AIM-120C/D, AIM-260, AGM-88C/G,
     AGM-65, JASSM, JASSM-ER), or add tiers yourself. Each tier is a node in the **missile tree** (its own tab in the tech tree); tier 1 is
     free, older tiers stay usable, and a newly researched missile works on aircraft already in service.
  3. Air > Airframes: "Start from a real aircraft…" (F-16C, F-35A, F-15C, F-22A, Su-35S, MiG-29, B-52H, B-1B, B-2A, Tu-160, KC-135R,
     KC-46A, rounded public figures) and adjust: role, speed (max move per turn, taken as ferry range), combat radius, payload penalty,
     hardpoints and payload, the **missile families it can carry**, radar, signature, countermeasures, gun, armor on the ground, squadron
     size, SP per replacement. Air > Roles: fighter, multirole, bomber, tanker, plus your own (a tanker role makes its squadrons refuel others).
  4. Tech > Tech tree: an item of kind **Squadron** per airframe (prerequisites make chains like F-16 Block 50 → F-35). Researching it
     unlocks the airframe; buying it places a full squadron on one of the buyer's airbases. Or create squadrons yourself in Air > Squadrons.
- **Players:** a squadron's details show aircraft, status, reach and missiles left.
  - **Fly:** drag it. It moves up to its speed and must end inside its combat radius (with its current loadout) of one of the player's
    airbases or carriers, or inside one of their airborne tankers' refuel circles. The dashed ring shows how far it flies, the shaded
    circles where it may end; moves are pulled inside. "Needs tanker" marks a position that only works because of refuelling.
  - **Land:** drop it on an airbase or carrier. Only landed squadrons change their loadout (free, instant, rearms to it) and take
    replacements. Missiles fired in the air are gone until it lands again.
  - **Attack:** "Add a target", then click any enemy unit, or an enemy squadron on your radar. Every loaded missile that can hit it and
    reaches it from where the squadron ends its move is assigned with all that is left; trim each salvo with − / +. No limit on targets or
    salvo size beyond range and ammo. "Return fire" sets how many missiles per aircraft per phase it fires back when attacked.
  - **Tankers:** a tanker's details list the squadrons that need it this turn in priority order (↑ ↓); beyond its capacity they are forced home.
  - **Radar** button: your side's coverage. Enemy squadrons appear only inside it, with type and an estimate band.
- **Order at push:** movement; air-to-air; AA auto-fire; HARMs; strikes; ground combat; refuelling (with what each tanker has left);
  forced returns; region capture (see Regions).
  - Air-to-air: attackers that declared on a squadron fight it and its friends within 25 km. Beyond visual range, radar missiles fire at
    targets within min(missile range, detection range); detection = radar range × the target's signature; the side that detects first fires
    first, then the longer missile range, else both at once. Then IR missiles, then guns, at once.
  - AA: every AA weapon fires its shots at each enemy squadron that ends its move within range. Radar AA that is dark aims at half accuracy,
    cannot be HARMed and gives no radar picture; IR AA is unaffected.
  - Hit chance = accuracy − the target's countermeasure for that guidance (ECM vs radar, flares vs IR, manoeuvrability vs guns, active
    protection vs AGMs), kept between 5 and 95%. Damage to aircraft is the weapon's damage; to ground units, ships and landed squadrons
    damage × min(AP ÷ armor, 1.5), plus terrain and dug-in for ground units.
  - A squadron that ends outside every base radius and tanker circle (base destroyed, carrier moved, tanker lost or full) flies to its
    nearest base with room and is grounded next turn; with no base anywhere it is stranded until you rebase it.
- **Fog:** the server works out each side's radar picture (teams share it; bases and tankers are per player). Squadrons outside it are never
  sent, live or in the turn history (stored per push). Share links have an **air picture**: none (default), all, or one team's view.
- **Owner review:** the preview's Air part lists every exchange, AA site, SEAD and strike package with each shot's "accuracy −
  countermeasure = hit %", roll and editable damage, Re-roll per package, where each squadron ends, refuelling and forced returns. On the
  map: the selected squadron's reach, tanker circles, declared attacks, and any side's radar coverage (the "Radar" picker in the top bar).
- **Sandbox** (Air > Sandbox): two squadrons with loadouts at a chosen distance, or a strike against a ground template with its AA.

### Regions and the sea

- **Generate regions** (Regions window): pan over the campaign area and press "Generate regions for the countries in view", or add a country
  by name. Every state and province of those countries comes into play (Natural Earth 1:10m admin-1, public domain, simplified and shipped
  with the site as `regions.json`: no download, no key; `scripts/build-regions.mjs` rebuilds it). Each region belongs to its real country,
  and each country's capital region is flagged (change it in the Countries table).
- **Starting ownership:** give each country to a player, a team, or nobody (neutral). Teammates are friendly and never take each other's regions.
  Any single region can be given to someone else by hand at any time.
- **Capture** at push, after movement and combat: a region goes to a player when their side has a ground unit in it and no unit of any other
  side (ground, air or naval) is in it. A neutral region falls to one ground unit. Leaving a region does not give it up; two hostile sides
  inside: nothing changes. Air and naval units never capture. Units nobody is assigned to, and revoked seats, take no part.
- **First-capture bonus:** the first time a region is ever captured, by anyone, its captor gets its SP bonus (default 10, set per region),
  written to the points ledger and added to their balance at push. Recaptures pay nothing; starting ownership and surrenders do not count.
- **Capital loss:** taking a country's capital makes it surrender. Front lines are kept: regions anyone else holds stay theirs; the regions the
  surrendered side still holds go to the captor. The surrendered side's units in that country stay where they are and are flagged in the
  Regions window ("Select its units") for you to decide on.
- **Push preview** (turn panel, "Regions at push"): every region that will change hands, every surrender and every bonus, on the drafts marked
  ready and the combat preview. Give a region to someone else, skip it, change a bonus, or call off a surrender; the push applies exactly that.
  The capture log is stored with the turn's snapshot; every player's report lists the changes.
- **Facilities:** buildings can only be built in a region their buyer (or their team) owns (`can_build_in(region, player)`), when regions are in
  play; switch it off in the Regions window.
- **Map:** owned regions are filled in their owner's colour (35%), neutral ones are empty; borders between different owners are drawn thick
  and dark (the front lines), borders within one owner's land thin. Everyone sees it (owner, players, view links, turn history), can switch
  it off ("Regions" button), and gets a legend with each owner's colour and count.
- **Sea and land:** with regions in play, ships stay at sea (and cannot sail across land, give or take 5 km of coastline) and ground units stay
  on land; dragging and placing are limited the same way. Ground units may cross straits. Switch it off in the Regions window.
- **Naval presets:** Combat > "Start from a real unit…" has destroyers, frigates, carriers and coastal batteries; "Start from a real weapon…"
  has anti-ship missiles (Harpoon, NSM, Exocet, Oniks, Kalibr, YJ-18) and naval air defence (Aster 30, Redut, HHQ-9, SM-2/6, ESSM, Phalanx).

### Map tools

- **Measure** (editor: ruler tool or M; player and viewer pages: Measure button): click points for a distance, or switch to Area for area and perimeter. Double-click, Enter or Finish ends it. Nothing is saved.
- **Export** (editor top bar, player and viewer pages): downloads what is on screen as a PNG or a one-page PDF, at screen or double resolution, with a footer for the title, date and map credits.
- **Phones and tablets**: players drag their own units with a finger, tap to place and draw (Finish / Undo point buttons replace double-click), and can hide the side panel to see more of the map. On a narrow screen a unit's details open at the bottom.

Everyone has a turn slider to step back through earlier turns. Under Manage > History and backup you can view any turn, roll back to one, and download or restore a backup.

## Updating to a newer version

1. Upload the new `release` folder the same way as in step 2, but leave `config.js` out of the upload (or re-enter your two values afterwards).
2. Open the site. If it says "The database needs an upgrade", paste the new `setup.sql` into the Supabase SQL editor and run it. Schema 13 replaces schema 12's country-level territory with regions (states and provinces): generate them in the Regions window; nothing is in play until you do. Schema 11 moves squadrons from schema 10 onto the map, landed at their bases, and lets every airframe carry every missile family. Since schema 8 it also switches on the PostGIS extension (in the `extensions` schema); if Supabase refuses, enable PostGIS under Database > Extensions and run the file again. Running it again is always safe: it keeps your data and rebuilds only functions and rules.

## If something stops working

**"Cannot reach Supabase."** The project is probably paused. Open supabase.com, pick the project, click **Restore project**. It is back in a few minutes with all data. Supabase keeps a paused free project restorable for about 90 days, so download a backup (Manage > History and backup) before any long break. Then check that the keep-alive is running: repository > Actions.

**Keep-alive runs are failing.** GitHub emails you when that happens. The cause is nearly always a paused project (above) or placeholder values still in `config.js`.

**A player lost access.** Their invite link works on any device and moves the seat there. If you revoked them or issued a new link, send the new link from Players.

**You forgot your password.** On the sign-in page, type your email and click "Forgot password". The link in the email brings you back to choose a new one.

**Owner recovery.** Only if the owner account itself is gone for good (email address lost) and there is no co-admin who could take over. Run this one statement in the Supabase SQL editor, then open the site, sign in with a new account and claim ownership again. Maps, players and history are untouched.

```sql
delete from private.admins;
```

## Where every setting lives

Nothing in this table needs Supabase or GitHub. Each control calls a database function that checks you are an admin and validates the input again on the server.

| Setting | Where in the app | Database function |
| --- | --- | --- |
| **Maps** | | |
| Create a map | Manage > Maps > New map | `create_map` |
| Rename, archive, restore | Manage > Maps (name is also editable in the top bar) | `update_map` |
| Default basemap | Top bar: Satellite / Topo | `update_map` |
| Starting view | Top bar: Set start view | `update_map` |
| Which graphics and symbols players may be given | Manage > Maps > palette | `update_map` |
| Upload graphics | Graphics tool (G) > Upload | `add_asset` (file goes to admin-only storage) |
| Remove and restore graphics (soft delete) | Graphics tool (G): ✕ on a tile, "Removed graphics" | `update_asset` |
| **Players** | | |
| Create an invite (name, team, colour, layers) | Players > New invite | `create_player` |
| Edit name, team, colour, target layer | Players > Edit | `update_player` |
| Copy the link | Players > Copy invite | (reads the player row) |
| Regenerate the link | Players > New link | `reset_player_invite` |
| Set, change or remove a PIN | Players > PIN | `set_player_pin` |
| Clear a PIN lockout | Players > Unlock PIN (shown while locked) | `clear_pin_lockout` |
| Revoke and restore | Players > Revoke / Restore | `update_player` |
| Last seen | Players list, and on each draft in Turn | (reads the player row) |
| Assign or unassign units, one or many | Select on map > properties > Assigned to | `assign_units` |
| Layers one player sees | Players > Edit > layer ticks | `update_player` |
| Layers a whole team sees | Players > Layer visibility for a whole team | `set_team_visibility` |
| **Turns** | | |
| Open a turn | Turn > Open turn | `open_turn` |
| Deadline, extend deadline, move radius, conflict distance, carry-over | Turn > Turn settings | `update_turn` |
| Move range per unit type | Tech > Tech tree > an item > Move range per turn | `save_tech_item` |
| Move override for single units (e.g. 0 pins a unit) | Turn > Move overrides | `set_move_rule` |
| Reinforcements per player or team, with a zone drawn on the map | Turn > Reinforcements | `save_allocation`, `delete_allocation` |
| Lock, unlock | Turn > Lock for review / Unlock | `lock_turn`, `unlock_turn` |
| Accept or reject single changes, edit a draft, clear it, mark it ready for a player, note per player | Turn > Drafts > a player | `review_draft` |
| Push | Turn > Push turn | `push_turn` |
| **Tech tree and points** | | |
| Add, edit, delete tech items and buildings (costs, prerequisites, unit, income, spawn radius, placement, producing buildings, movable) | Tech > Tech tree | `save_tech_item`, `delete_tech_item`, `get_economy` |
| Arrange the flowchart | Tech > Tech tree: drag boxes | `move_tech_items` |
| Release an item on a given turn | Tech > Tech tree > an item > Released on turn | `save_tech_item` |
| Spawn and research points per player, hand out points | Tech > Player points | `set_player_points` |
| Grant or remove research for a player | Tech > Player points > Researched | `set_player_tech` |
| Spawn zones (countries or drawn shapes) per player, team or everyone | Tech > Spawn zones | `save_spawn_zone`, `delete_spawn_zone` |
| Tech type of a unit already on the map | Select on map > properties > Tech type | map edit (row level security) |
| **Ground combat** | | |
| Unit templates: create, edit, clone, delete, restore | Combat > Unit templates | `save_unit_template`, `get_combat_admin` |
| Real-world unit and weapon presets | Combat > Unit templates / Weapons > Start from a real … | `save_unit_template`, `save_weapon` |
| Weapon profiles: create, edit, clone, delete, restore | Combat > Weapons | `save_weapon` |
| Every combat number (multipliers, flanking arcs, veteran bonus, variance, clamp, rounds, parting round, recovery, intel range and bands, terrain multipliers, terrain thresholds), versioned per turn | Combat > Settings | `save_combat_settings` |
| A unit's template | Select on map > properties > Unit template | map edit (row level security) |
| Tech item's template (units bought from it) | Tech > Tech tree > an item > Combat stats | `save_tech_item` |
| Per-unit strength, experience, stationary turns | Select on map > properties | `set_unit_state` |
| End an engagement | Combat > Engagements, or a unit's properties | `end_engagement` |
| Resolve combat (preview), breakdown, hand edits, re-roll one or all | Turn (locked) > Combat | `get_combat_inputs`, `save_combat_preview`, `get_combat_preview` |
| Apply combat | Turn > Push turn | `push_turn` |
| Generate or upload terrain, coverage stats, clear | Combat > Terrain | `replace_terrain`, `get_terrain` |
| Terrain types and their multipliers | Combat > Settings > Terrain | `save_combat_settings` |
| Terrain overlay | "Terrain" button (all pages) | `get_terrain`, `get_player_terrain`, `get_shared_terrain` |
| Damage sandbox | Combat > Sandbox | none (computed in the browser) |
| **Air combat** | | |
| Airbase or carrier capacity, radar range, active protection (APS) of a template | Combat > Unit templates | `save_unit_template` |
| Anti-air on a weapon (guidance, accuracy, air damage, shots) | Combat > Weapons | `save_weapon` |
| Airframes (from real-world presets): role, speed, radius, payload penalty, hardpoints, payload, families carried, radar, signature, countermeasures, gun, armor on the ground | Air > Airframes | `save_airframe`, `get_air_admin` |
| Roles (tanker or not, payload penalty preset) | Air > Roles | `save_air_role` |
| Missile families; add the four standard ones | Air > Missiles | `save_air_family`, `seed_air_families` |
| Missile tiers (stats, research cost, release turn; missile-tree node kept in sync); add real-world missiles | Air > Missiles > a tier | `save_air_weapon` |
| Countermeasures of every airframe, AA weapon and template at a glance | Air > Countermeasures | `save_airframe`, `save_weapon`, `save_unit_template` |
| Hit clamp, dark-radar penalty, mutual support distance, return fire default, refuel circle, capacity per tanker aircraft, tankers refuelling tankers, landing distance, grounding after a forced return; versioned per turn | Air > Settings | `save_combat_settings` |
| Squadrons: create, owner, airframe, landed at a base or airborne at a position, aircraft, damage, loadout, missiles left, grounded, stranded, return fire, delete | Air > Squadrons, or select it on the map > Edit squadron (or drag it) | `save_squadron`, `delete_squadron` |
| Airframe research (squadron tech items) | Tech > Tech tree > an item > Kind: Squadron | `save_tech_item` |
| Main and missile trees | Tech > Tech tree > Main tree / Missile tree | (filter only) |
| Radar coverage per side on the map | Top bar > Radar picker | `get_air_admin` |
| Air preview: per-shot breakdown, hand edits, re-roll one package | Turn (locked) > Combat > Air | `save_combat_preview` |
| Air picture of a share link | Share > Air picture | `create_share_link`, `update_share_link` |
| Air sandbox | Air > Sandbox | none (computed in the browser) |
| Player loadout (landed only, instant) | Player page > squadron details > Change loadout | `set_loadout` |
| **Regions** | | |
| Generate regions for the countries in view, add a country, remove one or all | Regions | `save_regions`, `set_country` |
| Starting owner of a country (player, team, neutral), its capital | Regions > Countries | `set_country` |
| Owner of any one region (manual override), its first-capture bonus, "captured before" | Regions > Regions | `set_region` |
| Surrenders: units flagged for you, clear a surrender | Regions > Countries | `get_regions`, `set_country` |
| Points ledger (first-capture bonuses) | Regions > Points ledger | `get_regions` |
| Default bonus, facilities only in owned regions, ships at sea and ground units on land; versioned per turn | Regions > Rules | `save_combat_settings` |
| Push preview: region flips, surrenders, bonuses; override any of them | Turn > Regions at push | `get_capture_preview`, `set_capture_overrides` |
| Capture log of a turn | Stored with the snapshot (`capture_log`) | `push_turn` |
| Regions overlay and legend | "Map: regions" (editor), "Regions" (player and viewer pages) | (display) |
| **History** | | |
| View any past turn, unfiltered | Turn slider (bottom right), or Manage > History > View | `get_snapshot` |
| Roll back | Manage > History and backup > Roll back to here | `rollback_to` |
| Download a backup | Manage > History and backup > Download backup | `export_campaign` |
| Restore from a backup | Manage > History and backup > Restore from a backup file | `import_campaign` |
| **Sharing** | | |
| Create a view link (layers, expiry, live or snapshot) | Share | `create_share_link` |
| Revoke and restore a link | Share > Links | `update_share_link` |
| See which links are active | Share > Links | (reads link rows) |
| Delete a link | Share > Links > bin | row delete, admins only by row level security |
| **Settings** | | |
| Discord webhook: set, test, clear (shown masked) | Manage > Settings | `set_discord_webhook`, `test_discord_webhook`, `get_settings` |
| Add a co-admin by email, cancel an invite | Manage > Settings > Admins | `invite_admin`, `cancel_admin_invite` |
| Remove a co-admin | Manage > Settings > Admins | `remove_admin` |
| Transfer ownership | Manage > Settings > Admins > Make owner | `transfer_ownership` |
| **Diagnostics** | | |
| Schema version, connection, anonymous sign-ins, last keep-alive ping, Discord sending | Manage > Diagnostics | `diagnostics`, `app_status` |
| Activity log (who saved, readied, pushed, rolled back) | Manage > Diagnostics | `list_activity` |

Co-admin invites do not send an email. You enter the address; the person then creates an account on the site with exactly that address and is admitted on first sign-in. There is always exactly one owner: the owner cannot be removed, only replaced by a transfer.

### What still needs the Supabase dashboard, SQL or GitHub

| When | What | Why it cannot be in the app |
| --- | --- | --- |
| Once | The setup checklist above | The site and the database have to exist before the app can run |
| Per upgrade | Upload the new release; re-run `setup.sql` if the app asks | A web page cannot replace its own files, and the public key must never be able to change the schema |
| Recovery | Owner recovery (one SQL statement) | Deliberately impossible from the app: anyone who could do it there could take over the game |
| Recovery | Restoring a paused Supabase project | The database is switched off, so there is nothing for the app to talk to. The keep-alive exists to stop this happening |
| Only if you want it | Moving to a custom domain | DNS and Pages settings, then update the Site URL (step 8). Players re-open their links once |

## Rules the database enforces

Client checks exist only to make the pages pleasant. These hold no matter what a browser sends:

- A player can change only the position, heading and order of units assigned to them, and place units from their own or their team's reinforcements.
- Movement is measured from where the unit stands on the live map, not from the last drag. Drafts never touch the live map, so that is the start-of-turn position.
- Reinforcements must be inside the zone and within the quantity. A team pool is first come, first served; a placement you reject in review goes back into the pool.
- After the deadline a draft cannot be saved. After the lock nothing can change, including the ready flag.
- The push re-checks every accepted draft against the map as it is at that moment. If one change fails, nothing is applied and the message names the player and the reason.
- Drafts you edit yourself are not held to radius or zone.
- Research needs its prerequisites researched in an earlier turn; a purchase needs its item researched (or free), enough spawn points for the whole draft, and a legal spot (near the player's own spawn-point unit as it stands on the live map, or in one of their spawn zones, as the item says). The push checks all of it again. A player cannot turn a free drawing into an income source: only purchases and your own edits set a unit's tech type.
- Snapshots cannot be changed or deleted, not even by an admin.
- Old turns are filtered by the same layer rules as the live map, on the server. A viewer or player never receives a layer their link does not include, in any turn.
- A rollback restores the map and opens a new turn labelled "rolled back from turn N". Later turns stay in the history and the drafts of the abandoned turn are kept.
- Graphics are never hard-deleted, because old turns refer to them.

- Attack orders name the attacker's own weapons, one target each, and only ground units of other players that the player can see. A unit in
  an engagement cannot move unless ordered to retreat. Combat can only be applied by a push, from a preview built on exactly the drafts,
  units and settings of that moment.
- Players never receive weapon numbers, armor, or any other unit's exact strength; units beyond intel range are not described at all.
- With regions in play and the setting on, a ship's move or placement must end at sea and may not cross land; a ground unit's must end on
  land. A building may only be placed in a region its buyer or their team owns. Captures, bonuses and surrenders are decided by the server at
  push, from the units as they stand after combat, with the owner's overrides.
- Loadouts hold only researched missiles of families the airframe carries, within hardpoints and payload, and change only while landed.
  A squadron moves at most its speed from where it stands and must end within its combat radius of one of its player's bases or carriers
  (where they end the turn) or inside the refuel circle of one of their airborne tankers that is itself within reach of a real base.
  Grounded and stranded squadrons do not move. Attacks name enemy units the player can see, enemy squadrons on their radar, and loaded
  weapons that can hit that kind of target and reach it from the end position; all salvos together fit in the missiles left. Replacements
  join only landed squadrons that stay put; new squadrons go on the buyer's own base with room. Players receive missile range, weight and
  slots only, never accuracy, damage or AP, and other sides' squadrons only inside their radar picture, as type and band.

Sanity limits, the only ones there are: 200 changes and 256 kB per draft, 200 players per map, PIN lockout for 15 minutes after 5 wrong tries.

## Security notes

- **Viewers** can call one function, `get_shared_map`, and it answers only for a valid, unexpired, unrevoked token.
- **Players** are anonymous Supabase sessions bound to an invite. They have no access to any table. Everything goes through four functions that check the session against the invite.
- **The invite link is the credential.** Opening it on another device moves the seat there and signs the old browser out. Without a PIN, whoever has the link has the seat. With a PIN the link alone is not enough. PINs are stored salted and hashed.
- **Admins** are listed in a private table. Being signed in is never enough: a stranger who creates an account can do nothing.
- **Tokens** live in the part of the address after `#`, which browsers do not send to GitHub or to map tile servers.
- **The Discord webhook** can be written and tested but never read back; only Discord addresses are accepted.
- **A backup file contains invite and share links.** Keep it as private as a password.
- **Framing.** GitHub Pages cannot send security headers, so the content security policy is a tag inside each page. That cannot forbid other sites from embedding yours in a frame. If that matters, put Cloudflare in front of a custom domain.
- **Uploads** are checked by content, limited to PNG, WebP and SVG up to 2 MB, and SVGs are sanitised before upload and before every render.

## Discord

Manage > Settings: paste a webhook URL (Discord: channel settings > Integrations > Webhooks). "Send test message" checks it. On every push the database posts "Turn N is live". This uses Supabase's `pg_net` extension, which `setup.sql` switches on. Sending is queued, so a slow or broken webhook never delays a push.

## Basemaps and licences

Both basemaps are free and need no key. Fine for a private game; check the terms before anything commercial or high-traffic.

| Basemap | Source | Notes |
| --- | --- | --- |
| Satellite | Esri World Imagery | Attribution required. Esri expects an ArcGIS account for production apps |
| Topo | OpenTopoMap | CC-BY-SA, volunteer-run, max zoom 17, no bulk downloading |

Country borders for spawn zones: Natural Earth 1:50m (public domain) via the world-atlas package (ISC), in `countries.json`.

Regions: Natural Earth 1:10m admin-1 states and provinces, and populated places for the capitals (public domain), simplified with
mapshaper (shared borders kept) into `regions.json` by `scripts/build-regions.mjs`. Capitals follow Natural Earth's "Admin-0 capital"; change
any in the Regions window. Borders are simplified and follow Natural Earth's de facto boundaries; disputed areas may not match what your players expect.

Terrain: OpenStreetMap data (© OpenStreetMap contributors, ODbL) through OpenFreeMap's free vector tiles (OpenMapTiles schema). The generated
zones are a derived database; for a private game that is fine, but if you publish the terrain itself, ODbL asks you to credit OpenStreetMap and
share it under the same licence. Generation runs in your browser and has not been tested against the live tile service from the development
machine; if it fails, the GeoJSON upload is the fallback.

Libraries: MapLibre GL JS (BSD-3), milsymbol (MIT), Turf (MIT), DOMPurify (Apache-2.0/MPL-2.0), supabase-js (MIT), zustand (MIT), React (MIT).

Free-tier limits that matter: Supabase 500 MB database and 1 GB file storage; GitHub Pages 1 GB site and about 100 GB of traffic a month. Supabase's built-in email sends only a few messages an hour, which is enough for the odd confirmation or password reset.

## Changing the code

The source is in the `src` folder of this repository. GitHub Pages serves the built files in the repository root; `src` is not needed to run the site.

```bash
cd src
npm install
npm test             # database rules against a real Postgres (PGlite) + unit tests
npm run fake         # the built site on http://localhost:54399 with a throwaway local database
npm run dev          # dev server; put VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env.local
npm run release      # typecheck, build into src/dist, then copy the site into the repository root (keeps config.js)
```

`npm run fake` runs the real `setup.sql` in an in-process Postgres behind a small stand-in for Supabase's API, so the whole app can be tried with no account. `tests/e2e/scenario.mjs` drives a complete turn through it in a headless browser, `tests/e2e/tech.mjs` the tech tree, and `tests/e2e/tools.mjs` measuring, export and the player page on a phone, and `tests/e2e/combat.mjs` ground combat (all need Playwright installed separately).

When you change the database, edit `supabase/setup.sql`, raise the number in its last statement and `SCHEMA_VERSION` in `app/lib/supabase.ts` together, and keep the file re-runnable: `tests/upgrade.test.ts` runs it over an older schema and twice in a row.
