import Phaser from "phaser";
import "./style.css";
import { parseDesign } from "./design.js";
import { circleEllipseOverlaps, circleRectOverlaps, segmentCircleFraction, segmentEllipseFraction, segmentRectFraction } from "./combat.js";
import { createSurvivalMap } from "./survivalMap.js";

type Mode = "menu" | "First Hunt" | "Extraction" | "Survival" | "Sandbox" | "editor" | "controls";
type Tier = 0 | 1 | 2 | 3 | 4;
type SoldierState = "patrol" | "wait" | "investigate" | "regroup" | "alerted" | "hesitate" | "engage" | "flee" | "reload" | "dead" | "unconscious";
type Limb = "head" | "torso" | "leftArm" | "rightArm" | "leftLeg" | "rightLeg";
type Emotion = "Confident" | "Cautious" | "Annoyed" | "Confused" | "Scared";
type Shape = "spiral" | "orb" | "long" | "forked";
type CivilianRole = "doctor" | "technician";
interface Soldier {
  id: number; x: number; y: number; hp: number; maxHp: number; tier: Tier; faction: number; state: SoldierState;
  ammo: number; maxAmmo: number; timer: number; facing: number; suspicion: number;
  alertAt: number; corpse: boolean; consumed: boolean; disarmed: boolean; poison: number;
  role: CivilianRole | null; squad: number; slot: number; lastSeen: { x: number; y: number } | null;
  hitFlash: number; healthFlash: number; recoilX: number; recoilY: number;
  blood: number; bleedRate: number; heartRate: number; fear: number;
  emotion: Emotion; unconscious: boolean; limb: Record<Limb, { injury: string; severity: number; lost: boolean }>;
  checkInAt: number; missingAcknowledged: boolean; bodyAcknowledged: boolean;
  fearAcknowledged: number; dialogue: string; dialogueAt: number; reloadWindup: number; bombWindup: number;
  vx: number; vy: number; burn: number; burnTimer: number; bloodDropTimer: number;
}
interface Wall { x: number; y: number; w: number; h: number; intact: boolean }
interface Bulb { room: number; x: number; y: number; intact: boolean; blackout: number }
interface Trait { primary: number | null; secondary: number | null; fire: boolean }
interface Room { id: number; x: number; y: number; w: number; h: number; name: string }
interface Door { id: string; x: number; y: number; w: number; h: number; state: "closed" | "open" | "destroyed"; hp: number; maxHp: number; secured: boolean; roomA: number; roomB: number; battering: number }
interface Prop { x: number; y: number; w: number; h: number; rotation: number; kind: "table" | "tank" | "cart" | "console" | "cabinet" | "bench" | "pod" | "clutter"; collider: boolean }
interface BloodDrop { x: number; y: number; life: number; room: number }
interface Squad { id: number; members: number[]; route: { x: number; y: number }[]; waypoint: number; pause: number; inspector: number | null; inspectTarget: { x: number; y: number } | null; nextPeel: number }
interface Projectile { x: number; y: number; vx: number; vy: number; life: number; owner: "host" | "enemy"; shooter: number; damage: number; size: number; weapon: "pistol" | "shotgun" | "mech" | "flame" }
interface CombatEffect { x: number; y: number; life: number; maxLife: number; kind: "muzzle" | "impact" | "collapse"; color: number; angle: number }
interface MeleeAttack { x: number; y: number; angle: number; range: number; elapsed: number; duration: number; heavy: boolean; hit: Set<number>; stopped: boolean }
interface SmokeCloud { x: number; y: number; life: number; radius: number }
interface PoisonCloud { x: number; y: number; life: number; radius: number; warn: number }
interface TendrilPossession { tipX: number; tipY: number; active: boolean; target: Soldier | null; latch: number }
interface BlockedMovement { from: { x: number; y: number }; intended: { x: number; y: number }; rejected: { x: number; y: number }; radius: number; axis: "x" | "y"; blocker: string }

const W = 1000, H = 700;
const BALANCE = { stageBiomass: [0, 1, 2, 3, 5, 7], creatureHp: [45, 55, 68, 84, 100, 120], pulseSeconds: 5, alarmSeconds: 5, reinforcementsSeconds: 30 };
const COLORS = { bg: 0x111619, floor: 0x252d2f, lit: 0x343b37, wall: 0x66716f, accent: 0xff762e, text: "#e5e7db", muted: "#a7aea6", gold: 0xffc66d };
const FACTIONS = [
  { name: "Ghoulkins", color: 0x58c6af, css: "#58c6af" },
  { name: "Gastro Cult", color: 0x9b7ce0, css: "#b69df0" },
  { name: "Imp Union", color: 0xe7a64e, css: "#e7a64e" }
];
const factionColors = FACTIONS.map(faction => faction.color);
const ENEMY_TYPES = [
  { tier: 1 as Tier, role: null, name: "Pistol soldier", description: "Scans with a flashlight and fires measured single shots." },
  { tier: 2 as Tier, role: null, name: "Shotgun soldier", description: "Closes distance and fires a wide pellet spread." },
  { tier: 3 as Tier, role: null, name: "Flamethrower trooper", description: "Projects a short-range stream of flame." },
  { tier: 4 as Tier, role: null, name: "Mech", description: "A heavy unit tracks targets and fires a burst." },
  { tier: 0 as Tier, role: "doctor" as CivilianRole, name: "Doctor", description: "Unarmed staff member who flees when threatened." },
  { tier: 0 as Tier, role: "technician" as CivilianRole, name: "Technician", description: "Unarmed staff member who flees when threatened." }
];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
const ROOM_NAMES = ["Security booth", "Intake", "Laboratory", "Maintenance", "Storage", "Med bay", "Control", "Generator", "Cold room", "Archive", "Workshop", "Containment"];

class Maven extends Phaser.Scene {
  private gfx!: Phaser.GameObjects.Graphics;
  private uiGfx!: Phaser.GameObjects.Graphics;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private ui: Phaser.GameObjects.Text[] = [];
  private mode: Mode = "menu";
  private soldiers: Soldier[] = [];
  private walls: Wall[] = [];
  private bulbs: Bulb[] = [];
  private vents: { x: number; y: number; room: number }[] = [];
  private rooms: Room[] = [];
  private squads: Squad[] = [];
  private doorReservations = new Map<string, number>();
  private projectiles: Projectile[] = [];
  private effects: CombatEffect[] = [];
  private melee: MeleeAttack | null = null;
  private creatureHeading = 0;
  private shellHeading = 0;
  private worldWidth = W;
  private worldHeight = H;
  private player = { x: 170, y: 350, hp: 45, maxHp: 45, vx: 0, vy: 0, stage: 0, biomass: 0, room: 0 };
  private host: Soldier | null = null;
  private mainBody = { x: 170, y: 350 };
  private venting = false;
  private destinations = false;
  private pulse = 0;
  private pulseCooldown = 0;
  private alarm = 0;
  private alarmCaller: Soldier | null = null;
  private reinforcement = 0;
  private waveSpawned = false;
  private remaining = 0;
  private elapsed = 0;
  private gameOver = "";
  private paused = false;
  private seed = 0;
  private random!: () => number;
  private aim = { x: 600, y: 350 };
  private drag: { x: number; y: number; right: boolean } | null = null;
  private attackCooldown = 0;
  private soundAt: { x: number; y: number; time: number } | null = null;
  private soundOwner = -1;
  private audio: AudioContext | null = null;
  private hostExposure = 0;
  private stageTrait: Trait = { primary: null, secondary: null, fire: false };
  private blackout = 0;
  private immunity = 0;
  private transform = 0;
  private survivalTime = 300;
  private gas: { x: number; y: number; life: number; warn: number }[] = [];
  private doors: Door[] = [];
  private props: Prop[] = [];
  private collisionDebug = false;
  private blockedMovement: BlockedMovement | null = null;
  private bloodDrops: BloodDrop[] = [];
  private exploredRooms = new Set<number>();
  private knownDoors = new Map<string, Door["state"]>();
  private knownBreaches = new Set<number>();
  private ventDestinationRoom: number | null = null;
  private minimapVisible = true;
  private cameraDebug = false;
  private cameraDebugFrames = 0;
  private cameraDebugPending: string | null = null;
  private cameraDebugLive: string[] = [];
  private cameraDebugHistory: string[] = [];
  private cameraDebugMarkers: { wall: { x: number; y: number }; aim: { x: number; y: number }; tendril: { x: number; y: number } } | null = null;
  private smokes: SmokeCloud[] = [];
  private poisons: PoisonCloud[] = [];
  private tendril: TendrilPossession = { tipX: 0, tipY: 0, active: false, target: null, latch: 0 };
  private xPressLock = 0;
  private traitCooldown: { primary: number; secondary: number; fire: number } = { primary: 0, secondary: 0, fire: 0 };
  private soundMuted = false;
  private directionalCaption = "";
  private directionalCaptionAt = 0;
  private hoverSoldier: Soldier | null = null;
  private infernal = 0;
  private infernalCooldown = 0;
  private introActive = false;
  private introGrace = 0;
  private introSkipped = false;
  private blackoutCue = 0;
  private lightsReturnCue = 0;
  private cosmetics: { shell: Shape; tentacle: Shape } = { shell: "spiral", tentacle: "long" };
  private editorShell: Shape = "spiral";
  private editorTentacle: Shape = "long";
  private menuButtons: { label: string; x: number; y: number; action: () => void }[] = [];
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private seedText = "FIRST-HUNT";

  constructor() { super("maven"); }

