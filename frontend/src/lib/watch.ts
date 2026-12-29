const KEY_CODES = [
  ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal"],
  ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash"],
  ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote"],
  ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash"],
] as const;

const KEY_STAGGER = [0, 1.5, 1.8, 2.3];
const US_KEYS = "`1234567890-=qwertyuiop[]\\asdfghjkl;'zxcvbnm,./";

const FINGERS: Record<string, [number, number]> = Object.fromEntries(
  (
    [
      [0, 4, "Escape Backquote Digit1 KeyQ KeyA KeyZ ShiftLeft"],
      [0, 3, "Digit2 KeyW KeyS KeyX"],
      [0, 2, "Digit3 KeyE KeyD KeyC"],
      [0, 1, "Digit4 Digit5 KeyR KeyT KeyF KeyG KeyV KeyB"],
      [1, 1, "Digit6 Digit7 KeyY KeyU KeyH KeyJ KeyN KeyM"],
      [1, 2, "Digit8 KeyI KeyK Comma"],
      [1, 3, "Digit9 KeyO KeyL Period"],
      [1, 4, "Digit0 Minus Equal KeyP BracketLeft BracketRight Backslash Semicolon Quote Slash ShiftRight Backspace Enter"],
    ] as [number, number, string][]
  ).flatMap(([hand, finger, list]) => list.split(" ").map((code) => [code, [hand, finger]] as [string, [number, number]]))
);

const HAND_LINKS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const EM_TOP = 1025 / 1300;

type Point = [number, number];

interface SpringState {
  value: number;
  target: number;
  velocity: number;
  response: number;
  damping: number;
}

interface KeyPos {
  x: number;
  y: number;
  wide?: number;
}

interface MousePos {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TipState {
  x: SpringState;
  y: SpringState;
  pressUntil: number;
}

interface HandState {
  side: number;
  rest: Point[];
  points: Point[];
  tips: TipState[];
  shift: { x: SpringState; y: SpringState };
}

interface KeyboardLayout {
  keys: Map<string, KeyPos>;
  pitchX: number;
  pitchY: number;
  scale: number;
  left: number;
  home: number;
  mouse: MousePos | null;
  labels: Map<string, string>;
  glow: Map<string, number>;
  clicks: [number, number];
}

export interface WatchOptions {
  layer: HTMLCanvasElement | null;
  deskHost: HTMLElement | null;
}

export interface WatchInstance {
  pressKey: (code: string, shift?: boolean) => void;
  recolor: () => void;
  destroy: () => void;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function spring(value: number, response = 0.35, damping = 1): SpringState {
  return { value, target: value, velocity: 0, response, damping };
}

function rgbOf(value: string, fallback: string): string {
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return "212, 212, 216";
  probe.fillStyle = value || fallback;
  const color = probe.fillStyle;
  if (color.startsWith("#")) {
    return [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16)).join(", ");
  }
  return (color.match(/\d+/g) || ["212", "212", "216"]).slice(0, 3).join(", ");
}

export function createWatch({ layer, deskHost }: WatchOptions): WatchInstance {
  if (!layer || !deskHost) {
    return { pressKey: () => {}, recolor: () => {}, destroy: () => {} };
  }
  const canvas = layer;
  const host = deskHost;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { pressKey: () => {}, recolor: () => {}, destroy: () => {} };
  }
  const g = ctx;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");

  const colors = { ink: "212, 212, 216", accent: "228, 228, 231" };
  let width = 0;
  let height = 0;
  let raf = 0;
  let last = 0;
  let destroyed = false;
  let layoutMap: Map<string, string> | null = null;
  let kb: KeyboardLayout | null = null;
  let hands: HandState[] = [];

  const pointer = { x: -1, y: -1, drift: [0, 0] as [number, number] };
  const desk = {
    vis: spring(1, 0.3, 1),
    mouse: spring(0, 0.28, 1),
    ox: spring(0, 0.18, 1),
    oy: spring(0, 0.18, 1),
    mode: "keys" as "keys" | "mouse",
  };

