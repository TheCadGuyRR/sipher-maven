interface SurvivalRoom { id: number; x: number; y: number; w: number; h: number; name: string }
interface SurvivalWall { x: number; y: number; w: number; h: number; intact: boolean }
interface SurvivalDoor {
  id: string; x: number; y: number; w: number; h: number; state: "closed" | "open" | "destroyed";
  hp: number; maxHp: number; secured: boolean; roomA: number; roomB: number; battering: number
}
interface SurvivalVent { x: number; y: number; room: number }
interface SurvivalBulb { room: number; x: number; y: number; intact: boolean; blackout: number }

export function createSurvivalMap(random: () => number, roomNames: string[]): {
  rooms: SurvivalRoom[];
  walls: SurvivalWall[];
  doors: SurvivalDoor[];
  vents: SurvivalVent[];
  bulbs: SurvivalBulb[];
  family: number;
  worldWidth: number;
  worldHeight: number;
};
