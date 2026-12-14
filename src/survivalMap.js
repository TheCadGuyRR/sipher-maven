const FAMILY_NAMES = ["Ring", "Branching wings", "Cross-shaped", "Offset clusters"];

export function createSurvivalMap(random, roomNames) {
  const cols = 4;
  const rows = 3;
  const family = Math.floor(random() * FAMILY_NAMES.length);
  const rooms = [];
  const walls = [];
  const doors = [];
  const vents = [];
  const bulbs = [];
  const addWall = (x, y, w, h) => walls.push({ x, y, w, h, intact: true });
  const top = 120;

  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const id = row * cols + col;
    let ox = 0, oy = 0;
    if (family === 0) {
      if (row === 0) oy = -18;
      if (row === 2) oy = 18;
      if (col === 0) ox = -18;
      if (col === 3) ox = 18;
    } else if (family === 1) {
      oy = (col === 0 || col === 3) ? (row === 0 ? -28 : row === 2 ? 28 : 0) : (random() - 0.5) * 18;
    } else if (family === 2) {
      ox = row === 1 ? (col === 1 ? -34 : col === 2 ? 34 : 0) : (col === 1 || col === 2 ? (random() - 0.5) * 20 : 0);
      oy = col === 1 || col === 2 ? (row === 1 ? (random() - 0.5) * 20 : 0) : 0;
    } else {
      ox = (random() - 0.5) * 46;
      oy = (random() - 0.5) * 38;
    }
    const w = 300 - random() * 24 + (family === 3 ? random() * 18 : 0);
    const h = 190 - random() * 18 + (family === 2 ? random() * 14 : 0);
    const x = 60 + col * 350 + ox;
    const y = top + row * 250 + oy;
    rooms.push({ id, x, y, w, h, name: `${FAMILY_NAMES[family]} · ${roomNames[id]}` });
    bulbs.push({ room: id, x: x + w / 2, y: y + 48, intact: true, blackout: 0 });
    vents.push({ x: x + 84, y: y + h - 74, room: id });
  }

  for (let row = 0; row < rows; row++) for (let col = 0; col < cols - 1; col++) {
    const a = rooms[row * cols + col], b = rooms[row * cols + col + 1];
    const x = (a.x + a.w + b.x) / 2;
    const y = (Math.max(a.y, b.y) + Math.min(a.y + a.h, b.y + b.h)) / 2;
    doors.push({ id: `v:${row}:${col}`, x, y, w: Math.abs(b.x - (a.x + a.w)) + 18, h: 58, state: "closed", hp: 80, maxHp: 80, secured: false, roomA: a.id, roomB: b.id, battering: 0 });
  }
  for (let row = 0; row < rows - 1; row++) for (let col = 0; col < cols; col++) {
    const a = rooms[row * cols + col], b = rooms[(row + 1) * cols + col];
    const x = (Math.max(a.x, b.x) + Math.min(a.x + a.w, b.x + b.w)) / 2;
    const y = (a.y + a.h + b.y) / 2;
    doors.push({ id: `h:${row}:${col}`, x, y, w: 58, h: Math.abs(b.y - (a.y + a.h)) + 18, state: "closed", hp: 80, maxHp: 80, secured: false, roomA: a.id, roomB: b.id, battering: 0 });
  }

  const containment = rooms[0];
  const centerY = containment.y + containment.h / 2;
  const containmentDoorX = containment.x + containment.w * 0.72;
  addWall(containmentDoorX, (containment.y + centerY - 29) / 2, 24, centerY - 29 - containment.y);
  addWall(containmentDoorX, (centerY + 29 + containment.y + containment.h) / 2, 24, containment.y + containment.h - centerY - 29);
  doors.push({ id: "containment-entry", x: containmentDoorX, y: centerY, w: 24, h: 58, state: "closed", hp: 80, maxHp: 80, secured: false, roomA: 0, roomB: 0, battering: 0 });

  const addEdge = (start, end, fixed, horizontal, openings) => {
    let cursor = start;
    for (const opening of openings.sort((a, b) => a - b)) {
      const gapStart = Math.max(start, opening - 29), gapEnd = Math.min(end, opening + 29);
      if (gapStart > cursor) {
        const length = gapStart - cursor;
        if (horizontal) addWall((cursor + gapStart) / 2, fixed, length, 18);
        else addWall(fixed, (cursor + gapStart) / 2, 18, length);
      }
      cursor = Math.max(cursor, gapEnd);
    }
    if (end > cursor) {
      const length = end - cursor;
      if (horizontal) addWall((cursor + end) / 2, fixed, length, 18);
      else addWall(fixed, (cursor + end) / 2, 18, length);
    }
  };
  for (const room of rooms) {
    const left = doors.find(door => door.id.startsWith("v:") && door.roomB === room.id);
    const right = doors.find(door => door.id.startsWith("v:") && door.roomA === room.id);
    const topDoor = doors.find(door => door.id.startsWith("h:") && door.roomB === room.id);
    const bottomDoor = doors.find(door => door.id.startsWith("h:") && door.roomA === room.id);
    addEdge(room.x, room.x + room.w, room.y, true, topDoor ? [topDoor.x] : []);
    addEdge(room.x, room.x + room.w, room.y + room.h, true, bottomDoor ? [bottomDoor.x] : []);
    addEdge(room.y, room.y + room.h, room.x, false, left ? [left.y] : []);
    addEdge(room.y, room.y + room.h, room.x + room.w, false, right ? [right.y] : []);
  }

  const bounds = rooms.reduce((box, room) => ({
    right: Math.max(box.right, room.x + room.w),
    bottom: Math.max(box.bottom, room.y + room.h)
  }), { right: 0, bottom: 0 });
  return {
    rooms, walls, doors, vents, bulbs, family,
    worldWidth: Math.ceil(bounds.right + 60),
    worldHeight: Math.ceil(bounds.bottom + 60)
  };
}
