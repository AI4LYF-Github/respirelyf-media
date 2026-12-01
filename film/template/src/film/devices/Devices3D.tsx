import React, { useLayoutEffect, useRef, useState } from 'react';
import { continueRender, delayRender, useVideoConfig } from 'remotion';
import { PHONE, screenPixels, WATCH } from './dims';
import { quadToMatrix3d } from './homography';
import { createDeviceScene, type DeviceScene, type Pose } from './scene';

/**
 * Pixels per millimetre at the devices' plane (z = 0): 190 mm fill the height of a 1080p 16:9 frame. Every format keeps
 * this scale, so a 9:16 frame simply sees more millimetres top to bottom (height / PX_PER_MM).
 */
export const PX_PER_MM = 1080 / 190;

export const PHONE_GLASS = screenPixels(PHONE.screen);
export const WATCH_GLASS = screenPixels(WATCH.screen);

/** Parks a device far off frame. */
export const AWAY: Pose = { x: 0, y: 4, z: 0, rx: 0, ry: 0, rz: 0, s: 1 };

type Props = {
  phone: Pose;
  watch: Pose;
  /** The HTML drawn on each glass, laid out at its glass size (PHONE_GLASS / WATCH_GLASS). */
  phoneScreen: React.ReactNode;
  watchScreen: React.ReactNode;
  /** Opacity of the 3D bodies only; the screens stay. Used when a dive fills the frame with one screen. */
  bodyOpacity?: number;
  /** 0–1: the soft shadows under the devices. */
  shadow?: number;
};

/**
 * The website's procedural 3D phone and watch (respirelyf-website components/devices/scene.ts), driven by the film's
 * clock. Each screen is ordinary HTML behind the canvas, mapped onto the glass every frame through a cut-out, so the
 * screens stay crisp at any angle and every element on them can animate.
 */
export const Devices3D: React.FC<Props> = ({ phone, watch, phoneScreen, watchScreen, bodyOpacity = 1, shadow = 1 }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const phoneEl = useRef<HTMLDivElement>(null);
  const watchEl = useRef<HTMLDivElement>(null);
  const scene = useRef<DeviceScene | null>(null);
  const [handle] = useState(() => delayRender('3D devices'));
  const { width, height } = useVideoConfig();

  useLayoutEffect(() => {
    const s = createDeviceScene(canvas.current!);
    s.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    s.resize(width, height, height / PX_PER_MM);
    scene.current = s;
    continueRender(handle);
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, [handle, width, height]);

  // every frame: draw the devices, then pin each HTML screen onto its glass
  useLayoutEffect(() => {
    const s = scene.current;
    if (!s) return;
    s.render({ phone, watch }, shadow);
    const pin = (el: HTMLDivElement | null, key: 'phone' | 'watch', size: { width: number; height: number }) => {
      if (!el) return;
      const f = s.screens[key];
      el.style.visibility = f.facing > 0.04 ? 'visible' : 'hidden';
      el.style.transform = quadToMatrix3d(size.width, size.height, f.quad);
    };
    pin(phoneEl.current, 'phone', PHONE_GLASS);
    pin(watchEl.current, 'watch', WATCH_GLASS);
  });

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div ref={phoneEl} style={{ position: 'absolute', left: 0, top: 0, width: PHONE_GLASS.width, height: PHONE_GLASS.height, borderRadius: PHONE_GLASS.borderRadius, overflow: 'hidden', transformOrigin: '0 0', visibility: 'hidden' }}>
        {phoneScreen}
      </div>
      <div ref={watchEl} style={{ position: 'absolute', left: 0, top: 0, width: WATCH_GLASS.width, height: WATCH_GLASS.height, borderRadius: WATCH_GLASS.borderRadius, overflow: 'hidden', transformOrigin: '0 0', visibility: 'hidden' }}>
        {watchScreen}
      </div>
      <canvas ref={canvas} width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, width, height, opacity: bodyOpacity }} />
    </div>
  );
};

/** Where a flat-facing phone's glass sits in a `width` × `height` frame (CSS px), for handing over to a flat 2D layer. */
export const flatGlassRect = (pose: Pose, width: number, height: number) => {
  const w = (PHONE.screen.w + 1.2) * pose.s * PX_PER_MM;
  const h = (PHONE.screen.h + 1.2) * pose.s * PX_PER_MM;
  const cx = width / 2 + pose.x * (width / 2);
  const cy = height / 2 - pose.y * (height / 2);
  return { left: cx - w / 2, top: cy - h / 2, w, h };
};

/** The pose that puts a flat-facing phone's glass centre at screen (cx, cy) with glass width `w` px. Inverse of flatGlassRect. */
export const phonePoseAt = (cx: number, cy: number, w: number, width: number, height: number, tilt: Partial<Pose> = {}): Pose => ({
  x: (cx - width / 2) / (width / 2),
  y: (height / 2 - cy) / (height / 2),
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  s: w / ((PHONE.screen.w + 1.2) * PX_PER_MM),
  ...tilt,
});
