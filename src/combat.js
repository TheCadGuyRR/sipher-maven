export function segmentCircleFraction(ax, ay, bx, by, cx, cy, radius) {
  const dx = bx - ax;
  const dy = by - ay;
  const fx = ax - cx;
  const fy = ay - cy;
  const a = dx * dx + dy * dy;
  if (a === 0) return fx * fx + fy * fy <= radius * radius ? 0 : null;
  const c = fx * fx + fy * fy - radius * radius;
  if (c <= 0) return 0;
  const b = 2 * (fx * dx + fy * dy);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const t = (-b - Math.sqrt(discriminant)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

export function segmentRectFraction(ax, ay, bx, by, rect, padding = 0) {
  const minX = rect.x - rect.w / 2 - padding;
  const maxX = rect.x + rect.w / 2 + padding;
  const minY = rect.y - rect.h / 2 - padding;
  const maxY = rect.y + rect.h / 2 + padding;
  const dx = bx - ax;
  const dy = by - ay;
  let enter = 0;
  let exit = 1;
  for (const [origin, delta, min, max] of [[ax, dx, minX, maxX], [ay, dy, minY, maxY]]) {
    if (delta === 0) {
      if (origin < min || origin > max) return null;
      continue;
    }

    let near = (min - origin) / delta;
    let far = (max - origin) / delta;
    if (near > far) [near, far] = [far, near];
    enter = Math.max(enter, near);
    exit = Math.min(exit, far);
    if (enter > exit) return null;
  }
  return enter >= 0 && enter <= 1 ? enter : null;
}

export function segmentEllipseFraction(ax, ay, bx, by, ellipse, padding = 0) {
  const radiusX = ellipse.w / 2 + padding;
  const radiusY = ellipse.h / 2 + padding;
  const startX = (ax - ellipse.x) / radiusX;
  const startY = (ay - ellipse.y) / radiusY;
  const deltaX = (bx - ax) / radiusX;
  const deltaY = (by - ay) / radiusY;
  const a = deltaX * deltaX + deltaY * deltaY;
  const c = startX * startX + startY * startY - 1;
  if (c <= 0) return 0;
  if (a === 0) return null;
  const b = 2 * (startX * deltaX + startY * deltaY);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const t = (-b - Math.sqrt(discriminant)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

export function circleRectOverlaps(x, y, radius, rect) {
  const dx = Math.max(Math.abs(x - rect.x) - rect.w / 2, 0);
  const dy = Math.max(Math.abs(y - rect.y) - rect.h / 2, 0);
  return dx * dx + dy * dy < radius * radius;
}

export function circleEllipseOverlaps(x, y, radius, ellipse) {
  const a = ellipse.w / 2;
  const b = ellipse.h / 2;
  const dx = Math.abs(x - ellipse.x);
  const dy = Math.abs(y - ellipse.y);
  if ((dx * dx) / (a * a) + (dy * dy) / (b * b) <= 1) return true;

  const a2 = a * a;
  const b2 = b * b;
  const outsideAt = lambda => (a2 * dx * dx) / ((lambda + a2) ** 2) +
    (b2 * dy * dy) / ((lambda + b2) ** 2);
  let low = 0;
  let high = Math.max(a * dx, b * dy);
  while (outsideAt(high) > 1) high *= 2;
  for (let i = 0; i < 48; i++) {
    const middle = (low + high) / 2;
    if (outsideAt(middle) > 1) low = middle;
    else high = middle;
  }
  const nearestX = a2 * dx / (high + a2);
  const nearestY = b2 * dy / (high + b2);
  return (dx - nearestX) ** 2 + (dy - nearestY) ** 2 < radius * radius;
}
