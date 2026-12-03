// Gameplay values the editor's Tuning tab changes live. Defaults are the original game's (Gameplay.Cannon,
// Ball, Table, CloudsController, AudioHelper, the particle prefabs) or this project's tuned values where the web
// build differs. Game units are the game's own (one target cube); metres are this web build's.
//
// Each value: key, group, min/max/step, value (default), unit, vi/en (label), and optionally
//   desc  [vi, en]  what turning it up does, and where it shows;
//   orig  [vi, en]  the original game's value (or what "as built" means), shown under the slider;
//   applies         'live' (the default: at once), 'shot' (from the next shot), 'level' (when a level loads);
//   preview         the effect the group's Preview button plays (groups in the 'fx' section).

export const tuningSections = [
  { id: 'play', vi: 'Lối chơi', en: 'Gameplay' },
  { id: 'fx', vi: 'Hiệu ứng (VFX)', en: 'Effects (VFX)',
    note: ['Mỗi nhóm là một hiệu ứng trong game. Bấm Xem thử để phát hiệu ứng đó ngay trên bàn với giá trị đang chỉnh.',
      'Each group is one effect in the game. Preview plays it on the table with the current values.'] },
  { id: 'system', vi: 'Âm thanh, rung và hiệu năng', en: 'Sound, vibration and performance' },
];

export const tuningGroups = [
  { id: 'shot', section: 'play', vi: 'Bắn', en: 'Shot' },
  { id: 'ball', section: 'play', vi: 'Bóng', en: 'Ball' },
  { id: 'objects', section: 'play', vi: 'Vật thể', en: 'Objects' },
  { id: 'tables', section: 'play', vi: 'Bàn', en: 'Tables' },
  { id: 'camera', section: 'play', vi: 'Camera', en: 'Camera' },
  { id: 'scene', section: 'play', vi: 'Ánh sáng và cảnh', en: 'Light and scene' },
  { id: 'sheen', section: 'play', vi: 'Vệt sáng trên vật', en: 'Highlight streak on models',
    where: ['Mọi vật, chướng ngại, pháo và bóng (không gồm bàn và cảnh bãi biển). Vệt nằm theo hướng nắng của game.',
      'Every object, the blockers, the cannon and the ball (not the tables or the beach scenery). The streak follows the game’s sun.'] },
  { id: 'ballFx', section: 'fx', preview: 'hit', vi: 'Bóng trúng vật (lửa quanh bóng)', en: 'Ball hits an object (fire around the ball)',
    where: ['Chỗ bóng chạm vật lần đầu', 'Where the ball first strikes an object'] },
  { id: 'groundFx', section: 'fx', preview: 'ground', vi: 'Bụi cát', en: 'Sand puff',
    where: ['Khi bóng rơi xuống cát và khi vật vỡ trên cát', 'Where the ball lands on the sand and where an object breaks on it'] },
  { id: 'cannonFx', section: 'fx', preview: 'cannon', vi: 'Lửa nòng pháo', en: 'Muzzle fire',
    where: ['Đầu nòng pháo mỗi phát bắn', 'At the barrel each shot'] },
  { id: 'jamFx', section: 'fx', preview: 'jam', vi: 'Hũ mứt vỡ', en: 'Jam jar burst',
    where: ['Chỗ hũ mứt vỡ (trên bàn hoặc trên cát)', 'Where a jam jar breaks (on the table or the sand)'] },
  { id: 'sound', section: 'system', vi: 'Âm thanh và rung', en: 'Sound and vibration' },
  { id: 'perf', section: 'system', vi: 'Hiệu năng', en: 'Performance' },
];

const asBuilt = ['1× (như bản gốc)', '1× (as built)'];
const noTint = ['0 (màu gốc)', '0 (original colours)'];

