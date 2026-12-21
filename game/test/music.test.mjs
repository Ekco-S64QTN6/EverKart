// The soundtrack: which file is played for the player's choice, one tune at a time, and the last lap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Music, musicFiles } from '../src/music.js';
import { SONGS, remixOf } from '../src/soundtrack/index.js';

// an audio context that only writes down what it is told
function fakeSfx(files) {
  const log = [];
  const param = (name) => ({ value: 1, setTargetAtTime(v) { this.value = v; log.push([name, v]); } });
  const ctx = {
    currentTime: 0, destination: {},
    decodeAudioData: async (b) => ({ file: b.file }),
    createGain: () => ({ gain: param('gain'), connect(to) { return to; }, disconnect() {} }),
    createBufferSource: () => ({ playbackRate: param('rate'), connect(to) { return to; }, start() { log.push(['start', this.buffer.file, this.loop, this.loopEnd ?? 0]); }, stop() { log.push(['stop', this.buffer.file]); } }),
  };
  globalThis.fetch = async (url) => {
    const file = url.split('/').pop();
    return { ok: files.includes(file), headers: { get: () => 'audio/ogg' }, arrayBuffer: async () => ({ file }) };
  };
  return { enabled: true, ctx, load: async () => {}, log };
}

test('DJ NeoBitz first where he remixed the track\u2019s tune, EverQuest\u2019s own first when chosen', () => {
  const karana = remixOf('northkarana');
  assert.equal(karana.title, 'The Plains of Karana');
  assert.deepEqual(musicFiles('northkarana', 'northkarana_1.ogg', 'neobitz').map((f) => f.what), ['The Plains of Karana', 'northkarana_1.ogg']);
  assert.deepEqual(musicFiles('northkarana', 'northkarana_1.ogg', 'eq').map((f) => f.what), ['northkarana_1.ogg', 'The Plains of Karana']);
  assert.deepEqual(musicFiles('kael', 'kael_3.ogg', 'neobitz').map((f) => f.what), ['kael_3.ogg']);
  assert.deepEqual(musicFiles('kael', undefined, 'eq'), []);
});

test('every remix loops inside itself, after its intro', () => {
  for (const [name, s] of Object.entries(SONGS)) {
    assert.ok(s.start > 0 && s.end > s.start + 20, `${name}: ${s.start} .. ${s.end}`);
    assert.ok(s.tracks.length, name);
  }
});

test('a tune loops, and the next one takes its place', async () => {
  const sfx = fakeSfx(['a.ogg', 'b.ogg']), m = new Music(sfx);
  await m.play('kael', 'a.ogg', 'neobitz');
  await m.play('kael', 'a.ogg', 'neobitz');          // (raced again: it plays on)
  await m.play('kael', 'b.ogg', 'neobitz');
  assert.deepEqual(sfx.log.filter(([k]) => k !== 'gain'), [['start', 'a.ogg', true, 0], ['stop', 'a.ogg'], ['start', 'b.ogg', true, 0]]);
});

test('a remix plays its intro once, then its loop', async () => {
  const sfx = fakeSfx(['karana.ogg']), m = new Music(sfx);
  await m.play('northkarana', 'northkarana_1.ogg', 'neobitz');
  assert.deepEqual(sfx.log.at(-1), ['start', 'karana.ogg', true, SONGS.karana.end]);
  assert.equal(m.playing.src.loopStart, SONGS.karana.start);
});

test('a game built without EverQuest\u2019s own music plays the remix whatever was chosen', async () => {
  const sfx = fakeSfx(['karana.ogg']), m = new Music(sfx);
  await m.play('northkarana', 'northkarana_1.ogg', 'eq');
  assert.equal(sfx.log.at(-1)[1], 'karana.ogg');
});

test('left for the menu while it loads: it never starts', async () => {
  const sfx = fakeSfx(['a.ogg']), m = new Music(sfx), going = m.play('kael', 'a.ogg', 'eq');
  m.stop();
  await going;
  assert.equal(sfx.log.length, 0);
});

test('the menus have their own music', async () => {
  const sfx = fakeSfx(['menu_music01.ogg']), m = new Music(sfx);
  await m.menu();
  assert.equal(sfx.log.at(-1)[1], 'menu_music01.ogg');
});

test('the last lap plays the song as it is', async () => {
  const sfx = fakeSfx(['a.ogg']), m = new Music(sfx);
  await m.play('kael', 'a.ogg', 'eq');
  assert.equal(m.hurry, undefined);
  assert.equal(m.playing.src.playbackRate.value, 1);
});

test('race arrangements loop and a missing mix falls back to an available score', async () => {
  for (const files of [['race_a.ogg', 'a.ogg'], ['a.ogg']]) {
    const sfx = fakeSfx(files);
    await new Music(sfx).play('kael', 'a.ogg', 'race');
    assert.deepEqual(sfx.log.at(-1), ['start', files[0], true, 0]);
  }
});