  function advance(s: SpringState, dt: number): boolean {
    if (reduced.matches) {
      s.value = s.target;
      s.velocity = 0;
      return true;
    }
    const stiffness = ((2 * Math.PI) / s.response) ** 2;
    const friction = (4 * Math.PI * s.damping) / s.response;
    let left = Math.min(Math.max(dt, 0), 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 240);
      s.velocity += (-stiffness * (s.value - s.target) - friction * s.velocity) * h;
      s.value += s.velocity * h;
      left -= h;
    }
    const settled = Math.abs(s.value - s.target) < 0.002 && Math.abs(s.velocity) < 0.02;
    if (settled) {
      s.value = s.target;
      s.velocity = 0;
    }
    return settled;
  }

  function recolor() {
    const style = getComputedStyle(host);
    colors.ink = rgbOf(style.getPropertyValue("--ink").trim(), "#d4d4d8");
    colors.accent = rgbOf(style.getPropertyValue("--accent").trim(), "#e4e4e7");
    wake();
  }

  function labelFor(code: string, n: number): string {
    return layoutMap?.get(code) || US_KEYS[n];
  }

  function place(scale: number, box: DOMRect, withMouse: boolean) {
    const pitchX = 21.6 * scale;
    const pitchY = 26 * scale;
    const home = box.top + box.height * 0.5 - 0.5 * pitchY;
    const keys = new Map<string, KeyPos>();
    KEY_CODES.forEach((row, k) =>
      row.forEach((code, n) => keys.set(code, { x: (KEY_STAGGER[k] + n) * pitchX, y: home + (k - 2) * pitchY }))
    );
    keys.set("Space", { x: 6.4 * pitchX, y: home + 2 * pitchY, wide: 5.6 * pitchX });
    keys.set("ShiftLeft", { x: 0.4 * pitchX, y: home + pitchY });
    keys.set("ShiftRight", { x: 12.8 * pitchX, y: home + pitchY });
    keys.set("Backspace", { x: 13.6 * pitchX, y: home - 2 * pitchY });
    keys.set("Enter", { x: 13.3 * pitchX, y: home });
    keys.set("Escape", { x: -1.1 * pitchX, y: home - 2 * pitchY });
    const mouse: MousePos | null = withMouse
      ? { x: 14.7 * pitchX + 70 * scale, y: home + 0.2 * pitchY, w: 34 * scale, h: 56 * scale }
      : null;

    let lo = Infinity;
    let hi = -Infinity;
    for (const [code, key] of keys) {
      const half = key.wide ? key.wide / 2 : (code === "Escape" ? 3 : 1) * 3.6 * scale;
      lo = Math.min(lo, key.x - half);
      hi = Math.max(hi, key.x + half);
    }
    if (mouse) {
      lo = Math.min(lo, mouse.x - mouse.w / 2);
      hi = Math.max(hi, mouse.x + mouse.w / 2);
    }
    const left = box.left + box.width / 2 - (lo + hi) / 2;
    for (const key of keys.values()) key.x += left;
    if (mouse) mouse.x += left;
    return { keys, pitchX, pitchY, scale, left, home, mouse };
  }

  function keyPose(side: number): Point[] {
    if (!kb) return [];
    const { keys, pitchX, pitchY, scale: s } = kb;
    const tips: Point[] = (side === 0 ? ["KeyF", "KeyD", "KeyS", "KeyA"] : ["KeyJ", "KeyK", "KeyL", "Semicolon"]).map(
      (code) => {
        const k = keys.get(code)!;
        return [k.x, k.y + 3 * s];
      }
    );
    const center = tips.reduce((sum, [x]) => sum + x, 0) / 4;
    const space = keys.get("Space")!;
    const thumb: Point = [space.x + (side === 0 ? -1.2 : 1.2) * pitchX, space.y + 2 * s];
    const wrist: Point = [center + (side === 0 ? 10 : -10) * s, tips[0][1] + 3.7 * pitchY];
    const cmc: Point = [wrist[0] + (side === 0 ? 26 : -26) * s, wrist[1] - 16 * s];
    const base: Point = [cmc[0] + (thumb[0] - cmc[0]) * 0.4, cmc[1] + (thumb[1] - cmc[1]) * 0.4 + 4 * s];
    const rest: Point[] = [wrist, cmc, base, lerp(base, thumb, 0.55), thumb];
    tips.forEach((tip, f) => {
      const knuckle: Point = [tip[0] * 0.82 + center * 0.18, tip[1] + 1.55 * pitchY - Math.abs(f - 1.5) * 3 * s];
      rest.push(knuckle, lerp(knuckle, tip, 0.42), lerp(knuckle, tip, 0.74), tip);
    });
    return rest;
  }

  function mousePose(mx: number, my: number): Point[] {
    const { w, h } = kb!.mouse!;
    const at = (u: number, v: number): Point => [mx + u * w, my + v * h];
    const pose: Point[] = [at(0.1, 1.05), at(-0.45, 0.7), at(-0.62, 0.42), at(-0.7, 0.18), at(-0.66, -0.02)];
    const fingers: [Point, Point][] = [
      [at(-0.2, 0.2), at(-0.2, -0.38)],
      [at(0.08, 0.18), at(0.2, -0.38)],
      [at(0.32, 0.26), at(0.52, -0.08)],
      [at(0.46, 0.4), at(0.66, 0.16)],
    ];
    for (const [knuckle, tip] of fingers) {
      pose.push(knuckle, lerp(knuckle, tip, 0.42), lerp(knuckle, tip, 0.74), tip);
    }
    return pose;
  }

  function makeHand(side: number): HandState {
    const rest = keyPose(side);
    return {
      side,
      rest,
      points: rest.map((p) => [...p] as Point),
      tips: [0, 1, 2, 3, 4].map((f) => ({
        x: spring(rest[4 + f * 4][0], 0.07, 0.82),
        y: spring(rest[4 + f * 4][1], 0.07, 0.82),
        pressUntil: 0,
      })),
      shift: { x: spring(0, 0.2, 1), y: spring(0, 0.2, 1) },
    };
  }

  function layout() {
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      kb = null;
      hands = [];
      return;
    }
    const withMouse = finePointer.matches;
    const flat = KEY_CODES.flat();
    const labels = new Map<string, string>();
    flat.forEach((code, n) => labels.set(code, labelFor(code, n)));
    labels.set("ShiftLeft", "↑");
    labels.set("ShiftRight", "↑");
    labels.set("Backspace", "←");
    labels.set("Enter", "↩");
    labels.set("Escape", "esc");

    const needW = (withMouse ? 470 : 380) + 40;
    const needH = 190;
    const scale = clamp(Math.min(rect.width / needW, rect.height / needH), 0.65, 1.85);

    kb = { ...place(scale, rect, withMouse), labels, glow: new Map(), clicks: [0, 0] };
    hands = [makeHand(0), makeHand(1)];
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
    wake();
  }

  function reach(hand: HandState, finger: number, key: KeyPos, now: number, hold: number) {
    if (!kb) return;
    const tip = hand.tips[finger];
    const [rx, ry] = hand.rest[4 + finger * 4];
    tip.x.target = key.x;
    tip.y.target = key.y + 3 * kb.scale;
    tip.pressUntil = now + hold;
    hand.shift.x.target = (key.x - rx) * 0.22;
    hand.shift.y.target = (key.y + 3 * kb.scale - ry) * 0.22;
  }

  function pressKey(code: string, shift = false) {
    if (!kb) return;
    const key = kb.keys.get(code);
    if (!key) return;
    const now = performance.now();
    desk.mode = "keys";
    kb.glow.set(code, now);

    const [side, finger] = code === "Space" ? [1, 0] : FINGERS[code] || [1, 4];
    reach(hands[side], finger, key, now, 120);

    if (shift) {
      const shiftKey = side === 0 ? "ShiftRight" : "ShiftLeft";
      const shiftPos = kb.keys.get(shiftKey);
      if (shiftPos) {
        kb.glow.set(shiftKey, now);
        reach(hands[1 - side], 4, shiftPos, now, 160);
      }
    }
    wake();
  }

  function bendFinger(points: Point[], f: number, tx: number, ty: number) {
    points[4 + f * 4] = [tx, ty];
    if (f === 0) {
      points[3] = lerp(points[2], [tx, ty], 0.55);
      return;
    }
    const knuckle = points[1 + f * 4];
    points[2 + f * 4] = lerp(knuckle, [tx, ty], 0.42);
    points[3 + f * 4] = lerp(knuckle, [tx, ty], 0.74);
  }

  function stepHands(now: number, dt: number): boolean {
    let moving = false;
    for (const hand of hands) {
      if (hand.tips.every((tip) => now > tip.pressUntil + 250)) {
        hand.shift.x.target = 0;
        hand.shift.y.target = 0;
      }
      if (!advance(hand.shift.x, dt)) moving = true;
      if (!advance(hand.shift.y, dt)) moving = true;

      const points: Point[] = hand.rest.map(([x, y]) => [x + hand.shift.x.value, y + hand.shift.y.value]);
      hand.tips.forEach((tip, f) => {
        const [rx, ry] = hand.rest[4 + f * 4];
        if (now > tip.pressUntil) {
          tip.x.target = rx + hand.shift.x.target;
          tip.y.target = ry + hand.shift.y.target;
        }
        if (!advance(tip.x, dt)) moving = true;
        if (!advance(tip.y, dt)) moving = true;
        if (now < tip.pressUntil) moving = true;
        bendFinger(points, f, tip.x.value, tip.y.value);
      });
      hand.points = points;
    }
    return moving;
  }

  function frameBox(points: Point[]): [number, number, number, number] {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return [Math.min(...xs) - 6, Math.min(...ys) - 6, Math.max(...xs) + 6, Math.max(...ys) + 6];
  }

  function drawKeyboard(vis: number, now: number) {
    if (!kb) return;
    g.font = `${12 * kb.scale}px ui-monospace, monospace`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    for (const [code, key] of kb.keys) {
      const at = kb.glow.get(code);
      const glow = at === undefined ? 0 : clamp(1 - (now - at) / 260, 0, 1);
      g.fillStyle = `rgba(${glow > 0 ? colors.accent : colors.ink}, ${((0.18 + 0.65 * glow) * vis).toFixed(3)})`;
      if (key.wide) {
        g.fillRect(Math.round(key.x - key.wide / 2), Math.round(key.y) - (glow > 0 ? 1 : 0), Math.round(key.wide), glow > 0 ? 2 : 1);
      } else {
        g.fillText(kb.labels.get(code) || "", key.x, key.y + 1 + 12 * kb.scale * (EM_TOP - 0.5));
      }
    }
    g.textAlign = "left";
  }

  function drawHandShape(
    points: Point[],
    vis: number,
    now: number,
    tips: TipState[] | null,
    label: string,
    side: number
  ) {
    g.lineWidth = 0.75;
    g.strokeStyle = `rgba(${colors.ink}, ${(0.28 * vis).toFixed(3)})`;
    g.beginPath();
    for (const [a, b] of HAND_LINKS) {
      g.moveTo(points[a][0], points[a][1]);
      g.lineTo(points[b][0], points[b][1]);
    }
    g.stroke();

    points.forEach(([x, y], k) => {
      const tip = tips && k > 0 && k % 4 === 0 ? tips[k / 4 - 1] : null;
      const pressing = tip && now < tip.pressUntil;
      const size = pressing ? 4 : 2;
      g.fillStyle = pressing
        ? `rgba(${colors.accent}, ${vis.toFixed(3)})`
        : `rgba(${colors.ink}, ${(0.55 * vis).toFixed(3)})`;
      g.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
    });

    const box = frameBox(points);
    g.strokeStyle = `rgba(${colors.ink}, ${(0.2 * vis).toFixed(3)})`;
    g.strokeRect(Math.round(box[0]) + 0.5, Math.round(box[1]) + 0.5, Math.round(box[2] - box[0]), Math.round(box[3] - box[1]));

    g.font = `8px ui-monospace, monospace`;
    const widthOf = g.measureText(label).width;
    const lx = side === 0 ? box[0] : box[2] - widthOf;
    g.fillStyle = `rgba(${colors.ink}, ${(0.5 * vis).toFixed(3)})`;
    g.fillText(label, Math.round(lx), Math.round(box[1] - 5));
  }

  function drawMouse(vis: number, now: number): Point {
    const mouse = kb!.mouse!;
    const mx = mouse.x + desk.ox.value;
    const my = mouse.y + desk.oy.value;
    const { w, h } = mouse;
    const alpha = vis * (0.35 + 0.65 * desk.mouse.value);

    g.lineWidth = 0.9;
    g.strokeStyle = `rgba(${colors.ink}, ${(0.45 * alpha).toFixed(3)})`;
    g.beginPath();
    g.roundRect(mx - w / 2, my - h / 2, w, h, w / 2);
    g.stroke();

    g.beginPath();
    g.moveTo(mx, my - h / 2);
    g.lineTo(mx, my - h * 0.1);
    g.moveTo(mx - w / 2, my - h * 0.1);
    g.lineTo(mx + w / 2, my - h * 0.1);
    g.stroke();

    for (let side = 0; side < 2; side++) {
      if (kb!.clicks[side] <= now) continue;
      g.fillStyle = `rgba(${colors.accent}, ${(0.55 * alpha).toFixed(3)})`;
      g.beginPath();
      if (side === 0) g.roundRect(mx - w / 2 + 1, my - h / 2 + 1, w / 2 - 1.5, h * 0.4 - 1.5, [w / 2, 0, 0, 0]);
      else g.roundRect(mx + 0.5, my - h / 2 + 1, w / 2 - 1.5, h * 0.4 - 1.5, [0, w / 2, 0, 0]);
      g.fill();
    }

    g.fillStyle = `rgba(${colors.ink}, ${(0.5 * alpha).toFixed(3)})`;
    g.fillRect(Math.round(mx - 1), Math.round(my - h * 0.36), 2, Math.round(h * 0.12));

    if (desk.mouse.value > 0.4 && pointer.x >= 0) {
      g.font = `8px ui-monospace, monospace`;
      const lines = [`['mouse:u'] ${(pointer.x / width).toFixed(7)}`, (pointer.y / height).toFixed(7)];
      g.fillStyle = `rgba(${colors.ink}, ${(0.55 * alpha * desk.mouse.value).toFixed(3)})`;
      lines.forEach((line, k) => g.fillText(line, Math.round(mx + w / 2 + 12), Math.round(my - h / 2 + 6 + k * 9)));
    }
    return [mx, my];
  }

  function drawDesk(now: number, dt: number): boolean {
    if (!kb) return false;
    // Fixed in the background: keep keyboard, mouse, and hands visible
    desk.vis.target = 1;
    desk.mouse.target = kb.mouse && desk.mode === "mouse" ? 1 : 0;

    let moving = !advance(desk.vis, dt);
    if (!advance(desk.mouse, dt)) moving = true;

    pointer.drift = [
      pointer.drift[0] * Math.pow(0.02, dt),
      pointer.drift[1] * Math.pow(0.02, dt),
    ];
    desk.ox.target = clamp(pointer.drift[0], -28, 28) * kb.scale;
    desk.oy.target = clamp(pointer.drift[1], -16, 16) * kb.scale;

    if (!advance(desk.ox, dt) || !advance(desk.oy, dt)) moving = true;
    if (stepHands(now, dt)) moving = true;

    const vis = desk.vis.value;
    drawKeyboard(vis, now);
    let mouseAt: Point | null = null;
    if (kb.mouse) mouseAt = drawMouse(vis, now);

    const left = hands[0];
    drawHandShape(left.points, vis, now, left.tips, `['hand0:u'] ${(left.points[0][0] / width).toFixed(7)}`, 0);

    const right = hands[1];
    let points = right.points;
    if (mouseAt && desk.mouse.value > 0.001) {
      const pose = mousePose(mouseAt[0], mouseAt[1]);
      points = points.map((pt, k) => lerp(pt, pose[k], desk.mouse.value));
    }
    drawHandShape(
      points,
      vis,
      now,
      desk.mouse.value > 0.5 ? null : right.tips,
      `['hand1:u'] ${(points[0][0] / width).toFixed(7)}`,
      1
    );

    const hasActiveGlow = Array.from(kb.glow.values()).some((at) => now - at < 260);
    const hasActiveClick = kb.clicks.some((c) => c > now);
    return moving || hasActiveGlow || hasActiveClick;
  }

  function tick(now: number) {
    raf = 0;
    if (destroyed || document.hidden) {
      last = 0;
      return;
    }
    const dt = last ? clamp((now - last) / 1000, 0, 0.1) : 1 / 60;
    last = now;
    g.clearRect(0, 0, width, height);
    const busy = drawDesk(now, dt);
    if (busy) raf = requestAnimationFrame(tick);
    else last = 0;
  }

  function wake() {
    if (!destroyed && !raf && !document.hidden) raf = requestAnimationFrame(tick);
  }

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (pointer.x >= 0) {
      pointer.drift[0] += (e.clientX - pointer.x) * 0.35;
      pointer.drift[1] += (e.clientY - pointer.y) * 0.35;
    }
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    desk.mode = "mouse";
    wake();
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (kb) kb.clicks[e.button === 2 ? 1 : 0] = performance.now() + 160;
    desk.mode = "mouse";
    wake();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!e.repeat) pressKey(e.code, e.shiftKey);
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", wake);

  const ro = new ResizeObserver(() => layout());
  ro.observe(host);

  const navKb = (
    navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }
  ).keyboard;
  navKb?.getLayoutMap?.().then((map) => {
    layoutMap = map;
    layout();
  }).catch(() => {});

  recolor();
  resize();

  return {
    pressKey,
    recolor,
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", wake);
    },
  };
}