// The six knobs every particle effect shares; size keeps its own default (some effects start bigger).
function effectKnobs(prefix, group, { size = 1, sizeOrig = asBuilt, sizeMax = 4 } = {}) {
  return [
    { key: `${prefix}Size`, group, min: 0, max: sizeMax, step: .05, value: size, unit: '×', vi: 'Cỡ chung', en: 'Overall size',
      desc: ['Tăng = cả hiệu ứng to hơn và bay xa hơn.', 'More = the whole effect bigger and wider.'], orig: sizeOrig },
    { key: `${prefix}Amount`, group, min: 0, max: 3, step: .05, value: 1, unit: '×', vi: 'Số hạt', en: 'Amount',
      desc: ['Tăng = nhiều hạt hơn; 0 = tắt hiệu ứng.', 'More = more particles; 0 = off.'], orig: asBuilt, applies: 'shot' },
    { key: `${prefix}Speed`, group, min: .1, max: 3, step: .05, value: 1, unit: '×', vi: 'Tốc độ phát', en: 'Playback speed',
      desc: ['Tăng = chạy nhanh và ngắn hơn; giảm = quay chậm.', 'More = faster and shorter; less = slow motion.'], orig: asBuilt },
    { key: `${prefix}Glow`, group, min: 0, max: 2, step: .05, value: group === 'ballFx' ? 1.3 : 1, unit: '×', vi: 'Độ sáng', en: 'Brightness',
      desc: ['Tăng = đậm và sáng hơn; 0 = trong suốt.', 'More = denser and brighter; 0 = invisible.'],
      orig: asBuilt },
    { key: `${prefix}Hue`, group, min: 0, max: 360, step: 5, value: 30, unit: '°', vi: 'Màu nhuộm (sắc độ)', en: 'Tint hue',
      desc: ['Màu pha vào hiệu ứng: 0 đỏ, 30 cam, 60 vàng, 120 xanh lá, 200 xanh dương, 280 tím. Chỉ thấy khi Mức nhuộm > 0.',
        'Colour mixed in: 0 red, 30 orange, 60 yellow, 120 green, 200 blue, 280 purple. Shows only when Tint amount > 0.'], orig: noTint },
    { key: `${prefix}Tint`, group, min: 0, max: 1, step: .05, value: 0, unit: '', vi: 'Mức nhuộm màu', en: 'Tint amount',
      desc: ['0 = màu gốc; 1 = toàn bộ theo màu nhuộm.', '0 = original colours; 1 = all in the tint colour.'], orig: noTint },
  ];
}

