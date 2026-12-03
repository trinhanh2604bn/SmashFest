// Popups of the Gameplay and Menu scenes, laid out from their RectTransforms in the ZIP's Gameplay.unity and
// Menu.unity on the 1125 x 2436 canvas (1 unit = var(--u), the canvas scaled by height). Positions below are
// Unity's: anchors, anchored position (y up), size and pivot.
//   ExitPopup (LevelExit): "Are You Sure?", the broken heart, "If you give up now, you will lose a life!", Quit.
//   PrelevelPopup without a streak (Menu and TryAgain): "Level N", the rocket booster slot (locked until level
//     23), Play or Try Again; Hard and Super Hard levels are purple and red with their tag.
//   EgoPopup: "Continue?", +5 badge on the turning sun, "Add 5 balls to continue!", Play On for 900 coins.
//   MoreLivesPopup without rewarded ads: the life count, "Time to next life!", the clock, Refill for 900 coins.
//   NoAdsPopup: "Remove Ads" with its price; the button runs the purchase screens (nothing is sold).
//   PrelevelBoosterBuyPopup ("Fireworks"), and the purchase result popups (Completed!, Failed!, Cancelled!).
const u = value => `calc(${Math.round(value * 100) / 100} * var(--u))`;

// Unity RectTransform to absolute CSS inside a parent of the given size: anchor a, position p, size s, pivot pv.
function place(node, [pw, ph], { a = [.5, .5], p = [0, 0], s, pv = [.5, .5] }) {
  const [w, h] = s;
  Object.assign(node.style, {
    left: u(a[0] * pw + p[0] - pv[0] * w), top: u(ph * (1 - a[1]) - p[1] - h * (1 - pv[1])), width: u(w), height: u(h),
  });
  return node;
}

// Normal, Hard and Super Hard levels.
const themes = [
  { gradient: 'BlueGradient', header: 'BlueHeader', panel: 'BlueMainWhitePanel', ink: '#0b2f74' },
  { gradient: 'PurpleGradient', header: 'PurpleHeader', panel: 'PurpleMainWhitePanel', ink: '#3b1c87' },
  { gradient: 'RedGradient', header: 'RedHeader', panel: 'RedMainWhitePanel', ink: '#7c1212' },
];
const buttonInks = { GreenButton: '#1f6b0f', RedButton: '#851414', PinkButton: '#8a1767' };
export const rocketUnlockLevel = 23;
// PrelevelBoosterBuyPopup._map for the Rocket: three for 1900 coins.
export const rocketPack = 3;
export const rocketPrice = 1900;
// StreakHelper: StreakUnlockLevel and MaxStreak.
export const streakUnlockLevel = 51;
export const streakMax = 3;

