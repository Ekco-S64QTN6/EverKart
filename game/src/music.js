// Three soundtracks. The race mix and the original score are built from the player's
// files. Keep the menu remix, and fall back to it for the menu between tracks.
import { SONGS, remixOf } from './soundtrack/index.js';

// what to try for a track, the player's choice first: { what, url, start, end } ('race', 'neobitz' or 'eq')
export function musicFiles(track, tune, style) {
  const remix = remixOf(track), own = tune ? { what: tune, url: `music/${tune}` } : null;
  const mix = remix && { what: remix.title, url: remix.url, start: remix.start, end: remix.end };
  if (style === 'race' && tune) return [{ what: `race_${tune}`, url: `music/race_${tune}` }, mix, own].filter(Boolean);
  return (style === 'eq' ? [own, mix] : [mix, own]).filter(Boolean);
}

export class Music {
  constructor(sfx) {
    this.sfx = sfx;                                // (muted: no audio context, and nothing plays)
    this.level = 0.6;
    this.playing = null;                           // { what, src, gain }
    this.turn = 0;                                 // the latest call wins: a slow load does not start over a newer one
  }

  play(track, tune, style) { return this.start(musicFiles(track, tune, style)); }
  menu() { const m = SONGS.menu_music01; return this.start([{ what: 'menu', url: m.url, start: m.start, end: m.end }]); }

  async start(files) {
    if (!this.sfx.enabled) return;
    const turn = ++this.turn;
    if (files.length && this.playing?.what === files[0].what) return;
    await this.sfx.load();
    const { ctx } = this.sfx;
    if (!ctx) return;
    let buffer = null, got = null;
    for (const f of files) {
      try {
        const r = await fetch(f.url);
        if (!r.ok || !/audio|ogg|octet/.test(r.headers.get('content-type') || 'audio')) continue;
        buffer = await ctx.decodeAudioData(await r.arrayBuffer());
        got = f;
        break;
      } catch { /* not there: the next one */ }
    }
    if (turn !== this.turn) return;
    this.halt(0.4);
    if (!buffer) return;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    if (got.end) { src.loopStart = got.start; src.loopEnd = got.end; }
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(this.level, ctx.currentTime, 0.1);
    src.connect(gain).connect(ctx.destination);
    src.start();
    this.playing = { what: got.what, src, gain };
  }

  volume(v) {
    this.level = v;
    if (this.playing) this.playing.gain.gain.setTargetAtTime(v, this.sfx.ctx.currentTime, 0.05);
  }

  halt(fade) {
    const p = this.playing;
    this.playing = null;
    if (!p) return;
    const t = this.sfx.ctx.currentTime;
    p.gain.gain.setTargetAtTime(0, t, fade / 4);
    p.src.stop(t + fade);
    p.src.onended = () => p.gain.disconnect();
  }
  stop(fade = 0.6) { this.turn++; this.halt(fade); }
}
