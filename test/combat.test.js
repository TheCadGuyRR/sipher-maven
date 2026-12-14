import test from "node:test";
import assert from "node:assert/strict";
import { circleEllipseOverlaps, circleRectOverlaps, segmentCircleFraction, segmentEllipseFraction, segmentRectFraction } from "../src/combat.js";

test("swept segments hit small targets and report their first contact", () => {
  const hit = segmentCircleFraction(0, 0, 100, 0, 50, 4, 5);
  assert.ok(hit !== null);
  assert.ok(hit > 0.4 && hit < 0.5);
  assert.equal(segmentCircleFraction(0, 0, 100, 0, 50, 8, 5), null);
});

test("swept segments detect thin walls, padding and starts inside blockers", () => {
  const wall = { x: 50, y: 0, w: 2, h: 20 };
  assert.equal(segmentRectFraction(0, 0, 100, 0, wall), 0.49);
  assert.ok(segmentRectFraction(0, 12, 100, 12, wall, 3) !== null);
  assert.equal(segmentRectFraction(50, 0, 100, 0, wall), 0);
  assert.equal(segmentRectFraction(0, 12, 100, 12, wall), null);
});

test("swept segments match visible ellipse cover instead of its bounding-box corners", () => {
  const tank = { x: 0, y: 0, w: 100, h: 40 };
  assert.ok(segmentEllipseFraction(-60, 18, 60, 18, tank) !== null);
  assert.equal(segmentEllipseFraction(30, 18, 60, 18, tank), null);
  assert.ok(segmentEllipseFraction(30, 18, 60, 18, tank, 4) !== null);
});

test("actor circles clear rectangle corners without shrinking their edge clearance", () => {
  const wall = { x: 0, y: 0, w: 20, h: 20 };
  assert.equal(circleRectOverlaps(14, 14, 5, wall), false);
  assert.equal(circleRectOverlaps(14, 9, 5, wall), true);
  assert.equal(circleRectOverlaps(15, 0, 5, wall), false);
});

test("actor circles use the visible ellipse rather than its empty bounding-box corners", () => {
  const tank = { x: 0, y: 0, w: 100, h: 40 };
  assert.equal(circleEllipseOverlaps(48, 18, 1, tank), false);
  assert.equal(circleEllipseOverlaps(49, 0, 2, tank), true);
});
