// Interface of the original levels, built from the game's own sprites (scripts/import-ui.py): the splash,
// the Menu scene's home page and settings page, the gameplay Balls sign and settings buttons, the loading
// screen, New Item cards, the win celebration with coins, lives and the popups of original-popups.js. Texts are
// the game's own ("Balls", "New Item!", "Play On"...). Sounds go through the AudioHelper of original-audio.js.
import { tuning } from './tuning.js';
import { createShopPage } from './original-shop.js';
import { createPopups, rocketPack, rocketUnlockLevel, streakUnlockLevel, streakMax } from './original-popups.js';

const sprite = name => new URL(`./ui/${name}.webp`, import.meta.url).href;
const cloud = index => new URL(`./backdrop/cloud-${index}.webp`, import.meta.url).href;
const skyUrl = new URL('./backdrop/sky.webp', import.meta.url).href;
const storage = {
  read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Items introduced with a New Item card, from the game's GenericItemTutorialData (titles, pictures, texts).
export const newItems = {
  stone: { types: [21, 22], title: 'Stone', image: 'TutorialStone', text: 'Hit the stones hard to\npush them off!' },
  box: { types: [41], title: 'Box', image: 'TutorialBox', text: 'Hit the box to\nknock it down!' },
  log: { types: [42], title: 'Log', image: 'TutorialLog', text: 'Hit the log to\nknock it down!' },
  jar: { types: [11, 12, 13, 14, 15, 16], title: 'Paint Jar', image: 'TutorialJar', text: 'Hit the paint jar to break it!' },
  ice: { types: [61, 62], title: 'Ice', image: 'TutorialIce', text: 'Hit the ice to make it slide!' },
  // The table and Blocker tutorials (TutorialRotatingTable, TutorialHorizontalTable, TutorialVerticalTable,
  // TutorialBlocker), shown the first time a level has one: levels 81, 121, 141 and 161 in the original order.
  rotate: { types: ['rotate'], title: 'Rotating Table', image: 'TutorialRotatingTable', text: 'Table can rotate!' },
  moveH: { types: ['moveH'], title: 'Moving Table', image: 'TutorialHorizontalTable', text: 'Table can move\nleft and right!' },
  moveV: { types: ['moveV'], title: 'Moving Table', image: 'TutorialVerticalTable', text: 'Table can move\nup and down!' },
  blocker: { types: ['blocker'], title: 'Blocker', image: 'BlockerTutorialImage', text: 'Blocker blocks the cannonball and\ncannot be destroyed!' },
};

// Menu scene clouds (Background/Clouds): sprite file, centre x and y in canvas units from the middle and
// top, width, height and opacity. The orthographic camera shows 40 world units in 2436 canvas units.
const homeClouds = [
  [2, -626.7, 490, 446, 181, .31], [3, -567.6, -17.7, 607, 248, .31], [1, 420.2, 468.3, 600, 238, .47],
  [5, -179, 280.8, 537, 226, .31], [4, 603.5, 119.4, 350, 155, .31],
];

function element(tag, className, parent, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  parent?.append(node);
  return node;
}

export function createOriginalUi(game, { audio, onSound, onRestart, onPlay, onExit } = {}) {
  // HapticManager presets (Nice Vibrations), as lengths a phone's vibrate() can play: Selection on buttons
  // (FlowButton.hapticTypeOnClick), Medium per logo letter and Heavy at the end of the win logo (LogoAnim
  // events), Failure on a loss (AnimationHaptics). tuning.hapticMs (18 ms by default) scales them all.
  const hapticPatterns = { selection: 8, light: 12, medium: 20, heavy: 34, failure: [30, 60, 30, 60, 45] };
  const vibrate = (kind, scale = 1) => {
    if (!toggles.haptic.on || !(tuning.hapticMs > 0)) return;
    const pattern = hapticPatterns[kind] ?? kind;
    const strength = tuning.hapticMs / 18 * scale;
    navigator.vibrate?.(Array.isArray(pattern) ? pattern.map((ms, i) => i % 2 ? ms : Math.round(ms * strength)) : Math.round(pattern * strength));
  };
  const click = () => { audio?.play('UIClick'); vibrate('selection'); };
  // Browsers start sound only after a tap.
  game.addEventListener('pointerdown', () => audio?.unlock(), { capture: true });

  const hud = element('div', 'sf-hud', game);
  hud.hidden = true;
  // TopPanel/Root/Balls: the nine-sliced sign, the tab with "Balls" and the count, in the level's difficulty.
  const sign = element('div', 'sf-balls', hud, '<i class="sf-sign"></i><i class="sf-tab"></i><span>Balls</span><b>20</b>');
  const settings = element('button', 'sf-settings', hud, '<i class="sf-front"></i><i class="sf-gear"></i>');
  settings.setAttribute('aria-label', 'Settings');
  settings.style.backgroundImage = `url(${sprite('GameplaySettingsBack')})`;
  settings.querySelector('.sf-gear').style.backgroundImage = `url(${sprite('GameplaySettingsIcon')})`;
  // Normal, Hard and Super Hard levels (the level's `difficulty`) swap the sign and button colours.
  const difficulties = [
    { prefix: '', front: 'Normal', tabBorder: 35.97 },
    { prefix: 'Hard', front: 'Hard', tabBorder: 28.97 },
    { prefix: 'SuperHard', front: 'SuperHard', tabBorder: 28.97 },
  ];
  function setDifficulty(level = 0) {
    const { prefix, front, tabBorder } = difficulties[level] ?? difficulties[0];
    sign.querySelector('.sf-sign').style.borderImageSource = `url(${sprite(`${prefix}BallSignBG`)})`;
    sign.querySelector('.sf-tab').style.borderImageSource = `url(${sprite(`${prefix}BallSignTextBG`)})`;
    sign.style.setProperty('--tab-border', tabBorder);
    settings.querySelector('.sf-front').style.backgroundImage = `url(${sprite(`GameplaySettings${front}Front`)})`;
  }
  setDifficulty(0);

  // Round toggle buttons (gameplay Settings/Content and the settings page): back ring, front disc, icon.
  const toggles = {
    music: { icon: 'SettingsMusic', label: 'Music', buttons: [], get on() { return audio?.music ?? true; } },
    sfx: { icon: 'SettingsSound', label: 'Sound', buttons: [], get on() { return audio?.sfx ?? true; } },
    haptic: { icon: 'SettingsHaptic', label: 'Vibration', buttons: [], on: storage.read('smashfest.haptic', true) },
  };
  const roundButton = (parent, label, className = 'sf-round') => {
    const button = element('button', className, parent, '<i class="sf-front"></i><i class="sf-icon"></i>');
    button.setAttribute('aria-label', label);
    button.style.backgroundImage = `url(${sprite('GameplaySettingsBack')})`;
    return button;
  };
  const drawToggle = toggle => {
    for (const button of toggle.buttons) {
      button.setAttribute('aria-pressed', String(toggle.on));
      button.querySelector('.sf-front').style.backgroundImage = `url(${sprite(toggle.on ? 'GameplaySettingsActiveFront' : 'GameplaySettingsDeactiveFront')})`;
      button.querySelector('.sf-icon').style.backgroundImage = `url(${sprite(`${toggle.icon}${toggle.on ? 'On' : 'Off'}Icon`)})`;
    }
  };
  const flip = {
    music() { audio?.setMusic(!audio.music); click(); },
    sfx() { onSound?.(); },
    haptic() {
      toggles.haptic.on = !toggles.haptic.on;
      storage.write('smashfest.haptic', toggles.haptic.on);
      click();
    },
  };
  function addToggle(key, button) {
    toggles[key].buttons.push(button);
    button.addEventListener('click', () => { flip[key](); drawToggle(toggles[key]); });
  }

  // Settings/Content: the gear drops Music, Sfx, Haptic and Exit buttons below it, 190 units apart, over a tint.
  const tint = element('div', 'sf-tint', hud);
  const menu = element('div', 'sf-menu', hud);
  tint.hidden = menu.hidden = true;
  [['music', 414.5], ['sfx', 604.5], ['haptic', 794.5]].forEach(([key, centre]) => {
    const button = roundButton(menu, toggles[key].label);
    button.style.top = `calc(${centre - 87.5} * var(--u))`;
    addToggle(key, button);
  });
  const exit = roundButton(menu, 'Exit level');
  exit.style.top = `calc(${984.5 - 87.5} * var(--u))`;
  exit.querySelector('.sf-front').style.backgroundImage = `url(${sprite('GameplaySettingsExitFront')})`;
  exit.querySelector('.sf-icon').style.backgroundImage = `url(${sprite('GameplayExitIcon')})`;
  const openMenu = open => { menu.hidden = tint.hidden = !open; settings.setAttribute('aria-expanded', String(open)); };
  settings.addEventListener('click', () => { click(); openMenu(menu.hidden); });
  tint.addEventListener('click', () => openMenu(false));
  exit.addEventListener('click', () => { click(); openMenu(false); (onExit ?? onRestart)?.(); });

  const hint = element('p', 'sf-hint', game, 'Tap to shoot<br>a ball!');
  hint.hidden = true;
  // TutorialIntro's hand (HandImage, ClickAnim: a 0.667 s tap loop), over the stack the first shot goes at.
  const hand = element('img', 'sf-tap-hand', game);
  hand.alt = '';
  hand.src = sprite('TutorialHand');
  hand.hidden = true;

  // Menu scene, HomePage: the beach backdrop with sky and clouds, coins and lives on top, the Play button
  // with the next level and the bottom bar (Shop, Home, Settings).
  const home = element('section', 'sf-home', game, `
    <div class="sf-home-sky"></div><div class="sf-home-clouds"></div><div class="sf-home-bg"></div>
    <div class="sf-home-panel sf-home-coins"><i class="sf-bar"></i><img class="sf-coin" alt=""><b>0</b></div>
    <div class="sf-home-panel sf-home-lives" aria-label="Lives: 5, full"><i class="sf-bar"></i>
      <span class="sf-life"><img alt=""><b>5</b><img class="sf-plus" alt=""></span><em>Full</em></div>
    <button class="sf-home-play"><i class="sf-play-back"></i><i class="sf-play-front"></i><i class="sf-shine"></i>
      <span class="sf-play-text"><b>Level 1</b><small></small></span></button>
    <section class="sf-page" hidden>
      <header><h2>Settings</h2></header>
      <div class="sf-page-panel"></div>
    </section>
    <nav class="sf-nav" data-page="home"><i class="sf-nav-border"></i>
      <button class="sf-navtab" data-tab="shop"><img alt=""><span>Shop</span></button>
      <button class="sf-navtab" data-tab="home" aria-current="page"><img alt=""><span>Home</span></button>
      <button class="sf-navtab" data-tab="settings"><img alt=""><span>Settings</span></button>
    </nav>`);
  home.hidden = true;
  home.querySelector('.sf-home-sky').style.backgroundImage = `url(${skyUrl})`;
  home.querySelector('.sf-home-bg').style.backgroundImage = `url(${sprite('HomeBG')})`;
  for (const [index, x, y, width, height, opacity] of homeClouds) {
    const image = element('img', '', home.querySelector('.sf-home-clouds'));
    image.alt = '';
    image.src = cloud(index);
    Object.assign(image.style, {
      left: `calc(50cqw + ${x - width / 2} * var(--u))`, top: `calc(${y - height / 2} * var(--u))`,
      width: `calc(${width} * var(--u))`, height: `calc(${height} * var(--u))`, opacity,
    });
  }
  // Background/Balloon (213 × 691 px at 100 px per unit): BalloonAnim drifts it between (2.76, 7.47) and
  // (3.08, 7.09) units over a 5 s loop; 60.9 canvas units per world unit, y measured from the top (20 units up).
  const balloon = element('img', 'sf-balloon', home.querySelector('.sf-home-clouds'));
  balloon.alt = '';
  balloon.src = sprite('Balloon');
  Object.assign(balloon.style, {
    left: `calc(50cqw + ${2.76 * 60.9 - 213 * .609 / 2} * var(--u))`, top: `calc(${(20 - 7.47) * 60.9 - 691 * .609 / 2} * var(--u))`,
    width: `calc(${213 * .609} * var(--u))`, height: `calc(${691 * .609} * var(--u))`,
  });
  home.querySelectorAll('.sf-bar').forEach(bar => { bar.style.borderImageSource = `url(${sprite('HomepageLifeCoinButton')})`; });
  home.querySelector('.sf-coin').src = sprite('CoinIcon');
  home.querySelector('.sf-life img').src = sprite('LifeIcon');
  home.querySelector('.sf-plus').src = sprite('PlusIcon');
  const play = home.querySelector('.sf-home-play');
  play.querySelector('.sf-play-back').style.borderImageSource = `url(${sprite('AllButtonsBack')})`;
  play.querySelector('.sf-shine').style.backgroundImage = `url(${sprite('ButtonShine')})`;
  const nav = home.querySelector('.sf-nav');
  nav.style.setProperty('--nav-background', `url(${sprite('BottomPanelBg')})`);
  nav.querySelector('.sf-nav-border').style.backgroundImage = `url(${sprite('BottomPanelBorder')})`;
  for (const tab of nav.querySelectorAll('.sf-navtab')) {
    tab.querySelector('img').src = sprite({ shop: 'ShopIcon', home: 'HomeIcon', settings: 'SettingsIcon' }[tab.dataset.tab]);
  }
  // SettingsPage: Music, Sound and Vibration toggles on the panel under the page header.
  const page = home.querySelector('.sf-page');
  page.style.backgroundImage = `url(${sprite('PageBG')})`;
  page.querySelector('header').style.backgroundImage = `url(${sprite('MenuTopPanelBG')})`;
  const panel = page.querySelector('.sf-page-panel');
  panel.style.borderImageSource = `url(${sprite('SettingsPanelBG')})`;
  for (const [key, x] of [['music', -333], ['sfx', -6], ['haptic', 333]]) {
    const slot = element('div', 'sf-page-toggle', panel, `<span>${toggles[key].label}</span>`);
    slot.style.left = `calc(50% + ${x - 125} * var(--u))`;
    addToggle(key, roundButton(slot, toggles[key].label, 'sf-page-button'));
  }
  Object.values(toggles).forEach(drawToggle);
  function showPage(name) {
    nav.dataset.page = name;
    for (const tab of nav.querySelectorAll('.sf-navtab')) {
      if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    page.hidden = name !== 'settings';
    shop.hidden = name !== 'shop';
    if (name === 'shop') shop.querySelector('.sf-shop-scroll').scrollTop = 0;
    play.hidden = name !== 'home';
    noAds.hidden = name !== 'home';
  }
  nav.addEventListener('click', event => {
    const tab = event.target.closest('.sf-navtab');
    if (!tab || tab.disabled || tab.dataset.tab === nav.dataset.page) return;
    click();
    showPage(tab.dataset.tab);
  });
  play.addEventListener('click', () => { click(); onPlay?.(); });
  // LifeButtonController: the heart with its "+" opens More Lives (refill for coins) at any time.
  const lifeButton = home.querySelector('.sf-home-lives');
  lifeButton.setAttribute('role', 'button');
  lifeButton.tabIndex = 0;
  const openLives = async () => { click(); await popups.moreLives(); drawLives(); showCoins(); };
  lifeButton.addEventListener('click', openLives);
  lifeButton.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openLives(); } });
  // SettingsPage: Privacy, Terms and Support under the toggles (SettingsPage.PrivacyUrl, TermsUrl, ContactMail).
  const links = element('div', 'sf-page-links', page, `
    <a href="https://flowgames.net/privacy" target="_blank" rel="noopener">Privacy</a>
    <a href="https://flowgames.net/termsofservice" target="_blank" rel="noopener">Terms</a>
    <a href="mailto:contact@flowgames.net">Support</a>`);
  links.addEventListener('click', () => click());

  // Splash scene: the GameSplash picture while the game starts.
  const splash = element('section', 'sf-splash', game);
  splash.hidden = true;
  splash.style.backgroundImage = `url(${sprite('GameSplash')})`;

  const loading = element('section', 'sf-loading', game, `<img alt="" src="${sprite('LoadingIcon')}"><p>Loading...</p>`);
  loading.hidden = true;

  const card = element('section', 'sf-card', game, '<h2>New Item!</h2><h3></h3><img alt=""><p></p><small>Tap to Continue</small>');
  card.hidden = true;

  const win = element('section', 'sf-win', game);
  win.hidden = true;
  const logo = element('div', 'sf-logo', win);
  logo.style.backgroundImage = `url(${sprite('LogoBackground')})`;
  const letters = element('div', 'sf-letters', logo);
  for (const name of ['LogoLetterFirstS', 'LogoLetterM', 'LogoLetterA', 'LogoLetterSecondS', 'LogoLetterH']) {
    element('img', '', letters).src = sprite(name);
  }
  element('img', 'sf-fest', logo).src = sprite('FestText');
  const gain = element('b', 'sf-gain', win, '+20');
  const sky = element('canvas', 'sf-fireworks', win);

  // Coins (InventoryTracker). A new player starts with 1000, enough for one Play On or Refill (the game's
  // starting amount is not in the archive; the recording shows about 1100).
  let coinTotal = storage.read('smashfest.coins', 1000);
  const seen = new Set(storage.read('smashfest.seenItems', []));
  // The coin panel over gameplay (WinPopup and EgoPopup), the home page's HomeCoinPanel.
  const coinPanel = element('div', 'sf-coin-panel', game, '<i class="sf-bar"></i><img class="sf-coin" alt=""><b></b>');
  coinPanel.hidden = true;
  coinPanel.querySelector('.sf-bar').style.borderImageSource = `url(${sprite('HomepageLifeCoinButton')})`;
  coinPanel.querySelector('.sf-coin').src = sprite('CoinIcon');
  const showCoins = (amount = coinTotal) => {
    coinPanel.querySelector('b').textContent = amount;
    home.querySelector('.sf-home-coins b').textContent = coinTotal;
  };
  const coins = {
    spend(amount) {
      if (coinTotal < amount) return false;
      coinTotal -= amount;
      storage.write('smashfest.coins', coinTotal);
      showCoins();
      return true;
    },
    flash() {
      coinPanel.classList.add('sf-short');
      coinPanel.animate([{ scale: 1 }, { scale: 1.15 }, { scale: 1 }], 300).finished.then(() => coinPanel.classList.remove('sf-short'));
    },
    show(on) { showCoins(); coinPanel.hidden = !on; },
  };

  // Lives (LifeHelper, LifeTimerTracker): five at most, one back every 30 minutes (this build's choice: the
  // refill time is not in the archive). Losing or giving up a level costs one.
  const lifeMax = 5;
  const lifeMs = 30 * 60 * 1000;
  let lifeState = storage.read('smashfest.lives', { count: lifeMax, since: 0 });
  const saveLives = () => storage.write('smashfest.lives', lifeState);
  function regainLives() {
    if (lifeState.count >= lifeMax) return;
    const gained = Math.floor((Date.now() - lifeState.since) / lifeMs);
    if (gained <= 0) return;
    lifeState.count = Math.min(lifeMax, lifeState.count + gained);
    lifeState.since = lifeState.count >= lifeMax ? 0 : lifeState.since + gained * lifeMs;
    saveLives();
  }
  // UnlimitedLifeTimerTracker: bundles give hours of unlimited lives, while which a level costs none.
  const unlimitedUntil = () => storage.read('smashfest.unlimitedLife', 0) ?? 0;
  const clock = ms => {
    const left = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(left / 3600);
    const rest = `${String(Math.floor(left / 60) % 60).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    return hours ? `${hours}:${rest}` : rest;
  };
  const lives = {
    get count() { regainLives(); return this.unlimited ? Math.max(1, lifeState.count) : lifeState.count; },
    lose() {
      if (this.unlimited) return;
      regainLives();
      if (lifeState.count >= lifeMax) lifeState.since = Date.now();
      lifeState.count = Math.max(0, lifeState.count - 1);
      saveLives();
    },
    refill() { lifeState = { count: lifeMax, since: 0 }; saveLives(); },
    get unlimited() { return unlimitedUntil() > Date.now(); },
    addUnlimited(hours) { storage.write('smashfest.unlimitedLife', Math.max(Date.now(), unlimitedUntil()) + hours * 3600e3); },
    // Time left of unlimited lives, or to the next life, as mm:ss (h:mm:ss past an hour), or '' when full.
    timer() {
      if (this.unlimited) return clock(unlimitedUntil() - Date.now());
      regainLives();
      if (lifeState.count >= lifeMax) return '';
      const left = Math.max(0, Math.ceil((lifeState.since + lifeMs - Date.now()) / 1000));
      return `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    },
  };

  // Rocket boosters in the inventory (InventoryItemType.PrelevelRocket), the free first one, and the first-try
  // streak (StreakHelper: from level 51, +1 a level won, at most 3; lost with a lost or abandoned level). A
  // selected booster fires RocketPerPrelevel (3) rockets at the start; the streak adds one per step.
  const rocketsPerBooster = 3;
  const boosters = {
    get owned() { return storage.read('smashfest.rockets', 0); },
    set owned(count) { storage.write('smashfest.rockets', Math.max(0, count)); },
    get streak() { return storage.read('smashfest.streak', 0); },
    set streak(count) { storage.write('smashfest.streak', Math.max(0, Math.min(streakMax, count))); },
    pending: 0,
  };
  // MenuLifePanel: the count in the heart and "Full" or the time to the next life.
  const drawLives = () => {
    const unlimited = lives.unlimited;
    home.querySelector('.sf-life img').src = sprite(unlimited ? 'UnlimitedLifeIcon' : 'LifeIcon');
    home.querySelector('.sf-life b').textContent = unlimited ? '' : lives.count;
    home.querySelector('.sf-home-lives em').textContent = lives.timer() || 'Full';
    home.querySelector('.sf-home-lives').setAttribute('aria-label', unlimited ? `Unlimited lives: ${lives.timer()} left`
      : `Lives: ${lifeState.count}${lifeState.count >= lifeMax ? ', full' : ''}`);
  };

  setInterval(() => { if (!home.hidden) drawLives(); }, 1000);

  const popups = createPopups(game, { sprite, element, click, audio, coins, lives });
  // ShopPage: a purchase plays the store's screens, then grants the coins, rockets and unlimited lives.
  const shop = createShopPage(home, { sprite, element, click, buy: async item => {
    await popups.purchase('completed');
    if (item.coins) {
      coinTotal += item.coins;
      storage.write('smashfest.coins', coinTotal);
      showCoins();
      home.querySelector('.sf-home-coins').animate([{ scale: 1 }, { scale: 1.15 }, { scale: 1 }], 300);
      audio?.play('CoinHit');
    }
    if (item.rockets) boosters.owned += item.rockets;
    if (item.hours) lives.addUnlimited(item.hours);
    drawLives();
  } });
  home.querySelector('.sf-nav').before(shop);
  // RightPanel of the home page: the Remove Ads button.
  const noAds = element('button', 'sf-home-noads', home);
  noAds.setAttribute('aria-label', 'Remove ads');
  noAds.style.backgroundImage = `url(${sprite('NoAdsIconFull')})`;
  noAds.addEventListener('click', () => { click(); popups.noAds(); });

  // WinPopup's winParticles as in the recording: glowing firework bursts (magenta, violet, white, cyan, gold)
  // around and above the logo, and a spray of confetti from the table that falls back down. Drawn additively
  // on a canvas, sized in canvas units.
  const glowCache = new Map();
  function glowSprite(color) {
    if (glowCache.has(color)) return glowCache.get(color);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(.22, color);
    gradient.addColorStop(.5, `${color}66`);
    gradient.addColorStop(1, `${color}00`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    glowCache.set(color, canvas);
    return canvas;
  }
  function celebrate(duration) {
    const ctx = sky.getContext('2d');
    const { width, height } = sky.getBoundingClientRect();
    sky.width = width * devicePixelRatio;
    sky.height = height * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    const unit = height / 2436;
    const middle = width / 2;
    const fireworks = ['#ff4fe0', '#a45cff', '#ffffff', '#5fe8ff', '#ffd24f', '#ff6fb0'];
    const confettiColors = ['#ff3fb6', '#a54bff', '#3f8dff', '#ffd23f', '#55e05a', '#ff8a2b', '#ffffff', '#ff4f5e'];
    // Motion with linear drag k and gravity g, in closed form so any moment can be drawn directly.
    const along = (v, g, k, t) => (v + g / k) * (1 - Math.exp(-k * t)) / k - g * t / k;
    const speed = (v, g, k, t) => (v + g / k) * Math.exp(-k * t) - g / k;
    // Bursts: centre x (canvas units from the middle), y (from the top), start (s), colours.
    // Placed around the logo, which sits at 16% of the screen height (5% lower than the recording, by request).
    const bursts = [[-30, 450, .1, [0, 1]], [230, 370, .45, [2, 3]], [-260, 420, .8, [0, 5]], [60, 320, 1.2, [1, 2]], [250, 540, 1.55, [4, 0]], [-200, 300, 1.9, [3, 2]]];
    const sparks = bursts.flatMap(([x, y, start, palette]) => Array.from({ length: 90 }, (_, i) => {
      const angle = (i + Math.random() * .6) / 90 * Math.PI * 2;
      const velocity = (620 + Math.random() * 360) * unit;
      return { x: middle + x * unit, y: y * unit, start, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
        life: .9 + Math.random() * .5, size: (40 + Math.random() * 22) * unit, color: fireworks[palette[i % 2]] };
    }));
    // Confetti_Rectangle pieces sprayed up from the table.
    const confetti = Array.from({ length: 150 }, () => {
      const angle = -Math.PI / 2 + (Math.random() - .5) * 2.3;
      const velocity = (450 + Math.random() * 850) * unit;
      return {
        x: middle + (Math.random() - .5) * 120 * unit, y: 1330 * unit, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
        w: (16 + Math.random() * 12) * unit, h: (26 + Math.random() * 14) * unit, spin: Math.random() * 6, turn: (Math.random() - .5) * 14,
        flip: Math.random() * 6, color: confettiColors[Math.random() * confettiColors.length | 0], start: .15 + Math.random() * .25,
      };
    });
    const drag = 2.6, fall = 160 * unit, confettiDrag = 1.6, confettiFall = 1500 * unit;
    const render = elapsed => {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';
      for (const [x, y, start] of bursts) {
        const age = elapsed - start;
        if (age < 0 || age > .25) continue;
        const size = (220 + age * 900) * unit;
        ctx.globalAlpha = 1 - age / .25;
        ctx.drawImage(glowSprite('#ffffff'), middle + x * unit - size / 2, y * unit - size / 2, size, size);
      }
      for (const s of sparks) {
        const age = elapsed - s.start;
        if (age < 0 || age > s.life) continue;
        const fade = 1 - age / s.life;
        const x = s.x + along(s.vx, 0, drag, age), y = s.y + along(s.vy, fall, drag, age);
        const vx = speed(s.vx, 0, drag, age), vy = speed(s.vy, fall, drag, age);
        const glow = glowSprite(s.color);
        // A short trail behind each spark.
        for (let k = 3; k >= 0; k--) {
          const size = s.size * (1 - k * .18) * (.55 + .45 * fade);
          ctx.globalAlpha = fade * (1 - k * .22);
          ctx.drawImage(glow, x - vx * k * .018 - size / 2, y - vy * k * .018 - size / 2, size, size);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Math.min(1, Math.max(0, (duration / 1000 - elapsed) / .4));
      for (const c of confetti) {
        const age = elapsed - c.start;
        if (age < 0) continue;
        ctx.fillStyle = c.color;
        ctx.save();
        ctx.translate(c.x + along(c.vx, 0, confettiDrag, age), c.y + along(c.vy, confettiFall, confettiDrag, age));
        ctx.rotate(c.spin + c.turn * age);
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * Math.cos(c.flip + 9 * age));
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    };
    if (import.meta.env.DEV) window.__winFrame = render;
    const start = performance.now();
    return new Promise(resolve => {
      const frame = now => {
        const elapsed = (now - start) / 1000;
        if (elapsed * 1000 < duration) {
          render(elapsed);
          requestAnimationFrame(frame);
        } else {
          ctx.clearRect(0, 0, width, height);
          resolve();
        }
      };
      requestAnimationFrame(frame);
    });
  }

  // CoinTurnWin: coins turning (coins_00…34) on the table, then flying one after another into the coin panel.
  const coinFrames = Array.from({ length: 18 }, (_, index) => sprite(`coins_${String(index * 2).padStart(2, '0')}`));
  coinFrames.forEach(url => { new Image().src = url; });
  async function flyCoins(reward) {
    const count = 8;
    const box = game.getBoundingClientRect();
    const unit = box.height / 2436;
    const target = coinPanel.querySelector('.sf-coin').getBoundingClientRect();
    const tx = target.left + target.width / 2 - box.left, ty = target.top + target.height / 2 - box.top;
    const sx = box.width / 2, sy = 1290 * unit;
    let collected = 0;
    const flights = Array.from({ length: count }, (_, index) => new Promise(resolve => {
      const coin = element('img', 'sf-win-coin', game);
      coin.alt = '';
      let frame = index * 2;
      coin.src = coinFrames[frame % coinFrames.length];
      // CoinTurn: 18 frames in 0.3 s.
      const spin = setInterval(() => { frame++; coin.src = coinFrames[frame % coinFrames.length]; }, 1000 * .3 / 18);
      const size = 110 * unit;
      const x0 = sx + (index % 4 - 1.5) * 70 * unit - size / 2, y0 = sy - Math.floor(index / 4) * 60 * unit - size / 2;
      Object.assign(coin.style, { left: `${x0}px`, top: `${y0}px` });
      const pop = coin.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 260, delay: index * 30, fill: 'both' });
      pop.finished.then(() => wait(reducedMotion() ? 0 : 420 + index * 80)).then(() => {
        const dx = tx - size / 2 - x0, dy = ty - size / 2 - y0;
        return coin.animate([
          { transform: 'translate(0, 0) scale(1)' },
          { transform: `translate(${dx * .35}px, ${dy * .2 - 140 * unit}px) scale(1.05)` },
          { transform: `translate(${dx}px, ${dy}px) scale(.8)` },
        ], { duration: reducedMotion() ? 0 : 520, easing: 'ease-in', fill: 'forwards' }).finished;
      }).then(() => {
        clearInterval(spin);
        coin.remove();
        collected++;
        audio?.play('CoinHit');
        showCoins(coinTotal - reward + Math.round(reward * collected / count));
        coinPanel.animate([{ scale: 1 }, { scale: 1.16 }, { scale: 1 }], 140);
        // CoinCollectTarget.hitParticle: a short glow over the coin icon as each coin lands.
        if (!reducedMotion()) {
          const glow = element('img', 'sf-coin-hit', coinPanel);
          glow.alt = '';
          glow.src = sprite('CoinGlow');
          glow.animate([{ scale: .3, opacity: 1 }, { scale: 1.4, opacity: 0 }], { duration: 320, easing: 'ease-out' }).finished.then(() => glow.remove());
        }
        resolve();
      });
    }));
    await Promise.all(flights);
  }

  return {
    set active(on) {
      hud.hidden = !on;
      game.classList.toggle('sf-mode', on);
      if (on) home.hidden = true;
      else { hint.hidden = hand.hidden = true; openMenu(false); }
      if (home.hidden) audio?.setTrack(on ? 'GameplayMusic' : null);
    },
    setBalls(count) { sign.querySelector('b').textContent = count; },
    setDifficulty,
    // Sound effects on or off, from the gameplay menu, the settings page or the side panel.
    setSound(on) {
      audio?.setSfx(on);
      drawToggle(toggles.sfx);
      click();
    },
    // A short buzz on each shot when vibration is on (phones that support it).
    // scale: HapticManager.PlayObjectBreak's strength between ObjectMin and ObjectMax, by the object's size.
    haptic(scale = 1) { vibrate(18, scale); },
    // point: where to tap, as a share of the game's width and height (the hand's fingertip goes there).
    showHint(on, point = null) {
      hint.hidden = !on;
      hand.hidden = !on || !point;
      if (point) hand.style.cssText = `left:${point.x * 100}%;top:${point.y * 100}%`;
    },
    // The home page with the Play button for this level ({ number, difficulty }), with menu music.
    showHome({ number, difficulty = 0 }) {
      hud.hidden = true;
      hint.hidden = hand.hidden = true;
      openMenu(false);
      game.classList.remove('sf-mode');
      coinPanel.hidden = true;
      showCoins();
      drawLives();
      play.dataset.difficulty = difficulty;
      const front = `url(${sprite(['GreenButton', 'HardLevelButton', 'SuperHardLevelButton'][difficulty] ?? 'GreenButton')})`;
      play.querySelector('.sf-play-front').style.borderImageSource = front;
      play.querySelector('.sf-play-front').style.setProperty('--front', front);
      play.querySelector('b').textContent = `Level ${number}`;
      play.querySelector('small').textContent = ['', 'Hard Level', 'Super Hard Level'][difficulty] ?? '';
      showPage('home');
      home.hidden = false;
      audio?.setTrack('MenuMusic');
    },
    hideHome() { home.hidden = true; },
    get homeVisible() { return !home.hidden; },
    // Show the splash picture for a moment, then fade it out.
    async splash() {
      splash.hidden = false;
      await wait(reducedMotion() ? 300 : 1400);
      await splash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reducedMotion() ? 0 : 350, fill: 'forwards' }).finished;
      splash.hidden = true;
    },
    // Keep the loading screen up while work runs, for at least a short beat like the game.
    async loading(work, minimum = 650) {
      loading.hidden = false;
      try { await Promise.all([work, wait(reducedMotion() ? 0 : minimum)]); }
      finally { loading.hidden = true; }
    },
    // The first level that uses an item shows its card once; resolves when the player taps.
    async introduce(types) {
      const item = Object.entries(newItems).find(([key, entry]) => !seen.has(key) && entry.types.some(type => types.has(type)));
      if (!item) return;
      const [key, entry] = item;
      seen.add(key);
      storage.write('smashfest.seenItems', [...seen]);
      card.querySelector('h3').textContent = entry.title;
      card.querySelector('img').src = sprite(entry.image);
      card.querySelector('p').textContent = entry.text;
      hint.hidden = hand.hidden = true;
      card.hidden = false;
      await new Promise(resolve => card.addEventListener('pointerup', resolve, { once: true }));
      click();
      card.hidden = true;
    },
    // Win (WinPopup, CoinCollectTarget), as in the recording: the scene dims, the logo builds letter by
    // letter while fireworks go off and confetti sprays from the table, "+20" rises with turning coins that
    // fly one by one into the coin panel, each with a ping; WinPopup closes 1.8 s after the last coin.
    async celebrate(reward = 20) {
      gain.textContent = `+${reward}`;
      hud.hidden = true;
      openMenu(false);
      coinTotal += reward;
      storage.write('smashfest.coins', coinTotal);
      showCoins(coinTotal - reward);
      coinPanel.hidden = false;
      win.hidden = false;
      audio?.play('Win');
      // LogoAnim's haptic events: Medium as each of the six letter groups pops in, Heavy as the logo settles.
      if (!reducedMotion()) [80, 140, 200, 260, 320, 400].forEach(ms => setTimeout(() => vibrate('medium'), ms));
      setTimeout(() => vibrate('heavy'), reducedMotion() ? 0 : 800);
      const show = celebrate(reducedMotion() ? 600 : 3000);
      await wait(reducedMotion() ? 0 : 650);
      audio?.play('CoinAppear');
      await flyCoins(reward);
      showCoins();
      await Promise.all([show, wait(reducedMotion() ? 0 : 900)]);
      win.hidden = true;
      coinPanel.hidden = true;
      hud.hidden = false;
    },
    // Out of balls: EgoPopup ("Continue?", Play On for 900 coins). Resolves 'continue' or 'quit'.
    offer() {
      hud.hidden = false;
      openMenu(false);
      vibrate('failure');
      return popups.continueOffer();
    },
    // ExitPopup from the gameplay menu's Exit button: resolves 'quit' or 'close'.
    confirmExit(difficulty = 0, level = 0) {
      openMenu(false);
      return popups.confirmExit(difficulty, level >= streakUnlockLevel ? boosters.streak : 0);
    },
    // PrelevelPopup: 'menu' before a level from the home page, 'tryAgain' after losing one. On Play the selected
    // booster is spent and the level's opening rockets are set aside for openingRockets().
    async prelevel(options) {
      const number = options.number ?? 1;
      const free = !storage.read('smashfest.rocketFreeUsed', false);
      const booster = number >= rocketUnlockLevel ? { owned: boosters.owned, free, selected: false } : null;
      const streak = number >= streakUnlockLevel ? boosters.streak : null;
      const choice = await popups.prelevel({ ...options, booster, streak,
        // The plus sign when none are owned opens PrelevelBoosterBuyPopup ("Fireworks").
        buyRocket: async () => { const bought = await popups.buyRockets(); if (bought) boosters.owned += rocketPack; return bought; } });
      boosters.pending = 0;
      if (choice !== 'play') return choice;
      if (booster?.selected) {
        if (booster.free) storage.write('smashfest.rocketFreeUsed', true);
        else boosters.owned -= 1;
        boosters.pending += rocketsPerBooster;
      }
      boosters.pending += streak ?? 0;
      return choice;
    },
    // Rockets to fire at the start of the level just begun (taken once).
    openingRockets() {
      const count = boosters.pending;
      boosters.pending = 0;
      return count;
    },
    // StreakHelper.OnLevelWon and OnLevelLostOrAbandoned.
    streakWon(level) { if (level >= streakUnlockLevel) boosters.streak += 1; },
    streakLost() { boosters.streak = 0; },
    get streak() { return boosters.streak; },
    // MoreLivesPopup when no life is left: resolves 'refilled' or 'close'.
    moreLives() { return popups.moreLives(); },
    lives,
  };
}
