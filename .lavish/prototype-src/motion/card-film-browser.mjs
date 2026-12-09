export function enableCardFilm(root, reduced, isPreview) {
  const video = root.querySelector('.card-film');
  const media = video?.closest('.film-media');
  const control = root.querySelector('.film-control');
  const button = control?.querySelector('[data-film-toggle]');
  const label = button?.querySelector('span');
  if (!video || !control || !label) return;

  let attempted = false;
  function start() {
    if (!video.hasAttribute('src')) {
      const source = document.getElementById('landing-card-film-source')?.textContent.trim();
      if (!source) return;
      video.src = source;
    }
    video.muted = true;
    if (video.ended) video.currentTime = 0;
    video.play().catch(() => {}); // Autoplay or codec restrictions leave the poster and play control.
  }
  function sync() {
    label.textContent = video.ended ? 'Replay sample workflow'
      : !video.paused ? 'Pause sample workflow'
      : video.currentTime > 0 ? 'Resume sample workflow' : 'Play sample workflow';
  }
  function refresh() {
    control.hidden = !isPreview();
    if (control.hidden) {
      video.pause();
      media.classList.remove('is-ready');
    }
  }
  button.addEventListener('click', () => {
    attempted = true;
    if (video.paused || video.ended) start();
    else video.pause();
  });
  video.addEventListener('playing', () => { media.classList.add('is-ready'); sync(); });
  video.addEventListener('pause', sync);
  video.addEventListener('ended', sync);
  video.addEventListener('error', () => {
    media.classList.remove('is-ready');
    button.disabled = true;
    label.textContent = 'Video unavailable in this browser';
  });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!isPreview() || entry.intersectionRatio < 0.18) video.pause();
      if (!attempted && isPreview() && !reduced.matches && !document.hidden && entry.intersectionRatio >= 0.64) {
        attempted = true;
        start();
      }
    }, {threshold: [0, 0.18, 0.64]});
    observer.observe(media);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) video.pause(); });
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      video.pause();
      media.classList.remove('is-ready');
    }
  });
  document.querySelector('ds-screens')?.addEventListener('click', refresh);
  refresh();
}
