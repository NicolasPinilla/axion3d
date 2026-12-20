import './landing.css';
import { h } from '../ui/dom.js';
import { T } from '../ui/strings.js';
import { L } from './strings.js';
import { startMotion } from './motion.js';
import { createFrameScene } from './frames.js';

/** The brand name set in its own typeface, stretched to the full width available. */
function wordmark() {
  const holder = document.createElement('div');
  holder.innerHTML = `<svg class="lp-mark" viewBox="0 0 1000 118" role="img" aria-label="${T.appName}">
    <text x="0" y="112" textLength="1000" lengthAdjust="spacingAndGlyphs">AXION 3D</text></svg>`;
  return /** @type {SVGElement} */ (holder.firstElementChild);
}

/**
 * Build the landing page. The buttons that open the game are made by the caller.
 * @param {{ actions: () => HTMLElement, status: HTMLElement, onNavOpen: () => void, makeScene?: typeof createFrameScene }} parts
 *   `actions` is called once per place the buttons appear (top and bottom of the page)
 * @returns {{ element: HTMLElement, mount: () => () => void }} `mount` starts the motion once the
 *   element is in the document and returns how to stop it
 */
export function landingView({ actions, status, onNavOpen, makeScene = createFrameScene }) {
  const canvas = /** @type {HTMLCanvasElement} */ (
    h('canvas', { class: 'lp-canvas', 'aria-hidden': 'true' })
  );
  /** @type {(target: HTMLElement) => void} */
  let goTo = (target) => target.scrollIntoView({ behavior: 'smooth' });
  /** @param {string} label @param {HTMLElement} target */
  const jump = (label, target) =>
    h('button', { class: 'lp-link', onClick: () => goTo(target) }, label);

  const steps = h(
    'ol',
    { class: 'lp-steps' },
    L.steps.map((step, i) =>
      h(
        'li',
        { class: 'lp-step' },
        h(
          'div',
          { class: 'lp-panel', 'data-reveal': true },
          h('span', { class: 'lp-step-n', 'aria-hidden': 'true' }, i + 1),
          h('h2', {}, step.title),
          h('p', {}, step.text),
        ),
      ),
    ),
  );

  /** @param {string} name */
  const picture = (name) => `${import.meta.env.BASE_URL}landing/${name}.webp`;
  /** @param {string} name @param {string} alt */
  const shot = (name, alt) =>
    /** @type {HTMLImageElement} */ (
      h('img', {
        class: 'lp-shot',
        src: picture(name),
        alt,
        width: 1280,
        height: 720,
        loading: 'lazy',
        decoding: 'async',
      })
    );

  // the animation can be stopped, and starts stopped for those who asked for less motion
  let playing = !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const film = shot(playing ? 'live' : 'live-still', L.liveAlt);
  const toggle = h(
    'button',
    {
      class: 'lp-btn small lp-pause',
      onClick: () => {
        playing = !playing;
        film.src = picture(playing ? 'live' : 'live-still');
        toggle.textContent = playing ? L.livePause : L.livePlay;
      },
    },
    playing ? L.livePause : L.livePlay,
  );

  const live = h(
    'section',
    { class: 'lp-section lp-live' },
    h('h2', { class: 'lp-big' }, L.liveTitle),
    h('p', { class: 'lp-intro' }, L.liveText),
    h('div', { class: 'lp-film-frame' }, film, toggle),
    h(
      'ul',
      { class: 'lp-ways' },
      L.ways.map(([name, text]) =>
        h('li', { 'data-reveal': true }, h('h3', {}, name), h('p', {}, text)),
      ),
    ),
  );

  const first = L.tutorial[0];
  const screen = shot(first.image, first.alt);
  const caption = h('p', { class: 'lp-intro' }, first.text);
  const picks = L.tutorial.map((step, i) =>
    h(
      'button',
      {
        class: 'lp-pick',
        'aria-pressed': String(i === 0),
        onClick: () => {
          picks.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
          screen.src = picture(step.image);
          screen.alt = step.alt;
          caption.textContent = step.text;
        },
      },
      h('span', { 'aria-hidden': 'true' }, i + 1),
      step.title,
    ),
  );
  const tutorial = h(
    'section',
    { class: 'lp-section lp-tutorial' },
    h('h2', { class: 'lp-title' }, L.tutorialTitle),
    h('p', { class: 'lp-intro' }, L.tutorialText),
    h(
      'div',
      { class: 'lp-guide' },
      h('div', { class: 'lp-picks' }, picks),
      h('div', { 'aria-live': 'polite' }, screen, caption),
    ),
  );

  const features = h(
    'section',
    { class: 'lp-section lp-features' },
    h('h2', { class: 'lp-title' }, L.featuresTitle),
    h(
      'dl',
      {},
      L.features.map(([name, text]) =>
        h('div', { class: 'lp-row', 'data-reveal': true }, h('dt', {}, name), h('dd', {}, text)),
      ),
    ),
  );

  const faq = h(
    'section',
    { class: 'lp-section lp-faq' },
    h('h2', { class: 'lp-title' }, L.faqTitle),
    L.faq.map(([question, answer]) =>
      h('details', {}, h('summary', {}, question), h('p', {}, answer)),
    ),
  );

  const element = h(
    'main',
    { class: 'lp' },
    h(
      'div',
      { class: 'lp-content' },
      h(
        'nav',
        { class: 'lp-nav' },
        h(
          'div',
          { class: 'lp-brand' },
          h('img', { src: '/brand/emblem.png', alt: '' }),
          h('span', {}, 'AXION 3D'),
        ),
        h(
          'div',
          { class: 'lp-links' },
          jump(L.nav.how, steps),
          jump(L.nav.live, live),
          jump(L.nav.tutorial, tutorial),
          jump(L.nav.faq, faq),
        ),
        h('button', { class: 'lp-btn small', onClick: onNavOpen }, L.nav.open),
      ),
      h(
        'div',
        { class: 'lp-stage' },
        h('div', { class: 'lp-sticky' }, canvas),
        h(
          'header',
          { class: 'lp-hero' },
          h('h1', { class: 'sr-only' }, T.appName),
          wordmark(),
          h(
            'div',
            { class: 'lp-hero-foot' },
            h(
              'div',
              { class: 'lp-pitch' },
              h('p', { class: 'lp-headline' }, L.headline),
              h('p', { class: 'lp-lead' }, L.lead),
              actions(),
              status,
              h(
                'ul',
                { class: 'lp-perks' },
                L.perks.map((perk) => h('li', {}, perk)),
              ),
              jump(L.learn, tutorial),
            ),
            h('span', { class: 'lp-scroll', 'aria-hidden': 'true' }, L.scroll),
          ),
        ),
        steps,
      ),
      h('div', { class: 'lp-livery', 'aria-hidden': 'true' }),
      live,
      tutorial,
      features,
      faq,
      h(
        'section',
        { class: 'lp-section lp-privacy' },
        h('h2', { class: 'lp-big' }, L.privacyTitle),
        h('p', {}, L.privacy),
        h(
          'div',
          { class: 'lp-facts' },
          L.facts.map(([value, label]) =>
            h(
              'div',
              { class: 'lp-fact', 'data-reveal': true },
              h('strong', { 'data-count': value }, value),
              h('span', {}, label),
            ),
          ),
        ),
      ),
      h(
        'footer',
        { class: 'lp-section lp-footer' },
        h('h2', { class: 'lp-title' }, L.closing),
        actions(),
        h('p', { class: 'lp-note' }, `${T.pickHelp} ${T.pickPath}`),
        h('p', { class: 'lp-note' }, T.browserNote),
        wordmark(),
        h(
          'div',
          { class: 'lp-legal' },
          h('img', { src: '/brand/byline.png', alt: 'by Nexolabs' }),
          h('p', {}, T.legal),
        ),
      ),
    ),
  );

  return {
    element,
    mount() {
      const scene = makeScene(canvas);
      const motion = startMotion(element, (p) => scene?.setProgress(p));
      goTo = motion.goTo;
      return () => {
        motion.dispose();
        scene?.dispose();
      };
    },
  };
}
