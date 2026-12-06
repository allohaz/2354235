import { TOWERS, TOWER_ORDER, WAVE_COUNT } from '../config';
import type { Cost } from '../config';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export class Hud {
  private gold = $('v-gold'); private wood = $('v-wood'); private stone = $('v-stone');
  private wave = $('wave-text'); private waveSub = $('wave-sub');
  private prompt = $('prompt'); private toastBox = $('toasts');
  private fortFill = $('fort-fill'); private fortText = $('fort-text');
  private hpFill = $('hp-fill');
  private harvest = $('harvest'); private harvestFill = $('harvest-fill');
  private hotbar = $('hotbar');
  private slotsEls: HTMLElement[] = [];
  private objBuild = $('obj-build'); private objWave = $('obj-wave'); private objExplore = $('obj-explore');
  private region = $('region-name');

  constructor() {
    TOWER_ORDER.forEach((k, i) => {
      const d = TOWERS[k];
      const el = document.createElement('div');
      el.className = 'slot';
      el.innerHTML = `<b>${i + 1}</b><span class="n">${d.name}</span><span class="c">${d.cost.gold}<i class="g"></i> ${d.cost.wood}<i class="w"></i> ${d.cost.stone}<i class="s"></i></span>`;
      this.hotbar.appendChild(el);
      this.slotsEls.push(el);
    });
  }

  pulse(which: 'gold' | 'wood' | 'stone'): void {
    const el = which === 'gold' ? this.gold : which === 'wood' ? this.wood : this.stone;
    el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
  }

  toast(text: string, sec = 3.5): void {
    const el = document.createElement('div');
    el.className = 'toast'; el.textContent = text;
    this.toastBox.appendChild(el);
    while (this.toastBox.children.length > 4) this.toastBox.removeChild(this.toastBox.firstChild!);
    setTimeout(() => el.classList.add('out'), sec * 1000);
    setTimeout(() => el.remove(), sec * 1000 + 600);
  }

  setPrompt(html: string): void { this.prompt.innerHTML = html; this.prompt.style.opacity = html ? '1' : '0'; }
  setRegion(name: string): void { this.region.textContent = name; }

  update(o: {
    res: Cost; wave: number; phase: string; timer: number; duration: number; enemies: number; canCall: boolean;
    fortHp: number; fortMax: number; hp: number; hpMax: number; towers: number; discovered: number;
    harvest: number; affordable: boolean[]; selected: number;
  }): void {
    this.gold.textContent = String(Math.floor(o.res.gold));
    this.wood.textContent = String(Math.floor(o.res.wood));
    this.stone.textContent = String(Math.floor(o.res.stone));
    const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
    if (o.phase === 'prep') {
      this.wave.textContent = `Подготовка`;
      this.waveSub.textContent = `Первая волна через ${mmss(o.timer)}  •  [N] начать сейчас`;
    } else {
      this.wave.textContent = `Волна ${Math.min(o.wave, WAVE_COUNT)}/${WAVE_COUNT}`;
      const left = o.duration - o.timer;
      this.waveSub.textContent = `Врагов: ${o.enemies}  •  ${o.phase === 'final' ? 'финальная схватка' : 'следующая через ' + mmss(left)}${o.canCall ? '  •  [N] вызвать досрочно (+50 з.)' : ''}`;
    }
    const f = Math.max(0, o.fortHp / o.fortMax);
    this.fortFill.style.width = `${f * 100}%`;
    this.fortText.textContent = `Крепость ${Math.ceil(o.fortHp)} / ${o.fortMax}`;
    this.hpFill.style.width = `${Math.max(0, o.hp / o.hpMax) * 100}%`;
    this.harvest.style.opacity = o.harvest > 0 ? '1' : '0';
    this.harvestFill.style.width = `${o.harvest * 100}%`;
    this.slotsEls.forEach((el, i) => { el.classList.toggle('no', !o.affordable[i]); el.classList.toggle('sel', i === o.selected); });
    this.objBuild.textContent = `Построить 3 башни (${Math.min(3, o.towers)}/3)`;
    this.objBuild.classList.toggle('done', o.towers >= 3);
    this.objWave.textContent = `Выдержать волны (${Math.min(o.wave, WAVE_COUNT)}/${WAVE_COUNT})`;
    this.objExplore.textContent = `Исследовать мир (${o.discovered}/25)`;
    this.objExplore.classList.toggle('done', o.discovered >= 25);
  }
}
