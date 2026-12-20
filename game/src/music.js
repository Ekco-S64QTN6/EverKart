// The zone's music (tools/export_music.py): EverQuest's own tune, as it was scored (General MIDI) or
// on a 16-bit console's sound chip - the player chooses. One tune at a time, looped to the sample
// through the sound effects' audio context (so it pauses with them), and quickened on the last lap.
const HURRY = 1.07;              // the last lap's pace (and pitch: a tape run faster, as racers do it)

// the files to try, the player's choice first (a game built without a soundfont has only the 16-bit ones)
export function musicFiles(tune, style) {
  if (!tune) return [];
  const stem = tune.replace(/\.ogg$/, ''), files = [`${stem}_16bit.ogg`, `${stem}.ogg`];
  return style === 'eq' ? files.reverse() : files;
}

export class Music {
  constructor(sfx) {
    this.sfx = sfx;                                // (muted: no audio context, and nothing plays)
    this.level = 0.6;
    this.playing = null;                           // { tune, style, src, gain }
    this.turn = 0;                                 // the latest call wins: a slow load does not start over a newer one
  }

  async play(tune, style) {
    if (!this.sfx.enabled) return;
    if (this.playing && this.playing.tune === tune && this.playing.style === style) return;
    const turn = ++this.turn;
    await this.sfx.load();
    const { ctx } = this.sfx;
    if (!ctx) return;
    let buffer = null;
    for (const file of musicFiles(tune, style)) {
      try {
        const r = await fetch(`music/${file}`);
        if (!r.ok || !/audio|ogg|octet/.test(r.headers.get('content-type') || 'audio')) continue;
        buffer = await ctx.decodeAudioData(await r.arrayBuffer());
        break;
      } catch { /* not there: the other one */ }
    }
    if (turn !== this.turn) return;
    this.halt(0.4);
    if (!buffer) return;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    gain.gain.value = this.level;
    src.connect(gain).connect(ctx.destination);
    src.start();
    this.playing = { tune, style, src, gain };
  }

  volume(v) {
    this.level = v;
    if (this.playing) this.playing.gain.gain.setTargetAtTime(v, this.sfx.ctx.currentTime, 0.05);
  }
  hurry(on) { if (this.playing) this.playing.src.playbackRate.setTargetAtTime(on ? HURRY : 1, this.sfx.ctx.currentTime, 0.25); }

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