  create() {
    this.cameras.main.setBackgroundColor(COLORS.bg);
    this.gfx = this.add.graphics();
    this.uiGfx = this.add.graphics().setScrollFactor(0);
    this.uiCamera = this.cameras.add(0, 0, W, H);
    this.uiCamera.setScroll(0, 0).setZoom(1);
    this.cameras.main.ignore(this.uiGfx);
    this.uiCamera.ignore(this.gfx);
    this.input.mouse?.disableContextMenu();
    this.keys = this.input.keyboard!.addKeys("W,A,S,D,E,X,F,R,Q,M,ONE,TWO,THREE,FOUR,FIVE,F3,F4,ESC,SPACE,ENTER") as Record<string, Phaser.Input.Keyboard.Key>;
    this.events.on("render", this.captureCameraDebug, this);
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => { this.aim = this.pointerWorld(p); });
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      this.initAudio();
      if (this.mode === "menu" || this.mode === "controls" || this.mode === "editor" || this.paused || this.gameOver) {
        this.handleUiClick(p.x, p.y); return;
      }
      if (this.destinations) { this.chooseDestination(p.x, p.y); return; }
      this.drag = { x: p.x, y: p.y, right: p.rightButtonDown() };
    });
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (!this.drag) return;
      const start = this.drag, dx = p.x - start.x, dy = p.y - start.y;
      this.drag = null;
      const aim = this.pointerWorld(p);
      this.aim = aim;
      this.attack(start.right, aim.x, aim.y, clamp(Math.hypot(dx, dy), 0, 150));
    });
    this.showMenu();
  }

  private clearUi() { this.ui.forEach(t => t.destroy()); this.ui = []; this.menuButtons = []; }
  private pointerWorld(pointer: Phaser.Input.Pointer) {
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    return { x: point.x, y: point.y };
  }
  private text(x: number, y: number, value: string, size = 16, color = COLORS.text, align: "left" | "center" = "left", fixed = false, wrapWidth = 720) {
    const t = this.add.text(x, y, value, { fontFamily: "Arial, sans-serif", fontSize: `${size}px`, color, align, lineSpacing: 4, wordWrap: { width: wrapWidth } }).setOrigin(align === "center" ? 0.5 : 0, 0);
    t.setScrollFactor(fixed ? 0 : 1);
    if (fixed) this.cameras.main.ignore(t); else this.uiCamera.ignore(t);
    this.ui.push(t); return t;
  }
  private button(label: string, y: number, action: () => void, x = 500) {
    this.text(x, y, `[ ${label} ]`, 19, "#ff9a5c", "center", true);
    this.menuButtons.push({ label, x, y, action });
  }
  private showMenu() {
    this.mode = "menu"; this.paused = false; this.clearUi();
    this.cameras.main.stopFollow().setScroll(0, 0).setZoom(1).setBounds(0, 0, W, H);
    this.gfx.clear(); this.uiGfx.clear();
    this.text(500, 94, "IRONSIPHER: MAVEN", 36, "#f1eee1", "center", true);
    this.text(500, 137, "A reverse-horror tactical extraction", 16, "#9fa9a4", "center", true);
    this.text(500, 181, `SEED  ${this.seedText}   ·   Click to cycle`, 13, "#ffbd83", "center", true);
    this.menuButtons.push({ label: "seed", x: 500, y: 181, action: () => { this.seedText = this.seedText === "FIRST-HUNT" ? "MECH-TEST" : this.seedText === "MECH-TEST" ? "SURVIVAL-SEED" : "FIRST-HUNT"; this.showMenu(); } });
    this.button("FIRST HUNT — signature ambush", 235, () => this.startRun("First Hunt"));
    this.button("EXTRACTION — seeded hunt", 278, () => this.startRun("Extraction"));
    this.button("SURVIVAL — five-minute assault", 321, () => this.startRun("Survival"));
    this.button("SANDBOX — lab & test panel", 364, () => this.startRun("Sandbox"));
    this.button("CREATURE EDITOR", 407, () => this.showEditor());
    this.button("CONTROLS", 450, () => this.showControls());
    this.text(500, 530, "WASD move  ·  Click/drag LMB lunge/fire  ·  RMB heavy strike  ·  E vents  ·  X possess", 12, "#89928e", "center", true);
  }

  private showControls() {
    this.mode = "controls"; this.clearUi();
    this.cameras.main.stopFollow().setScroll(0, 0).setZoom(1).setBounds(0, 0, W, H);
    this.gfx.clear(); this.uiGfx.clear();
    this.text(500, 50, "FIELD MANUAL", 31, "#f1eee1", "center", true);
    this.text(60, 110, "WASD  Move\nMouse  Aim\nLeft click / drag  Tentacle lunge; possessed host fires\nRight click / drag  Four-tentacle heavy strike\nE  Open nearby door / enter vent network\n    X  Steer possession tendril / release a host\nF  Consume a corpse for biomass\nR  Five-second enemy pulse\n    M  Toggle minimap\nQ  Equipped primary faction trait\n2  Secondary faction trait (Stage 5)\n3  Infernal Form (Stage 5)\n5  Imp Union Crab (Sandbox / absorbed trait)\nSpace  Skip containment intro\nEsc  Pause / resume", 15, "#d4d8cf", "left", true, 330);
    this.drawFieldGuide();
    this.button("BACK TO MENU", 625, () => this.showMenu());
  }
  private drawFieldGuide() {
    const columns = [460, 750], rows = [137, 225, 313];
    ENEMY_TYPES.forEach((type, index) => {
      const col = index % 2, row = Math.floor(index / 2), x = columns[col], y = rows[row];
      this.text(x + 27, y, type.name, 13, "#f1d3a9", "left", true, 190);
      this.text(x + 27, y + 20, type.description, 11, "#c2cbc3", "left", true, 190);
    });
    this.text(450, 408, "FACTION INSIGNIA — weapon shape identifies type", 12, "#dce1d7", "left", true, 520);
    FACTIONS.forEach((faction, index) => {
      const x = 462 + index * 175;
      this.gfx.fillStyle(faction.color, 1); this.gfx.fillRect(x, 434, 12, 12);
      this.text(x + 18, 431, faction.name, 12, faction.css, "left", true, 150);
    });
    this.drawFieldGuideSprites();
  }
  private drawFieldGuideSprites() {
    const columns = [460, 750], rows = [137, 225, 313];
    ENEMY_TYPES.forEach((type, index) => {
      this.drawEnemySprite(columns[index % 2], rows[Math.floor(index / 2)] + 22, type.tier, index % FACTIONS.length, type.role, 0);
    });
  }

  private showEditor() {
    this.mode = "editor"; this.clearUi();
    this.text(500, 60, "CREATURE EDITOR", 30, "#f1eee1", "center");
    this.text(500, 103, "Cosmetics only — stage and run state are never saved.", 14, "#a7aea6", "center");
    this.text(250, 168, `Shell shape:  ${this.editorShell}`, 18, "#ffbc8a");
    this.text(250, 204, `Tentacle shape:  ${this.editorTentacle}`, 18, "#ffbc8a");
    this.text(250, 260, "Choose shapes with the buttons. Export / import a Markdown save below.", 14, "#a7aea6");
    this.gfx.clear(); this.drawCreature(500, 392, 1, 0, this.editorShell, this.editorTentacle);
    this.button("SHELL: SPIRAL", 310, () => this.setEditor("shell", "spiral"));
    this.button("SHELL: ORB", 345, () => this.setEditor("shell", "orb"));
    this.button("TENTACLES: LONG", 380, () => this.setEditor("tentacle", "long"));
    this.button("TENTACLES: FORKED", 415, () => this.setEditor("tentacle", "forked"));
    this.button("DOWNLOAD .MD", 480, () => this.exportDesign());
    this.button("IMPORT .MD", 520, () => document.getElementById("design-file")?.click());
    this.button("BACK TO MENU", 585, () => this.showMenu());
  }
  private setEditor(which: "shell" | "tentacle", value: Shape) {
    if (which === "shell") this.editorShell = value; else this.editorTentacle = value;
    this.cosmetics = { shell: this.editorShell, tentacle: this.editorTentacle };
    this.showEditor();
  }

  loadDesign(file: File) { return this.importDesign(file); }
  private exportDesign() {
    const content = `# MAVEN Creature Design\n\nCosmetic selections for IRONSIPHER: MAVEN.\n\n\`\`\`json\n${JSON.stringify({ schemaVersion: 1, shell: this.editorShell, tentacle: this.editorTentacle }, null, 2)}\n\`\`\`\n`;
    const url = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
    const a = document.createElement("a"); a.href = url; a.download = "maven-creature.md"; a.click(); URL.revokeObjectURL(url);
  }
  private async importDesign(file: File) {
    try {
      const design = parseDesign(await file.text());
      this.editorShell = design.shell; this.editorTentacle = design.tentacle; this.cosmetics = design; this.showEditor();
      this.text(500, 625, "Design imported successfully.", 14, "#94e2bd", "center");
    } catch (e) {
      this.text(500, 625, `Import failed: ${e instanceof Error ? e.message : "Invalid file"}`, 13, "#ff8c70", "center");
    }
  }

  private startRun(mode: "First Hunt" | "Extraction" | "Survival" | "Sandbox") {
    this.mode = mode; this.clearUi();
    this.blockedMovement = null;
    this.seed = this.seedText === "MECH-TEST" ? 73521 : this.seedText === "SURVIVAL-SEED" ? 246813 : mode === "First Hunt" ? 19001 :
      this.seedText === "FIRST-HUNT" ? 19001 : Array.from(this.seedText).reduce((hash, ch) => ((hash * 31) + ch.charCodeAt(0)) >>> 0, 2166136261) % 999999;
    let s = this.seed >>> 0; this.random = () => { s = (1664525 * s + 1013904223) >>> 0; return s / 4294967296; };
    this.soldiers = []; this.walls = []; this.bulbs = []; this.vents = []; this.rooms = []; this.squads = [];
    this.projectiles = []; this.effects = []; this.melee = null; this.host = null;
    this.doors = []; this.props = []; this.bloodDrops = []; this.exploredRooms = new Set(); this.knownDoors.clear(); this.knownBreaches.clear(); this.ventDestinationRoom = null; this.smokes = []; this.poisons = [];
    this.tendril = { tipX: 0, tipY: 0, active: false, target: null, latch: 0 }; this.xPressLock = 0;
    this.traitCooldown = { primary: 0, secondary: 0, fire: 0 }; this.hoverSoldier = null;
    this.venting = false; this.destinations = false; this.pulse = this.pulseCooldown = 0; this.alarm = this.reinforcement = 0;
    this.alarmCaller = null; this.waveSpawned = false; this.gameOver = ""; this.paused = false; this.elapsed = 0;
    this.attackCooldown = 0; this.hostExposure = 0; this.soundAt = null; this.soundOwner = -1; this.drag = null;
    this.stageTrait = { primary: null, secondary: null, fire: false }; this.blackout = this.immunity = this.transform = 0;
    this.infernal = this.infernalCooldown = this.blackoutCue = this.lightsReturnCue = 0; this.gas = [];
    this.introActive = mode === "Extraction" || mode === "Survival"; this.introGrace = this.introActive ? 4 : 0; this.introSkipped = false;
    this.cameraDebugFrames = 0; this.cameraDebugPending = null; this.cameraDebugLive = []; this.cameraDebugHistory = []; this.cameraDebugMarkers = null;
    this.survivalTime = 300; this.player.stage = mode === "Sandbox" ? 5 : 0; this.player.biomass = 0;
    if (mode === "Sandbox") this.stageTrait = { primary: 0, secondary: 1, fire: true };
    this.player.maxHp = BALANCE.creatureHp[this.player.stage]; this.player.hp = this.player.maxHp;
    this.buildMap(mode);
    this.exploredRooms.add(this.roomAt(this.player.x, this.player.y));
    this.mainBody = { x: this.player.x, y: this.player.y };
    this.remaining = this.soldiers.filter(e => e.tier > 0).length;
    const camera = this.cameras.main;
    camera.stopFollow().setZoom(mode === "Extraction" || mode === "Survival" ? 1.45 : 1);
    if (mode === "Extraction") {
      const paddingX = camera.width / (2 * camera.zoomX), paddingY = camera.height / (2 * camera.zoomY);
      camera.setBounds(-paddingX, -paddingY, this.worldWidth + paddingX * 2, this.worldHeight + paddingY * 2);
    } else camera.setBounds(0, 0, this.worldWidth, this.worldHeight);
    this.recenterCamera();
  }

  private buildMap(mode: "First Hunt" | "Extraction" | "Survival" | "Sandbox") {
    this.player = { x: 154, y: 350, hp: 45, maxHp: 45, vx: 0, vy: 0, stage: this.player.stage, biomass: 0, room: 0 };
    if (mode === "Survival") {
      this.buildSurvivalMap();
      return;
    }
    const cols = mode === "Extraction" ? 4 : 3;
    const rows = mode === "Extraction" ? 3 : 1;
    const roomHeight = rows === 1 ? 528 : 250;
    this.worldWidth = 40 + cols * 320;
    this.worldHeight = rows === 1 ? H : 86 + rows * roomHeight + 86;
    const top = 86, bottom = this.worldHeight - 86;
    const addWall = (x: number, y: number, w: number, h: number) => this.walls.push({ x, y, w, h, intact: true });
    addWall(this.worldWidth / 2, top, this.worldWidth, 26);
    addWall(this.worldWidth / 2, bottom, this.worldWidth, 26);
    addWall(18, this.worldHeight / 2, 26, this.worldHeight);
    addWall(this.worldWidth - 18, this.worldHeight / 2, 26, this.worldHeight);
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const id = row * cols + col, x = 20 + col * 320, y = top + row * roomHeight;
      this.rooms.push({ id, x, y, w: 320, h: roomHeight, name: mode === "Sandbox" ? "Laboratory" : mode === "First Hunt" ? `Room ${String.fromCharCode(65 + col)}` : ROOM_NAMES[id] });
      this.bulbs.push({ room: id, x: x + 160, y: y + 48, intact: true, blackout: 0 });
      this.vents.push({ x: x + 84, y: y + roomHeight - 74, room: id });
    }
    for (let col = 0; col < cols - 1; col++) {
      const x = 20 + (col + 1) * 320, gap = 58;
      for (let row = 0; row < rows; row++) {
        const rowTop = top + row * roomHeight, cy = rowTop + roomHeight / 2;
        addWall(x, (rowTop + cy - gap) / 2, 28, cy - gap - rowTop);
        addWall(x, (cy + gap + rowTop + roomHeight) / 2, 28, rowTop + roomHeight - (cy + gap));
        this.doors.push({ id: `v:${row}:${col}`, x, y: cy, w: 28, h: 58, state: "closed", hp: 80, maxHp: 80, secured: false, roomA: row * cols + col, roomB: row * cols + col + 1, battering: 0 });
      }
    }
    for (let row = 0; row < rows - 1; row++) {
      const y = top + (row + 1) * roomHeight, gap = 58;
      for (let col = 0; col < cols; col++) {
        const cx = 20 + col * 320 + 160;
        addWall((20 + col * 320 + cx - gap) / 2, y, cx - gap - (20 + col * 320), 28);
        addWall((cx + gap + 20 + (col + 1) * 320) / 2, y, 20 + (col + 1) * 320 - (cx + gap), 28);
        this.doors.push({ id: `h:${row}:${col}`, x: cx, y, w: 58, h: 28, state: "closed", hp: 80, maxHp: 80, secured: false, roomA: row * cols + col, roomB: (row + 1) * cols + col, battering: 0 });
      }
    }
    if (cols === 4) {
      // Machinery and partitions provide sight breaks without sealing room routes.
      for (const room of this.rooms) {
        const offset = room.id % 2 ? -42 : 42;
        addWall(room.x + 212, room.y + 142 + offset, 38, 58);
        addWall(room.x + 104, room.y + 169 - offset, 46, 26);
      }
    }
    if (mode === "Extraction") {
      const room = this.rooms[0];
      const cy = room.y + room.h / 2;
      addWall(150, room.y + (cy - 29 - room.y) / 2, 28, cy - 29 - room.y);
      addWall(150, cy + 29 + (room.y + room.h - (cy + 29)) / 2, 28, room.y + room.h - (cy + 29));
      this.doors.push({ id: "containment-entry", x: 150, y: cy, w: 28, h: 58, state: "closed", hp: 80, maxHp: 80, secured: false, roomA: 0, roomB: 0, battering: 0 });
    }
    const tier1 = (x: number, y: number, faction = 0): Soldier => this.newSoldier(x, y, 1, faction);
    if (mode === "First Hunt") {
      this.soldiers.push(tier1(265, 348), tier1(500, 324, 1), tier1(570, 382, 2), tier1(615, 330, 0));
      const members = this.soldiers.slice(1).map(guard => guard.id);
      this.squads.push({ id: 1, members, route: [{ x: 475, y: 325 }, { x: 610, y: 325 }, { x: 610, y: 455 }, { x: 475, y: 455 }], waypoint: 0, pause: 0, inspector: null, inspectTarget: null, nextPeel: 4 });
      this.soldiers.slice(1).forEach((guard, slot) => { guard.squad = 1; guard.slot = slot; });
      this.player.x = 154; this.player.y = 350;
    } else if (mode === "Sandbox") {
      const lab = this.rooms[1];
      this.soldiers.push(this.newSoldier(lab.x + 130, lab.y + 135, 0, 0, "doctor"));
      this.soldiers.push(this.newSoldier(lab.x + 198, lab.y + 150, 0, 1, "technician"));
      this.soldiers.push(this.newSoldier(lab.x + 160, lab.y + 190, 0, 2, "doctor"));
      this.soldiers.push(this.newSoldier(lab.x + 95, lab.y + 185, 0, 0, "technician"));
      this.soldiers.push(this.newSoldier(lab.x + 230, lab.y + 205, 0, 1, "technician"));
      this.player.x = lab.x + 55; this.player.y = lab.y + 135;
    } else {
      const count = 10;
      for (let i = 0; i < count; i++) {
        const roomIds = [5, 6, 7, 11, 1, 2, 3, 4, 8, 9];
        const room = this.rooms[roomIds[i]];
        const tier: Tier = i === 7 ? 4 : i % 4 === 2 ? 2 : 1;
        const radius = tier === 4 ? 18 : 14;
        let x = room.x + 90, y = room.y + 92;
        for (let attempt = 0; attempt < 64; attempt++) {
          x = room.x + 80 + this.random() * 160; y = room.y + 78 + this.random() * (room.h - 156);
          if (!this.solidAt(x, y, radius) && !this.soldiers.some(e => dist(e, { x, y }) < radius + this.soldierRadius(e))) break;
        }
        this.soldiers.push(this.newSoldier(x, y, tier, i % FACTIONS.length));
      }
      const members = this.soldiers.slice(0, 3).map(guard => guard.id);
      const routeRooms = this.rooms.slice(5, 8);
      this.squads.push({
        id: 1, members,
        route: routeRooms.map(room => ({ x: room.x + room.w / 2, y: room.y + room.h / 2 })),
        waypoint: 0, pause: 0, inspector: null, inspectTarget: null, nextPeel: 8
      });
      this.soldiers.slice(0, 3).forEach((guard, slot) => { guard.squad = 1; guard.slot = slot; });
      if (this.seedText === "MECH-TEST") this.soldiers.push(this.newSoldier(this.rooms[7].x + 160, this.rooms[7].y + 125, 4, 2));
      if (mode === "Extraction") {
        const med = this.rooms[5], lab = this.rooms[2];
        this.soldiers.push(this.newSoldier(med.x + 70, med.y + 95, 0, 0, "doctor"));
        this.soldiers.push(this.newSoldier(lab.x + 190, lab.y + 130, 0, 1, "technician"));
        this.soldiers.push(this.newSoldier(this.rooms[0].x + 270, this.rooms[0].y + 130, 0, 2, "doctor"));
        this.player.x = this.rooms[0].x + 82;
        this.player.y = this.rooms[0].y + this.rooms[0].h / 2;
      } else {
        this.player.x = this.rooms[0].x + 120; this.player.y = this.rooms[0].y + 125;
      }
    }
    this.player.maxHp = BALANCE.creatureHp[this.player.stage];
    this.player.hp = this.player.maxHp;
    this.populateAllProps();
    this.validateMap(cols, rows);
  }
  private populateAllProps() {
    for (const room of this.rooms) this.populateRoomProps(room);
  }
  private populateRoomProps(room: Room) {
    const kinds: Prop["kind"][] = room.name.includes("Med") ? ["table", "cabinet", "cart", "pod"]
      : room.name.includes("Laboratory") || room.name.includes("Lab") ? ["bench", "tank", "console", "pod"]
      : ["cabinet", "console", "cart", "tank", "table", "bench", "clutter"];
    const count = 2 + Math.floor(this.random() * 3);
    for (let i = 0; i < count; i++) {
      const kind = kinds[Math.floor(this.random() * kinds.length)];
      const dims: Record<Prop["kind"], [number, number]> = {
        table: [82, 32], tank: [48, 62], cart: [42, 28], console: [54, 24],
        cabinet: [46, 34], bench: [74, 30], pod: [50, 50], clutter: [12, 12]
      };
      const [w, h] = dims[kind];
      let x = room.x + 45 + this.random() * (room.w - 90);
      let y = room.y + 55 + this.random() * (room.h - 110);
      const rotation = kind === "clutter" ? this.random() * Math.PI : (Math.floor(this.random() * 2) * Math.PI / 2);
      if (kind === "cart" && this.random() < 0.55) y += 18;
      const clearance = Math.hypot(w, h) / 2 + 9;
      const actorClearance = Math.max(w, h) / 2 + 28;
      const entry = this.rooms[0];
      const reinforcementEntry = { x: entry.x + 54, y: entry.y + entry.h / 2 };
      if (this.solidAt(x, y, clearance) || this.doors.some(d => this.distanceToDoor(d, { x, y }) < actorClearance) ||
          this.vents.some(v => v.room === room.id && dist(v, { x, y }) < 62) ||
          dist(this.player, { x, y }) < actorClearance || this.soldiers.some(e => dist(e, { x, y }) < actorClearance) ||
          ((this.mode === "Extraction" || this.mode === "Survival") && room.id === 0 && dist(reinforcementEntry, { x, y }) < actorClearance) ||
          this.squads.some(squad => squad.route.some(point => dist(point, { x, y }) < actorClearance + 22))) continue;
      this.props.push({ x, y, w, h, rotation, kind, collider: kind !== "clutter" });
    }
  }
  private buildSurvivalMap() {
    const cols = 4, rows = 3;
    const layout = createSurvivalMap(this.random, ROOM_NAMES);
    this.rooms.push(...layout.rooms);
    this.walls.push(...layout.walls);
    this.doors.push(...layout.doors);
    this.vents.push(...layout.vents);
    this.bulbs.push(...layout.bulbs);
    this.worldWidth = layout.worldWidth;
    this.worldHeight = layout.worldHeight;
    const containment = this.rooms[0];
    const cy = containment.y + containment.h / 2;
    this.player.x = containment.x + 82;
    this.player.y = cy;

    for (let i = 0; i < 10; i++) {
      const room = this.rooms[([5, 6, 7, 11, 1, 2, 3, 4, 8, 9][i])];
      const tier: Tier = i % 3 === 0 ? 3 : i === 7 ? 4 : i % 4 === 2 ? 2 : 1;
      const radius = tier === 4 ? 18 : tier === 3 ? 15 : 14;
      let x = room.x + 100, y = room.y + 100;
      for (let attempt = 0; attempt < 64; attempt++) {
        x = room.x + 70 + this.random() * (room.w - 140);
        y = room.y + 70 + this.random() * (room.h - 140);
        if (!this.solidAt(x, y, radius) && !this.soldiers.some(e => dist(e, { x, y }) < radius + this.soldierRadius(e))) break;
      }
      this.soldiers.push(this.newSoldier(x, y, tier, i % FACTIONS.length));
    }
    const squadA = this.soldiers.slice(0, 3);
    this.squads.push({ id: 1, members: squadA.map(e => e.id), route: [5, 6, 7].map(id => ({ x: this.rooms[id].x + this.rooms[id].w / 2, y: this.rooms[id].y + this.rooms[id].h / 2 })), waypoint: 0, pause: 2, inspector: null, inspectTarget: null, nextPeel: 8 });
    squadA.forEach((e, slot) => { e.squad = 1; e.slot = slot; });
    this.squads.push({ id: 2, members: this.soldiers.slice(3, 6).map(e => e.id), route: [2, 6, 10].map(id => ({ x: this.rooms[id].x + this.rooms[id].w / 2, y: this.rooms[id].y + this.rooms[id].h / 2 })), waypoint: 0, pause: 3, inspector: null, inspectTarget: null, nextPeel: 12 });
    this.squads.push({ id: 3, members: this.soldiers.slice(6, 9).map(e => e.id), route: [9, 5, 1].map(id => ({ x: this.rooms[id].x + this.rooms[id].w / 2, y: this.rooms[id].y + this.rooms[id].h / 2 })), waypoint: 0, pause: 4, inspector: null, inspectTarget: null, nextPeel: 12 });
    this.soldiers.slice(3, 6).forEach((e, slot) => { e.squad = 2; e.slot = slot; });
    this.soldiers.slice(6, 9).forEach((e, slot) => { e.squad = 3; e.slot = slot; });
    this.gas.push({ x: this.rooms[5].x + this.rooms[5].w / 2, y: this.rooms[5].y + this.rooms[5].h / 2, life: 12, warn: 3 });
    const med = this.rooms[5], lab = this.rooms[2];
    this.soldiers.push(this.newSoldier(med.x + 65, med.y + 95, 0, 0, "doctor"));
    this.soldiers.push(this.newSoldier(lab.x + 180, lab.y + 125, 0, 1, "technician"));
    this.soldiers.push(this.newSoldier(containment.x + 260, containment.y + 130, 0, 2, "doctor"));
    this.soldiers.forEach(e => { if (e.tier > 0) { e.state = "investigate"; e.lastSeen = { x: containment.x + 82, y: containment.y + containment.h / 2 }; } });
    for (const room of this.rooms) this.populateRoomProps(room);
    this.player.maxHp = BALANCE.creatureHp[this.player.stage];
    this.player.hp = this.player.maxHp;
    this.remaining = this.soldiers.filter(e => e.tier > 0).length;
    this.validateMap(cols, rows);
  }
  private validateMap(cols: number, rows: number) {
    if (this.rooms.length !== cols * rows || this.bulbs.length !== this.rooms.length || this.vents.length !== this.rooms.length) {
      throw new Error("Generated level must provide one room, bulb, and vent per room.");
    }
    const connected = new Set([0]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const door of this.doors) {
        if (door.roomA === door.roomB) continue;
        if (connected.has(door.roomA) && !connected.has(door.roomB)) { connected.add(door.roomB); changed = true; }
        if (connected.has(door.roomB) && !connected.has(door.roomA)) { connected.add(door.roomA); changed = true; }
      }
    }
    if (connected.size !== this.rooms.length) throw new Error("Generated room doors do not connect the facility.");
    for (const vent of this.vents) {
      if (this.roomAt(vent.x, vent.y) !== vent.room || this.solidAt(vent.x + 30, vent.y, this.creatureRadius())) {
        throw new Error(`Room ${vent.room} has an obstructed vent exit.`);
      }
    }
    if (this.solidAt(this.player.x, this.player.y, this.creatureRadius())) throw new Error("Creature spawn is obstructed.");
    const entry = this.rooms[0];
    if (this.solidAt(entry.x + 54, entry.y + entry.h / 2, 14)) throw new Error("Reinforcement entry is blocked.");
    for (const door of this.doors) {
      const horizontalRooms = Math.abs(door.roomA - door.roomB) === cols;
      const offsetX = horizontalRooms ? 0 : door.w / 2 + 22;
      const offsetY = horizontalRooms ? door.h / 2 + 22 : 0;
      if (this.solidAt(door.x - offsetX, door.y - offsetY, 20) ||
          this.solidAt(door.x + offsetX, door.y + offsetY, 20)) {
        throw new Error(`Door ${door.id} does not have a clear approach from both rooms.`);
      }
    }
    for (const soldier of this.soldiers) {
      if (this.solidAt(soldier.x, soldier.y, this.soldierRadius(soldier))) {
        throw new Error(`Soldier ${soldier.id} spawns inside an obstacle.`);
      }
    }
    for (const squad of this.squads) for (const point of squad.route) {
      if (!this.rooms.some(room => point.x >= room.x && point.x < room.x + room.w && point.y >= room.y && point.y < room.y + room.h) || this.solidAt(point.x, point.y, 10)) {
        throw new Error(`Squad ${squad.id} has an obstructed patrol waypoint.`);
      }
    }
    if (!this.walls.some(wall => wall.intact && wall.x > 40 && wall.x < this.worldWidth - 40)) {
      throw new Error("Generated facility has no destructible interior breach.");
    }
  }
  private newSoldier(x: number, y: number, tier: Tier, faction: number, role: CivilianRole | null = null): Soldier {
    const hp = tier === 4 ? 170 : tier === 3 ? 80 : tier === 2 ? 55 : 38;
    const limb = (injury = "No injury", severity = 0, lost = false) => ({ injury, severity, lost });
    const limbs: Record<Limb, { injury: string; severity: number; lost: boolean }> = {
      head: limb(), torso: limb(), leftArm: limb(), rightArm: limb(), leftLeg: limb(), rightLeg: limb()
    };
    return { id: this.random(), x, y, hp, maxHp: hp, tier, faction,
      state: "patrol", ammo: tier === 2 ? 8 : tier === 3 ? 100 : 5, maxAmmo: tier === 2 ? 8 : tier === 3 ? 100 : 5,
      timer: 0, facing: Math.PI, suspicion: 0, alertAt: 0, corpse: false, consumed: false, disarmed: false, poison: 0,
      role, squad: 0, slot: 0, lastSeen: null, hitFlash: 0, healthFlash: 0, recoilX: 0, recoilY: 0,
      blood: 100, bleedRate: 0, heartRate: 72, fear: 0, emotion: "Confident", unconscious: false,
      limb: limbs, checkInAt: 0, missingAcknowledged: false, bodyAcknowledged: false, fearAcknowledged: 0,
      dialogue: "", dialogueAt: 0, reloadWindup: 0, bombWindup: 0,
      vx: 0, vy: 0, burn: 0, burnTimer: 0, bloodDropTimer: 0 };
  }

  update(_: number, delta: number) {
    const dt = Math.min(delta / 1000, 0.05);
    this.gfx.clear(); this.uiGfx.clear();
    if (this.mode === "menu") return;
    if (this.mode === "editor") { this.drawCreature(500, 392, 1, 0, this.editorShell, this.editorTentacle); return; }
    if (this.mode === "controls") { this.drawFieldGuideSprites(); return; }
    if (Phaser.Input.Keyboard.JustDown(this.keys.ESC)) {
      if (this.gameOver) { this.startRun(this.mode as "First Hunt" | "Extraction" | "Survival" | "Sandbox"); return; }
      this.paused = !this.paused;
    }
    if (this.paused || this.gameOver) { this.drawGame(); this.drawOverlay(); return; }
    this.elapsed += dt; this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.pulse = Math.max(0, this.pulse - dt); this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    this.blackout = Math.max(0, this.blackout - dt); this.immunity = Math.max(0, this.immunity - dt); this.transform = Math.max(0, this.transform - dt);
    this.infernal = Math.max(0, this.infernal - dt); this.infernalCooldown = Math.max(0, this.infernalCooldown - dt);
    this.blackoutCue = Math.max(0, this.blackoutCue - dt); this.lightsReturnCue = Math.max(0, this.lightsReturnCue - dt);
    this.xPressLock = Math.max(0, this.xPressLock - dt);
    this.traitCooldown.primary = Math.max(0, this.traitCooldown.primary - dt);
    this.traitCooldown.secondary = Math.max(0, this.traitCooldown.secondary - dt);
    this.traitCooldown.fire = Math.max(0, this.traitCooldown.fire - dt);
    this.directionalCaptionAt = Math.max(0, this.directionalCaptionAt - dt);
    if (this.introActive) {
      this.introGrace = Math.max(0, this.introGrace - dt);
      if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) {
        this.introSkipped = true;
        this.introActive = false;
        this.introGrace = 0;
      }
      const holdingDoor = this.doors.find(d => d.id === "containment-entry");
      if (holdingDoor && holdingDoor.state !== "closed") this.introActive = false;
    }
    const controlledRoom = this.roomAt(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y);
    this.exploredRooms.add(controlledRoom);
    this.updateMapKnowledge(controlledRoom);
    for (const b of this.bulbs) {
      if (b.intact && b.blackout > 0 && b.blackout - dt <= 0) this.lightsReturnCue = 1.5;
      b.blackout = Math.max(0, b.blackout - dt);
    }
    this.updateInput(dt); this.updateSoldiers(dt); this.updateAlarms(dt); this.updateGas(dt);
    if (!this.host && !this.venting) {
      this.creatureHeading = Math.atan2(this.aim.y - this.player.y, this.aim.x - this.player.x);
      this.shellHeading += Phaser.Math.Angle.Wrap(this.creatureHeading - this.shellHeading) * Math.min(1, dt * 5);
    }
    this.hostExposure = Math.max(0, this.hostExposure - dt);
    this.updateMelee(dt); this.updateProjectiles(dt); this.updateEffects(dt);
    this.updateBloodDrops(dt);
    this.updateTendril(dt);
    this.updateDoors(dt);
    if (this.mode === "Survival") { this.survivalTime -= dt; if (this.survivalTime <= 0) this.gameOver = "SURVIVED"; }
    if (this.player.hp <= 0 && !this.host) this.gameOver = "MAIN BODY LOST";
    this.updateObjective();
    this.updateHover();
    this.drawGame();
  }
  private updateInput(dt: number) {
    if (Phaser.Input.Keyboard.JustDown(this.keys.F3)) this.collisionDebug = !this.collisionDebug;
    if (Phaser.Input.Keyboard.JustDown(this.keys.F4)) {
      this.cameraDebug = !this.cameraDebug;
      if (this.cameraDebug) this.markCameraDebug("DEBUG ENABLED");
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.M)) this.minimapVisible = !this.minimapVisible;
    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      if (this.host) {
        const door = this.doors.filter(candidate => candidate.state === "closed" && !candidate.secured)
          .sort((a, b) => this.distanceToDoor(a, this.player) - this.distanceToDoor(b, this.player))[0];
        if (door && this.distanceToDoor(door, this.player) < 42) door.state = "open";
      } else if (this.venting) { this.venting = false; this.destinations = true; }
      else {
        const door = this.doors.filter(candidate => candidate.state === "closed" && !candidate.secured)
          .sort((a, b) => this.distanceToDoor(a, this.player) - this.distanceToDoor(b, this.player))[0];
        if (door && this.distanceToDoor(door, this.player) < 42) door.state = "open";
        else if (this.vents.some(v => dist(v, this.player) < 52)) {
          this.markCameraDebug("VENT ENTRY");
          this.venting = true; this.destinations = true; this.ventDestinationRoom = null;
        }
      }
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.R) && !this.pulseCooldown) { this.pulse = BALANCE.pulseSeconds; this.pulseCooldown = 14; }
    if (Phaser.Input.Keyboard.JustDown(this.keys.X)) {
      if (this.host) { if (this.xPressLock <= 0) this.releaseHost("VOLUNTARY RELEASE"); }
      else if (this.tendril.active) { this.tendril.active = false; this.tendril.target = null; }
      else if (!this.venting) { this.tendril.active = true; this.tendril.tipX = this.aim.x; this.tendril.tipY = this.aim.y; }
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.F) && !this.host) {
      const corpse = this.soldiers.find(e => e.corpse && !e.consumed && dist(e, this.player) < 52);
      if (corpse) {
        corpse.consumed = true; this.player.biomass++; this.applyEvolution(); this.player.hp = Math.min(this.player.maxHp, this.player.hp + 10);
        if (this.player.stage >= 4) {
          this.stageTrait.primary = corpse.faction;
          if (this.player.stage >= 5 && corpse.tier === 3 && !this.stageTrait.fire) {
            const choices = [0, 1, 2].filter(f => f !== this.stageTrait.primary);
            this.stageTrait.secondary = choices[Math.floor(this.random() * choices.length)];
            this.stageTrait.fire = true;
          }
        }
      }
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.Q) || Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.useTrait(this.stageTrait.primary);
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.useTrait(this.stageTrait.secondary);
    if (Phaser.Input.Keyboard.JustDown(this.keys.THREE) && this.stageTrait.fire) this.enterInfernalForm();
    if (this.host) {
      const speed = 145;
      const dx = Number(this.keys.D.isDown) - Number(this.keys.A.isDown);
      const dy = Number(this.keys.S.isDown) - Number(this.keys.W.isDown);
      const n = Math.hypot(dx, dy) || 1;
      const desiredX = dx ? dx / n * speed : 0, desiredY = dy ? dy / n * speed : 0;
      this.player.vx += (desiredX - this.player.vx) * Math.min(1, dt * 8);
      this.player.vy += (desiredY - this.player.vy) * Math.min(1, dt * 8);
      this.movePlayer(this.player.vx * dt, this.player.vy * dt);
      this.host.x = this.player.x; this.host.y = this.player.y;
      this.host.facing = Math.atan2(this.aim.y - this.player.y, this.aim.x - this.player.x);
      return;
    }
    if (this.mode === "Sandbox") {
      if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.soldiers.push(this.newSoldier(500, 350, 1, 0));
      if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.soldiers.push(this.newSoldier(500, 350, 2, 1));
      if (Phaser.Input.Keyboard.JustDown(this.keys.FOUR)) this.startRun("Sandbox");
      if (Phaser.Input.Keyboard.JustDown(this.keys.FIVE)) { this.transform = 15; this.traitCooldown.primary = 30; }
    }
    if (!this.venting) {
      const k = this.keys, speed = this.transform ? 210 : 190;
      let dx = Number(k.D.isDown) - Number(k.A.isDown), dy = Number(k.S.isDown) - Number(k.W.isDown);
      if (dx || dy) { const n = Math.hypot(dx, dy); dx /= n; dy /= n; }
      this.player.vx += (dx * speed - this.player.vx) * Math.min(1, dt * 8);
      this.player.vy += (dy * speed - this.player.vy) * Math.min(1, dt * 8);
      this.movePlayer(this.player.vx * dt, this.player.vy * dt);
    }
  }
  private chooseDestination(x: number, y: number) {
    const options = this.vents.map((v, i) => ({ ...v, i, screenX: 310 + (i % 4) * 128, screenY: 278 + Math.floor(i / 4) * 72 }));
    const chosen = options.find(v => Math.hypot(x - v.screenX, y - v.screenY) < 58);
    if (!chosen) return;
    this.player.room = chosen.room; this.player.x = chosen.x + 30; this.player.y = chosen.y;
    this.player.vx = 0; this.player.vy = 0; this.ventDestinationRoom = chosen.room;
    this.venting = false; this.destinations = false;
    this.recenterCamera();
    this.markCameraDebug("VENT EXIT");
  }
  private movePlayer(dx: number, dy: number) {
    const r = this.controlledRadius();
    const from = { x: this.player.x, y: this.player.y };
    const intended = { x: from.x + dx, y: from.y + dy };
    const moveAxis = (moveX: number, moveY: number, axis: "x" | "y") => {
      if (!moveX && !moveY) return;
      const steps = Math.ceil(Math.hypot(moveX, moveY) / 4);
      const stepX = moveX / steps, stepY = moveY / steps;
      for (let i = 0; i < steps; i++) {
        const x = this.player.x + stepX, y = this.player.y + stepY;
        const blocker = this.collisionBlockerAt(x, y, r);
        if (blocker) {
          this.blockedMovement = { from, intended, rejected: { x, y }, radius: r, axis, blocker };
          break;
        }
        this.player.x = x; this.player.y = y;
      }
    };
    moveAxis(dx, 0, "x");
    moveAxis(0, dy, "y");
    this.player.x = clamp(this.player.x, r, this.worldWidth - r); this.player.y = clamp(this.player.y, r, this.worldHeight - r);
    this.player.room = this.roomAt(this.player.x, this.player.y);
    if (this.host) { this.host.x = this.player.x; this.host.y = this.player.y; }
  }
  private solidAt(x: number, y: number, r: number) {
    return this.collisionBlockerAt(x, y, r) !== null;
  }
  private collisionBlockerAt(x: number, y: number, r: number) {
    const wallIndex = this.walls.findIndex(w => w.intact && circleRectOverlaps(x, y, r, w));
    if (wallIndex !== -1) return `wall #${wallIndex}`;
    const door = this.doors.find(d => d.state === "closed" && circleRectOverlaps(x, y, r, d));
    if (door) return `closed door ${door.id}`;
    const propIndex = this.props.findIndex(p => p.collider && this.propOverlapsActor(x, y, r, p));
    if (propIndex !== -1) return `furniture ${this.props[propIndex].kind} #${propIndex}`;
    return null;
  }
  private controlledRadius() {
    return this.host ? this.soldierRadius(this.host) : this.creatureRadius();
  }
  private creatureRadius() { return 17 * (0.75 + this.player.stage * 0.09); }
  private soldierRadius(soldier: Soldier) {
    return soldier.tier === 4 ? 18 : soldier.tier === 3 ? 15 : soldier.role ? 12 : 14;
  }
  private propRect(prop: Prop) {
    const quarterTurn = Math.abs(Math.sin(prop.rotation)) > 0.5;
    return { x: prop.x, y: prop.y, w: quarterTurn ? prop.h : prop.w, h: quarterTurn ? prop.w : prop.h };
  }
  private propOverlapsActor(x: number, y: number, radius: number, prop: Prop) {
    const rect = this.propRect(prop);
    return prop.kind === "tank" || prop.kind === "pod"
      ? circleEllipseOverlaps(x, y, radius, rect)
      : circleRectOverlaps(x, y, radius, rect);
  }
  private propRayFraction(ax: number, ay: number, bx: number, by: number, prop: Prop, padding = 0) {
    const rect = this.propRect(prop);
    return prop.kind === "tank" || prop.kind === "pod"
      ? segmentEllipseFraction(ax, ay, bx, by, rect, padding)
      : segmentRectFraction(ax, ay, bx, by, rect, padding);
  }
  private distanceToDoor(door: Door, point: { x: number; y: number }) {
    const dx = Math.max(Math.abs(point.x - door.x) - door.w / 2, 0);
    const dy = Math.max(Math.abs(point.y - door.y) - door.h / 2, 0);
    return Math.hypot(dx, dy);
  }
  private roomAt(x: number, y = this.player.y) {
    let nearest: Room | undefined, nearestDistance = Infinity;
    for (const room of this.rooms) {
      const dx = Math.max(room.x - x, 0, x - room.x - room.w);
      const dy = Math.max(room.y - y, 0, y - room.y - room.h);
      const distance = dx * dx + dy * dy;
      if (distance < nearestDistance) { nearest = room; nearestDistance = distance; }
    }
    return nearest?.id ?? 0;
  }

  private recenterCamera() {
    const camera = this.cameras.main;
    const target = this.host ?? this.player;
    camera.centerOn(target.x, target.y).startFollow(target, true, 0.12, 0.12).setDeadzone(28, 22);
  }

  private markCameraDebug(label: string) {
    if (this.cameraDebug && this.mode === "Extraction") this.cameraDebugPending = label;
  }

  private captureCameraDebug() {
    if (!this.cameraDebug || this.mode !== "Extraction") return;
    this.cameraDebugFrames++;
    const camera = this.cameras.main;
    const follow = (camera as Phaser.Cameras.Scene2D.Camera & { _follow: { x: number; y: number } | null })._follow;
    const actor = this.host ?? this.player;
    const actorType = this.host ? "HOST" : "CREATURE";
    const followType = follow === this.host && this.host ? "HOST" : follow === this.player ? "CREATURE" : follow ? "OTHER" : "NONE";
    const bounds = camera.getBounds();
    const wall = this.walls[0];
    const wallX = wall.x - wall.w / 2, wallY = wall.y - wall.h / 2;
    const screenPoint = (x: number, y: number) => ({
      x: camera.x + (x - camera.scrollX) * camera.zoomX,
      y: camera.y + (y - camera.scrollY) * camera.zoomY
    });
    const wallScreen = screenPoint(wallX, wallY);
    const aimScreen = screenPoint(this.aim.x, this.aim.y);
    const tendrilScreen = screenPoint(this.tendril.tipX, this.tendril.tipY);
    this.cameraDebugMarkers = { wall: wallScreen, aim: aimScreen, tendril: tendrilScreen };
    const pointer = this.input.activePointer;
    const mainDrawsWorld = (this.gfx.cameraFilter & camera.id) === 0;
    const uiDrawsHud = (this.uiGfx.cameraFilter & this.uiCamera.id) === 0;
    this.cameraDebugLive = [
      `CAMERA TRACE · F4 hide · Extraction seed ${this.seed} · post-render sample · magenta world corner vs fixed pink projection`,
      `Actor ${actorType} (${actor.x.toFixed(1)},${actor.y.toFixed(1)}) · follow ${followType} (${follow?.x.toFixed(1) ?? "—"},${follow?.y.toFixed(1) ?? "—"})`,
      `Main #${camera.id} scroll (${camera.scrollX.toFixed(1)},${camera.scrollY.toFixed(1)}) zoom (${camera.zoomX.toFixed(2)},${camera.zoomY.toFixed(2)}) bounds (${bounds.x.toFixed(1)},${bounds.y.toFixed(1)},${bounds.width.toFixed(1)},${bounds.height.toFixed(1)})`,
      `World gfx included=${mainDrawsWorld} filter=${this.gfx.cameraFilter} scrollFactor=(${this.gfx.scrollFactorX},${this.gfx.scrollFactorY}) · wall TL world (${wallX.toFixed(1)},${wallY.toFixed(1)}) screen (${wallScreen.x.toFixed(1)},${wallScreen.y.toFixed(1)})`,
      `HUD camera #${this.uiCamera.id} included=${uiDrawsHud} scroll (${this.uiCamera.scrollX.toFixed(1)},${this.uiCamera.scrollY.toFixed(1)}) zoom=${this.uiCamera.zoom.toFixed(2)} · pointer (${pointer.x.toFixed(1)},${pointer.y.toFixed(1)}) aim projects (${aimScreen.x.toFixed(1)},${aimScreen.y.toFixed(1)}) Δ(${(aimScreen.x - pointer.x).toFixed(1)},${(aimScreen.y - pointer.y).toFixed(1)})`,
      `Tendril ${this.tendril.active ? "active" : "idle"} tip world (${this.tendril.tipX.toFixed(1)},${this.tendril.tipY.toFixed(1)}) projects (${tendrilScreen.x.toFixed(1)},${tendrilScreen.y.toFixed(1)})`
    ];
    const label = this.cameraDebugPending ?? (this.cameraDebugFrames % 30 === 0 ? "WALK" : null);
    if (!label) return;
    this.cameraDebugPending = null;
    const record = `${label} @${this.elapsed.toFixed(2)}s · ${this.cameraDebugLive.slice(1).join(" · ")}`;
    this.cameraDebugHistory.unshift(record);
    this.cameraDebugHistory.length = Math.min(this.cameraDebugHistory.length, 4);
    console.info(`[Extraction camera] ${record}`);
  }

  private updateMapKnowledge(currentRoom: number) {
    for (const door of this.doors) {
      if ((door.roomA === currentRoom || door.roomB === currentRoom) && dist(door, this.player) < 220) {
        this.knownDoors.set(door.id, door.state);
      }
    }
  }

  private attack(heavy: boolean, x: number, y: number, drag: number) {
    if (this.host) {
      const h = this.host;
      if (h.role || h.disarmed || h.state === "dead") return;
      this.fireHostWeapon(h, x, y);
      return;
    }
    if (this.attackCooldown || this.melee) return;
    const dx = x - this.player.x, dy = y - this.player.y, length = Math.hypot(dx, dy) || 1;
    const range = heavy ? 142 + clamp(drag, 0, 150) * 0.62 : 78 + clamp(drag, 0, 150) * 0.68;
    this.melee = { x: this.player.x, y: this.player.y, angle: Math.atan2(dy, dx), range, elapsed: 0, duration: heavy ? 0.38 : 0.28, heavy, hit: new Set(), stopped: false };
    this.attackCooldown = heavy ? 0.75 : 0.34;
    this.playCue("lunge");
  }
  private fireHostWeapon(host: Soldier, x: number, y: number) {
    if (host.state === "reload" && host.timer > 0) return;
    if (host.ammo <= 0) { host.state = "reload"; host.timer = host.tier === 2 ? 3.2 : 1.6; host.ammo = host.maxAmmo; return; }
    host.state = "engage";
    this.hostExposure = 3.2;
    host.facing = Math.atan2(y - this.player.y, x - this.player.x);
    const type = host.tier === 2 ? "shotgun" : host.tier === 3 ? "flame" : host.tier === 4 ? "mech" : "pistol";
    host.ammo--;
    const origin = { x: this.player.x, y: this.player.y };
    if (type === "shotgun") {
      for (let i = -2; i <= 2; i++) this.spawnProjectile(origin, host.facing + i * 0.12, "host", host, 12, 500, "shotgun");
    } else if (type === "mech") {
      for (let i = -1; i <= 1; i++) this.spawnProjectile(origin, host.facing + i * 0.045, "host", host, 10, 570, "mech");
    } else if (type === "flame") {
      for (let i = -1; i <= 1; i++) this.spawnProjectile(origin, host.facing + i * 0.12, "host", host, 7, 280, "flame");
    } else this.spawnProjectile(origin, host.facing, "host", host, 24, 620, "pistol");
    this.addEffect(origin.x + Math.cos(host.facing) * 16, origin.y + Math.sin(host.facing) * 16, "muzzle", type === "flame" ? 0xff6a26 : 0xffe47d, host.facing, 0.13);
    this.recordSound(origin.x, origin.y, host.id, 4);
    this.playCue("gunshot");
  }
  private fireEnemyWeapon(enemy: Soldier, target: { x: number; y: number }) {
    if (enemy.bombWindup <= 0 && enemy.tier === 2 && this.random() < 0.12) {
      enemy.bombWindup = 4;
      this.smokes.push({ x: target.x, y: target.y, life: 10, radius: 74 });
      this.recordSound(enemy.x, enemy.y, enemy.id, 3);
      return;
    }
    if (enemy.bombWindup <= 0 && enemy.tier === 3 && this.random() < 0.08) {
      enemy.bombWindup = 6;
      this.poisons.push({ x: target.x, y: target.y, life: 8, radius: 64, warn: 1.2 });
      this.recordSound(enemy.x, enemy.y, enemy.id, 3);
      return;
    }
    if (enemy.ammo <= 0) {
      enemy.state = "reload"; enemy.timer = enemy.tier === 2 ? 3.2 : enemy.tier === 3 ? 5 : 1.6;
      enemy.ammo = enemy.maxAmmo;
      return;
    }
    const angle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
    enemy.facing = angle;
    const origin = { x: enemy.x, y: enemy.y };
    if (enemy.tier === 2) {
      enemy.ammo--;
      for (let i = -2; i <= 2; i++) this.spawnProjectile(origin, angle + i * 0.13, "enemy", enemy, 7, 450, "shotgun");
    } else if (enemy.tier === 3) {
      enemy.ammo -= 4;
      this.spawnProjectile(origin, angle + (this.random() - 0.5) * 0.12, "enemy", enemy, 4, 275, "flame");
    } else if (enemy.tier === 4) {
      enemy.ammo--;
      for (let i = -1; i <= 1; i++) this.spawnProjectile(origin, angle + i * 0.07, "enemy", enemy, 9, 560, "mech");
    } else {
      enemy.ammo--;
      this.spawnProjectile(origin, angle, "enemy", enemy, 8, 620, "pistol");
    }
    this.addEffect(origin.x + Math.cos(angle) * 16, origin.y + Math.sin(angle) * 16, "muzzle", enemy.tier === 3 ? 0xff6a26 : 0xffdf8c, angle, 0.13);
    this.recordSound(enemy.x, enemy.y, enemy.id, 4);
    this.playCue(enemy.tier === 3 ? "flame" : "gunshot");
  }
  private spawnProjectile(origin: { x: number; y: number }, angle: number, owner: Projectile["owner"], shooter: Soldier, damage: number, speed: number, weapon: Projectile["weapon"]) {
    const muzzle = { x: origin.x + Math.cos(angle) * 16, y: origin.y + Math.sin(angle) * 16 };
    this.projectiles.push({ ...muzzle, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: weapon === "flame" ? 0.8 : 1.25, owner, shooter: shooter.id, damage, size: weapon === "flame" ? 10 : weapon === "shotgun" ? 6 : 7, weapon });
  }
  private updateMelee(dt: number) {
    const attack = this.melee;
    if (!attack) return;
    attack.elapsed += dt;
    const extensionTime = attack.duration * 0.58;
    const progress = clamp(attack.elapsed / extensionTime, 0, 1);
    if (!attack.heavy && attack.elapsed <= extensionTime) {
      const step = Math.min(attack.range * 0.56 * dt / (attack.duration * 0.58), attack.range * 0.56 * (1 - (progress - dt / (attack.duration * 0.58))));
      this.movePlayer(Math.cos(attack.angle) * step, Math.sin(attack.angle) * step);
    }
    const offsets = attack.heavy ? [-0.48, -0.16, 0.16, 0.48] : [0];
    for (const offset of offsets) {
      const angle = attack.angle + offset;
      const endX = attack.x + Math.cos(angle) * attack.range * progress;
      const endY = attack.y + Math.sin(angle) * attack.range * progress;
      let wallFraction = 1;
      let wall: Wall | null = null;
      for (const candidate of this.walls) {
        if (!candidate.intact) continue;
        const hit = segmentRectFraction(attack.x, attack.y, endX, endY, candidate, 4);
        if (hit !== null && hit < wallFraction) { wallFraction = hit; wall = candidate; }
      }
      for (const prop of this.props) {
        if (!prop.collider) continue;
        const hit = this.propRayFraction(attack.x, attack.y, endX, endY, prop, 4);
        if (hit !== null && hit < wallFraction) wallFraction = hit;
      }
      let hitDoor: Door | null = null;
      for (const door of this.doors) {
        if (door.state !== "closed") continue;
        const hit = segmentRectFraction(attack.x, attack.y, endX, endY, door, 4);
        if (hit !== null && hit < wallFraction) { wallFraction = hit; hitDoor = door; }
      }
      const stopX = attack.x + (endX - attack.x) * wallFraction;
      const stopY = attack.y + (endY - attack.y) * wallFraction;
      this.breakBulbOnRay(attack.x, attack.y, stopX, stopY);
      for (const target of this.soldiers) {
        if (target.corpse || attack.hit.has(target.id)) continue;
        const radius = target.tier === 4 ? 21 : target.role ? 17 : 15;
        const hit = segmentCircleFraction(attack.x, attack.y, endX, endY, target.x, target.y, radius + (attack.heavy ? 17 : 11));
        if (hit === null || (wall && hit >= wallFraction - 0.001) || (hitDoor && hit >= wallFraction - 0.001)) continue;
        attack.hit.add(target.id);
        const damage = attack.heavy ? this.player.stage >= 5 ? 150 : 58 : 32;
        this.damageSoldier(target, damage, attack.angle);
        if (this.stageTrait.primary === 1 && !target.corpse) target.poison = 5;
      }
      if (wall && progress >= wallFraction && !attack.stopped) {
        attack.stopped = true;
        if (attack.heavy) {
          wall.intact = false;
          this.knownBreaches.add(this.walls.indexOf(wall));
          this.addEffect(wall.x, wall.y, "impact", 0xffa45d, angle, 0.28);
        } else {
          const pull = Math.min(26, dist(this.player, wall));
          this.movePlayer(Math.cos(angle) * pull, Math.sin(angle) * pull);
        }
      } else if (hitDoor && progress >= wallFraction && attack.heavy) {
        hitDoor.state = "destroyed"; hitDoor.hp = 0;
        this.addEffect(hitDoor.x, hitDoor.y, "impact", 0xffb56f, angle, 0.35);
        attack.stopped = true;
      }
    }
    if (attack.elapsed >= attack.duration) this.melee = null;
  }
  private updateProjectiles(dt: number) {
    for (const projectile of this.projectiles) {
      const ax = projectile.x, ay = projectile.y;
      const bx = ax + projectile.vx * dt, by = ay + projectile.vy * dt;
      let nearest = 1;
      let hitKind: "wall" | "door" | "bulb" | "actor" | null = null;
      let hitTarget: Soldier | Bulb | Wall | Door | null = null;
      for (const wall of this.walls) {
        if (!wall.intact) continue;
        const fraction = segmentRectFraction(ax, ay, bx, by, wall, projectile.size / 2);
        if (fraction !== null && fraction < nearest) { nearest = fraction; hitKind = "wall"; hitTarget = wall; }
      }
      for (const door of this.doors) {
        if (door.state !== "closed") continue;
        const fraction = segmentRectFraction(ax, ay, bx, by, door, projectile.size / 2);
        if (fraction !== null && fraction < nearest) { nearest = fraction; hitKind = "door"; hitTarget = door; }
      }
      for (const prop of this.props) {
        if (!prop.collider) continue;
        const fraction = this.propRayFraction(ax, ay, bx, by, prop, projectile.size / 2);
        if (fraction !== null && fraction < nearest) { nearest = fraction; hitKind = "wall"; hitTarget = prop as unknown as Wall; }
      }
      for (const bulb of this.bulbs) {
        if (!bulb.intact) continue;
        const fraction = segmentCircleFraction(ax, ay, bx, by, bulb.x, bulb.y, 12 + projectile.size / 2);
        if (fraction !== null && fraction < nearest) { nearest = fraction; hitKind = "bulb"; hitTarget = bulb; }
      }
      const actors: { x: number; y: number; radius: number; soldier: Soldier }[] = [];
      if (projectile.owner === "host") {
        for (const enemy of this.soldiers) if (!enemy.corpse && enemy.id !== projectile.shooter) actors.push({ x: enemy.x, y: enemy.y, radius: enemy.tier === 4 ? 19 : 14, soldier: enemy });
      } else if (this.host) actors.push({ x: this.player.x, y: this.player.y, radius: 15, soldier: this.host });
      else if (!this.venting) actors.push({ x: this.player.x, y: this.player.y, radius: 15, soldier: this.soldiers.find(s => s.id === projectile.shooter) ?? this.soldiers[0] });
      for (const actor of actors) {
        const fraction = segmentCircleFraction(ax, ay, bx, by, actor.x, actor.y, actor.radius + projectile.size / 2);
        if (fraction !== null && fraction < nearest) { nearest = fraction; hitKind = "actor"; hitTarget = actor.soldier; }
      }
      projectile.x = ax + (bx - ax) * nearest;
      projectile.y = ay + (by - ay) * nearest;
      projectile.life -= dt;
      if (hitKind) {
        if (hitKind === "bulb" && hitTarget) this.breakBulb(hitTarget as Bulb);
        else if (hitKind === "actor" && hitTarget) {
          const target = hitTarget as Soldier;
          if (projectile.owner === "host") this.damageSoldier(target, projectile.damage, Math.atan2(projectile.vy, projectile.vx));
          else if (this.host && target === this.host) {
            target.hp -= projectile.damage;
            this.addEffect(this.player.x, this.player.y, "impact", 0xff6b50, Math.atan2(projectile.vy, projectile.vx), 0.18);
            if (target.hp <= 0) this.destroyHost();
          } else if (!this.host && target.id === projectile.shooter) {
            this.player.hp -= projectile.damage;
            this.addEffect(this.player.x, this.player.y, "impact", 0xff6b50, Math.atan2(projectile.vy, projectile.vx), 0.18);
          }
        } else if (hitKind === "wall") {
          const wall = hitTarget as Wall;
          this.addEffect(projectile.x, projectile.y, "impact", projectile.weapon === "flame" ? 0xff6a26 : 0xffe17a, Math.atan2(projectile.vy, projectile.vx), 0.2);
        }
        projectile.life = 0;
      } else {
        if (projectile.weapon === "flame" && this.random() < 0.8) this.addEffect(projectile.x, projectile.y, "impact", 0xff6a26, Math.atan2(projectile.vy, projectile.vx), 0.12);
        if (projectile.x < 0 || projectile.y < 0 || projectile.x > this.worldWidth || projectile.y > this.worldHeight) projectile.life = 0;
      }
    }
    this.projectiles = this.projectiles.filter(projectile => projectile.life > 0);
  }
  private pointOnRay(p: { x: number; y: number }, ax: number, ay: number, bx: number, by: number, radius: number) {
    return segmentCircleFraction(ax, ay, bx, by, p.x, p.y, radius) !== null;
  }
  private breakBulbOnRay(ax: number, ay: number, bx: number, by: number) {
    let nearest: Bulb | null = null, nearestFraction = 1;
    for (const bulb of this.bulbs) {
      if (!bulb.intact) continue;
      const fraction = segmentCircleFraction(ax, ay, bx, by, bulb.x, bulb.y, 14);
      if (fraction !== null && fraction < nearestFraction) { nearest = bulb; nearestFraction = fraction; }
    }
    if (nearest) this.breakBulb(nearest);
  }
  private breakBulb(bulb: Bulb) {
    if (!bulb.intact) return;
    bulb.intact = false; this.recordSound(bulb.x, bulb.y, -1, 4);
    this.addEffect(bulb.x, bulb.y, "impact", 0xffc36c, 0, 0.35);
    this.playCue("bulb");
  }
  private damageSoldier(e: Soldier, damage: number, direction = 0) {
    if (e.corpse) return;
    e.hp -= damage;
    e.hitFlash = 0.2; e.healthFlash = 1.7;
    e.recoilX += Math.cos(direction) * 10; e.recoilY += Math.sin(direction) * 10;
    e.vx += Math.cos(direction) * 38; e.vy += Math.sin(direction) * 38;
    this.addEffect(e.x + Math.cos(direction) * 12, e.y + Math.sin(direction) * 12, "impact", 0x9f2020, direction, 0.22);
    if (this.infernal > 0) {
      e.burn = Math.max(e.burn, 3);
      e.burnTimer = Math.max(e.burnTimer, 6);
    }
    const limbs: Limb[] = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"];
    const roll = this.random();
    const limb = limbs[Math.floor(this.random() * limbs.length)];
    const severity = roll < 0.58 ? 1 : roll < 0.88 ? 2 : 3;
    const labels = ["minor injury", "severe injury", "critical injury"];
    e.limb[limb] = { injury: labels[severity - 1], severity, lost: severity === 3 && (limb === "leftArm" || limb === "rightArm" || limb === "leftLeg" || limb === "rightLeg") && this.random() < 0.25 };
    e.bleedRate = Math.max(e.bleedRate, severity === 1 ? 0.08 : severity === 2 ? 0.28 : 0.7);
    e.fear = Math.min(100, e.fear + damage * (severity === 3 ? 0.75 : 0.35));
    e.heartRate = Math.min(180, 72 + e.fear * 0.9);
    const unusableArms = (["leftArm", "rightArm"] as Limb[]).filter(name => e.limb[name].severity >= 2).length === 2;
    if (unusableArms) {
      e.disarmed = true;
      e.reloadWindup = 0; e.bombWindup = 0;
      e.state = "flee"; e.timer = 5; e.fear = 100;
    }
    if (e.hp <= 0) {
      e.corpse = true; e.state = "dead"; e.hp = 0; e.disarmed = false;
      this.addEffect(e.x, e.y, "collapse", 0xe9a06a, direction, 0.52);
      this.playCue("hit");
      if (this.alarmCaller === e) { this.alarmCaller = null; this.alarm = 0; }
      return;
    }
    if (this.random() < 0.45) { e.disarmed = true; e.state = "flee"; e.timer = 4; }
    else e.state = "investigate";
    e.lastSeen = { x: this.host ? this.player.x : this.player.x, y: this.host ? this.player.y : this.player.y };
    e.alertAt = 0;
    this.playCue("hit");
    if (this.stageTrait.primary === 1) e.poison = 5;
  }

  private updateDoors(dt: number) {
    for (const door of this.doors) {
      door.battering = 0;
      if (door.state !== "closed") continue;
      const nearby = this.soldiers.find(enemy =>
        !enemy.corpse && !enemy.unconscious && !enemy.disarmed && this.distanceToDoor(door, enemy) < 24
      );
      if (!nearby) continue;
      if (!door.secured) {
        door.state = "open";
        this.addEffect(door.x, door.y, "impact", 0xc4c8bd, nearby.facing, 0.18);
        continue;
      }
      nearby.state = "wait"; nearby.timer = 0.55;
      door.battering = 1;
      door.hp = Math.max(0, door.hp - dt * 22);
      if (door.hp <= 0) {
        door.state = "destroyed";
        this.addEffect(door.x, door.y, "impact", 0xffad66, nearby.facing, 0.4);
      }
    }
  }

  private updateTendril(dt: number) {
    if (!this.tendril.active) { this.tendril.target = null; return; }
    const dx = this.aim.x - this.player.x, dy = this.aim.y - this.player.y;
    const distance = Math.hypot(dx, dy);
    const maxReach = 220;
    if (distance > maxReach) {
      const angle = Math.atan2(dy, dx);
      this.tendril.tipX = this.player.x + Math.cos(angle) * maxReach;
      this.tendril.tipY = this.player.y + Math.sin(angle) * maxReach;
    } else {
      this.tendril.tipX = this.aim.x; this.tendril.tipY = this.aim.y;
    }
    const target = this.soldiers.find(e =>
      e.corpse && !e.consumed && this.exploredRooms.has(this.roomAt(e.x, e.y)) &&
      Math.hypot(e.x - this.tendril.tipX, e.y - this.tendril.tipY) < 44 &&
      this.lineClear(this.player.x, this.player.y, e.x, e.y)
    ) ?? null;
    this.tendril.target = target;
    if (target) {
      this.tendril.latch += dt;
      if (this.tendril.latch >= 0.12) {
        this.host = target; this.mainBody = { x: this.player.x, y: this.player.y };
        this.player.x = target.x; this.player.y = target.y;
        this.player.vx = 0; this.player.vy = 0;
        target.corpse = false; target.unconscious = false; target.hp = Math.max(30, target.hp);
        target.state = "hesitate"; target.timer = 1.7; target.fear = 0;
        this.tendril.active = false; this.tendril.target = null; this.tendril.latch = 0;
        this.xPressLock = 0.65;
        this.recenterCamera();
        this.markCameraDebug("POSSESSION");
      }
    } else this.tendril.latch = 0;
  }

  private updateSoldiers(dt: number) {
    const playerPos = this.venting ? null : this.player;
    this.doorReservations.clear();
    this.updateSquads(dt);
    for (const drop of this.bloodDrops) {
      if (!this.exploredRooms.has(drop.room)) continue;
      const visible = this.roomAt(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y) === drop.room;
      if (!visible && !this.exploredRooms.has(drop.room)) continue;
      this.gfx.fillStyle(0x7d201d, clamp(drop.life / 18, 0, 0.72)); this.gfx.fillCircle(drop.x, drop.y, 2.2);
    }
    for (const e of this.soldiers) {
      if (this.introActive && e.tier > 0) continue;
      if (!e.corpse) {
        e.bombWindup = Math.max(0, e.bombWindup - dt);
        e.dialogueAt = Math.max(0, e.dialogueAt - dt);
        e.emotion = e.fear >= 70 ? "Scared" : e.suspicion >= 0.28 ? "Cautious" : e.state === "wait" ? "Confused" : "Confident";
        e.bleedRate = Math.max(0, e.bleedRate);
        e.blood = Math.max(0, e.blood - e.bleedRate * dt);
        e.heartRate += ((72 + e.fear * 0.9) - e.heartRate) * Math.min(1, dt * 0.12);
        e.fear = Math.max(0, e.fear - dt * (e.state === "flee" ? 1.2 : 2));
        if (e.burnTimer > 0) {
          e.burnTimer = Math.max(0, e.burnTimer - dt);
          e.hp -= e.burn * dt;
          if (this.random() < dt * 6) this.addEffect(e.x + (this.random() - 0.5) * 10, e.y + (this.random() - 0.5) * 10, "impact", 0xff7028, 0, 0.12);
          if (e.hp <= 0) {
            e.corpse = true; e.state = "dead"; e.hp = 0; e.bleedRate = 0;
            this.addEffect(e.x, e.y, "collapse", 0xe9a06a, e.facing, 0.52);
          }
        }
        e.bloodDropTimer -= dt;
        if (e.bleedRate > 0 && e.bloodDropTimer <= 0) {
          e.bloodDropTimer = 0.24 + this.random() * 0.18;
          const room = this.roomAt(e.x, e.y);
          if (this.exploredRooms.has(room)) {
            this.bloodDrops.push({ x: e.x + (this.random() - 0.5) * 8, y: e.y + (this.random() - 0.5) * 8, life: 18, room });
            if (this.bloodDrops.length > 160) this.bloodDrops.shift();
          }
        }
        if (e.blood <= 30 && !e.unconscious) {
          e.unconscious = true; e.state = "unconscious"; e.disarmed = true;
          e.reloadWindup = 0; e.bombWindup = 0;
        }
        if (e.blood <= 0) {
          e.corpse = true; e.state = "dead"; e.hp = 0; e.bleedRate = 0;
          this.addEffect(e.x, e.y, "collapse", 0xe9a06a, e.facing, 0.52);
        }
      }
      if (e.corpse) continue;
      e.timer = Math.max(0, e.timer - dt);
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.healthFlash = Math.max(0, e.healthFlash - dt);
      e.recoilX *= Math.max(0, 1 - dt * 12); e.recoilY *= Math.max(0, 1 - dt * 12);
      e.vx *= Math.max(0, 1 - dt * 5); e.vy *= Math.max(0, 1 - dt * 5);
      if (e.state === "unconscious") continue;
      if (e === this.host) {
        if (e.state === "reload" && !e.timer) e.state = "hesitate";
        continue;
      }
      if (e.poison > 0) {
        e.poison -= dt;
        if (this.random() < dt * 0.25) this.damageSoldier(e, 1);
        for (const other of this.soldiers) if (!other.corpse && other !== e && dist(e, other) < 38 && this.random() < dt * 0.2) other.poison = Math.max(other.poison, 3);
      }
      if (e.corpse) continue;
      if (e.state === "reload") { if (!e.timer) e.state = e.lastSeen ? "investigate" : "patrol"; continue; }
      if (e.state === "hesitate") {
        if (!e.timer) e.state = e.lastSeen ? "investigate" : "patrol";
        else { e.facing += (this.random() - 0.5) * dt * 0.8; continue; }
      }
      if (e.tier === 0) {
        if (playerPos && dist(e, playerPos) < 190) this.wanderAway(e, playerPos, dt);
        continue;
      }
      if (e.state === "flee") {
        if (playerPos) this.wanderAway(e, playerPos, dt);
        if (!e.timer) e.state = e.lastSeen ? "investigate" : "patrol";
        continue;
      }
      if (!playerPos) continue;
      const distance = dist(e, playerPos), targetRoom = this.roomAt(playerPos.x, playerPos.y);
      const bulb = this.bulbs[targetRoom];
      const light = bulb?.intact && !bulb.blackout && !this.blackout && dist(bulb, playerPos) < 245 ? 1 : 0.18;
      const face = Math.atan2(playerPos.y - e.y, playerPos.x - e.x);
      const coneDiff = Math.abs(Phaser.Math.Angle.Wrap(face - e.facing));
      const hasLine = this.lineClear(e.x, e.y, playerPos.x, playerPos.y);
      const flashlight = hasLine && distance < (e.tier === 4 ? 420 : 320) && coneDiff < (e.tier === 4 ? 0.95 : 0.68);
      const normalView = hasLine && distance < (light > 0.5 ? 235 : 115) && coneDiff < 1.08;
      const concealedBySmoke = this.smokes.some(cloud => dist(e, cloud) < cloud.radius || dist(playerPos, cloud) < cloud.radius);
      const visible = (normalView || flashlight) && !concealedBySmoke;
      if (visible && (!this.host || this.hostExposure > 0)) {
        const previousSuspicion = e.suspicion;
        const distanceFactor = clamp(1 - distance / 390, 0.2, 1);
        const facingFactor = flashlight ? 1.55 : coneDiff < 0.55 ? 1 : 0.62;
        const lightFactor = light > 0.5 ? 1 : 0.38;
        e.suspicion = Math.min(1, e.suspicion + dt * (0.32 + distanceFactor * facingFactor * lightFactor));
        if (previousSuspicion < 0.28 && e.suspicion >= 0.28) this.playCue("near");
        if (e.suspicion > 0 && e.suspicion < 0.28 && e.state === "patrol") e.state = "wait";
        if (e.suspicion >= 0.28 && e.state !== "alerted" && e.state !== "engage") e.state = "investigate";
        e.lastSeen = { x: playerPos.x, y: playerPos.y };
        if (e.suspicion >= 1 && e.state !== "alerted" && e.state !== "engage") this.confirmAlert(e, playerPos);
      } else {
        const previousSuspicion = e.suspicion;
        e.suspicion = Math.max(0, e.suspicion - dt * 0.38);
        if (previousSuspicion >= 0.28 && e.suspicion < 0.28 && e.lastSeen && e.state === "wait") e.state = "investigate";
        if (this.host && visible && distance < 150 && e.state === "patrol") {
          e.state = "hesitate"; e.timer = 1.1; e.facing = face;
        }
      }
      if (this.soundAt && this.soundAt.time > 0 && this.soundOwner !== e.id && dist(e, this.soundAt) < 440 && e.state !== "alerted" && e.state !== "engage") {
        e.state = "investigate"; e.lastSeen = { x: this.soundAt.x, y: this.soundAt.y };
      }
      const alerted = e.state === "alerted" || e.state === "engage";
      if (alerted) {
        const target = visible ? playerPos : e.lastSeen ?? playerPos;
        e.facing = Math.atan2(target.y - e.y, target.x - e.x);
        if (!this.host && visible && !this.alarmCaller) { this.alarmCaller = e; this.alarm = 0; this.playCue("alarm"); }
        if (distance < (e.tier === 2 ? 235 : e.tier === 3 ? 185 : 310) && !e.disarmed) {
          e.alertAt += dt;
          const fireDelay = e.tier === 3 ? 0.32 : e.tier === 2 ? 0.95 : 0.82;
          if (e.alertAt >= fireDelay) {
            e.alertAt = 0;
            const aim = visible ? playerPos : e.lastSeen ?? playerPos;
            if (this.lineClear(e.x, e.y, aim.x, aim.y)) this.fireEnemyWeapon(e, aim);
          }
        }
      } else if (e.state === "investigate" || e.state === "regroup") {
        const target = e.lastSeen;
        if (target) {
          const targetDistance = dist(e, target);
          e.facing = Math.atan2(target.y - e.y, target.x - e.x);
          if (targetDistance > 22) this.moveSoldier(e, Math.cos(e.facing) * 42 * dt, Math.sin(e.facing) * 42 * dt);
          else if (!e.timer) { e.state = e.squad ? "regroup" : "wait"; e.timer = 1.6; }
          if (e.state === "wait" && !e.timer) { e.lastSeen = null; e.state = "patrol"; }
        }
      } else if (e.state === "wait") {
        if (!e.timer) e.state = e.squad ? "regroup" : "patrol";
        else e.facing += (this.random() - 0.5) * dt * 0.5;
      } else if (!e.squad) {
        if (!e.timer) { e.timer = 1.2 + this.random() * 2; e.facing += (this.random() - 0.5) * 1.8; }
        this.moveSoldier(e, Math.cos(e.facing) * 15 * dt, Math.sin(e.facing) * 15 * dt);
      }
    }
    if (this.soundAt) { this.soundAt.time -= dt; if (this.soundAt.time <= 0) this.soundAt = null; }
  }
  private updateSquads(dt: number) {
    for (const squad of this.squads) {
      const members = squad.members.map(id => this.soldiers.find(guard => guard.id === id)).filter((guard): guard is Soldier => !!guard && !guard.corpse);
      for (const id of squad.members) {
        const member = this.soldiers.find(guard => guard.id === id);
        if (!member) continue;
        if (member.corpse && !member.bodyAcknowledged) {
          const witness = members.find(guard => dist(guard, member) < 150 && this.lineClear(guard.x, guard.y, member.x, member.y));
          if (witness) {
            member.bodyAcknowledged = true;
            witness.state = "wait"; witness.timer = 2.2; witness.fear = Math.min(100, witness.fear + 38);
            witness.dialogue = "Stay where I can see you."; witness.dialogueAt = 3;
            this.addEffect(member.x, member.y, "collapse", 0xffb56f, witness.facing, 0.4);
          } else if (!member.missingAcknowledged) {
            member.missingAcknowledged = true;
            const caller = members.find(guard => !guard.missingAcknowledged);
            if (caller) {
              caller.dialogue = "Vale? Check in."; caller.dialogueAt = 3;
              caller.state = "wait";
              caller.timer = 2.4;
              caller.fear = Math.min(100, caller.fear + 20);
              caller.lastSeen = { x: member.x, y: member.y };
            }
          }
        }
      }
      if (members.length < 2) { squad.inspector = null; continue; }
      if (!squad.inspector && this.mode === "First Hunt" && this.elapsed >= squad.nextPeel && !members.some(guard => guard.state === "alerted" || guard.state === "engage")) {
        const inspector = members[members.length - 1];
        squad.inspector = inspector.id;
        const room = this.rooms[2];
        squad.inspectTarget = { x: room.x + 82, y: room.y + room.h / 2 };
        squad.nextPeel = this.elapsed + 24;
        inspector.state = "investigate"; inspector.lastSeen = squad.inspectTarget; inspector.timer = 0;
        for (const guard of members) if (guard !== inspector && guard.state === "patrol") guard.state = "wait", guard.timer = 3.2;
      }
      if (squad.inspector !== null) {
        const inspector = members.find(guard => guard.id === squad.inspector);
        if (!inspector || !squad.inspectTarget) { squad.inspector = null; continue; }
        const target = squad.inspectTarget;
        if (inspector.state === "investigate" && dist(inspector, target) < 34) {
          inspector.state = "wait"; inspector.timer = Math.max(inspector.timer, 2.1);
        } else if (inspector.state === "wait" && !inspector.timer) {
          inspector.state = "regroup";
          const home = squad.route[(squad.waypoint + inspector.slot) % squad.route.length];
          inspector.lastSeen = { x: home.x + (inspector.slot - 1) * 28, y: home.y + (inspector.slot - 1) * 22 };
        } else if (inspector.state === "regroup" && inspector.lastSeen && dist(inspector, inspector.lastSeen) < 30) {
          inspector.state = "patrol"; inspector.lastSeen = null; squad.inspector = null; squad.inspectTarget = null;
          squad.pause = 1.1; continue;
        }
        for (const guard of members) if (guard.id !== squad.inspector && guard.state === "wait" && !guard.timer) guard.timer = 0.8;
        continue;
      }
      if (members.some(guard => guard.state === "alerted" || guard.state === "engage")) {
        const known = members.find(guard => guard.lastSeen)?.lastSeen;
        if (known) for (const guard of members) if (guard.state === "patrol" || guard.state === "wait") {
          guard.state = "investigate"; guard.lastSeen = { ...known };
        }
        continue;
      }
      if (squad.pause > 0) { squad.pause = Math.max(0, squad.pause - dt); continue; }
      const point = squad.route[squad.waypoint];
      const offsets = [{ x: -26, y: -18 }, { x: 28, y: -12 }, { x: 0, y: 30 }];
      for (const guard of members) {
        if (guard.state !== "patrol") continue;
        const offset = offsets[guard.slot % offsets.length];
        const target = { x: point.x + offset.x, y: point.y + offset.y };
        const angle = Math.atan2(target.y - guard.y, target.x - guard.x);
        guard.facing += Phaser.Math.Angle.Wrap(angle - guard.facing) * Math.min(1, dt * 2.5);
        if (dist(guard, target) > 18) this.moveSoldier(guard, Math.cos(angle) * 36 * dt, Math.sin(angle) * 36 * dt);
      }
      const leader = members[0], leaderTarget = { x: point.x + offsets[leader.slot % offsets.length].x, y: point.y + offsets[leader.slot % offsets.length].y };
      if (dist(leader, leaderTarget) < 20 && members.every(guard => guard.state !== "patrol" || dist(guard, { x: point.x + offsets[guard.slot % offsets.length].x, y: point.y + offsets[guard.slot % offsets.length].y }) < 48)) {
        squad.waypoint = (squad.waypoint + 1) % squad.route.length;
        squad.pause = 0.55 + this.random() * 0.65;
      }
    }
  }
  private confirmAlert(caller: Soldier, location: { x: number; y: number }) {
    caller.state = "alerted"; caller.suspicion = 1; caller.lastSeen = { ...location }; caller.alertAt = 0;
    if (!this.alarmCaller) { this.alarmCaller = caller; this.alarm = 0; this.playCue("alarm"); }
    const squad = this.squads.find(group => group.id === caller.squad);
    if (squad) for (const id of squad.members) {
      const teammate = this.soldiers.find(guard => guard.id === id);
      if (teammate && teammate !== caller && !teammate.corpse && dist(teammate, caller) < 420) {
        teammate.state = "investigate"; teammate.lastSeen = { ...location };
      }
    }
  }
  private moveSoldier(e: Soldier, dx: number, dy: number) {
    const from = this.roomAt(e.x, e.y), to = this.roomAt(e.x + dx, e.y + dy);
    if (from !== to) {
      const key = `${Math.min(from, to)}:${Math.max(from, to)}`;
      const reservation = this.doorReservations.get(key);
      if (reservation !== undefined && reservation !== e.id) return;
      this.doorReservations.set(key, e.id);
    }
    let targetX = e.x + dx + e.vx * (dx || dy ? 0.018 : 0), targetY = e.y + dy + e.vy * (dx || dy ? 0.018 : 0);
    for (const other of this.soldiers) {
      if (other === e || other.corpse || dist({ x: targetX, y: targetY }, other) >= 19) continue;
      const away = Math.atan2(e.y - other.y, e.x - other.x);
      const step = Math.hypot(dx, dy);
      targetX = e.x + Math.cos(away) * step; targetY = e.y + Math.sin(away) * step;
    }
    if (!this.solidAt(targetX, e.y, 10)) e.x = targetX;
    if (!this.solidAt(e.x, targetY, 10)) e.y = targetY;
  }
  private wanderAway(e: Soldier, p: { x: number; y: number }, dt: number) {
    const a = Math.atan2(e.y - p.y, e.x - p.x); e.facing = a; this.moveSoldier(e, Math.cos(a) * 50 * dt, Math.sin(a) * 50 * dt);
  }
  private updateAlarms(dt: number) {
    if (this.alarmCaller) {
      this.alarm += dt;
      if (this.alarm >= BALANCE.alarmSeconds) { this.alarmCaller = null; this.alarm = 0; if (!this.waveSpawned) this.reinforcement = BALANCE.reinforcementsSeconds; }
    }
    if (this.reinforcement > 0) {
      this.reinforcement -= dt;
      if (this.reinforcement <= 0 && !this.waveSpawned) {
        this.waveSpawned = true;
        const room = this.rooms[0];
        const e = this.newSoldier(room.x + 54, room.y + room.h / 2, 2, 2); e.state = "investigate"; e.alertAt = 0;
        e.lastSeen = this.alarmCaller ? { ...this.alarmCaller } : { x: room.x + 100, y: room.y + 120 };
        this.soldiers.push(e);
      }
    }
  }
  private updateGas(dt: number) {
    for (const g of this.gas) {
      g.life -= dt; g.warn -= dt;
      if (g.warn <= 0 && dist(g, this.player) < 76 && !this.host) this.player.hp -= dt * 6;
    }
    this.gas = this.gas.filter(g => g.life > 0);
    for (const cloud of this.smokes) cloud.life -= dt;
    this.smokes = this.smokes.filter(cloud => cloud.life > 0);
    for (const cloud of this.poisons) {
      cloud.life -= dt; cloud.warn = Math.max(0, cloud.warn - dt);
      if (cloud.warn <= 0) {
        const actor = this.host ?? this.player;
        if (dist(actor, cloud) < cloud.radius && this.lineClear(actor.x, actor.y, cloud.x, cloud.y)) {
          if (this.host) this.host.hp -= dt * 7;
          else this.player.hp -= dt * 7;
        }
      }
    }
    this.poisons = this.poisons.filter(cloud => cloud.life > 0);
  }
  private updateHover() {
    const point = this.cameras.main.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y);
    const controlledRoom = this.roomAt(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y);
    const candidate = this.soldiers.find(e => {
      if (e.corpse || this.roomAt(e.x, e.y) !== controlledRoom) return false;
      if (dist(e, point) >= 22 || this.smokes.some(cloud => dist(e, cloud) < cloud.radius)) return false;
      return this.lineClear(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y, e.x, e.y);
    });
    this.hoverSoldier = candidate ?? null;
  }

  private updateObjective() {
    this.remaining = this.soldiers.filter(e => e.tier > 0 && !e.corpse).length;
    if (this.mode !== "Sandbox" && this.mode !== "Survival" && this.remaining === 0 && this.reinforcement <= 0) this.gameOver = "EXTRACTION COMPLETE";
  }
  private applyEvolution() {
    const stage = [...BALANCE.stageBiomass].reduce((n, threshold, i) => this.player.biomass >= threshold ? i : n, 0);
    if (stage !== this.player.stage) { this.player.stage = stage; this.player.maxHp = BALANCE.creatureHp[stage]; this.player.hp = Math.min(this.player.maxHp, this.player.hp + 20); }
  }
  private useTrait(which: number | null) {
    if (which === null) return;
    if (which === 0) {
      const center = this.roomAt(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y);
      const nearby = new Set([center]);
      for (const door of this.doors) {
        if (door.roomA === center) nearby.add(door.roomB);
        if (door.roomB === center) nearby.add(door.roomA);
      }
      for (const b of this.bulbs) if (b.intact && nearby.has(b.room)) b.blackout = 8;
      this.blackoutCue = 2;
      this.traitCooldown.primary = 18;
    }
    if (which === 2) { this.transform = 15; this.traitCooldown.primary = 30; }
    if (which === 1) { this.soldiers.filter(e => !e.corpse && dist(e, this.player) < 180).forEach(e => e.poison = 5); this.traitCooldown.primary = 35; }
  }
  private enterInfernalForm() {
    if (this.infernalCooldown > 0 || this.infernal > 0) return;
    this.infernal = 12;
    this.infernalCooldown = 24;
    this.directionalCaption = "INFERNAL FORM";
    this.directionalCaptionAt = 2;
  }
  private releaseHost(reason: "VOLUNTARY RELEASE" | "HOST DESTROYED") {
    if (!this.host) return;
    if (!this.host.corpse) { this.host.state = "hesitate"; this.host.timer = 1.2; }
    this.player.x = this.mainBody.x; this.player.y = this.mainBody.y; this.player.vx = 0; this.player.vy = 0; this.host = null;
    this.recenterCamera();
    this.markCameraDebug(reason);
  }
  private destroyHost() {
    if (!this.host) return;
    const destroyed = this.host;
    destroyed.corpse = true; destroyed.state = "dead"; destroyed.hp = 0;
    this.addEffect(destroyed.x, destroyed.y, "collapse", 0xaaa79a, destroyed.facing, 0.45);
    this.releaseHost("HOST DESTROYED");
  }
  private lineClear(ax: number, ay: number, bx: number, by: number) {
    return !this.walls.some(w => w.intact && segmentRectFraction(ax, ay, bx, by, w) !== null)
      && !this.doors.some(d => d.state === "closed" && segmentRectFraction(ax, ay, bx, by, d) !== null)
      && !this.props.some(p => p.collider && this.propRayFraction(ax, ay, bx, by, p) !== null);
  }

  private recordSound(x: number, y: number, owner: number, time: number) {
    this.soundAt = { x, y, time };
    this.soundOwner = owner;
    if (this.soundMuted) {
      const dx = x - (this.host?.x ?? this.player.x), dy = y - (this.host?.y ?? this.player.y);
      const horizontal = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "east" : "west") : (dy > 0 ? "south" : "north");
      this.directionalCaption = `gunfire beyond the ${horizontal} door`;
      this.directionalCaptionAt = 2.5;
    }
  }
  private addEffect(x: number, y: number, kind: CombatEffect["kind"], color: number, angle: number, life: number) {
    this.effects.push({ x, y, kind, color, angle, life, maxLife: life });
  }
  private updateEffects(dt: number) {
    this.effects = this.effects.filter(effect => (effect.life -= dt) > 0);
  }
  private updateBloodDrops(dt: number) {
    for (const drop of this.bloodDrops) drop.life -= dt;
    this.bloodDrops = this.bloodDrops.filter(drop => drop.life > 0);
  }
  private initAudio() {
    if (this.audio || typeof window === "undefined" || !window.AudioContext) return;
    this.audio = new window.AudioContext();
  }
  private playCue(cue: "lunge" | "near" | "hit" | "gunshot" | "flame" | "bulb" | "alarm") {
    const audio = this.audio;
    if (!audio || audio.state === "closed") return;
    if (audio.state === "suspended") void audio.resume();
    const now = audio.currentTime;
    const notes: Record<typeof cue, [number, number, OscillatorType, number]> = {
      lunge: [170, 95, "triangle", 0.075], near: [460, 340, "triangle", 0.12], hit: [240, 110, "square", 0.09],
      gunshot: [105, 55, "square", 0.11], flame: [380, 210, "sawtooth", 0.13],
      bulb: [720, 190, "triangle", 0.16], alarm: [540, 760, "square", 0.24]
    };
    const [start, end, type, duration] = notes[cue];
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(start, now); oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(0.0001, now); gain.gain.exponentialRampToValueAtTime(0.045, now + 0.012); gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(now); oscillator.stop(now + duration);
  }

  private drawGame() {
    const g = this.gfx;
    this.drawHud();
    for (const room of this.rooms) {
      const b = this.bulbs[room.id], lit = b?.intact && !b.blackout && !this.blackout;
      const explored = this.exploredRooms.has(room.id);
      const visible = room.id === this.roomAt(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y);
      g.fillStyle(visible ? COLORS.floor : explored ? 0x1a2020 : 0x090c0d, explored ? 1 : 0.96);
      g.fillRect(room.x + 8, room.y + 8, room.w - 16, room.h - 16);
      if (lit) { g.fillStyle(0xd49d62, 0.14); g.fillCircle(b!.x, b!.y + 98, 148); }
      g.lineStyle(1, 0x536060, 0.4);
      for (let yy = room.y + 40; yy < room.y + room.h - 12; yy += 38) g.lineBetween(room.x + 12, yy, room.x + room.w - 12, yy);
      g.lineStyle(2, 0x515b59, 0.42);
      for (let xx = room.x + 42; xx < room.x + room.w - 12; xx += 64) g.lineBetween(xx, room.y + 12, xx, room.y + room.h - 12);
      if (this.mode === "Extraction" || this.mode === "Survival") {
        g.fillStyle(0x9b6b48, 0.75); g.fillRect(room.x + 18, room.y + 16, 38, 6);
        g.fillStyle(0x161b1c, 0.75); g.fillRect(room.x + room.w - 56, room.y + 15, 40, 10);
      }
    }
    for (const w of this.walls) if (w.intact) {
      g.fillStyle(0x121819, 0.8); g.fillRect(w.x - w.w / 2 + 5, w.y - w.h / 2 + 6, w.w, w.h);
      g.fillStyle(COLORS.wall, 1); g.fillRoundedRect(w.x - w.w / 2, w.y - w.h / 2, w.w, w.h, 3);
      g.lineStyle(1, 0xb5b39f, 0.3); g.strokeRect(w.x - w.w / 2, w.y - w.h / 2, w.w, w.h);
      g.lineStyle(1, 0x2a3434, 0.7);
      if (w.w > w.h) g.lineBetween(w.x - w.w / 2 + 4, w.y, w.x + w.w / 2 - 4, w.y);
      else g.lineBetween(w.x, w.y - w.h / 2 + 4, w.x, w.y + w.h / 2 - 4);
    }
    for (const door of this.doors) {
      if (door.state === "destroyed") continue;
      if (door.state === "closed") {
        g.fillStyle(door.secured ? 0x7b5a48 : 0x7b8580, 1);
        g.fillRoundedRect(door.x - door.w / 2, door.y - door.h / 2, door.w, door.h, 3);
        g.lineStyle(2, door.secured ? 0xffad66 : 0xbac2bc, 0.9);
        g.strokeRect(door.x - door.w / 2, door.y - door.h / 2, door.w, door.h);
        if (door.secured) { g.fillStyle(0xffc66d, 1); g.fillRect(door.x - 3, door.y - 3, 6, 6); }
      } else {
        g.lineStyle(2, 0x8fc7a9, 0.72);
        g.strokeRect(door.x - door.w / 2, door.y - door.h / 2, door.w, door.h);
      }
      if (door.battering > 0) {
        g.fillStyle(0xff9a5c, 1); g.fillRect(door.x - door.w / 2, door.y - door.h / 2 - 8, door.w * clamp(door.hp / door.maxHp, 0, 1), 3);
        this.text(door.x, door.y - 18, "BATTERING", 9, "#ffb56f", "center");
      }
    }
    for (const prop of this.props) {
      if (!this.exploredRooms.has(this.roomAt(prop.x, prop.y))) continue;
      const rect = this.propRect(prop);
      if (prop.kind === "tank" || prop.kind === "pod") {
        g.fillStyle(prop.kind === "pod" ? 0x4a4e56 : 0x596a68, 1);
        g.fillEllipse(prop.x, prop.y, rect.w, rect.h);
        g.lineStyle(2, 0x8da9a1, 0.8); g.strokeEllipse(prop.x, prop.y, rect.w - 6, rect.h - 6);
        g.fillStyle(0x77bd72, 0.65); g.fillCircle(prop.x, prop.y - 4, 7);
      } else if (prop.kind === "clutter") {
        g.fillStyle(0x8d6d55, 0.9); g.fillRect(prop.x - 5, prop.y - 3, 10, 6);
      } else {
        g.fillStyle(prop.kind === "cart" ? 0x6f6358 : prop.kind === "console" ? 0x52605f : prop.kind === "cabinet" ? 0x66716a : 0x77745f, 1);
        g.fillRect(rect.x - rect.w / 2, rect.y - rect.h / 2, rect.w, rect.h);
        g.lineStyle(1, 0xb18c68, 0.55); g.strokeRect(rect.x - rect.w / 2, rect.y - rect.h / 2, rect.w, rect.h);
        if (prop.kind === "console" || prop.kind === "cabinet") {
          g.fillStyle(0xffa44f, 0.8); g.fillRect(prop.x - 4, prop.y - 2, 8, 4);
        }
      }
    }
    this.vents.forEach(v => {
      g.lineStyle(2, 0x58b8a4, 0.7); g.strokeCircle(v.x, v.y, 15); g.lineBetween(v.x - 8, v.y, v.x + 8, v.y);
    });
    this.bulbs.forEach(b => {
      if (b.intact) { g.fillStyle(b.blackout || this.blackout ? 0x847354 : 0xffcf77, 1); g.fillCircle(b.x, b.y, 8); g.lineStyle(2, 0xf3d395, 0.7); g.strokeCircle(b.x, b.y, 13); }
      else { g.lineStyle(2, 0x6a6456, 1); g.strokeCircle(b.x, b.y, 8); g.lineBetween(b.x - 5, b.y - 5, b.x + 5, b.y + 5); }
    });
    for (const cloud of this.smokes) {
      g.fillStyle(0xaeb7ad, 0.48); g.fillCircle(cloud.x, cloud.y, cloud.radius);
      g.lineStyle(2, 0xd4dad2, 0.45); g.strokeCircle(cloud.x, cloud.y, cloud.radius);
    }
    for (const cloud of this.poisons) {
      g.fillStyle(cloud.warn > 0 ? 0xe7b74f : 0x8a46a6, cloud.warn > 0 ? 0.18 : 0.42);
      g.fillCircle(cloud.x, cloud.y, cloud.radius);
      g.lineStyle(3, 0xddaaff, 0.85); g.strokeCircle(cloud.x, cloud.y, cloud.radius);
      if (cloud.warn > 0) this.text(cloud.x, cloud.y - cloud.radius - 8, "POISON · CLEAR AREA", 10, "#f1b8ff", "center");
    }
    for (const gzone of this.gas) {
      g.fillStyle(gzone.warn > 0 ? 0xb5cf5c : 0x9acb54, gzone.warn > 0 ? 0.12 : 0.2); g.fillCircle(gzone.x, gzone.y, gzone.warn > 0 ? 30 : 72);
      g.lineStyle(2, 0xc5de71, 0.8); g.strokeCircle(gzone.x, gzone.y, gzone.warn > 0 ? 30 : 72);
    }
    for (const e of this.soldiers) {
      const room = this.roomAt(e.x, e.y);
      const visibleRoom = room === this.roomAt(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y);
      if (!e.corpse && !visibleRoom) {
        if (this.pulse > 0) {
          g.lineStyle(2, 0x58e3cf, 0.8); g.strokeCircle(e.x, e.y, 13);
          g.fillStyle(0x58e3cf, 0.18); g.fillCircle(e.x, e.y, 8);
        }
        continue;
      }
      if (e.corpse && !visibleRoom) continue;
      this.drawSoldier(e);
    }
    if (this.host) this.drawCreature(this.mainBody.x, this.mainBody.y, this.player.stage, this.transform, this.cosmetics.shell, this.cosmetics.tentacle);
    else if (!this.venting) this.drawCreature(this.player.x, this.player.y, this.player.stage, this.transform, this.cosmetics.shell, this.cosmetics.tentacle);
    if (this.drag && !this.host) {
      const range = (this.drag.right ? 142 : 78) + clamp(Math.hypot(this.input.activePointer.x - this.drag.x, this.input.activePointer.y - this.drag.y), 0, 150) * (this.drag.right ? 0.62 : 0.68);
      const angle = Math.atan2(this.aim.y - this.player.y, this.aim.x - this.player.x);
      this.drawStrikeLines(this.player.x, this.player.y, angle, range, this.drag.right, 0.48);
    }
    if (this.melee) {
      const extensionTime = this.melee.duration * 0.58;
      const progress = this.melee.elapsed <= extensionTime
        ? clamp(this.melee.elapsed / extensionTime, 0, 1)
        : clamp(1 - (this.melee.elapsed - extensionTime) / (this.melee.duration - extensionTime), 0, 1);
      this.drawStrikeLines(this.melee.x, this.melee.y, this.melee.angle, this.melee.range * progress, this.melee.heavy, 0.9);
    }
    if (this.tendril.active) {
      g.lineStyle(6, this.tendril.target ? 0x82efc4 : 0xff762e, 0.95);
      g.lineBetween(this.player.x, this.player.y, this.tendril.tipX, this.tendril.tipY);
      g.fillStyle(this.tendril.target ? 0x82efc4 : 0xff762e, 1);
      g.fillCircle(this.tendril.tipX, this.tendril.tipY, this.tendril.target ? 9 : 6);
      g.lineStyle(2, 0xffbc80, 0.7); g.strokeCircle(this.player.x, this.player.y, 220);
    }
    for (const projectile of this.projectiles) {
      const angle = Math.atan2(projectile.vy, projectile.vx);
      if (projectile.weapon === "flame") {
        g.fillStyle(0xff5d22, 0.5); g.fillCircle(projectile.x - Math.cos(angle) * 7, projectile.y - Math.sin(angle) * 7, 9);
        g.fillStyle(0xffdb70, 1); g.fillCircle(projectile.x, projectile.y, projectile.size / 2);
      } else {
        g.lineStyle(projectile.size, projectile.weapon === "shotgun" ? 0xffe98a : 0xfff2ae, 0.6);
        g.lineBetween(projectile.x - Math.cos(angle) * 12, projectile.y - Math.sin(angle) * 12, projectile.x, projectile.y);
        g.fillStyle(projectile.weapon === "shotgun" ? 0xffe77a : 0xffffff, 1);
        g.fillRect(Math.round(projectile.x - projectile.size / 2), Math.round(projectile.y - projectile.size / 2), projectile.size, projectile.size);
      }
    }
    this.drawEffects();
    if (this.pulse > 0) {
      g.lineStyle(2, 0x62e3cd, 0.45); g.strokeCircle(this.player.x, this.player.y, 300 * (1 - this.pulse / BALANCE.pulseSeconds));
      this.drawOffscreenPulseMarkers();
    }
    if (this.collisionDebug) this.drawCollisionDebug();
    if (this.cameraDebug && this.mode === "Extraction" && this.walls[0]) {
      const wall = this.walls[0], x = wall.x - wall.w / 2, y = wall.y - wall.h / 2;
      g.lineStyle(2, 0xff38dc, 1); g.strokeCircle(x, y, 9);
      g.lineBetween(x - 5, y, x + 5, y); g.lineBetween(x, y - 5, x, y + 5);
    }
  }
  private drawCollisionDebug() {
    const g = this.gfx;
    const trace = this.blockedMovement;
    for (let i = 0; i < this.walls.length; i++) {
      const wall = this.walls[i];
      if (!wall.intact) continue;
      const hit = trace?.blocker === `wall #${i}`;
      g.lineStyle(hit ? 3 : 1, hit ? 0xff4c46 : 0x48d9cb, hit ? 1 : 0.65);
      g.strokeRect(wall.x - wall.w / 2, wall.y - wall.h / 2, wall.w, wall.h);
    }
    for (const door of this.doors) {
      if (door.state !== "closed") continue;
      const hit = trace?.blocker === `closed door ${door.id}`;
      g.lineStyle(hit ? 3 : 1, hit ? 0xff4c46 : 0xffc66d, hit ? 1 : 0.75);
      g.strokeRect(door.x - door.w / 2, door.y - door.h / 2, door.w, door.h);
    }
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i];
      if (!prop.collider) continue;
      const rect = this.propRect(prop);
      const hit = trace?.blocker === `furniture ${prop.kind} #${i}`;
      g.lineStyle(hit ? 3 : 1, hit ? 0xff4c46 : 0x64d7ff, hit ? 1 : 0.75);
      if (prop.kind === "tank" || prop.kind === "pod") g.strokeEllipse(prop.x, prop.y, rect.w, rect.h);
      else g.strokeRect(rect.x - rect.w / 2, rect.y - rect.h / 2, rect.w, rect.h);
    }
    const radius = this.controlledRadius();
    g.lineStyle(3, 0x82efc4, 0.95); g.strokeCircle(this.player.x, this.player.y, radius);
    if (trace) {
      g.lineStyle(3, 0xffc66d, 0.9); g.lineBetween(trace.from.x, trace.from.y, trace.intended.x, trace.intended.y);
      g.lineStyle(3, 0xff4c46, 1); g.lineBetween(trace.from.x, trace.from.y, trace.rejected.x, trace.rejected.y);
      g.strokeCircle(trace.rejected.x, trace.rejected.y, trace.radius);
    }
    const actor = this.host ? this.host.tier === 4 ? "Mech" : this.host.role ?? `Tier ${this.host.tier} host` : "Creature";
    const movement = trace
      ? `Blocked by ${trace.blocker} on ${trace.axis.toUpperCase()} step; attempted Δ(${trace.intended.x - trace.from.x}, ${trace.intended.y - trace.from.y})${trace.intended.x !== trace.from.x && trace.intended.y !== trace.from.y ? " diagonal" : ""}.`
      : "No blocked move recorded yet.";
    this.text(18, 98, `F3 COLLISION TRACE · ${this.mode} seed ${this.seed} · ${actor} radius ${radius} · ${movement}`, 12, "#ff8e79", "left", true, 960);
  }
  private drawStrikeLines(x: number, y: number, angle: number, range: number, heavy: boolean, alpha: number) {
    const offsets = heavy ? [-0.48, -0.16, 0.16, 0.48] : [0];
    for (const offset of offsets) {
      const a = angle + offset;
      this.gfx.lineStyle(heavy ? 4 : 5, heavy ? 0xffae61 : COLORS.accent, alpha);
      this.gfx.lineBetween(x + Math.cos(a) * 12, y + Math.sin(a) * 12, x + Math.cos(a) * range, y + Math.sin(a) * range);
    }
  }
  private drawEffects() {
    const g = this.gfx;
    for (const effect of this.effects) {
      const alpha = clamp(effect.life / effect.maxLife, 0, 1);
      if (effect.kind === "muzzle") {
        g.fillStyle(effect.color, alpha); g.fillRect(effect.x - 4, effect.y - 4, 8, 8);
        g.lineStyle(2, effect.color, alpha); g.lineBetween(effect.x, effect.y, effect.x + Math.cos(effect.angle) * 17, effect.y + Math.sin(effect.angle) * 17);
      } else if (effect.kind === "collapse") {
        g.fillStyle(0x111515, alpha * 0.7); g.fillEllipse(effect.x, effect.y + 5, 33, 17);
        g.lineStyle(3, effect.color, alpha); g.strokeCircle(effect.x, effect.y, 10 + (1 - alpha) * 14);
      } else {
        g.fillStyle(effect.color, alpha); g.fillRect(effect.x - 5, effect.y - 5, 10, 10);
        g.lineStyle(2, effect.color, alpha);
        g.lineBetween(effect.x - 11, effect.y, effect.x + 11, effect.y);
        g.lineBetween(effect.x, effect.y - 11, effect.x, effect.y + 11);
      }
    }
  }
  private drawOffscreenPulseMarkers() {
    const camera = this.cameras.main, left = camera.scrollX + 25, right = camera.scrollX + camera.worldView.width - 25;
    const top = camera.scrollY + 25, bottom = camera.scrollY + camera.worldView.height - 25;
    for (const enemy of this.soldiers) {
      if (enemy.corpse || (enemy.x >= left && enemy.x <= right && enemy.y >= top && enemy.y <= bottom)) continue;
      const x = clamp(enemy.x, left, right), y = clamp(enemy.y, top, bottom);
      const a = Math.atan2(enemy.y - y, enemy.x - x);
      this.gfx.fillStyle(0x62e3cd, 0.9); this.gfx.fillTriangle(x + Math.cos(a) * 10, y + Math.sin(a) * 10, x + Math.cos(a + 2.45) * 7, y + Math.sin(a + 2.45) * 7, x + Math.cos(a - 2.45) * 7, y + Math.sin(a - 2.45) * 7);
    }
  }
  private drawMinimap() {
    if (!this.minimapVisible || !this.rooms.length) return;
    const g = this.uiGfx, x = 792, y = 486, width = 190, height = 162;
    const left = Math.min(...this.rooms.map(room => room.x)), top = Math.min(...this.rooms.map(room => room.y));
    const right = Math.max(...this.rooms.map(room => room.x + room.w)), bottom = Math.max(...this.rooms.map(room => room.y + room.h));
    const scale = Math.min((width - 16) / (right - left), (height - 28) / (bottom - top));
    const offsetX = x + (width - (right - left) * scale) / 2;
    const offsetY = y + 20 + (height - 28 - (bottom - top) * scale) / 2;
    const point = (wx: number, wy: number) => ({ x: offsetX + (wx - left) * scale, y: offsetY + (wy - top) * scale });
    const currentRoom = this.roomAt(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y);
    g.fillStyle(0x080d0e, 0.94); g.fillRoundedRect(x, y, width, height, 7);
    g.lineStyle(1, 0x72827b, 0.85); g.strokeRoundedRect(x, y, width, height, 7);
    g.fillStyle(0xd7e2db, 1); g.fillRect(x + 9, y + 9, 5, 5);
    this.text(x + 19, y + 5, "SHIP MAP · M", 10, "#c8d6cf", "left", true);
    for (const room of this.rooms) {
      if (!this.exploredRooms.has(room.id)) continue;
      const a = point(room.x, room.y), b = point(room.x + room.w, room.y + room.h);
      g.fillStyle(room.id === currentRoom ? 0x41685c : 0x283435, room.id === currentRoom ? 0.95 : 0.9);
      g.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      g.lineStyle(room.id === currentRoom ? 1.5 : 1, room.id === currentRoom ? 0x8de0bd : 0x64726c, 0.95);
      g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    }
    for (const [id, state] of this.knownDoors) {
      const door = this.doors.find(candidate => candidate.id === id);
      if (!door || (!this.exploredRooms.has(door.roomA) && !this.exploredRooms.has(door.roomB))) continue;
      const p = point(door.x, door.y);
      const color = state === "destroyed" ? 0xff9a5c : state === "open" ? 0x82e0b2 : 0x9ba8a1;
      g.fillStyle(color, 1); g.fillCircle(p.x, p.y, 3.2);
      if (state !== "closed" && this.exploredRooms.has(door.roomA) && this.exploredRooms.has(door.roomB)) {
        const from = this.rooms[door.roomA], to = this.rooms[door.roomB];
        const start = point(from.x + from.w / 2, from.y + from.h / 2);
        const end = point(to.x + to.w / 2, to.y + to.h / 2);
        g.lineStyle(1, color, 0.75); g.lineBetween(start.x, start.y, end.x, end.y);
      }
    }
    for (const index of this.knownBreaches) {
      const wall = this.walls[index];
      if (!wall || wall.intact || !this.exploredRooms.has(this.roomAt(wall.x, wall.y))) continue;
      const p = point(wall.x, wall.y);
      g.lineStyle(2, 0xff8a52, 1);
      if (wall.w > wall.h) g.lineBetween(p.x - 4, p.y, p.x + 4, p.y);
      else g.lineBetween(p.x, p.y - 4, p.x, p.y + 4);
    }
    for (const vent of this.vents) {
      if (!this.exploredRooms.has(vent.room) && !this.destinations) continue;
      const p = point(vent.x, vent.y);
      const color = vent.room === this.ventDestinationRoom ? 0xffcc78 : 0x58c6af;
      g.lineStyle(1.5, color, 1); g.strokeCircle(p.x, p.y, 3.1);
    }
    if (this.pulse > 0) {
      for (const enemy of this.soldiers) {
        if (enemy.corpse) continue;
        const p = point(enemy.x, enemy.y);
        g.fillStyle(0x58e3cf, 1); g.fillCircle(p.x, p.y, 2.2);
      }
    }
    if (this.host) {
      const dormant = point(this.mainBody.x, this.mainBody.y);
      g.lineStyle(2, 0xff8c5b, 1); g.strokeCircle(dormant.x, dormant.y, 4.5);
    }
    const actor = point(this.host?.x ?? this.player.x, this.host?.y ?? this.player.y);
    const facing = this.host?.facing ?? this.creatureHeading;
    g.fillStyle(this.host ? 0xffd07b : 0x83ead0, 1);
    g.fillTriangle(
      actor.x + Math.cos(facing) * 6, actor.y + Math.sin(facing) * 6,
      actor.x + Math.cos(facing + 2.45) * 4, actor.y + Math.sin(facing + 2.45) * 4,
      actor.x + Math.cos(facing - 2.45) * 4, actor.y + Math.sin(facing - 2.45) * 4
    );
    if (this.destinations) {
      const options = this.vents.map((vent, index) => ({ ...vent, index, screenX: 310 + (index % 4) * 128, screenY: 278 + Math.floor(index / 4) * 72 }));
      const hovered = options.find(vent => Math.hypot(this.input.activePointer.x - vent.screenX, this.input.activePointer.y - vent.screenY) < 58);
      if (hovered) {
        const p = point(hovered.x, hovered.y);
        g.lineStyle(1.5, 0xffd17c, 1); g.strokeCircle(p.x, p.y, 6);
      }
    }
  }
  private drawCreature(x: number, y: number, stage: number, crab: number, shell: Shape, tentacle: Shape) {
    const g = this.gfx, color = this.infernal > 0 ? 0xa83224 : crab ? 0x9bc552 : stage === 0 ? 0xe2dfd0 : stage === 1 ? 0x8b9290 : stage === 2 ? 0x738a87 : 0x111214;
    const scale = 0.75 + stage * 0.09;
    g.lineStyle(4 * scale, COLORS.accent, 1);
    const count = tentacle === "forked" ? 6 : 4;
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count + this.elapsed * 0.55 + this.creatureHeading * 0.12;
      const r = 26 * scale;
      const bend = Math.sin(this.elapsed * 7 + i * 1.8) * 4;
      const midX = x + Math.cos(a) * r * 0.52 - Math.sin(a) * bend;
      const midY = y + Math.sin(a) * r * 0.52 + Math.cos(a) * bend;
      if (tentacle === "forked") {
        g.lineBetween(x, y, midX, midY);
        g.lineBetween(midX, midY, x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.lineBetween(x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a) * (r + 9) - Math.sin(a) * 6, y + Math.sin(a) * (r + 9) + Math.cos(a) * 6);
      } else {
        g.lineBetween(x, y, midX, midY);
        g.lineBetween(midX, midY, x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.fillStyle(0xffa05f, 1); g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, 2.5 * scale);
      }
    }
    const shellX = x + Math.cos(this.shellHeading) * 2, shellY = y + Math.sin(this.shellHeading) * 2;
    g.fillStyle(color, 1); g.fillCircle(shellX, shellY, 17 * scale);
    if (shell === "orb") g.lineStyle(3, 0xf0e8d0, 0.75), g.strokeCircle(x, y, 14 * scale);
    else {
      g.lineStyle(2, stage > 2 ? 0x8e9390 : 0x9b957f, 0.85);
      let previous: { x: number; y: number } | null = null;
      for (let step = 0; step <= 42; step++) {
        const t = step / 42, angle = this.shellHeading + t * Math.PI * 4, radius = (2 + 11 * t) * scale;
        const point = { x: shellX + Math.cos(angle) * radius, y: shellY + Math.sin(angle) * radius };
        if (previous) g.lineBetween(previous.x, previous.y, point.x, point.y);
        previous = point;
      }
      g.lineStyle(2, 0xd7d1bd, 0.9); g.lineBetween(shellX, shellY, shellX + Math.cos(this.shellHeading) * 12 * scale, shellY + Math.sin(this.shellHeading) * 12 * scale);
    }
    if (this.immunity > 0) { g.lineStyle(2, 0xc6f28e, 0.8); g.strokeCircle(x, y, 28); }
    if (this.infernal > 0) {
      g.fillStyle(0xff9b3d, 0.9);
      for (let i = 0; i < 5; i++) g.fillCircle(x + Math.cos(this.elapsed * 3 + i) * 20, y + Math.sin(this.elapsed * 4 + i) * 20, 2);
    }
  }
  private drawSoldier(e: Soldier) {
    const g = this.gfx;
    const x = e.x + e.recoilX, y = e.y + e.recoilY;
    if (e.corpse) {
      g.fillStyle(e.consumed ? 0x1b2020 : 0x111516, 0.8); g.fillEllipse(x + 3, y + 6, 32, 16);
      g.fillStyle(e.consumed ? 0x1b2020 : 0x34302b, 1); g.fillEllipse(x, y, 29, 13);
      if (!e.consumed) { g.fillStyle(factionColors[e.faction], 1); g.fillRect(x - 4, y - 7, 7, 7); }
      return;
    }
    const angle = e.facing;
    this.drawEnemySprite(x, y, e.tier, e.faction, e.role, angle, e.hitFlash > 0);
    if (e === this.host) {
      g.lineStyle(3, COLORS.accent, 0.9);
      g.lineBetween(x - 4, y + 6, x - 10, y + 14);
      g.lineBetween(x + 4, y + 6, x + 8, y + 16);
      g.fillStyle(0xff9a5c, 1); g.fillCircle(x - 10, y + 14, 2); g.fillCircle(x + 8, y + 16, 2);
    }
    // Directional flashlight, clipped at walls.
    const targetX = x + Math.cos(angle) * 260, targetY = y + Math.sin(angle) * 260;
    if (e.tier > 0 && this.lineClear(x, y, targetX, targetY)) {
      g.fillStyle(0xffe6a1, 0.08); g.fillTriangle(x, y, x + Math.cos(angle - 0.48) * 300, y + Math.sin(angle - 0.48) * 300, x + Math.cos(angle + 0.48) * 300, y + Math.sin(angle + 0.48) * 300);
    }
    if (this.pulse > 0) { g.lineStyle(2, 0x58e3cf, 0.8); g.strokeCircle(x, y, 19); }
    if (e.suspicion > 0 && e.state !== "alerted" && e.state !== "engage") {
      g.fillStyle(0x111719, 0.95); g.fillRect(x - 14, y - 31, 28, 5);
      g.fillStyle(0xffbd66, 0.95); g.fillRect(x - 13, y - 30, 26 * e.suspicion, 3);
      this.text(x, y - 52, e.suspicion > 0.55 ? "?" : "·", 15, "#ffd078", "center");
    }
    if (e.state === "alerted" || e.state === "engage") this.text(x, y - 48, "!", 17, "#ff6559", "center");
    else if (e.state === "reload") this.text(x, y - 42, "↻", 13, "#ffd274", "center");
    else if (e.state === "hesitate" || e.state === "wait") this.text(x, y - 42, "…", 14, "#f6d79a", "center");
    if (e === this.alarmCaller) this.text(x, y - 67, "CALLING", 10, "#ff6559", "center");
    if (e.healthFlash > 0) {
      g.fillStyle(0x101414, 0.9); g.fillRect(x - 17, y - 25, 34, 4);
      g.fillStyle(0xef7868, 1); g.fillRect(x - 16, y - 24, 32 * clamp(e.hp / e.maxHp, 0, 1), 2);
    }
    if (e.poison > 0) this.text(x + 17, y - 13, "☣", 12, "#a9df75");
    if (e.dialogueAt > 0) this.text(x, y - 78, e.dialogue, 10, "#e9dfc1", "center");
    if (e.fear >= 70 && e.suspicion >= 1) this.text(x, y - 58, "!?", 14, "#ffb26b", "center");
  }
  private drawEnemySprite(x: number, y: number, tier: Tier, faction: number, role: CivilianRole | null, angle: number, flash = false) {
    const g = this.gfx;
    if (tier === 0) {
      g.fillStyle(0x111516, 0.8); g.fillEllipse(x + 2, y + 8, 20, 10);
      g.fillStyle(flash ? 0xffffff : role === "doctor" ? 0xd8d2c0 : 0x899a98, 1);
      g.fillRoundedRect(x - 7, y - 8, 14, 18, 3);
      g.fillStyle(0xd5c8ac, 1); g.fillCircle(x + Math.cos(angle) * 8, y + Math.sin(angle) * 8, 5);
      g.fillStyle(role === "doctor" ? 0xb14b45 : 0x56b5a8, 1);
      if (role === "doctor") { g.fillRect(x - 2, y - 4, 4, 8); g.fillRect(x - 4, y - 2, 8, 4); }
      else g.fillRect(x - 3, y + 3, 6, 3);
      return;
    }
    const heavy = tier === 4, tank = tier === 3;
    const body = heavy ? 0x6f7776 : tank ? 0x282e2e : 0x151a1b;
    g.fillStyle(0x0b0e0f, 0.82); g.fillEllipse(x + 2, y + 8, heavy ? 34 : 24, 13);
    const stride = Math.sin(this.elapsed * 8 + x * 0.04) * 4;
    g.lineStyle(3, 0x555c59, 1);
    for (const side of [-1, 1]) {
      const legX = x + Math.cos(angle + Math.PI / 2) * side * 4;
      const legY = y + Math.sin(angle + Math.PI / 2) * side * 4;
      g.lineBetween(legX, legY + 5, legX - Math.cos(angle) * stride, legY - Math.sin(angle) * stride + 11);
    }
    g.fillStyle(flash ? 0xffffff : body, 1);
    if (heavy) g.fillRoundedRect(x - 14, y - 13, 28, 26, 5);
    else g.fillRoundedRect(x - 8, y - 10, 16, 20, 4);
    for (const side of [-1, 1]) {
      const sx = x + Math.cos(angle + Math.PI / 2) * side * 9;
      const sy = y + Math.sin(angle + Math.PI / 2) * side * 9;
      g.fillStyle(0x979e98, 1); g.fillCircle(sx, sy, heavy ? 5 : 3);
      g.lineStyle(2, 0x666d6a, 1); g.lineBetween(sx, sy, sx + Math.cos(angle) * 8, sy + Math.sin(angle) * 8);
    }
    g.fillStyle(factionColors[faction] ?? factionColors[0], 1); g.fillRect(x - 3, y - 3, 6, 6);
    g.fillStyle(0xc6bda8, 1); g.fillCircle(x + Math.cos(angle) * (heavy ? 14 : 9), y + Math.sin(angle) * (heavy ? 14 : 9), heavy ? 6 : 4);
    const weaponColor = tank ? 0xff632d : tier === 2 ? 0xf2bc59 : 0xc5c9bb;
    const weaponLength = heavy ? 27 : tank ? 22 : tier === 2 ? 22 : 17;
    g.lineStyle(tank ? 6 : heavy ? 5 : tier === 2 ? 4 : 3, weaponColor, 1);
    g.lineBetween(x + Math.cos(angle) * 7, y + Math.sin(angle) * 7, x + Math.cos(angle) * weaponLength, y + Math.sin(angle) * weaponLength);
    if (tier === 2) { g.lineStyle(2, 0x343a39, 1); g.lineBetween(x + Math.cos(angle) * 10, y + Math.sin(angle) * 10, x + Math.cos(angle) * 20, y + Math.sin(angle) * 20); }
    if (tank) { g.fillStyle(0xff832e, 1); g.fillCircle(x + Math.cos(angle) * 23, y + Math.sin(angle) * 23, 4); }
    if (heavy) { g.lineStyle(2, 0xb3b6a4, 0.9); g.strokeCircle(x, y, 18); }
  }
  private drawHud() {
    this.clearUi();
    if (this.destinations) {
      this.text(500, 76, "VENT NETWORK  ·  Choose an exit", 18, "#83ddc7", "center", true);
      this.vents.forEach((v, i) => {
        const x = 310 + (i % 4) * 128, y = 278 + Math.floor(i / 4) * 72;
        this.text(x, y, `${this.venting && v.room === this.player.room ? "HERE" : this.rooms[v.room]?.name ?? `ROOM ${v.room + 1}`}\nclick to emerge`, 11, "#d5eee4", "center", true, 120);
      });
    }
    const active = this.host ?? null;
    const health = active ? active.hp : this.player.hp, max = active ? active.maxHp : this.player.maxHp;
    this.text(18, 14, `${active ? "HOST" : "MAVEN"}  ${Math.max(0, Math.ceil(health))}/${max} HP${active ? `  ·  ${active.ammo}/${active.maxAmmo} AMMO` : `  ·  STAGE ${this.player.stage}  ·  BIOMASS ${this.player.biomass}/${BALANCE.stageBiomass[Math.min(5, this.player.stage + 1)] ?? "MAX"}`}`, 15, "#e6e5d9", "left", true);
    this.uiGfx.fillStyle(0x171d1f, 0.9); this.uiGfx.fillRect(18, 34, 138, 5);
    this.uiGfx.fillStyle(active ? 0xf0af6e : 0x7bd2b1, 1); this.uiGfx.fillRect(19, 35, 136 * clamp(health / max, 0, 1), 3);
    const objective = this.mode === "Survival" ? `SURVIVE  ${Math.ceil(this.survivalTime)}s` : this.mode === "Sandbox" ? "SANDBOX  ·  Lab personnel are noncombatants" : `ELIMINATE SOLDIERS  ${this.remaining} REMAINING`;
    this.text(18, 44, `${this.mode.toUpperCase()}  ·  ${objective}`, 13, "#c2cbc3", "left", true);
    if (this.introActive) this.text(500, 145, `BREAK CONTAINMENT  ·  WASD move · Click/drag attack  ·  SPACE skip intro`, 15, "#ffd09a", "center", true);
    if (this.infernal > 0) this.text(500, 96, `INFERNAL FORM  ${this.infernal.toFixed(1)}s`, 14, "#ff9a5c", "center", true);
    if (this.blackoutCue > 0) this.text(500, 165, "BLACKOUT PULSE  ·  LIGHTS OUT", 13, "#62e3cd", "center", true);
    if (this.lightsReturnCue > 0) this.text(500, 165, "LIGHTS RETURN  ·  INTACT BULBS RESTORED", 13, "#ffd69a", "center", true);
    if (this.directionalCaptionAt > 0) this.text(500, 118, this.directionalCaption, 12, "#ffd69a", "center", true);
    const context = this.contextPrompt();
    this.text(18, 68, context, 13, "#ffbd83", "left", true, 560);
    const abilityNames = ["Ghoulkins · Blackout Pulse", "Gastro · Poison", "Imp Union · Crab"];
    const iconDefs = [
      { key: "Q", name: this.stageTrait.primary === null ? "No trait" : abilityNames[this.stageTrait.primary], cooldown: this.traitCooldown.primary, max: 45 },
      { key: "2", name: this.stageTrait.secondary === null ? "Passive" : abilityNames[this.stageTrait.secondary], cooldown: this.traitCooldown.secondary, max: 35 },
      { key: "3", name: "Infernal Form", cooldown: this.infernalCooldown, max: 24 },
      { key: "5", name: "Imp Union · Crab", cooldown: this.transform, max: 15 }
    ];
    iconDefs.forEach((icon, index) => {
      if (!this.stageTrait.fire && (index === 2 || index === 3)) return;
      const cx = 430 + index * 88, cy = 70;
      this.uiGfx.fillStyle(0x101718, 0.96); this.uiGfx.fillCircle(cx, cy, 24);
      this.uiGfx.lineStyle(2, icon.cooldown <= 0 ? 0x83ddc7 : 0x59615e, 1); this.uiGfx.strokeCircle(cx, cy, 24);
      if (icon.cooldown > 0) {
        const ratio = icon.cooldown / icon.max;
        this.uiGfx.fillStyle(0x83ddc7, 0.16); this.uiGfx.fillCircle(cx, cy, 21 * ratio);
      }
      this.text(cx, cy - 4, icon.key, 12, icon.cooldown <= 0 ? "#83ddc7" : "#89948f", "center", true);
      this.text(cx, cy + 29, icon.name, 9, "#c8d1ca", "center", true, 84);
    });
    if (this.hoverSoldier) {
      const e = this.hoverSoldier;
      const px = e.x < this.cameras.main.scrollX + 500 ? 730 : 18;
      const py = 150;
      this.uiGfx.fillStyle(0x0d1213, 0.94); this.uiGfx.fillRoundedRect(px, py, 250, 210, 6);
      this.uiGfx.lineStyle(1, 0x8c9994, 0.8); this.uiGfx.strokeRoundedRect(px, py, 250, 210, 6);
      this.text(px + 12, py + 10, `MEDICAL · ${FACTIONS[e.faction].name}`, 12, "#dbe5df", "left", true);
      this.text(px + 12, py + 31, `Heart Rate  ${Math.round(e.heartRate)} BPM`, 12, "#ff9e91", "left", true);
      this.text(px + 12, py + 50, `Blood  ${Math.round(e.blood)}%${e.bleedRate > 0 ? " ↓" : ""}`, 12, e.bleedRate > 0 ? "#ff7668" : "#8fe0b7", "left", true);
      const estimate = e.bleedRate > 0 ? `Bleed-out estimate: ~${Math.ceil(e.blood / e.bleedRate)} s` : "Stable";
      this.text(px + 12, py + 69, estimate, 11, "#c8d1ca", "left", true);
      const injured = (Object.entries(e.limb) as [Limb, { injury: string; severity: number; lost: boolean }][])
        .filter(([, limb]) => limb.severity > 0);
      this.text(px + 12, py + 91, "Known Injuries", 11, "#ffbd83", "left", true);
      const injuryText = injured.length ? injured.slice(0, 4).map(([name, limb]) =>
        `${name.replace(/([A-Z])/g, " $1")} · ${limb.lost ? "limb lost" : limb.injury}`).join("\n") : "No known injuries";
      this.text(px + 12, py + 108, injuryText, 10, "#d5ddd7", "left", true, 226);
      const dx = px + 205, dy = py + 64;
      this.uiGfx.lineStyle(6, 0xd4ddd7, 0.9);
      this.uiGfx.lineBetween(dx, dy + 18, dx, dy + 66);
      this.uiGfx.fillStyle(0xd4ddd7, 1); this.uiGfx.fillCircle(dx, dy + 8, 9);
      this.uiGfx.lineBetween(dx - 18, dy + 28, dx + 18, dy + 28);
      this.uiGfx.lineBetween(dx - 8, dy + 65, dx - 18, dy + 105);
      this.uiGfx.lineBetween(dx + 8, dy + 65, dx + 18, dy + 105);
    }
    this.text(18, H - 31, `R PULSE ${this.pulse > 0 ? this.pulse.toFixed(1) : this.pulseCooldown > 0 ? `${this.pulseCooldown.toFixed(0)}s` : "READY"}   ·   E DOOR / VENT   ·   X ${active ? "RELEASE" : this.tendril.active ? "CANCEL REACH" : "POSSESSION"}   ·   M MAP   ·   Q TRAIT   ·   ESC PAUSE`, 12, "#b2b9b1", "left", true, 930);
    this.vents.forEach((v, i) => this.text(v.x, v.y + 18, `VENT ${i + 1}`, 10, "#75b7aa", "center"));
    if (this.alarmCaller) this.text(735, 16, `ALARM ${Math.ceil(BALANCE.alarmSeconds - this.alarm)}s  ·  ${FACTIONS[this.alarmCaller.faction].name}`, 14, "#ff6961", "left", true);
    else if (this.reinforcement > 0) this.text(735, 16, `REINFORCEMENTS ${Math.ceil(this.reinforcement)}s`, 14, "#ffc878", "left", true);
    if (this.mode === "Extraction" || this.mode === "First Hunt") {
      const squad = this.squads.find(group => group.members.some(id => this.soldiers.find(e => e.id === id && !e.corpse)));
      if (squad) {
        const members = squad.members.map(id => this.soldiers.find(e => e.id === id)).filter((e): e is Soldier => !!e);
        const fear = members.reduce((sum, e) => sum + e.fear, 0) / Math.max(1, members.length);
        const dominant = fear >= 70 ? "Scared" : fear >= 45 ? "Cautious" : fear >= 20 ? "Annoyed" : "Confident";
        this.text(740, 56, "Squad shaken", 12, "#ffbd83", "left", true);
        this.uiGfx.fillStyle(0x171d1f, 0.9); this.uiGfx.fillRect(740, 76, 140, 6);
        this.uiGfx.fillStyle(fear >= 70 ? 0xff8172 : 0xffbd83, 1); this.uiGfx.fillRect(741, 77, 138 * clamp(fear / 100, 0, 1), 4);
        this.text(740, 88, dominant, 11, "#dce4de", "left", true);
      }
    }
    if (this.mode === "Sandbox") this.text(760, 56, "1 SPAWN T1  ·  2 SPAWN T2  ·  Q PULSE  ·  2 POISON  ·  3 INFERNAL  ·  5 CRAB  ·  4 RESET", 11, "#8bd5bf", "left", true, 220);
    if (this.cameraDebug && this.mode === "Extraction") {
      this.cameraDebugLive.forEach((line, index) => this.text(18, 108 + index * 14, line, 9, "#a9f3da", "left", true, 960));
      this.cameraDebugHistory.slice(0, 3).forEach((line, index) => this.text(18, 198 + index * 15, line, 8, "#f5d28f", "left", true, 960));
      if (this.cameraDebugMarkers) {
        const { wall, aim, tendril } = this.cameraDebugMarkers;
        this.uiGfx.lineStyle(2, 0xffa4ef, 1); this.uiGfx.strokeCircle(wall.x, wall.y, 8);
        this.uiGfx.lineStyle(1, 0x75e7ff, 1); this.uiGfx.strokeCircle(aim.x, aim.y, 6);
        if (this.tendril.active) { this.uiGfx.lineStyle(2, 0x9bff85, 1); this.uiGfx.strokeCircle(tendril.x, tendril.y, 5); }
      }
    }
    this.drawMinimap();
  }
  private contextPrompt() {
    if (this.destinations) return "Select a room destination.";
    if (this.venting) return "Concealed in vents. Click a room exit.";
    if (this.host) return this.host.role ? "Unarmed host. Release with X to return to the creature." : "Host disguise active. Fire to expose yourself; shoot the room bulb to black out the squad.";
    const corpse = this.soldiers.find(e => e.corpse && !e.consumed && dist(e, this.player) < 52);
    if (corpse) return `X POSSESS  ·  F CONSUME (+1 biomass${this.player.stage >= 4 ? `, trait ${["Ghoulkins", "Gastro Cult", "Imp Union"][corpse.faction]}` : ""})`;
    if (this.vents.some(v => dist(v, this.player) < 52)) return "E ENTER VENT NETWORK";
    return this.mode === "First Hunt" ? "First Hunt: enter the vent, ambush the isolated guard, possess, then black out the patrol's room." : "Stay in shadow. Guards remember local sightings and investigate sounds.";
  }
  private drawOverlay() {
    this.uiGfx.fillStyle(0x070b0c, 0.72); this.uiGfx.fillRect(0, 0, W, H);
    this.clearUi();
    if (this.gameOver) {
      this.text(500, 230, this.gameOver, 32, this.gameOver.includes("LOST") ? "#ff8172" : "#c8ecc9", "center", true);
      this.button("RESTART", 330, () => this.startRun(this.mode as "First Hunt" | "Extraction" | "Survival" | "Sandbox"));
      this.button("RETURN TO MENU", 375, () => this.showMenu());
    } else {
      this.text(500, 190, "PAUSED", 32, "#f1eee1", "center", true);
      this.text(500, 235, "WASD move · click/drag to attack · E vents · X possess · F consume · R pulse", 14, "#c2cbc3", "center", true);
      this.button("RESUME  (ESC)", 315, () => this.paused = false);
      this.button("RESTART", 360, () => this.startRun(this.mode as "First Hunt" | "Extraction" | "Survival" | "Sandbox"));
      this.button("RETURN TO MENU", 405, () => this.showMenu());
    }
  }
  private handleUiClick(x: number, y: number) {
    const b = this.menuButtons.find(v => Math.abs(v.x - x) < 250 && Math.abs(v.y - y) < 25);
    if (b) b.action();
  }
}

const game = new Phaser.Game({
  type: Phaser.CANVAS, width: W, height: H, parent: "game",
  backgroundColor: "#111619", scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [Maven], render: { antialias: false, pixelArt: true }
});

const fileInput = document.createElement("input");
fileInput.id = "design-file"; fileInput.type = "file"; fileInput.accept = ".md,text/markdown"; fileInput.hidden = true;
fileInput.addEventListener("change", event => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) (game.scene.getScene("maven") as Maven).loadDesign(file);
});
document.body.appendChild(fileInput);
