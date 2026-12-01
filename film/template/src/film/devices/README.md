# 3D phone and watch (the house device kit)

This is the single home for the 3D iPhone and watch used in RespireLYF films. A new film gets it from this template.
Fix it here first, then copy the fix into any film that needs it.

- **`dims.ts`:** real sizes in millimetres. The phone is iPhone 16 Pro sized (71.5 × 149.6 × 8.25 mm). The watch is a
  46 mm smartwatch, never named by brand on screen.
- **`scene.ts`:** the Three.js bodies, materials, lights and shadows, built in code (no model files).
- **`homography.ts`:** maps an HTML screen onto the glass every frame, so it stays crisp at any angle.
- **`Devices3D.tsx`:** the Remotion component. Give it a `Pose` for each device and the HTML for each screen, laid out at
  `PHONE_GLASS` / `WATCH_GLASS`. `AWAY` parks a device off frame.

## Where it comes from

- **The original:** the website, `respirelyf-website/components/devices/` (Oct 2026). The website keeps its own copy,
  with its app screens (`phone.ts`, `screens.ts`, `WatchScreen.tsx`, `TechniqueRing.tsx`) and CSS modules.
- **This copy:** the Remotion version, taken from `respirelyf-engine-film` (22 Nov 2026), whose kit came from
  `respirelyf-shorts`.
  - The screens are mapped every frame and sized for video.
  - `scene.ts` exports its builders (`buildPhone`, `createMaterials`, `cutout`), so a Three.js scene can reuse the
    phone.
  - The watch is called a smartwatch, not by brand.

When the 3D model changes on either side, bring the change across by hand. The website build can't import from this
template.
