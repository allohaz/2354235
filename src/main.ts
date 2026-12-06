import './style.css';
import { Game } from './game/game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const loadFill = document.getElementById('load-fill') as HTMLElement;
const loading = document.getElementById('loading') as HTMLElement;
const menu = document.getElementById('menu') as HTMLElement;
const hud = document.getElementById('hud') as HTMLElement;

async function main(): Promise<void> {
  const game = new Game(canvas);
  (window as unknown as { game: Game }).game = game;

  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game.state !== 'loading') game.update(dt);
    requestAnimationFrame(loop);
  };

  await game.init((p) => { loadFill.style.width = `${Math.round(p * 100)}%`; });
  loading.classList.add('hidden');
  menu.classList.remove('hidden');
  requestAnimationFrame(loop);

  document.getElementById('start')!.addEventListener('click', () => {
    menu.classList.add('hidden');
    hud.classList.remove('hidden');
    game.startPlaying();
    canvas.requestPointerLock?.();
  });
  document.getElementById('restart')!.addEventListener('click', () => location.reload());
}

main().catch((e) => {
  console.error(e);
  const el = document.getElementById('load-text');
  if (el) el.textContent = 'Ошибка запуска: ' + (e instanceof Error ? e.message : String(e));
});
