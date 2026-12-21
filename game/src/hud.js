// A player's HUD, laid over their view: lap and time, spell, place, map, the messages. Split screen
// draws one per view, smaller.
import { DRAFT } from './draft.js';
import { SPELLS } from './items.js';
import { makeMinimap } from './course.js';

export const fmt = (s) => `${Math.floor(s / 60)}'${(s % 60).toFixed(2).padStart(5, '0')}"`;
export const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || 'th');

const HTML = `<div class="racebox panel"><div class="lap"></div><div class="time"></div><div class="best"></div></div>
  <div class="item panel"><span class="hint">no spell</span></div>
  <div class="draft" hidden></div><div class="pos"></div><div class="msg"></div><div class="title panel"></div><div class="feed"></div>`;

export class Hud {
  // kart: whose; track, laps, title: the race's
  constructor(kart, track, laps, { minimap = true, hidden = false } = {}) {
    this.kart = kart;
    this.track = track;
    this.laps = laps;
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = HTML;
    this.root.hidden = hidden;
    this.el = Object.fromEntries(['lap', 'time', 'best', 'item', 'pos', 'draft', 'msg', 'title', 'feed'].map((c) => [c, this.root.querySelector(`.${c}`)]));
    this.el.title.textContent = track.data.title;
    this.drawMap = minimap ? makeMinimap(track, this.root) : null;
    this.shown = {};
    document.body.appendChild(this.root);
  }

  // the part of the screen it covers (CSS pixels), everything in it `scale` of its full-screen size
  fit({ x, y, w, h }, scale) {
    Object.assign(this.root.style, { left: `${x}px`, top: `${y}px`, width: `${w / scale}px`, height: `${h / scale}px`, transform: `scale(${scale})` });
  }

  text(name, value, html = false) {                  // written only when it changes
    if (this.shown[name] === value) return;
    this.shown[name] = value;
    this.el[name][html ? 'innerHTML' : 'textContent'] = value;
  }

  // a line in the feed; lines about this player are gold and always shown, others only when there is room
  feed(html, mine) {
    const f = this.el.feed;
    if (!mine && f.children.length > 2) return;
    const d = document.createElement('div');
    d.innerHTML = html;
    if (mine) d.className = 'you';
    f.appendChild(d);
    while (f.children.length > 4) f.firstChild.remove();
    setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, 3200);
  }

  // how far along an open course a kart is, in percent
  done(k) { const t = this.track; return Math.round(100 * Math.min(1, Math.max(0, (k.progress - t.start) / (t.finish - t.start)))); }

  update(t, place, karts) {
    const k = this.kart;
    const ord = ordinal(place);
    const flying = k.turbo > 0 && k.draftCool > DRAFT.cooldown - DRAFT.duration;
    this.el.draft.hidden = k.finished || !(flying || k.draft > 0);
    if (!this.el.draft.hidden) {
      this.text('draft', flying ? 'Slipstream!' : 'Drafting');
      this.el.draft.style.setProperty('--charge', (flying ? 100 : k.draft * 100) + '%');
    }
    this.text('pos', `${place}<small>${ord.slice(String(place).length)}</small>`, true);
    this.text('item', k.item ? `<img src="icons/${SPELLS[k.item].icon}.png" alt=""><span>${SPELLS[k.item].name}</span>` : '<span class="hint">no spell</span>', true);
    this.text('lap', this.track.open ? `${this.done(k)}% of the way` : `Lap ${Math.min(this.laps, Math.max(1, k.lap + 1))} / ${this.laps}`);
    this.text('best', k.bestLap ? `best lap ${fmt(k.bestLap)}` : '');
    this.text('time', fmt(k.finished ? k.finishTime : Math.max(0, t)));
    this.drawMap?.(karts, k);
  }

  message(text) { this.text('msg', text); }
  dispose() { this.root.remove(); }
}