export function createPopups(game, { sprite, element, click, audio, coins, lives }) {
  const css = (node, name, value) => node.style.setProperty(name, value);
  const image = (parent, className, name, size, rect) => {
    const node = place(element('img', className, parent), size, rect);
    node.alt = '';
    node.src = sprite(name);
    return node;
  };
  const text = (parent, className, size, rect, html, fontSize) => {
    const node = place(element('p', `sf-pop-text ${className}`, parent, html), size, rect);
    node.style.fontSize = u(fontSize);
    return node;
  };

  // Big buttons (FlowButton): the gold AllButtonsBack with the coloured front set inside it, its shine and label.
  function bigButton(parent, size, rect, color, html, fontSize) {
    const button = place(element('button', 'sf-btn', parent, `<i class="sf-btn-back"></i><i class="sf-btn-front"></i><i class="sf-btn-shine"></i><span>${html}</span>`), size, rect);
    css(button, '--back', `url(${sprite('AllButtonsBack')})`);
    css(button, '--front', `url(${sprite(color)})`);
    css(button, '--shine', `url(${sprite('ButtonShine')})`);
    css(button, '--ink', buttonInks[color]);
    button.querySelector('span').style.fontSize = u(fontSize);
    return button;
  }

  // PopupBase: the gradient body under a 175-unit header strip, the gold frame, the header bar with its curled
  // ends and title, and the round close button.
  function shell(className, size, { title, titleSize, titleY, close }) {
    const [w, h] = size;
    const root = element('section', `sf-pop ${className}`, game);
    root.hidden = true;
    const box = element('div', 'sf-pop-box', root);
    Object.assign(box.style, { left: `calc(50cqw - ${u(w / 2)})`, top: u(1218 - h / 2), width: u(w), height: u(h) });
    const body = element('div', 'sf-pop-body', box);
    const gradient = element('i', 'sf-pop-gradient', body);
    const frame = element('i', 'sf-pop-frame', body);
    frame.style.borderImageSource = `url(${sprite('PopupFrame')})`;
    const header = element('header', 'sf-pop-header', box);
    const headerSize = [w - 118, 319];
    const bar = element('i', 'sf-pop-bar', header);
    image(header, 'sf-pop-curl', 'HeaderFrame', headerSize, { a: [0, .5], p: [55, -43.63], s: [141, 256.25], pv: [1, .5] });
    image(header, 'sf-pop-curl sf-flip', 'HeaderFrame', headerSize, { a: [1, .5], p: [-55, -43.63], s: [141, 256.25], pv: [0, .5] });
    const heading = place(element('h2', '', header, title), headerSize, { p: [0, titleY], s: [900, 210.73] });
    heading.style.fontSize = u(titleSize);
    const closeButton = place(element('button', 'sf-pop-close', box, '<i></i><i></i>'), size, { a: [.5, 1], p: close, s: [165, 165], pv: [.5, 1] });
    closeButton.setAttribute('aria-label', 'Close');
    const [back, front] = closeButton.querySelectorAll('i');
    back.style.backgroundImage = `url(${sprite('PopupCloseBack')})`;
    front.style.backgroundImage = `url(${sprite('PopupCloseFront')})`;
    const panels = [];
    let theme = themes[0];
    const paintPanel = node => {
      node.style.borderImageSource = `url(${sprite(theme.panel)})`;
      css(node, '--img', `url(${sprite(theme.panel)})`);
    };
    function setTheme(level = 0) {
      theme = themes[level] ?? themes[0];
      gradient.style.backgroundImage = `url(${sprite(theme.gradient)})`;
      bar.style.backgroundImage = `url(${sprite(theme.header)})`;
      css(root, '--ink', theme.ink);
      for (const panel of panels) paintPanel(panel);
    }
    const panel = (parent, parentSize, rect) => {
      const node = place(element('div', 'sf-pop-panel', parent), parentSize, rect);
      paintPanel(node);
      panels.push(node);
      return node;
    };
    setTheme(0);
    return { root, box, size, heading, closeButton, panel, setTheme };
  }

  // Opens a popup until one of its buttons settles it.
  function ask(popup, buttons) {
    popup.root.hidden = false;
    popup.box.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1 }, { transform: 'none' }],
      { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260, easing: 'ease-out' });
    return new Promise(resolve => {
      for (const [button, choice] of buttons) {
        button.onclick = () => {
          click();
          popup.root.hidden = true;
          resolve(choice);
        };
      }
    });
  }

  // ExitPopup.
  let exitText;
  const exit = shell('sf-exit', [1056.5, 1394.8], { title: 'Are You Sure?', titleSize: 110, titleY: 9.6, close: [461.8, -3.2] });
  {
    const size = [883.08, 601.54];
    const panel = exit.panel(exit.box, exit.size, { p: [4.46, 47.09], s: size });
    image(panel, 'sf-tilt', 'BrokenLife', size, { p: [0, 76.6], s: [275.53, 241.45] });
    exitText = text(panel, 'sf-ink', size, { p: [0, -143.3], s: [700, 188.56] }, 'If you give up now, you will<br>lose a life!', 56);
  }
  const quitButton = bigButton(exit.box, exit.size, { p: [0, -440.5], s: [600, 291] }, 'RedButton', 'Quit', 135);

  // PrelevelBoosterSelectButton for the rocket. States: locked (its unlock level and a lock), unselected (a plus
  // sign when none are owned, else the count), selected (the tick) and Free (the first one, on the unlock level).
  function boosterSlot(parent, parentSize, rect) {
    const slotSize = rect.s;
    const slot = place(element('button', 'sf-booster', parent), parentSize, rect);
    slot.setAttribute('aria-label', 'Rocket booster');
    image(slot, 'sf-fill', 'PrelevelBoosterBack', slotSize, { s: slotSize });
    const open = element('div', 'sf-fill', slot);
    const unselected = image(open, 'sf-fill', 'PrelevelBoosterUnselectedBG', slotSize, { s: slotSize });
    const selectedBg = image(open, 'sf-fill', 'PrelevelBoosterSelectedBG', slotSize, { s: slotSize });
    image(open, '', 'PrelevelRocketIcon', slotSize, { p: [-2.7, -4.7], s: [192.9, 157.91] });
    const plus = image(open, '', 'PrelevelBoosterPlusSign', slotSize, { p: [95.4, -87.35], s: [113.4, 114.66] });
    const tick = image(open, '', 'PrelevelBoosterSelectedSign', slotSize, { p: [95.4, -87.35], s: [113.4, 114.66] });
    const countSign = place(element('div', 'sf-count-sign', open), slotSize, { p: [95.4, -87.35], s: [113.4, 114.66] });
    countSign.style.backgroundImage = `url(${sprite('PrelevelBoosterCountSign')})`;
    const count = element('b', '', countSign, '0');
    count.style.fontSize = u(42.8);
    const free = place(element('div', 'sf-free-sign', open), slotSize, { p: [0, -90.51], s: [285.23, 101.83] });
    free.style.backgroundImage = `url(${sprite('PrelevelBoosterFreePanelBG')})`;
    element('b', '', free, 'Free').style.fontSize = u(65);
    const locked = element('div', 'sf-fill', slot);
    image(locked, 'sf-fill', 'GiftBoxBarLockedPanelFront', slotSize, { s: slotSize });
    image(locked, '', 'PrelevelRocketIconLocked', slotSize, { p: [-2.7, -4.7], s: [192.9, 157.91] });
    image(locked, 'sf-fill', 'GiftBoxBarLockedPanelBack', slotSize, { s: slotSize });
    text(locked, 'sf-unlock', slotSize, { p: [0, -75.9], s: [260, 60] }, `Level ${rocketUnlockLevel}`, 43);
    image(locked, '', 'Lock', slotSize, { p: [112.9, -85.4], s: [72.05, 95.51] });
    // booster: { owned, free, selected } or null while locked.
    function show(booster) {
      locked.hidden = !!booster;
      open.hidden = !booster;
      slot.disabled = !booster;
      if (!booster) return;
      const on = booster.selected;
      unselected.hidden = on;
      selectedBg.hidden = !on;
      tick.hidden = !on;
      free.hidden = on || !booster.free;
      plus.hidden = on || booster.free || booster.owned > 0;
      countSign.hidden = on || booster.free || booster.owned <= 0;
      count.textContent = booster.owned;
    }
    return { slot, show };
  }

  // The Gift Box of the first-try streak (StreakStatusBar): the gift for the current streak, "Gift Box", the info
  // button and the 0/3 bar; locked below StreakUnlockLevel with "Reach Level 51 to unlock".
  function giftBox(parent, parentSize, rect, icon) {
    const size = rect.s;
    const box = place(element('div', 'sf-giftbox', parent), parentSize, rect);
    box.style.borderImageSource = `url(${sprite('WhitePanel')})`;
    const sunBox = place(element('div', 'sf-giftbox-sun', box), size, { p: [-.66, -.13], s: [size[0] - 16.71, size[1] - 15.65] });
    const sun = image(sunBox, 'sf-sun', 'JapaneseSun', [size[0] - 16.71, size[1] - 15.65], { p: [-197, -26], s: [1500, 1500] });
    sun.style.opacity = .27;
    const gift = image(box, 'sf-gift', 'StreakGift0', size, { p: [icon[0], icon[1]], s: [icon[2], icon[3]] });
    const title = text(box, 'sf-gift-title', size, { p: [175.4, 37.2], s: [277.23, 127.34] }, 'Gift Box', 65);
    const info = place(element('button', 'sf-gift-info', box), size, { p: [347.1, 95.2], s: [79, 82] });
    info.setAttribute('aria-label', 'About the Gift Box');
    info.style.backgroundImage = `url(${sprite('InfoIcon')})`;
    const barSize = [344.28, 92.93];
    const bar = place(element('div', 'sf-gift-bar', box), size, { p: [175.25, -56.6], s: barSize });
    const back = place(element('i', 'sf-gift-fill', bar), barSize, { s: [barSize[0] - 24.37, barSize[1] - 20.84] });
    back.style.backgroundImage = `url(${sprite('GiftBoxBarBack')})`;
    const front = place(element('i', 'sf-gift-fill', bar), barSize, { s: [barSize[0] - 24.37, barSize[1] - 20.84] });
    front.style.backgroundImage = `url(${sprite('GiftBoxBarFront')})`;
    for (const x of [-52, 52]) image(bar, '', 'GiftBoxBarSeperator', barSize, { p: [x, 0], s: [16, 77] });
    const frame = element('i', 'sf-gift-frame', bar);
    const status = text(bar, 'sf-gift-status', barSize, { s: barSize }, '0/3', 45);
    const lock = image(bar, '', 'Lock', barSize, { p: [144.2, -2.39], s: [77.07, 101.03] });
    // StreakGiftInfoTooltip (anchored to the popup's centre), opened by the info button and closed by the next tap.
    const tip = place(element('div', 'sf-gift-tip', parent), parentSize, { p: [346.32, 253], s: [973.42, 613.7], pv: [.858, 1] });
    tip.style.backgroundImage = `url(${sprite('StreakGiftInfoTooltip')})`;
    tip.hidden = true;
    text(tip, 'sf-tip-text', [973.42, 613.7], { p: [0, -179.48], s: [895.27, 150.19] }, 'Beat levels on your first try to start<br>the next level with fireworks!', 50);
    info.onclick = event => {
      event.stopPropagation();
      click();
      tip.hidden = !tip.hidden;
    };
    parent.addEventListener('click', () => { tip.hidden = true; });
    // streak: the current count, or null while locked.
    function show(streak) {
      const unlocked = streak !== null;
      tip.hidden = true;
      gift.src = sprite(unlocked ? `StreakGift${Math.min(3, streak)}` : 'StreakGift0Locked');
      title.innerHTML = unlocked ? 'Gift Box' : `Reach Level ${streakUnlockLevel}<br>to unlock`;
      title.classList.toggle('sf-locked', !unlocked);
      title.style.fontSize = u(unlocked ? 65 : 51.78);
      title.style.top = u(size[1] / 2 - (unlocked ? 37.2 : 48.3) - 127.34 / 2);
      info.hidden = !unlocked;
      front.hidden = !unlocked;
      status.hidden = !unlocked;
      lock.hidden = unlocked;
      sunBox.hidden = !unlocked;
      frame.style.borderImageSource = `url(${sprite(unlocked ? 'GiftBoxBarFrame' : 'GiftBoxBarLockedFrame')})`;
      if (unlocked) {
        front.style.clipPath = `inset(0 ${100 - 100 * Math.min(3, streak) / streakMax}% 0 0)`;
        status.textContent = `${Math.min(3, streak)}/${streakMax}`;
      }
    }
    return { show };
  }

  // PrelevelPopup: one shell per difficulty, as the game keeps NormalBG, HardBG and SuperHardBG, for each of its
  // contents: NoStreakContents (the booster alone) before the rocket unlocks, StreakContents (the Gift Box over
  // the booster) from then on.
  const tags = [null, { text: 'Hard!', fs: 85, icon: 'WarningIcon' }, { text: 'Super Hard!', fs: 80, icon: 'SkullIcon' }];
  const noStreakLayout = [
    { h: 1388.34, panel: [763.5, 895.68, 554.81], select: 161.8, play: 274 },
    { h: 1443.17, panel: [753.06, 888.68, 548.73], select: 159.8, play: 275.2, tag: 1096, icons: [178.41, 1089.53, 68.84, 71.77] },
    { h: 1443.17, panel: [753.06, 888.68, 548.73], select: 159.8, play: 275.2, tag: 1092, icons: [266.4, 1082.5, 63, 65] },
  ];
  const streakLayout = [
    { h: 1485.86, panel: [792.13, 895.68, 686.91], rocket: [-1.26, 631.82, 252.13, 259.28], white: [940.24, 305.05],
      gift: [-202.1, -5.2, 386.18, 362.9], play: 258 },
    { h: 1533.15, panel: [788.03, 888.68, 689.23], rocket: [2.4, 622.5, 268.35, 277.04], white: [935.06, 305.47],
      gift: [-203.1, -4, 380.98, 311.41], play: 253.13, tag: 1177.4, icons: [170.8, 1169.89, 57.72, 60.17] },
    { h: 1534.51, panel: [789.17, 888.68, 684.96], rocket: [0, 620.9, 268.35, 277.04], white: [935.15, 308.84],
      gift: [-203.71, -5.87, 388.69, 281.22], play: 255.5, tag: 1187, icons: [266.4, 1177.5, 63, 65] },
  ];
  const prelevels = [false, true].map(streaked => [0, 1, 2].map(level => {
    const layout = (streaked ? streakLayout : noStreakLayout)[level];
    const size = [1053.2, layout.h];
    const popup = shell('sf-prelevel', size, { title: 'Level 1', titleSize: 150, titleY: 17.06, close: [460, 0] });
    popup.setTheme(level);
    if (level) {
      const tag = tags[level];
      text(popup.box, 'sf-tag', size, { a: [.5, 0], p: [0, layout.tag], s: [600, 90] }, tag.text, tag.fs);
      const [x, y, w, h] = layout.icons;
      for (const side of [-1, 1]) image(popup.box, '', tag.icon, size, { a: [.5, 0], p: [side * x, y], s: [w, h] });
    }
    const [panelY, panelW, panelH] = layout.panel;
    const panelSize = [panelW, panelH];
    const panel = popup.panel(popup.box, size, { a: [.5, 0], p: [0, panelY], s: panelSize });
    let select = null;
    let booster;
    let gift = null;
    if (streaked) {
      const [x, y, w, h] = layout.rocket;
      booster = boosterSlot(popup.box, size, { a: [.5, 0], p: [x, y], s: [w, h] });
      gift = giftBox(popup.box, size, { a: [.5, 0], p: [0, layout.white[0]], s: [808.3, layout.white[1]] }, layout.gift);
    } else {
      const pattern = place(element('i', 'sf-pop-pattern', panel), panelSize, { s: [panelSize[0] - 42.64, panelSize[1] - 40] });
      pattern.style.backgroundImage = `url(${sprite('PanelDiamond')})`;
      select = text(panel, 'sf-select', panelSize, { p: [8.3, layout.select], s: [700, 90] }, 'Select Booster:', 70);
      booster = boosterSlot(panel, panelSize, { p: [0, -40], s: [277.15, 283.35] });
    }
    const play = bigButton(popup.box, size, { a: [.5, 0], p: [0, layout.play], s: [600, 291] }, 'GreenButton', 'Play', 135);
    return { popup, select, booster, gift, play };
  }));

  // EgoPopup: a band across the screen 150 units above the middle, the coin panel at the top left.
  const ego = { root: element('section', 'sf-pop sf-ego', game) };
  ego.root.hidden = true;
  {
    const bandSize = [1125, 1127.9];
    ego.box = element('div', 'sf-ego-band', ego.root);
    Object.assign(ego.box.style, { top: u(1218 - 150 - bandSize[1] / 2), height: u(bandSize[1]) });
    const gradient = element('i', 'sf-ego-gradient', ego.box);
    gradient.style.backgroundImage = `url(${sprite('BlueGradient')})`;
    element('i', 'sf-ego-border', ego.box).style.borderImageSource = `url(${sprite('EgoBG')})`;
    const contents = element('div', 'sf-ego-contents', ego.box);
    const contentSize = [1124, 800];
    text(contents, 'sf-title', contentSize, { p: [0, 287], s: [900, 150] }, 'Continue?', 105);
    const panelSize = [957.15, 551.67];
    const panel = place(element('div', 'sf-pop-panel', contents), contentSize, { p: [0, -84.49], s: panelSize });
    panel.style.borderImageSource = `url(${sprite('BlueMainWhitePanel')})`;
    css(panel, '--img', `url(${sprite('BlueMainWhitePanel')})`);
    const middle = place(element('div', 'sf-sunbox', panel), panelSize, { p: [-.03, -.27], s: [panelSize[0] - 51.87, panelSize[1] - 53.68] });
    middle.style.borderImageSource = `url(${sprite('EgoMiddleBG')})`;
    const sun = image(middle, 'sf-sun', 'JapaneseSun', [panelSize[0] - 51.87, panelSize[1] - 53.68], { p: [0, 21], s: [1081.6, 1081.6] });
    sun.style.opacity = .27;
    image(panel, '', 'Ego_5Badge', panelSize, { p: [2.6, 44.4], s: [383.93, 390.53] });
    text(panel, 'sf-ink', panelSize, { p: [0, -185.3], s: [940, 110] }, 'Add 5 balls to continue!', 64);
    ego.close = place(element('button', 'sf-pop-close', ego.box, '<i></i><i></i>'), [1125, bandSize[1]], { a: [.5, 1], p: [447, -12], s: [155, 155] });
    ego.close.setAttribute('aria-label', 'Close');
    const [back, front] = ego.close.querySelectorAll('i');
    back.style.backgroundImage = `url(${sprite('PopupCloseBack')})`;
    front.style.backgroundImage = `url(${sprite('PopupCloseFront')})`;
    ego.play = bigButton(ego.box, bandSize, { a: [.5, 1], p: [0, -929], s: [661, 291] }, 'GreenButton',
      `<b class="sf-left">Play On</b><img alt="" src="${sprite('PopupCoin')}"><b class="sf-price">900</b>`, 68);
    ego.play.classList.add('sf-priced');
  }

  // MoreLivesPopup without rewarded ads.
  const moreLives = shell('sf-lives-pop', [1056, 1452], { title: 'More Lives!', titleSize: 120, titleY: 17.06, close: [461.1, -13.4] });
  const lifeParts = {};
  {
    const size = [884.89, 648.87];
    const panel = moreLives.panel(moreLives.box, moreLives.size, { a: [.5, 1], p: [0, -685.07], s: size });
    const middleSize = [size[0] - 51.66, size[1] - 54.68];
    const middle = place(element('div', 'sf-sunbox', panel), size, { p: [0, -.31], s: middleSize });
    middle.style.borderImageSource = `url(${sprite('EgoMiddleBG')})`;
    image(middle, 'sf-sun', 'JapaneseSun', middleSize, { p: [0, 130.2], s: [1500, 1500] }).style.opacity = .27;
    const heart = place(element('div', 'sf-heart', panel), size, { p: [1, 125], s: [242.23, 223.11] });
    heart.style.backgroundImage = `url(${sprite('LifeIcon')})`;
    lifeParts.count = element('b', '', heart, '0');
    lifeParts.count.style.fontSize = u(100);
    text(panel, 'sf-ink', size, { p: [0, -63.9], s: [700, 110] }, 'Time to next life!', 66);
    const clockSize = [337.75, 120.97];
    const clock = place(element('div', 'sf-clock', panel), size, { p: [44.9, -200.1], s: clockSize });
    const clockBg = place(element('i', 'sf-clock-bg', clock), clockSize, { p: [-15.37, 0], s: [clockSize[0] - 30.74, clockSize[1]] });
    clockBg.style.borderImageSource = `url(${sprite('ClockBG')})`;
    const dial = place(element('div', 'sf-dial', clock), clockSize, { p: [-168.1, -3.9], s: [160, 160] });
    image(dial, 'sf-fill', 'Clock', [160, 160], { s: [160, 160] });
    image(dial, 'sf-hand', 'ClockPiece', [160, 160], { s: [22, 51], pv: [.5, 0] });
    image(dial, '', 'ClockDot', [160, 160], { p: [0, 1.2], s: [36, 36] });
    lifeParts.time = text(dial, 'sf-ink sf-time', [160, 160], { p: [188, 0], s: [240, 90] }, '30:00', 75);
  }
  const refill = bigButton(moreLives.box, moreLives.size, { a: [.5, 1], p: [0, -1196], s: [600, 291] }, 'GreenButton',
    `<b class="sf-left">Refill</b><img alt="" src="${sprite('PopupCoin')}"><b class="sf-price">900</b>`, 85);
  refill.classList.add('sf-priced', 'sf-refill');

  // PrelevelBoosterBuyPopup: "Fireworks", the three rockets on the turning sun with x3, Buy for 1900 coins
  // (its _map: title, count and coin price of the Rocket booster).
  const fireworks = shell('sf-fireworks', [1056.5, 1365.94], { title: 'Fireworks', titleSize: 110, titleY: 17.06, close: [460, -14.8] });
  {
    const size = [882.79, 502.4];
    const panel = fireworks.panel(fireworks.box, fireworks.size, { p: [0, 69], s: size });
    const middleSize = [size[0] - 43.74, size[1] - 40.54];
    const middle = place(element('div', 'sf-sunbox', panel), size, { p: [-.76, -1.02], s: middleSize });
    middle.style.borderImageSource = `url(${sprite('EgoMiddleBG')})`;
    image(middle, 'sf-sun', 'JapaneseSun', middleSize, { p: [0, -105], s: [1500, 1500] }).style.opacity = .27;
    const icon = image(panel, '', 'Rocket3', size, { p: [0, -13], s: [507.16, 399.96] });
    icon.style.objectFit = 'contain';
    const count = text(panel, 'sf-count', size, { p: [190.9, -13 - 93.8], s: [200, 150] }, 'x3', 160);
    count.style.zIndex = 1;
  }
  const buyFireworks = bigButton(fireworks.box, fireworks.size, { p: [0, -395], s: [600, 291] }, 'GreenButton',
    `<b class="sf-left">Buy</b><img alt="" src="${sprite('PopupCoin')}"><b class="sf-price">1900</b>`, 85);
  buyFireworks.classList.add('sf-priced');

  // PurchaseSuccessPopup, PurchaseFailedPopup and PurchaseCancelledPopup: the result of a store purchase, the tick
  // or the cross, and Continue.
  const results = {
    completed: { title: 'Completed!', titleSize: 110, titleY: 15, icon: 'Tick', iconRect: [-281, 7.1, 178, 159], text: 'Your purchase was<br>completed!', textY: 0 },
    failed: { title: 'Failed!', titleSize: 125, titleY: 15, icon: 'Cross', iconRect: [-286.2, -4.4, 145, 145], text: 'Your purchase has<br>failed!', textY: -15.9 },
    cancelled: { title: 'Cancelled!', titleSize: 115, titleY: 3.3, icon: 'Cross', iconRect: [-286.2, -4.4, 145, 145], text: 'Your purchase has<br>been cancelled!', textY: -15.9 },
  };
  for (const [kind, result] of Object.entries(results)) {
    const popup = shell(`sf-purchase sf-purchase-${kind}`, [1056.5, 1361.22], { title: result.title, titleSize: result.titleSize, titleY: result.titleY, close: [461.7, -8.3] });
    const size = [882.3, 507.4];
    const panel = popup.panel(popup.box, popup.size, { p: [kind === 'completed' ? 0 : 2.7, 68.5], s: size });
    const [x, y, w, h] = result.iconRect;
    image(panel, '', result.icon, size, { p: [x, y], s: [w, h] });
    text(panel, 'sf-ink', size, { p: [105.5, result.textY], s: [570.94, 188.56] }, result.text, 58);
    result.popup = popup;
    result.button = bigButton(popup.box, popup.size, { p: [0, -396.8], s: [600, 291] }, 'GreenButton', 'Continue', 102.4);
  }
  // IAPManager's purchase canvas: the dimmed screen with the turning PurchaseBar while the store answers.
  const purchasing = element('div', 'sf-purchasing', game);
  purchasing.hidden = true;
  purchasing.style.backgroundImage = `url(${sprite('PurchaseBackground')})`;
  const spinner = element('img', 'sf-purchasing-bar', purchasing);
  spinner.alt = '';
  spinner.src = sprite('PurchaseBar');

  // NoAdsPopup.
  const noAds = shell('sf-noads', [1056.5, 1414.71], { title: 'Remove Ads', titleSize: 115, titleY: 4, close: [460, 0] });
  {
    const size = [884.66, 601.61];
    const panel = noAds.panel(noAds.box, noAds.size, { p: [5.54, 52.66], s: size });
    image(panel, '', 'NoAdsIcon', size, { p: [0, 86.43], s: [322, 322] });
    text(panel, 'sf-ink sf-blue', size, { p: [0, -169], s: [760, 188.56] }, 'All pop-up ads will be<br>permanently removed!', 60);
  }
  const buyNoAds = bigButton(noAds.box, noAds.size, { p: [0, -433.05], s: [600, 291] }, 'GreenButton', '10$', 110);

  // A refused purchase: the button shakes and the coin panel flashes.
  const refuse = button => {
    audio?.play('UIClick');
    button.animate([{ translate: '0 0' }, { translate: '-3% 0' }, { translate: '3% 0' }, { translate: '-2% 0' }, { translate: '0 0' }], 320);
    coins.flash?.();
  };

  return {
    // "Are You Sure?": resolves 'quit' or 'close'.
    // With a streak running, quitting loses the Gift Box rather than a life.
    confirmExit(level = 0, streak = 0) {
      exit.setTheme(level);
      exitText.innerHTML = streak > 0 ? 'If you give up now, you will<br>lose your Gift Box!' : 'If you give up now, you will<br>lose a life!';
      return ask(exit, [[quitButton, 'quit'], [exit.closeButton, 'close']]);
    },
    // "Level N" before a level ('menu': Play) or after losing one ('tryAgain': Try Again). Resolves 'play' or 'close'.
    // booster: { owned, free, selected } (selected is set here), or null while the rocket is locked; streak: the
    // first-try streak, or null below its unlock level; buyRocket(): resolves true once a rocket was bought.
    prelevel({ number, difficulty = 0, type = 'menu', booster = null, streak = null, buyRocket }) {
      const entry = (prelevels[number >= rocketUnlockLevel ? 1 : 0])[difficulty] ?? prelevels[0][0];
      entry.popup.heading.textContent = `Level ${number}`;
      if (entry.select) entry.select.hidden = !booster;
      entry.booster.show(booster);
      entry.gift?.show(streak);
      entry.booster.slot.onclick = async event => {
        event.stopPropagation();
        if (!booster) return;
        click();
        if (!booster.selected && !booster.free && booster.owned <= 0) {
          if (!(await buyRocket?.())) return;
          booster.owned += rocketPack;
        }
        booster.selected = !booster.selected;
        entry.booster.show(booster);
        if (booster.selected) entry.booster.slot.animate([{ scale: 1 }, { scale: 1.1 }, { scale: 1 }], 220);
      };
      entry.play.querySelector('span').textContent = type === 'tryAgain' ? 'Try Again' : 'Play';
      entry.play.classList.toggle('sf-long', type === 'tryAgain');
      return ask(entry.popup, [[entry.play, 'play'], [entry.popup.closeButton, 'close']]);
    },
    // "Continue?" when the balls run out: resolves 'continue' after paying 900 coins, or 'quit'.
    continueOffer() {
      audio?.play('Lose');
      coins.show?.(true);
      ego.root.hidden = false;
      ego.box.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.04)' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
      return new Promise(resolve => {
        const finish = choice => { ego.root.hidden = true; coins.show?.(false); resolve(choice); };
        ego.play.onclick = () => {
          if (!coins.spend(900)) { refuse(ego.play); return; }
          click();
          finish('continue');
        };
        ego.close.onclick = () => { click(); finish('quit'); };
      });
    },
    // "More Lives!" when none are left: resolves 'refilled' after paying 900 coins, or 'close'.
    moreLives() {
      moreLives.setTheme(0);
      const tick = () => {
        lifeParts.count.textContent = lives.count;
        lifeParts.time.textContent = lives.timer() || 'Full';
      };
      tick();
      const timer = setInterval(tick, 500);
      moreLives.root.hidden = false;
      return new Promise(resolve => {
        const finish = choice => { clearInterval(timer); moreLives.root.hidden = true; resolve(choice); };
        refill.onclick = () => {
          if (!coins.spend(900)) { refuse(refill); return; }
          click();
          lives.refill();
          finish('refilled');
        };
        moreLives.closeButton.onclick = () => { click(); finish('close'); };
      });
    },
    // "Fireworks": resolves true once three rockets were bought for 1900 coins, false when closed.
    buyRockets() {
      fireworks.setTheme(0);
      fireworks.root.hidden = false;
      fireworks.box.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1 }, { transform: 'none' }], 260);
      return new Promise(resolve => {
        const finish = bought => { fireworks.root.hidden = true; resolve(bought); };
        buyFireworks.onclick = () => {
          if (!coins.spend(rocketPrice)) { refuse(buyFireworks); return; }
          click();
          finish(true);
        };
        fireworks.closeButton.onclick = () => { click(); finish(false); };
      });
    },
    // The purchase screen for a moment, then the result popup ('completed', 'failed' or 'cancelled').
    async purchase(kind = 'completed') {
      purchasing.hidden = false;
      await new Promise(resolve => setTimeout(resolve, 900));
      purchasing.hidden = true;
      const result = results[kind];
      if (kind !== 'completed') audio?.play('Lose');
      return ask(result.popup, [[result.button, 'continue'], [result.popup.closeButton, 'close']]);
    },
    // "Remove Ads": the price button runs the store's purchase screens (this build shows no ads to remove).
    async noAds() {
      const choice = await ask(noAds, [[buyNoAds, 'buy'], [noAds.closeButton, 'close']]);
      if (choice === 'buy') await this.purchase('completed');
      return choice;
    },
  };
}
