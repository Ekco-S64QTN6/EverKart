// The racers and tracks lists, and the race's results screen (the menus are src/frontend/);
// keyboard, mouse and controller all work.
import { readMenu, primeMenu } from './input.js';

// racers come from drivers/index.json (tools/export_drivers.py): every classic race,
// both genders, each with the armor materials it has
export let RACERS = [];
export async function loadRacers() {
  RACERS = await (await fetch('drivers/index.json')).json();
  return RACERS;
}
export const racerLabel = (r, armorId) => (r.npc ? r.race : `${r.race} ${r.gender === 'Male' ? '♂' : '♀'} · ${(r.armors.find((a) => a.id === armorId) || r.armors[0]).name}`);
const NAMES = ['Faerlie', 'Brokk', 'Fizzwix', 'Ulfgar', 'Vexia', 'Thaddeus', 'Pip', 'Grubnak', 'Sssylith', 'Kerrick',
  'Lanys', 'Dorn', 'Mirela', 'Throgg', 'Ysolde', 'Belgar', 'Nimbletoe', 'Ashra', 'Corvin', 'Hesta'];
// `count` rivals for the players' racers: none of them a player's own, no two alike
export function opponents(players, count, rnd) {
  const pool = rnd.shuffle(RACERS.filter((r) => !players.some((p) => p.code === r.code))).slice(0, count);
  const names = rnd.shuffle(NAMES);
  return pool.map((r, i) => ({ code: r.code, armor: rnd.pick(r.armors).id, name: names[i], info: r }));
}

export const TRACKS = [
  { id: 'veeshan', name: 'Temple of Veeshan', sub: 'Dragon halls of the north wing' },
  { id: 'kael', name: 'Kael Drakkel', sub: 'Around the giants’ arena' },
  { id: 'gfaydark', name: 'Greater Faydark', sub: 'Forest trails under Kelethin' },
  { id: 'oasis', name: 'Oasis of Marr', sub: 'Around the oasis, across the dunes' },
  { id: 'everfrost', name: 'Everfrost Peaks', sub: 'Ice canyons and the frozen plain' },
  { id: 'nektulos', name: 'Nektulos Forest', sub: 'Under the dark canopy' },
  { id: 'lavastorm', name: 'Lavastorm Mountains', sub: 'Between the lava flows' },
  { id: 'fearplane', name: 'Plane of Fear', sub: 'Past the temple of Cazic-Thule' },
  { id: 'hateplane', name: 'Plane of Hate', sub: 'Innoruuk’s great hall and the church square' },
  { id: 'airplane', name: 'Plane of Sky', sub: 'Climb the islands to the Eye of Veeshan' },
  { id: 'growthplane', name: 'Plane of Growth', sub: 'Around Tunare’s tree' },
  { id: 'mischiefplane', name: 'Plane of Mischief', sub: 'Bristlebane’s garden' },
  { id: 'unrest', name: 'Estate of Unrest', sub: 'Round the haunted mansion' },
  { id: 'vpeak', name: 'Veeshan’s Peak', sub: 'Through the dragons’ halls' },
  { id: 'butcher', name: 'Butcherblock Mountains', sub: 'From the docks to the gates of Kaladim' },
  { id: 'northkarana', name: 'North Karana', sub: 'Past the druid ring and through the wizard spires' },
  { id: 'ecommons', name: 'East Commonlands', sub: 'The road from the gates of Freeport' },
  { id: 'erudsxing', name: "Erud's Crossing", sub: 'Between the island shallows and the open sea' },
];

// The results over the finished race: rows = [{ name, race, you, time }], choices = [[label, what it does]]
let stopResults = null;
export function showResults(rows, choices) {
  hideResults();
  const el = document.getElementById('results');
  document.getElementById('standings').innerHTML = rows.map((r, i) => `<tr class="${r.you ? 'you' : ''}"><td>${i + 1}</td><td>${r.name}</td><td>${r.race}</td><td>${r.time}</td></tr>`).join('');
  const bar = el.querySelector('.buttons');
  bar.innerHTML = '';
  const buttons = choices.map(([label, act]) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { hideResults(); act(); };
    bar.appendChild(b);
    return b;
  });
  el.hidden = false;
  let sel = 0, on = true;
  stopResults = () => { on = false; el.hidden = true; };
  buttons[0].focus();
  primeMenu();                                   // A still held from driving is not a press here
  (function loop() {
    if (!on) return;
    const m = readMenu();
    if (m.left || m.up || m.right || m.down) {
      sel = (sel + (m.left || m.up ? -1 : 1) + buttons.length) % buttons.length;
      buttons[sel].focus();
    }
    if (m.ok) document.activeElement?.click();
    requestAnimationFrame(loop);
  })();
}
export function hideResults() { stopResults?.(); stopResults = null; }
