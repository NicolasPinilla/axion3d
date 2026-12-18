// Scrolling behaviour of the landing page: smooth scroll, the progress that drives the truck and the
// reveals. Without motion (system setting) everything is simply visible and still.
import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, CustomEase);
// slow start, hard brake, a touch of overshoot
const REVEAL = CustomEase.create('reveal', '0.596, 0.003, 0, 1.033');

/**
 * @param {HTMLElement} page the scrolling element
 * @param {(progress: number) => void} onStage progress through the truck section, 0..1
 * @returns {{ goTo: (target: HTMLElement) => void, dispose: () => void }}
 */
export function startMotion(page, onStage) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return { goTo: (target) => target.scrollIntoView(), dispose() {} };
  }
  const content = /** @type {HTMLElement} */ (page.firstElementChild);
  const lenis = new Lenis({ wrapper: page, content, autoRaf: false });
  lenis.on('scroll', ScrollTrigger.update);
  const tick = (/** @type {number} */ time) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  const context = gsap.context((self) => {
    const all = /** @type {(q: string) => HTMLElement[]} */ (self.selector);
    const scroller = page;
    ScrollTrigger.create({
      scroller,
      trigger: all('.lp-stage')[0],
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (st) => onStage(st.progress),
    });

    // the opening: the name wipes in, then the rest
    gsap.from(all('.lp-hero .lp-mark'), {
      clipPath: 'inset(0 100% 0 0)',
      duration: 1.2,
      ease: REVEAL,
    });
    gsap.from(all('.lp-hero-foot > *'), {
      y: 24,
      autoAlpha: 0,
      duration: 0.9,
      stagger: 0.08,
      delay: 0.45,
      ease: REVEAL,
    });
    // leaving the hero, the name is cut away from below
    gsap.to(all('.lp-hero'), {
      clipPath: 'inset(0 0 100% 0)',
      ease: 'none',
      scrollTrigger: { scroller, trigger: all('.lp-hero')[0], start: 'top top', scrub: true },
    });

    // panels open from a line across their middle
    for (const panel of all('[data-reveal]')) {
      gsap.fromTo(
        panel,
        { clipPath: 'inset(50% 0 49% 0)' },
        {
          clipPath: 'inset(0% 0 0% 0)',
          duration: 1.2,
          ease: REVEAL,
          scrollTrigger: { scroller, trigger: panel, start: 'top 92%', once: true },
        },
      );
    }
    for (const fact of all('[data-count]')) {
      const value = { n: 0 };
      gsap.to(value, {
        n: Number(fact.dataset.count),
        duration: 1.4,
        ease: 'power3.out',
        onUpdate: () => (fact.textContent = String(Math.round(value.n))),
        scrollTrigger: { scroller, trigger: fact, start: 'top 85%', once: true },
      });
    }
  }, page);

  return {
    goTo: (target) => lenis.scrollTo(target, { duration: 1.4 }),
    dispose() {
      context.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    },
  };
}
