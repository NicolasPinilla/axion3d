// The truck behind the landing page, played from pictures and films recorded in the game: anyone
// can see what the viewer does, game or not. While nobody scrolls, finished trucks turn on the
// turntable one after another; scrolling then plays the story of the truck on screen picture by
// picture (neighbouring pictures blend, so the motion stays smooth between them). Every visit starts
// with a different truck.

/** How many pictures the story has, from the drawing (first) to the finished truck (last). */
export const FRAME_COUNT = 144;
/** The turntable lap shown while nobody scrolls: its length and frame rate. */
export const SPIN_SECONDS = 16;
export const SPIN_FPS = 30;
/** Size of each picture, in pixels. They are opaque, over the page's background colour. */
export const FRAME_W = 1920;
export const FRAME_H = 960;
/** The pictures are shot this much closer than the page shows them, for sharpness. */
export const FRAME_ZOOM = 1.35;

/** @typedef {{ dir: string, name: string, paint: string }} ShowTruck */

const base = `${import.meta.env.BASE_URL}landing/`;
const VISIT_KEY = 'axion3d.landing.visit';

/** 0..1 of `x` between `a` and `b`, eased at both ends. */
function ramp(/** @type {number} */ x, /** @type {number} */ a, /** @type {number} */ b) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) =>
  a + (b - a) * t;

/** Picture order: both ends first, then a coarse pass over the whole story, then the gaps. */
export function loadOrder(count = FRAME_COUNT) {
  /** @type {number[]} */
  const order = [0, count - 1].slice(0, count);
  const seen = new Set(order);
  for (let step = 16; step >= 1; step /= 2)
    for (let i = 0; i < count; i += step)
      if (!seen.has(i)) {
        seen.add(i);
        order.push(i);
      }
  return order;
}

/**
 * The loaded pictures on either side of position `at`, and how far between them it is.
 * @param {ArrayLike<unknown>} frames  null where a picture has not arrived yet
 * @param {number} at  0..count-1, may be fractional
 * @returns {{ a: number, b: number, t: number } | null}
 */
export function neighbours(frames, at) {
  let a = Math.floor(at);
  let b = Math.ceil(at);
  while (a >= 0 && !frames[a]) a--;
  while (b < frames.length && !frames[b]) b++;
  if (a < 0 && b >= frames.length) return null;
  if (a < 0) return { a: b, b, t: 0 };
  if (b >= frames.length) return { a, b: a, t: 0 };
  return { a, b, t: a === b ? 0 : (at - a) / (b - a) };
}

/**
 * Which truck this visit opens with: the one after the last visit's, remembered in the browser.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage
 * @param {number} count
 */
export function visitTruck(storage, count) {
  if (count < 1) return 0;
  let last = -1;
  try {
    last = Number.parseInt(storage?.getItem(VISIT_KEY) ?? '', 10);
  } catch {
    // storage blocked: every visit starts with the first truck
  }
  const next = Number.isInteger(last) && last >= 0 ? (last + 1) % count : 0;
  try {
    storage?.setItem(VISIT_KEY, String(next));
  } catch {
    // nothing to remember it in
  }
  return next;
}

/**
 * Where the picture goes on a `w` x `h` stage at progress `p`: the framing the page had when the
 * truck was drawn live. Centred under the title at first, then moved aside to make room for the
 * steps; on a narrow screen it is fitted to the width.
 * @param {number} w @param {number} h @param {number} p
 */
