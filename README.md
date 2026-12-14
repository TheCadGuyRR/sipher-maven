# BUILD v0.01
Top-Down Reverse-Horror Tactical Extractor

# IRONSIPHER: MAVEN (Working Title)

> **Top-down reverse-horror stealth & destructible-terrain action.**  
> *Dune* tension meets *Vodobanka* tactical cues, *Liero* wall destruction, and *Carrion* predator horror.

---

## Core Premise

You play as an evolving, nautiloid-inspired biomass horror hunting human and faction forces inside procedurally generated buildings with destructible walls, room lightbulbs, and connected vent networks. Stalk in the shadows, shatter overhead lights, slip into vents, hijack corpses, and pick off squads in the dark.

### Signature Ambush Loop (Vent → Possession → Lights Out)
1. Slip into a room through the vents and eliminate an isolated soldier.
2. **Possess (`X`)** the corpse and step out into the room while squadmates hesitate.
3. Shoot out the room's **lightbulb** to plunge the space into darkness.
4. Once squadmates open fire and shred the possessed body, pop back into your main nautiloid form and hunt them **in the dark**—where you hold the visibility and ambush advantage.

---

## Game Modes

* **Extraction:** Procedurally generated building with destructible walls and room lightbulbs. Eliminate every soldier one by one using stealth and tactical ambushes.
  * **Alarm & Reinforcements:** If spotted, a soldier triggers a **5-second alarm timer**—kill them before it finishes. If the alarm sounds, **reinforcements** enter through the building's main entrance after **30 seconds**, arriving more alert and trigger-happy.
* **Survival:** Same building and destructible-wall setup as Extraction, but enemies already know you are there from the start, deploying **poison gas**, **flamethrower squads**, and heavy pressure while you begin at **Stage 0**.
* **Sandbox:** Start at **Stage 5** inside a **Lab** full of defenseless **Doctors and Lab Technicians** to test abilities, movement, lighting, and mutations.

---

## Creature Customization & Evolution (Stages 0–5)

Base silhouette: **Nautiloid** with a **White shell** and **Orange tentacles**. Customize both **tentacle shape** and **shell shape**, and export/import your creature build as a **Markdown (`.md`) save file**.

* **Stage 0:** Small frame; low HP; relies heavily on stealth, vents, and ambush tactics.
* **Stage 1:** **Grey shell** with **Orange tentacles**.
* **Stage 2:** Mid-tier growth progression (bridge toward heavy shell tiers).
* **Stage 3:** **Black shell** with **Orange tentacles**.
* **Stage 4:** Consuming a soldier lets you absorb a **faction trait**.
* **Stage 5:** Consuming a **Flamethrower trooper** unlocks **Infernal Form** plus a second random **faction trait**.

### Faction Traits (Stage 4+ Absorption)
* **Ghoulkins:** Activate **Blackout Pulse** with `Q` to extinguish intact bulbs in the current and connected rooms for 8 seconds. Destroyed bulbs stay destroyed, and intact bulbs visibly return when the pulse ends.
* **Gastro Cult:** Attacks apply **poison that mutates into a contagion/virus**—surviving soldiers can accidentally infect their own squadmates.
* **Imp Union:** Transform into a **crab-like form for 15 seconds** that takes **zero bullet damage** then return to normal.

---

## Top-Down Visuals & Soldiers

### Minimalist Top-Down Rig
* **Soldier Body:** Black circle with a small **colored square** indicating faction/race (**Ghoulkins**, **Gastro Cult**, **Imp Union**), plus **two circles in front** representing arms holding their weapon.
* **Destructible Environment:** Walls can be blasted/pierced open; **every room has a lightbulb** that can be shot out or attacked with tentacles to darken the room and aid stealth.
* **Psychological Fear:** When hit, Soldiers have a chance of dropping weapons causing them to either flee or seek shelter

### Enemy Archetypes
* **Tier 1 (Pistol):** **5-shot magazine** with a visible reload icon; carries a **flashlight cone**; can deploy destroyable **motion detectors** (**10-second install** with an installation progress icon).
* **Tier 2 (Shotgun):** **8-shell capacity** with a **longer reload** than pistols and a visible reload icon; carries a **flashlight cone** and **grenades**.
* **Tier 3 (Flamethrower):** Fires continuously for **10 seconds** before stopping for a **longer reload**.
* **Tier X (Miniboss):** A larger soldier piloting a mech that has a gattling gun, Very rare chance of spawning, Larger flashlight cone
* **Doctor / Lab Tech (Sandbox):** Defenseless non-combatants that flee when threatened.

