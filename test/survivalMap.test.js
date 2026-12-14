import test from "node:test";
import assert from "node:assert/strict";
import { createSurvivalMap } from "../src/survivalMap.js";
import { circleRectOverlaps } from "../src/combat.js";

const names = Array.from({ length: 12 }, (_, index) => `Room ${index + 1}`);

function randomFor(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function overlapsWall(map, x, y, radius) {
  return map.walls.some(wall => wall.intact && circleRectOverlaps(x, y, radius, wall));
}

test("Survival seeds keep door approaches and open crossings clear at the creature footprint", () => {
  for (const seed of [19001, 246813, 73521, 1, 42, 987654]) {
    const map = createSurvivalMap(randomFor(seed), names);
    assert.equal(map.rooms.length, 12, `seed ${seed}: room count`);
    assert.equal(map.vents.length, 12, `seed ${seed}: vent count`);
    assert.equal(map.bulbs.length, 12, `seed ${seed}: bulb count`);
    assert.equal(map.doors.length, 18, `seed ${seed}: door count`);
    assert.ok(map.worldWidth > Math.max(...map.rooms.map(room => room.x + room.w)));
    assert.ok(map.worldHeight > Math.max(...map.rooms.map(room => room.y + room.h)));
    const containment = map.rooms[0];
    assert.equal(overlapsWall(map, containment.x + 82, containment.y + containment.h / 2, 20), false, `seed ${seed}: creature spawn`);

    for (const vent of map.vents) {
      const room = map.rooms.find(candidate => candidate.id === vent.room);
      assert.ok(room && vent.x + 30 >= room.x && vent.x + 30 <= room.x + room.w);
      assert.ok(room && vent.y >= room.y && vent.y <= room.y + room.h);
      assert.equal(overlapsWall(map, vent.x + 30, vent.y, 20), false, `seed ${seed}: vent ${vent.room}`);
    }

    const reached = new Set([0]);
    while (true) {
      const before = reached.size;
      for (const door of map.doors) {
        if (door.roomA === door.roomB) continue;
        if (reached.has(door.roomA)) reached.add(door.roomB);
        if (reached.has(door.roomB)) reached.add(door.roomA);
      }
      if (reached.size === before) break;
    }
    assert.equal(reached.size, map.rooms.length, `seed ${seed}: connected rooms`);

    for (const door of map.doors) {
      if (door.roomA === door.roomB) continue;
      const vertical = Math.abs(door.roomA - door.roomB) === 1;
      const offsetX = vertical ? door.w / 2 + 22 : 0;
      const offsetY = vertical ? 0 : door.h / 2 + 22;
      assert.equal(overlapsWall(map, door.x - offsetX, door.y - offsetY, 20), false, `seed ${seed}: ${door.id} left approach`);
      assert.equal(overlapsWall(map, door.x + offsetX, door.y + offsetY, 20), false, `seed ${seed}: ${door.id} right approach`);
      assert.equal(circleRectOverlaps(door.x, door.y, 20, door), true, `seed ${seed}: ${door.id} closed`);

      const start = vertical ? door.x - offsetX : door.y - offsetY;
      const end = vertical ? door.x + offsetX : door.y + offsetY;
      const steps = Math.ceil(Math.abs(end - start) / 2);
      for (let step = 0; step <= steps; step++) {
        const along = start + (end - start) * step / steps;
        const x = vertical ? along : door.x, y = vertical ? door.y : along;
        assert.equal(overlapsWall(map, x, y, 20), false, `seed ${seed}: ${door.id} open crossing`);
      }
    }
  }
});

test("the Survival seed admits a possessed Mech through every open doorway in both directions", () => {
  const map = createSurvivalMap(randomFor(246813), names);
  const radius = 18;
  for (const door of map.doors) {
    if (door.roomA === door.roomB) continue;
    const horizontal = Math.abs(door.roomA - door.roomB) === 4;
    const extent = (horizontal ? door.h : door.w) / 2 + 22;
    for (const direction of [-1, 1]) {
      const start = -direction * extent, end = direction * extent;
      const steps = Math.ceil(Math.abs(end - start) / 2);
      for (let step = 0; step <= steps; step++) {
        const offset = start + (end - start) * step / steps;
        const x = horizontal ? door.x : door.x + offset;
        const y = horizontal ? door.y + offset : door.y;
        assert.equal(overlapsWall(map, x, y, radius), false, `${door.id}, direction ${direction}`);
      }
    }
  }
});