export function placement(w, h, p) {
  const aspect = w / h;
  const wide = aspect > 1.05;
  const aside = ramp(p, 0.04, 0.22);
  const scale = (h / (FRAME_H * FRAME_ZOOM)) * (wide ? 1 : Math.max(0.42, aspect * 0.95));
  const cx = wide ? w / 2 + w * lerp(0.14, 0.2, aside) : w / 2;
  // narrow: the headline and the buttons take the bottom half, so the truck sits higher
  const cy = wide ? h / 2 + h * 0.06 * (1 - aside) : h / 2 - h * lerp(0.17, 0.14, aside);
  const width = FRAME_W * scale;
  const height = FRAME_H * scale;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** The story pictures of one truck, fetched a few at a time, coarse pass first. */
class FrameSet {
  /** @param {string} dir @param {number[]} order @param {() => void} arrived */
  constructor(dir, order, arrived) {
    /** @type {(HTMLImageElement | null)[]} */
    this.frames = Array.from({ length: FRAME_COUNT }, () => null);
    this.queue = [...order];
    this.stopped = false;
    const next = async () => {
      for (let i = this.queue.shift(); i !== undefined && !this.stopped; i = this.queue.shift()) {
        const image = new Image();
        image.src = `${base}${dir}/f${String(i).padStart(3, '0')}.webp`;
        try {
          await image.decode();
        } catch {
          continue; // a missing picture is skipped; its neighbours stand in for it
        }
        this.frames[i] = image;
        arrived();
      }
    };
    for (let n = 0; n < 4; n++) void next();
  }

  stop() {
    this.stopped = true;
    this.queue.length = 0;
  }
}

/**
 * @param {HTMLCanvasElement} canvas  inside a positioned box, which the films are added to
 * @returns {{ setProgress: (p: number) => void, dispose: () => void } | null} null without 2D canvas
 */
export function createFrameScene(canvas) {
  const context = canvas.getContext('2d');
  const host = canvas.parentElement;
  if (!context || !host) return null;
  const g = context;
  g.imageSmoothingQuality = 'high';

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let progress = calm ? 0.8 : 0;
  let stopped = false;
  let frame = 0;
  /** @type {ShowTruck[]} */
  let trucks = [];
  let current = 0;
  /** @type {Map<number, FrameSet>} */
  const sets = new Map();

  // two films, so one truck can fade into the next
  const films = [0, 1].map(() => {
    const video = document.createElement('video');
    video.className = 'lp-film';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true');
    video.style.opacity = '0';
    return video;
  });
  let front = 0;
  const caption = document.createElement('p');
  caption.className = 'lp-caption';
  const turntable = document.createElement('div');
  turntable.className = 'lp-turntable';
  turntable.append(...films, caption);
  if (!calm) host.append(turntable);

  /** @param {number} index */
  function storyOf(index) {
    let set = sets.get(index);
    if (!set) {
      const order = calm ? [Math.round(0.8 * (FRAME_COUNT - 1))] : loadOrder(FRAME_COUNT);
      set = new FrameSet(trucks[index].dir, order, schedule);
      sets.set(index, set);
    }
    return set;
  }

  /** How much of the story covers the turntable: none at the top, all of it once scrolling. */
  function storyShare() {
    if (calm) return 1;
    const set = sets.get(current);
    const ready = set && neighbours(set.frames, progress * (FRAME_COUNT - 1));
    return ready ? ramp(progress, 0.004, 0.05) : 0;
  }

  function draw() {
    frame = 0;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!w || !h) return;
    const place = placement(w, h, progress);
    const share = storyShare();

    // the turntable films sit where the pictures would be, and give way as the story takes over
    for (const film of films) {
      film.style.left = `${place.x}px`;
      film.style.top = `${place.y}px`;
      film.style.width = `${place.width}px`;
      film.style.height = `${place.height}px`;
    }
    turntable.style.opacity = String(1 - share);
    caption.style.left = `${place.x + place.width / 2}px`;
    caption.style.top = `${place.y + place.height * 0.86}px`;
    idle(share < 1);

    const set = sets.get(current);
    const pick = set && neighbours(set.frames, progress * (FRAME_COUNT - 1));
    if (!set || !pick || share <= 0) return;
    g.globalAlpha = share;
    g.drawImage(
      /** @type {HTMLImageElement} */ (set.frames[pick.a]),
      place.x,
      place.y,
      place.width,
      place.height,
    );
    if (pick.t > 0) {
      g.globalAlpha = share * pick.t;
      g.drawImage(
        /** @type {HTMLImageElement} */ (set.frames[pick.b]),
        place.x,
        place.y,
        place.width,
        place.height,
      );
    }
    g.globalAlpha = 1;
    // soften the picture's edge so the floor grid melts into the page instead of ending in a line
    g.save();
    g.globalCompositeOperation = 'destination-in';
    g.translate(place.x + place.width / 2, place.y + place.height / 2);
    g.scale(place.width / 2, place.height / 2);
    const edge = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    edge.addColorStop(0.72, '#000');
    edge.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = edge;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  function schedule() {
    if (!frame && !stopped) frame = requestAnimationFrame(draw);
  }

  // the turntable: plays while the top of the page shows, and hands over to the next truck at the
  // end of each lap
  let spinning = false;
  /** @param {boolean} on */
  function idle(on) {
    const film = films[front];
    if (calm || !trucks.length || on === spinning) return;
    spinning = on;
    if (on) void film.play().catch(() => {});
    else film.pause();
  }

  /** @param {number} index  @param {HTMLVideoElement} film */
  function load(index, film) {
    film.src = `${base}${trucks[index].dir}/spin.webm`;
    film.poster = `${base}${trucks[index].dir}/poster.webp`;
    film.loop = trucks.length === 1;
  }

  /** @param {number} index */
  function show(index) {
    current = index;
    const truck = trucks[index];
    caption.textContent = `${truck.name} · ${truck.paint}`;
    films.forEach((film, i) => (film.style.opacity = i === front ? '1' : '0'));
    storyOf(index);
    schedule();
  }

  function nextTruck() {
    if (trucks.length < 2 || stopped) return;
    const following = (current + 1) % trucks.length;
    const outgoing = films[front];
    front = 1 - front;
    const incoming = films[front];
    if (!incoming.src.endsWith(`${trucks[following].dir}/spin.webm`)) load(following, incoming);
    incoming.currentTime = 0;
    void incoming.play().catch(() => {});
    show(following);
    setTimeout(() => {
      outgoing.pause();
      // the one after next starts arriving while this one turns
      load((following + 1) % trucks.length, outgoing);
    }, 1200);
  }
  for (const film of films)
    film.addEventListener('ended', () => film === films[front] && nextTruck());

  void fetch(`${base}trucks.json`)
    .then((r) => (r.ok ? r.json() : []))
    .then((/** @type {ShowTruck[]} */ list) => {
      if (stopped || !Array.isArray(list) || !list.length) return;
      trucks = list;
      const first = visitTruck(globalThis.localStorage ?? null, trucks.length);
      if (!calm) {
        load(first, films[0]);
        if (trucks.length > 1) load((first + 1) % trucks.length, films[1]);
      }
      show(first);
    })
    .catch(() => {});

  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  // nothing turns while the stage is off screen
  const visible = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) idle(false);
    else schedule();
  });
  visible.observe(host);

  return {
    setProgress(p) {
      if (calm || p === progress) return;
      progress = p;
      schedule();
    },
    dispose() {
      stopped = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      visible.disconnect();
      sets.forEach((set) => set.stop());
      for (const film of films) {
        film.pause();
        film.removeAttribute('src');
        film.load();
      }
      turntable.remove();
    },
  };
}
