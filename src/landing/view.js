// The landing page is written in index.html, so it can be read and indexed without script. This adds
// what moves on it: the truck and livery switchers and the reveals.

/**
 * @param {HTMLElement} page the `.lp` element, already in the document
 * @returns {() => void} stops everything
 */
export function enhance(page) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // with data saving on, the posters are enough
  const still = calm || /** @type {any} */ (navigator).connection?.saveData === true;
  const video = /** @type {HTMLVideoElement} */ (page.querySelector('.lp-stage video'));
  const picks = /** @type {HTMLButtonElement[]} */ ([...page.querySelectorAll('[data-truck]')]);
  const play = () => {
    if (!still) void video.play().catch(() => {});
  };

  for (const pick of picks)
    pick.onclick = () => {
      if (pick.getAttribute('aria-pressed') === 'true') return;
      picks.forEach((p) => p.setAttribute('aria-pressed', String(p === pick)));
      const base = `${import.meta.env.BASE_URL}landing/${pick.dataset.truck}/`;
      video.classList.add('is-changing');
      // swap once the old truck has faded out, fade in once the new one has a picture
      setTimeout(
        () => {
          video.poster = `${base}poster.webp`;
          if (still) video.preload = 'none';
          video.src = `${base}spin.webm`;
          video.onloadeddata = () => video.classList.remove('is-changing');
          video.onerror = () => video.classList.remove('is-changing');
          play();
        },
        calm ? 0 : 220,
      );
    };

  // nothing moves while it is off screen
  const onScreen = new IntersectionObserver(([entry]) =>
    entry?.isIntersecting ? play() : video.pause(),
  );
  onScreen.observe(video);

  const shot = /** @type {HTMLImageElement} */ (page.querySelector('[data-livery-shot]'));
  const liveries = /** @type {HTMLButtonElement[]} */ ([...page.querySelectorAll('[data-livery]')]);
  for (const button of liveries)
    button.onclick = () => {
      liveries.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      shot.src = `${import.meta.env.BASE_URL}landing/livery-${button.dataset.livery}.webp`;
    };

  // blocks below the fold rise into place; without script or motion they are simply there
  const reveal = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          entry.target.classList.remove('is-below');
          reveal.unobserve(entry.target);
        }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  if (!calm)
    for (const block of page.querySelectorAll('.lp-section > *, .lp-area > *'))
      if (block.getBoundingClientRect().top > innerHeight) {
        block.classList.add('is-below');
        reveal.observe(block);
      }

  return () => {
    onScreen.disconnect();
    reveal.disconnect();
    video.pause();
  };
}
