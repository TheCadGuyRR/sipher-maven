export function segmentCircleFraction(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, radius: number): number | null;
export function segmentRectFraction(ax: number, ay: number, bx: number, by: number, rect: { x: number; y: number; w: number; h: number }, padding?: number): number | null;
export function segmentEllipseFraction(ax: number, ay: number, bx: number, by: number, ellipse: { x: number; y: number; w: number; h: number }, padding?: number): number | null;
export function circleRectOverlaps(x: number, y: number, radius: number, rect: { x: number; y: number; w: number; h: number }): boolean;
export function circleEllipseOverlaps(x: number, y: number, radius: number, ellipse: { x: number; y: number; w: number; h: number }): boolean;