---

## Controls

| Input | Action |
| :--- | :--- |
| `WASD` | Move around |
| `Left Click` (Click & Drag) | **Thrust single tentacle** — fast mobility or piercing bleed attack; drag to increase range |
| `Right Click` (Click & Drag) | **Pierce (4 tentacles)** — heavy forward strike to destroy walls or kill soldiers; drag to increase range |
| `R` | **Pulse** — reveals every soldier inside the building for **5 seconds**, then fades |
| `E` | Open an eligible nearby door, or enter / exit **vents** |
| `X` | **Possess** — project a tentacle into a dead soldier's body and control it; if the body is shot apart, return to your main body |
| `Q` | Use the equipped active faction trait |
| `M` | Toggle the fog-of-war **minimap** |

---

## Save System (Markdown `.md`)

* **Export:** Download a `.md` file containing your saved creature configuration (shell shape, tentacle shape, and customization choices).
* **Import:** Upload a saved `.md` file to restore your creature setup cleanly.

---

## Run the Prototype

Requirements: Node.js 20+ and npm.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). To produce a static production build:

```sh
npm run build
```

The game uses Phaser 3 with local procedural graphics; it does not fetch assets or call a service at runtime. Select **FIRST HUNT** from the title menu to start the fixed `FIRST-HUNT` encounter. The menu seed selector also offers `MECH-TEST` for a reproducible Tier X test in Extraction.
The seed selector also cycles to `SURVIVAL-SEED`, which reproduces rival faction squads and a secured-room/vent encounter.

### First Hunt Walkthrough

Move to the green vent in Room A and press **E**. Choose Room A in the vent panel, approach the isolated pistol guard, and click or drag a tentacle attack. The three-person patrol moves through Room B; one guard may leave to inspect Room C before returning. Stand beside the isolated guard's body and press **X** to possess it. Walk through the doorway into Room B; nearby guards hesitate. Aim at the amber bulb and click to fire the host pistol. The visible projectile breaks the bulb on impact and the room darkens. Gunfire or a confirmed sighting exposes the disguise; if the host is destroyed, control immediately returns to the creature left at the corpse's location. Use the dark to hunt the survivors.

### Prototype Controls

| Input | Action |
| :--- | :--- |
| `WASD` | Move the creature or possessed host |
| Mouse | Aim in world space |
| Left click / drag / release | Short lunge; dragging extends reach; possessed host fires its weapon |
| Right click / drag / release | Broad four-tentacle strike; breaks a wall section |
| `E` | Open an eligible nearby door or enter the vent network; click a labeled room to emerge |
| `X` | Possess a nearby intact corpse, or release a host |
| `F` | Consume a nearby corpse for biomass |
| `R` | Reveal living soldiers for five seconds |
| `M` | Toggle the fog-of-war minimap |
| `F3` | Toggle collision geometry and the last blocked-movement trace |
| `Q` / `1` | Use the equipped primary active trait |
| `2` | Use the secondary active trait at Stage 5 |
| `3` | Enter Infernal Form at Stage 5 |
| `5` | Activate absorbed Imp Union Crab form |
| `Esc` | Pause, restart, or return to menu |

Sandbox starts at Stage 5. Use `1` and `2` to spawn test soldiers, `Q` for Blackout Pulse, `2` for Gastro poison, `3` for Infernal Form, `5` for Imp Union Crab, and `4` to reset the lab. In the Creature Editor, choose a shell and tentacle shape, then export or import the versioned Markdown save.

The **Controls** screen includes an Enemy Field Guide with the same silhouettes and enemy identifiers used in play. Weapon shape distinguishes the pistol soldier, shotgun soldier, flamethrower trooper, mech, doctor, and technician. The insignia legend maps **teal to Ghoulkins**, **purple to Gastro Cult**, and **amber to Imp Union**.

### Prototype Scope

The current playable update adds swept gun projectiles, per-guard suspicion and searches, a smooth-movement pass, organic spear-style attacks, recoil, blood trails, containments for Extraction and Survival, and seeded Survival layout families. Extraction retains its existing 12-room procedural generation. Blackout Pulse affects intact bulbs in connected rooms, while Infernal Form is a timed 12-second ability from the existing trait activation input. Sandbox starts at Stage 5 with Ghoulkins, Gastro, Infernal, and Crab abilities available. Feel, balance, and interactive edge cases require browser playtesting.