export const tuningDefs = [
  // ----- Gameplay
  { key: 'shotSpeed', group: 'shot', min: 60, max: 260, step: 5, value: 180, unit: 'u/s', vi: 'Tốc độ bóng rời nòng', en: 'Launch speed',
    desc: ['Tăng = bóng bay thẳng và nhanh hơn tới bàn.', 'More = a flatter, faster flight to the tables.'], orig: ['180 u/s', '180 u/s'], applies: 'shot' },
  { key: 'gravity', group: 'shot', min: 5, max: 50, step: 1, value: 25, unit: 'u/s²', vi: 'Trọng lực', en: 'Gravity',
    desc: ['Tăng = bóng và vật rơi nhanh hơn, đường bay cong hơn.', 'More = balls and objects fall faster; a more curved flight.'], orig: ['25 u/s²', '25 u/s²'] },
  { key: 'hitSpeed', group: 'shot', min: 8, max: 64, step: 1, value: 24, unit: 'm/s', vi: 'Tốc độ khi chạm vật', en: 'Speed at first contact',
    desc: ['Ball.ApplySlowBeforeFirstHit: bóng bị hãm còn tốc độ này ngay trước cú chạm đầu. Tăng = va mạnh, vật văng xa.',
      'Ball.ApplySlowBeforeFirstHit: the ball is slowed to this just before its first contact. More = harder hits.'], orig: ['đã chỉnh cho web: 24 m/s', 'tuned for the web: 24 m/s'], applies: 'shot' },
  { key: 'slowSpin', group: 'shot', min: 0, max: 1, step: .05, value: .5, unit: '×', vi: 'Độ xoáy còn lại khi chạm', en: 'Spin kept at first contact',
    desc: ['Phần độ xoáy bóng còn giữ khi bị hãm trước cú chạm đầu. 1 = giữ nguyên.', 'Share of the spin kept when the ball is slowed before its first contact. 1 = all of it.'], orig: ['0,5 (giảm một nửa)', '0.5 (halved)'], applies: 'shot' },
  { key: 'ballMass', group: 'shot', min: .3, max: 4, step: .1, value: 1.5, unit: '×lon', vi: 'Khối lượng bóng', en: 'Ball mass',
    desc: ['So với một lon. Tăng = bóng đẩy vật mạnh hơn, ít bị dội lại.', 'Against one can. More = the ball pushes harder and bounces back less.'], orig: ['1,5', '1.5'], applies: 'shot' },
  { key: 'boom', group: 'shot', min: 0, max: 10, step: .5, value: 3, unit: 'u', vi: 'Lực đẩy cụm vật', en: 'Push on the stack',
    desc: ['Cú đẩy thêm vào các vật quanh chỗ trúng. 0 = chỉ còn va chạm vật lý.', 'Extra push on the objects around the hit. 0 = physics alone.'], orig: ['3', '3'], applies: 'shot' },
  { key: 'cooldown', group: 'shot', min: 0, max: .6, step: .01, value: .03, unit: 's', vi: 'Nghỉ giữa hai phát', en: 'Time between shots',
    desc: ['Thời gian tối thiểu giữa hai lần bắn khi giữ tay.', 'Shortest time between two shots while holding.'], orig: ['0,03 s', '0.03 s'] },
  { key: 'spin', group: 'shot', min: 0, max: 30, step: 1, value: 10, unit: 'rad/s', vi: 'Độ xoáy bóng', en: 'Ball spin',
    desc: ['Ball.Shoot: độ xoáy ngẫu nhiên lúc rời nòng.', 'Ball.Shoot: the random spin at launch.'], orig: ['10 rad/s', '10 rad/s'], applies: 'shot' },

  { key: 'groundKeep', group: 'ball', min: 0, max: 1, step: .05, value: .6, unit: '×', vi: 'Tốc độ còn lại khi chạm cát', en: 'Speed kept on the sand',
    desc: ['Tăng = bóng lăn xa hơn trên cát.', 'More = the ball rolls further on the sand.'], orig: ['0,6', '0.6'] },
  { key: 'stopSpeed', group: 'ball', min: .5, max: 10, step: .5, value: 3, unit: 'u/s', vi: 'Tốc độ coi như đã dừng', en: 'Speed counted as stopped',
    desc: ['Ball.CheckForDestroy: chậm hơn mức này là bóng bắt đầu đếm giờ để biến mất. Tăng = bóng biến mất sớm hơn.',
      'Ball.CheckForDestroy: slower than this, the ball starts counting down to fade. More = it fades sooner.'], orig: ['3 u/s', '3 u/s'] },
  { key: 'restTime', group: 'ball', min: .1, max: 4, step: .1, value: .5, unit: 's', vi: 'Nằm yên trước khi biến mất', en: 'Rest before fading',
    desc: ['Bóng đứng yên bao lâu thì bắt đầu mờ.', 'How long a still ball waits before fading.'], orig: ['0,5 s', '0.5 s'] },
  { key: 'rollTime', group: 'ball', min: .2, max: 6, step: .1, value: 1.5, unit: 's', vi: 'Lăn trên cát trước khi biến mất', en: 'Roll on the sand before fading',
    desc: ['Bóng lăn trên cát bao lâu thì bắt đầu mờ.', 'How long the ball rolls on the sand before fading.'], orig: ['1,5 s', '1.5 s'] },
  { key: 'restFade', group: 'ball', min: .1, max: 2, step: .05, value: .5, unit: 's', vi: 'Mờ dần khi nằm yên', en: 'Fade at rest',
    desc: ['Thời gian mờ hẳn.', 'Time to fade out.'], orig: ['0,5 s', '0.5 s'] },
  { key: 'rollFade', group: 'ball', min: .1, max: 2, step: .05, value: .75, unit: 's', vi: 'Mờ dần trên cát', en: 'Fade on the sand',
    desc: ['Thời gian mờ hẳn trên cát.', 'Time to fade out on the sand.'], orig: ['0,75 s', '0.75 s'] },
  { key: 'jarCut', group: 'ball', min: 0, max: .9, step: .05, value: .5, unit: '×', vi: 'Tốc độ mất ở hũ đầu tiên', en: 'Speed lost at the first jar',
    desc: ['Bóng xuyên qua hũ vỡ: phần tốc độ mất ở hũ đầu. Tăng = bóng khựng lại nhiều.', 'A ball passing through a breaking jar: the share of speed lost at the first. More = it stalls.'], orig: ['0,5', '0.5'] },
  { key: 'jarCutNext', group: 'ball', min: 0, max: .9, step: .05, value: .2, unit: '×', vi: 'Tốc độ mất ở mỗi hũ tiếp theo', en: 'Speed lost at each later jar',
    desc: ['Hũ thứ 2 đến thứ 5 mà bóng xuyên qua.', 'The 2nd to 5th jar the ball passes through.'], orig: ['0,2', '0.2'] },

  { key: 'massScale', group: 'objects', min: .3, max: 3, step: .05, value: 1.1, unit: 'kg', vi: 'Khối lượng một đơn vị', en: 'Mass of one unit',
    desc: ['Khối lượng của một khối vật chuẩn. Tăng = vật nặng, khó đổ.', 'Mass of one standard cube. More = heavier, harder to topple.'], orig: ['1 đơn vị game', '1 game unit'], applies: 'level' },
  { key: 'stoneMass', group: 'objects', min: .5, max: 3, step: .05, value: 1, unit: '×', vi: 'Hệ số khối lượng đá', en: 'Stone mass factor',
    desc: ['Riêng vật bằng đá.', 'Stone objects only.'], orig: asBuilt, applies: 'level' },
  { key: 'woodMass', group: 'objects', min: .5, max: 3, step: .05, value: 1, unit: '×', vi: 'Hệ số khối lượng gỗ', en: 'Wood mass factor',
    desc: ['Riêng vật bằng gỗ.', 'Wooden objects only.'], orig: asBuilt, applies: 'level' },
  { key: 'chipEnergy', group: 'objects', min: 2, max: 60, step: 1, value: 16, unit: '', vi: 'Lực làm sứt vật', en: 'Energy to chip',
    desc: ['Va chạm mạnh hơn mức này làm vật sứt (đổi sang mẫu nứt). Tăng = vật bền hơn.', 'An impact above this chips an object (its damaged model). More = tougher objects.'], orig: ['16', '16'] },
  { key: 'fractureEnergy', group: 'objects', min: 10, max: 200, step: 2, value: 64, unit: '', vi: 'Lực làm vỡ ngay', en: 'Energy to break outright',
    desc: ['Va chạm mạnh hơn mức này làm vật vỡ dù chưa sứt. Tăng = khó vỡ hơn.', 'An impact above this breaks an object even unchipped. More = harder to break.'], orig: ['64', '64'] },
  { key: 'friction', group: 'objects', min: 0, max: 1.2, step: .02, value: .36, unit: '', vi: 'Ma sát giữa các vật', en: 'Friction between objects',
    desc: ['Tăng = chồng vật bám nhau, khó trượt.', 'More = stacks grip; less sliding.'], orig: ['0,36', '0.36'] },
  { key: 'deckFriction', group: 'objects', min: 0, max: 1.5, step: .02, value: .78, unit: '', vi: 'Ma sát với mặt bàn', en: 'Friction on the table',
    desc: ['Tăng = vật khó trượt khỏi bàn.', 'More = objects slide off the table less.'], orig: ['0,78', '0.78'] },
  { key: 'iceFriction', group: 'objects', min: 0, max: .5, step: .01, value: .05, unit: '', vi: 'Ma sát của băng', en: 'Ice friction',
    desc: ['Mặt băng ở các màn có băng. Giảm = trơn hơn.', 'Ice surfaces. Less = slipperier.'], orig: ['0,05', '0.05'] },

  { key: 'turnScale', group: 'tables', min: 0, max: 3, step: .05, value: 1, unit: '×', vi: 'Tốc độ bàn xoay', en: 'Turning speed',
    desc: ['Các bàn xoay. 0 = đứng yên.', 'Turning tables. 0 = still.'], orig: asBuilt },
  { key: 'moveScale', group: 'tables', min: 0, max: 3, step: .05, value: 1, unit: '×', vi: 'Tốc độ bàn trượt và nâng', en: 'Sliding and lifting speed',
    desc: ['Các bàn trượt ngang và nâng lên.', 'Sliding and lifting tables.'], orig: asBuilt, applies: 'level' },
  { key: 'motionDelay', group: 'tables', min: 0, max: 3, step: .1, value: .5, unit: 's', vi: 'Chờ trước khi bàn chạy', en: 'Delay before tables move',
    desc: ['Sau khi vào màn.', 'After the level opens.'], orig: ['0,5 s', '0.5 s'], applies: 'level' },

  { key: 'cameraHeight', group: 'camera', min: 3, max: 10, step: .05, value: 5.83, unit: 'u', vi: 'Độ cao camera', en: 'Camera height',
    desc: ['Tăng = nhìn từ trên cao xuống.', 'More = looking down from higher.'], orig: ['5,83', '5.83'] },
  { key: 'cameraBack', group: 'camera', min: 25, max: 55, step: .5, value: 39.5, unit: 'u', vi: 'Khoảng lùi camera', en: 'Camera distance',
    desc: ['Tăng = lùi xa, bàn nhỏ lại.', 'More = further back; tables look smaller.'], orig: ['39,5', '39.5'] },
  { key: 'cameraPitch', group: 'camera', min: -5, max: 15, step: .5, value: 3, unit: '°', vi: 'Góc chúc camera', en: 'Camera tilt',
    desc: ['Tăng = chúc xuống nhiều hơn.', 'More = tilted further down.'], orig: ['3°', '3°'] },
  { key: 'fov', group: 'camera', min: 18, max: 50, step: 1, value: 30, unit: '°', vi: 'Góc nhìn dọc', en: 'Vertical field of view',
    desc: ['Tăng = thấy rộng hơn, phối cảnh mạnh hơn.', 'More = a wider view, stronger perspective.'], orig: ['30°', '30°'] },

  { key: 'light', group: 'scene', min: .5, max: 5, step: .05, value: 2.55, unit: '', vi: 'Độ sáng nắng', en: 'Sunlight',
    desc: ['Ánh nắng chính chiếu từ trước bên phải.', 'The main sun from the front right.'], orig: ['2,55', '2.55'] },
  { key: 'shadow', group: 'scene', min: 0, max: .8, step: .02, value: .2, unit: '', vi: 'Độ đậm bóng đổ', en: 'Shadow strength',
    desc: ['0 = không có bóng đổ.', '0 = no shadows.'], orig: ['0,2', '0.2'] },
  { key: 'envLight', group: 'scene', min: 0, max: 2, step: .05, value: .75, unit: '', vi: 'Ánh sáng môi trường', en: 'Ambient light',
    desc: ['Ánh sáng phản chiếu từ trời xung quanh. Tăng = vùng tối sáng lên, màu nhạt hơn.', 'Light reflected from the sky around. More = brighter shade, paler colours.'], orig: ['0,75', '0.75'] },
  { key: 'exposure', group: 'scene', min: .4, max: 2, step: .01, value: .97, unit: '', vi: 'Độ phơi sáng', en: 'Exposure',
    desc: ['Độ sáng chung của cả khung hình.', 'Overall brightness of the whole picture.'], orig: ['0,97', '0.97'] },
  { key: 'cloudSpeed', group: 'scene', min: 0, max: 10, step: .5, value: 1, unit: '×', vi: 'Tốc độ mây trôi', en: 'Cloud speed',
    desc: ['CloudsController. 0 = mây đứng yên.', 'CloudsController. 0 = still clouds.'], orig: asBuilt },

  { key: 'sheenShine', group: 'sheen', min: 0, max: 1.5, step: .05, value: 1, unit: '', vi: 'Độ sáng vệt', en: 'Streak brightness',
    desc: ['Vệt sáng dọc trên mặt cong (lon, trống, hũ), như lớp sơn bóng; vật nhám (đá, gỗ) tự nhẹ hơn. 0 = tắt.', 'The vertical streak on curved sides (cans, drums, jars), like a lacquer; rough stone and wood get a softer one. 0 = off.'],
    orig: ['0 (bản gốc không có)', '0 (not in the original)'] },
  { key: 'sheenSize', group: 'sheen', min: 0, max: 1, step: .01, value: .3, unit: '', vi: 'Độ rộng vệt', en: 'Streak width',
    desc: ['Tăng = vệt to và mềm; giảm = vệt mảnh và gắt.', 'More = a wide, soft streak; less = thin and sharp.'], orig: ['0 (bản gốc không có)', '0 (not in the original)'] },
  { key: 'sheenTurn', group: 'sheen', min: -90, max: 90, step: 1, value: 0, unit: '°', vi: 'Lệch vệt sang ngang', en: 'Streak turn',
    desc: ['0 = đúng hướng nắng của game (trước bên phải). Dương = vệt dịch sang trái, âm = sang phải.',
      '0 = the game’s sun (front right). Positive moves the streak left, negative right.'], orig: ['0° (theo nắng)', '0° (follows the sun)'] },
  { key: 'sheenRaise', group: 'sheen', min: -25, max: 60, step: 1, value: 0, unit: '°', vi: 'Nâng góc chiếu vệt', en: 'Streak height',
    desc: ['Cộng thêm vào độ cao của nắng (25°). Tăng = vệt sáng dồn lên nắp.', 'Added to the sun’s height (25°). More = the light moves onto the lids.'], orig: ['0° (theo nắng)', '0° (follows the sun)'] },
  { key: 'sheenEdge', group: 'sheen', min: 0, max: 1, step: .05, value: .35, unit: '', vi: 'Tối hai mép', en: 'Darker edges',
    desc: ['Hai mép của mặt cong tối đi cho vật có khối và vệt sáng nổi lên. 0 = tắt.', 'The sides of a curved surface turn darker, for volume and so the streak stands out. 0 = off.'], orig: ['0', '0'] },
  { key: 'sheenRim', group: 'sheen', min: 0, max: 1.5, step: .05, value: 0, unit: '', vi: 'Viền sáng', en: 'Rim light',
    desc: ['Sáng nhẹ quanh mép vật cho nổi khỏi nền. 0 = tắt.', 'A soft light round the edges so models stand off the background. 0 = off.'], orig: ['0', '0'] },
  { key: 'sheenShade', group: 'sheen', min: 0, max: 1, step: .05, value: 0, unit: '', vi: 'Tối dần về chân', en: 'Darker towards the base',
    desc: ['Phần dưới của vật tối và ngả tím nhẹ, cho có khối. 0 = tắt.', 'The lower part darker with a slight violet tint, for volume. 0 = off.'], orig: ['0', '0'] },

  // ----- Effects. Ball hits an object: CannonBallHitObjectParticle (hit-effect.js). Its overall size defaults to
  // twice the prefab's so a hit reads on the bright sand; the layer sizes multiply it.
  ...effectKnobs('hitFx', 'ballFx', { size: 2 }),
  { key: 'hitFlashSize', group: 'ballFx', min: 0, max: 3, step: .05, value: 1, unit: '×', vi: 'Cỡ quầng sáng khi trúng', en: 'Hit flash size',
    desc: ['Chấm lửa sáng loé ở đúng chỗ bóng chạm. 0 = tắt.', 'The bright pop right where the ball strikes. 0 = off.'], orig: ['1× (2,6 đơn vị, thêm riêng cho bản web)', '1× (2.6 units, added in this build)'] },
  { key: 'hitFlashTime', group: 'ballFx', min: .03, max: .5, step: .01, value: .12, unit: 's', vi: 'Thời gian loé sáng', en: 'Hit flash length',
    desc: ['Quầng sáng giữ bao lâu.', 'How long the flash lasts.'], orig: ['0,12 s', '0.12 s'] },
  { key: 'hitSmokeSize', group: 'ballFx', min: 0, max: 3, step: .05, value: 1, unit: '×', vi: 'Cỡ vòng lửa khói quanh bóng', en: 'Fire ring size around the ball',
    desc: ['10–20 cụm lửa/khói nở ra quanh bóng.', 'The 10–20 fire and smoke puffs around the ball.'], orig: asBuilt },
  { key: 'hitSparkSize', group: 'ballFx', min: 0, max: 3, step: .05, value: 1, unit: '×', vi: 'Cỡ tia lửa', en: 'Spark size',
    desc: ['15–20 tia lửa dài bắn ra.', 'The 15–20 streaks flung out.'], orig: asBuilt },
  { key: 'hitSparkReach', group: 'ballFx', min: 0, max: 3, step: .05, value: 1, unit: '×', vi: 'Độ văng xa của tia lửa', en: 'Spark reach',
    desc: ['Tăng = tia lửa văng xa hơn.', 'More = sparks fly further.'], orig: asBuilt },

  // GrassHitParticle where the ball lands on the sand, ObjectGrassHitParticle where an object breaks on it.
  ...effectKnobs('groundFx', 'groundFx'),
  // CannonExplodeParticle at the barrel.
  ...effectKnobs('cannonFx', 'cannonFx', { sizeMax: 3 }),
  { key: 'cannonFlameSize', group: 'cannonFx', min: 0, max: 4, step: .05, value: 1, unit: '×', vi: 'Cỡ ngọn lửa lớn', en: 'Big flame size',
    desc: ['Riêng ngọn lửa muzzle_02 ở giữa. 0 = chỉ còn khói và tia lửa.', 'The big muzzle_02 flame alone. 0 = smoke and sparks only.'],
    orig: ['1× (prefab là 4×, quá to so với video)', '1× (the prefab is 4×, too big against the video)'] },
  // JamJar_<Flavor>_ExplodeParticle.
  ...effectKnobs('jamFx', 'jamFx'),

  // ----- Sound, vibration and performance
  { key: 'sfxVolume', group: 'sound', min: 0, max: 1, step: .05, value: .9, unit: '', vi: 'Âm lượng hiệu ứng', en: 'Effects volume',
    desc: ['Tiếng bắn, va chạm, vỡ.', 'Shots, hits and breaks.'], orig: ['0,9', '0.9'] },
  { key: 'musicVolume', group: 'sound', min: 0, max: 1, step: .05, value: .5, unit: '', vi: 'Âm lượng nhạc', en: 'Music volume',
    desc: ['Nhạc nền.', 'Background music.'], orig: ['0,5', '0.5'] },
  { key: 'hapticMs', group: 'sound', min: 0, max: 60, step: 1, value: 18, unit: 'ms', vi: 'Độ dài rung', en: 'Vibration length',
    desc: ['Rung khi bắn, khi bóng trúng vật và chạm cát (điện thoại có hỗ trợ, bật Rung trong Cài đặt). 0 = tắt.',
      'Buzz on a shot, a hit and a landing (phones that support it, with Vibration on in Settings). 0 = off.'], orig: ['18 ms (một nhịp ngắn)', '18 ms (one short tap)'] },
  { key: 'pixelRatio', group: 'perf', min: .5, max: 3, step: .05, value: 1.75, unit: '×', vi: 'Độ nét tối đa', en: 'Maximum sharpness',
    desc: ['Số điểm ảnh mỗi điểm màn hình, không vượt quá màn hình thật. Giảm = mượt hơn trên máy yếu nhưng mờ hơn.',
      'Pixels per screen point, never above the real screen. Less = smoother on weak devices, blurrier.'], orig: ['1,75', '1.75'] },
  { key: 'fpsCap', group: 'perf', min: 0, max: 120, step: 15, value: 0, unit: 'fps', vi: 'Giới hạn khung hình', en: 'Frame rate cap',
    desc: ['0 = theo màn hình. 30 = tiết kiệm pin, chuyển động kém mượt.', '0 = follow the screen. 30 = saves battery, less smooth.'], orig: ['0 (không giới hạn)', '0 (no cap)'] },
  { key: 'solverIterations', group: 'perf', min: 5, max: 80, step: 1, value: 50, unit: '', vi: 'Số vòng giải va chạm', en: 'Physics solver iterations',
    desc: ['Tăng = chồng vật đứng vững, ít rung, nhưng tốn CPU. Giảm = nhanh hơn, chồng cao dễ lún hoặc rung.',
      'More = steadier stacks, less jitter, more CPU. Less = faster; tall stacks may sag or shake.'], orig: ['50', '50'] },
];

export const tuningDefaults = Object.fromEntries(tuningDefs.map(def => [def.key, def.value]));

// The live values. Listeners hear every change (key, value) so the game can apply it at once.
export const tuning = { ...tuningDefaults };
const listeners = new Set();
export function onTuning(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function setTuning(values) {
  for (const [key, value] of Object.entries(values)) {
    if (!(key in tuningDefaults) || !Number.isFinite(value) || tuning[key] === value) continue;
    tuning[key] = value;
    for (const listener of listeners) listener(key, value);
  }
}
