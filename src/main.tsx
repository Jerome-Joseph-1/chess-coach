import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { getSettings } from './progress/store';
import './ui/tokens.css';

const { theme, board } = getSettings();
if (theme !== 'system') document.documentElement.dataset.theme = theme;
document.documentElement.dataset.board = board;

// iOS Safari only applies :active styles once the page has a touchstart listener.
document.addEventListener('touchstart', () => {}, { passive: true });

// A new version installs and reloads the app as soon as it is found. A phone keeps the app open for days, so it
// looks each time the app comes back to the screen, not only when it starts.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void registration.update();
    });
  },
});

render(<App />, document.getElementById('app')!);
