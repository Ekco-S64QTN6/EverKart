// DJ NeoBitz's remixes of EverQuest's music: which track plays which, and where each loops (seconds).
// Written by tools/soundtrack.py. Credit: DJ NeoBitz (original music: Jay Barbeau and the EverQuest sound team).
// (each file named in full: the game's build packs only what it can see named)

export const SONGS = {
  menu_music01: { url: new URL('./menu_music01.ogg', import.meta.url).href, title: "Kelethin (Greater Faydark) Cyber Remix", mix: "Kelethin (Greater Faydark) Cyber Remix", start: 72.618667, end: 110.700563, tracks: ["menu"] },
  freeport: { url: new URL('./freeport.ogg', import.meta.url).href, title: "Freeport", mix: "The Light of Norrath", start: 6.698667, end: 74.628062, tracks: ["ecommons"] },
  sea: { url: new URL('./sea.ogg', import.meta.url).href, title: "Sea Theme", mix: "The Light of Norrath", start: 39.210667, end: 78.96425, tracks: ["erudsxing"] },
  rivervale: { url: new URL('./rivervale.ogg', import.meta.url).href, title: "Rivervale", mix: "The Light of Norrath", start: 54.698667, end: 78.826354, tracks: ["mischiefplane"] },
  felwithe: { url: new URL('./felwithe.ogg', import.meta.url).href, title: "Felwithe", mix: "The Light of Norrath", start: 6.229333, end: 125.416, tracks: ["growthplane"] },
  karana: { url: new URL('./karana.ogg', import.meta.url).href, title: "The Plains of Karana", mix: "The Light of Norrath", start: 37.930667, end: 116.447167, tracks: ["northkarana"] },
  kelethin: { url: new URL('./kelethin.ogg', import.meta.url).href, title: "Kelethin v2", mix: "EverQuest Revisited", start: 69.290667, end: 159.647437, tracks: ["gfaydark"] },
};

// the track's remix, if DJ NeoBitz made one of its tune
export const remixOf = (track) => Object.values(SONGS).find((s) => s.tracks.includes(track)) ?? null;
