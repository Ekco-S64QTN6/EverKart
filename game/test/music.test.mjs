// The soundtrack: which file is played for the player's choice, one tune at a time, and the last lap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Music, musicFiles } from '../src/music.js';

// an audio context that only writes down what it is told
function fakeSfx(files) {
  const log = [];
  const param = (name) => ({ value: 1, setTargetAtTime(v) { this.value = v; log.push([name, v]); } });
  const ctx = {
    currentTime: 0, destination: {},
    decodeAudioData: async (b) => ({ file: b.file }),
    createGain: () => ({ gain: param('gain'), connect(to) { return to; }, disconnect() {} }),
    createBufferSource: () => ({ playbackRate: param('rate'), connect(to) { return to; }, start() { log.push(['start', this.buffer.file, this.loop]); }, stop() { log.push(['stop', this.buffer.file]); } }),
  };
  globalThis.fetch = async (url) => {
    const file = url.replace('music/', '');
    return { ok: files.includes(file), headers: { get: () => 'audio/ogg' }, arrayBuffer: async () => ({ file }) };
  };
  return { enabled: true, ctx, load: async () => {}, log };
}

test('the player\u2019s choice comes first, the other one after it', () => {
  assert.deepEqual(musicFiles('kael_3.ogg', '16bit'), ['kael_3_16bit.ogg', 'kael_3.ogg']);
  assert.deepEqual(musicFiles('kael_3.ogg', 'eq'), ['kael_3.ogg', 'kael_3_16bit.ogg']);
  assert.deepEqual(musicFiles(undefined, 'eq'), []);
});

test('a tune loops, and the next one takes its place', async () => {
  const sfx = fakeSfx(['a_16bit.ogg', 'b_16bit.ogg']), m = new Music(sfx);
  await m.play('a.ogg', '16bit');
  await m.play('a.ogg', '16bit');                    // (raced again: it plays on)
  await m.play('b.ogg', '16bit');
  assert.deepEqual(sfx.log.filter(([k]) => k !== 'gain'), [['start', 'a_16bit.ogg', true], ['stop', 'a_16bit.ogg'], ['start', 'b_16bit.ogg', true]]);
});

test('a game built without a soundfont plays the 16-bit tune whatever was chosen', async () => {
  const sfx = fakeSfx(['a_16bit.ogg']), m = new Music(sfx);
  await m.play('a.ogg', 'eq');
  assert.deepEqual(sfx.log.at(-1), ['start', 'a_16bit.ogg', true]);
});

test('left for the menu while it loads: it never starts', async () => {
  const sfx = fakeSfx(['a_16bit.ogg']), m = new Music(sfx), going = m.play('a.ogg', '16bit');
  m.stop();
  await going;
  assert.equal(sfx.log.length, 0);
});

test('the last lap is quicker, and the next race is not', async () => {
  const sfx = fakeSfx(['a_16bit.ogg']), m = new Music(sfx);
  await m.play('a.ogg', '16bit');
  m.hurry(true);
  assert.ok(m.playing.src.playbackRate.value > 1);
  m.hurry(false);
  assert.equal(m.playing.src.playbackRate.value, 1);
});
