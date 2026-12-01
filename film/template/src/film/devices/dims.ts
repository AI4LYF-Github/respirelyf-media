/**
 * Real-world sizes of the two devices, in millimetres, shared by the 3D models and the screens
 * drawn on them. The screens are ordinary HTML laid out at `px` pixels per millimetre and mapped
 * onto the glass every frame, so they stay crisp at any angle.
 */
export type ScreenDims = { w: number; h: number; r: number; px: number };

/** Something like an iPhone 16 Pro: 71.5 × 149.6 × 8.25 mm. */
export const PHONE = {
  w: 71.5,
  h: 149.6,
  d: 8.25,
  r: 12.4,
  /** the display, inside a thin black border */
  screen: { w: 66.6, h: 144.6, r: 10.2, px: 6 } satisfies ScreenDims,
} as const;

/** Something like a 46 mm smartwatch: 46 × 39 × 9.7 mm. */
export const WATCH = {
  w: 39,
  h: 46,
  d: 9.7,
  r: 11.4,
  screen: { w: 31.4, h: 37.4, r: 7.6, px: 6.6 } satisfies ScreenDims,
} as const;

/** The HTML screen overhangs the visible display slightly; the black border hides the overhang. */
export const OVERHANG = 0.6;

/**
 * Size of a device's HTML screen, in CSS pixels, rounded like the display so its corners stay
 * tucked under the black border instead of poking past the glass.
 */
export const screenPixels = (dims: ScreenDims) => ({
  width: Math.round((dims.w + OVERHANG * 2) * dims.px),
  height: Math.round((dims.h + OVERHANG * 2) * dims.px),
  borderRadius: Math.round((dims.r + OVERHANG) * dims.px),
});

/**
 * A rounded rectangle with Apple-style continuous corners (a superellipse rather than a circular
 * arc), as a closed, anticlockwise list of points.
 */
export function outline(w: number, h: number, r: number, perCorner = 22): [number, number][] {
  const k = 2.8; // superellipse exponent; 2 would be a circular arc
  const e = 2 / k;
  const R = Math.min(r * 1.33, w / 2, h / 2); // matches a circular corner of radius r at 45°
  const corners: [number, number, number][] = [
    [w / 2 - R, -h / 2 + R, -Math.PI / 2], // bottom right
    [w / 2 - R, h / 2 - R, 0], // top right
    [-w / 2 + R, h / 2 - R, Math.PI / 2], // top left
    [-w / 2 + R, -h / 2 + R, Math.PI], // bottom left
  ];
  const points: [number, number][] = [];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= perCorner; i++) {
      const a = a0 + (i / perCorner) * (Math.PI / 2);
      const c = Math.cos(a);
      const s = Math.sin(a);
      points.push([cx + R * Math.sign(c) * Math.abs(c) ** e, cy + R * Math.sign(s) * Math.abs(s) ** e]);
    }
  }
  return points;
}
