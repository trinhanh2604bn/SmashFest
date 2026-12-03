// Audio.AudioHelper of the original game. AudioData gives one clip per AudioType (copied from the
// ingredients ZIP by scripts/import-ui.py). Sound effects play at full volume and pitch, at most three
// of a kind every 0.1 s; one music track loops per screen (menu or gameplay).
const urls = import.meta.glob('./ui/audio/*.ogg', { eager: true, import: 'default', query: '?url' });

export const audioClips = {
  UIClick: 'UI_Click', MenuMusic: 'Homepage_Music', GameplayMusic: 'Gameplay_Music', CannonShoot: 'Cannon',
  CanHit: 'Can_Hit', CanBreak: 'Can_Break', StoneHit: 'Stone_Hit', StoneBreak: 'Stone_Break',
  WormholeHit: 'Portal_Hit', WormholeBreak: 'Portal_Break', BlockerHit: 'Blocker_Hit',
  Win: 'Level_Win', Lose: 'Level_Fail', CartArrive: 'Cart_Arrive', CartDepart: 'Cart_Depart',
  CoinAppear: 'Coin_Appear', CoinHit: 'Coin_Hit', JarBreak: 'Jar_Break', BoxHit: 'Box_Hit', BoxBreak: 'Box_Break',
  IceHit: 'Ice_Hit', IceBreak: 'Ice_Break', BoxCylinderHit: 'BoxCylinder_Hit', BoxCylinderBreak: 'BoxCylinder_Break',
  RocketIntro: 'Rocket_Intro', RocketFlight: 'Rocket_Flight', RocketHit: 'Rocket_Hit',
};
const music = new Set(['MenuMusic', 'GameplayMusic']);
const throttleWindow = .1;
const throttleCount = 3;

const storage = {
  read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};

export function createOriginalAudio() {
  const settings = { sfx: storage.read('smashfest.sfx', true), music: storage.read('smashfest.music', true) };
  const buffers = new Map();
  const recent = new Map();
  const voices = new Set();
  let generation = 0;
  let context, output, track = null, unlocked = false, musicVolume = .5;
  const tracks = {};

  function ensureContext() {
    if (!context) {
      context = new AudioContext();
      output = context.createGain();
      output.gain.value = .9;
      output.connect(context.destination);
    }
    return context;
  }

  function load(type) {
    if (!buffers.has(type)) {
      const url = urls[`./ui/audio/${audioClips[type]}.ogg`];
      buffers.set(type, fetch(url)
        .then(response => {
          if (!response.ok) throw new Error(`Audio unavailable: ${type}`);
          return response.arrayBuffer();
        })
        .then(data => ensureContext().decodeAudioData(data))
        .catch(() => { buffers.delete(type); return null; }));
    }
    return buffers.get(type);
  }

  // AudioHelper.ShouldThrottle: a fourth sound of the same type within 0.1 s is skipped.
  function throttled(type) {
    const now = performance.now() / 1000;
    const [start, count] = recent.get(type) ?? [-Infinity, 0];
    if (now - start > throttleWindow) {
      recent.set(type, [now, 1]);
      return false;
    }
    if (count >= throttleCount) return true;
    recent.set(type, [start, count + 1]);
    return false;
  }

  function playTrack() {
    for (const [type, element] of Object.entries(tracks)) if (type !== track) element.pause();
    if (!track || !settings.music || !unlocked) {
      if (track) tracks[track]?.pause();
      return;
    }
    tracks[track] ??= Object.assign(new Audio(urls[`./ui/audio/${audioClips[track]}.ogg`]), { loop: true, volume: musicVolume });
    tracks[track].play().catch(() => {});
  }

  function clear() {
    generation++;
    for (const source of voices) source.stop();
    voices.clear();
    recent.clear();
  }

  return {
    clear,
    get sfx() { return settings.sfx; },
    get music() { return settings.music; },
    // Browsers start sound only after a tap: resume, decode the effects and start the music then.
    unlock() {
      ensureContext().resume().catch(() => {});
      if (unlocked) return;
      unlocked = true;
      for (const type of Object.keys(audioClips)) if (!music.has(type)) load(type);
      playTrack();
    },
    play(type) {
      if (!type || !settings.sfx || !audioClips[type] || music.has(type) || throttled(type)) return;
      const ctx = ensureContext();
      const requestedAt = performance.now();
      const playback = generation;
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      load(type).then(buffer => {
        if (!buffer || !settings.sfx || ctx.state !== 'running' || playback !== generation
          || performance.now() - requestedAt > 250 || voices.size >= 24) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(output);
        voices.add(source);
        source.onended = () => { voices.delete(source); source.disconnect(); };
        source.start();
      });
    },
    // 'MenuMusic', 'GameplayMusic' or null for silence.
    setVolume(value) {
      ensureContext();
      output.gain.value = value;
    },
    setMusicVolume(value) {
      musicVolume = value;
      for (const element of Object.values(tracks)) element.volume = value;
    },
    setTrack(type) {
      track = type;
      playTrack();
    },
    setSfx(on) {
      settings.sfx = on;
      if (!on) clear();
      storage.write('smashfest.sfx', on);
    },
    setMusic(on) {
      settings.music = on;
      storage.write('smashfest.music', on);
      playTrack();
    },
  };
}
