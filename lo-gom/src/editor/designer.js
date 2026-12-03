// The level designer: two linked views of the selected table (front: across and up; top: across and away
// from the cannon) where objects are placed, selected, dragged and erased, an inspector for objects,
// tables and blockers, live checks, quick layouts, Claude-generated levels and JSON in and out.
// Every finished edit is one undo step and goes to the game at once (ctx.onChange).
import {
  blankLevel, bounds, clone, corners, deckRect, eulerToQuat, families, fromRecord, layouts, multiplyQuat,
  objectTypes, parseLevel, quatToEuler, restingY, rotatePoint, tableYaw, toRecord, toUnity, typeInfo, validateStage, yawToRot,
} from './level-data.js';
import { lang, onLanguage, tf, tx } from './i18n.js';

const issueText = {
  empty: ['Chặng chưa có vật nào.', 'This stage has no objects.'],
  noTable: ['Chặng chưa có bàn.', 'This stage has no table.'],
  noBalls: ['Màn cần ít nhất 1 bóng.', 'The level needs at least 1 ball.'],
  fewBalls: ['Chỉ {balls} bóng cho {objects} vật, có thể quá khó.', 'Only {balls} balls for {objects} objects; it may be too hard.'],
  many: ['{count} vật: máy yếu có thể giật.', '{count} objects: slower phones may stutter.'],
  badTable: ['Vật gắn với bàn {table} không tồn tại.', 'An object belongs to table {table}, which does not exist.'],
  size: ['Không có model cho loại vật và kích thước này.', 'There is no model for this object in this size.'],
  belowDeck: ['Vật chìm dưới mặt bàn.', 'An object sinks into the table.'],
  offTable: ['Tâm vật nằm ngoài mặt bàn: vật sẽ rơi ngay.', 'An object is centred off the table and will fall at once.'],
  overhang: ['Vật chìa ra khỏi mép bàn.', 'An object hangs over the table edge.'],
  overlap: ['Hai vật chồng lên nhau.', 'Two objects overlap.'],
  floating: ['Vật lơ lửng {gap} đơn vị, không có gì đỡ.', 'An object floats {gap} units up with nothing under it.'],
  tableSize: ['Bàn {table} quá nhỏ (tối thiểu 1 × 1).', 'Table {table} is too small (at least 1 × 1).'],
  slideRange: ['Bàn {table}: giới hạn trượt trái phải lớn hơn hoặc bằng giới hạn phải.', 'Table {table}: the left slide limit is not below the right one.'],
  liftRange: ['Bàn {table}: giới hạn nâng dưới không nhỏ hơn giới hạn trên.', 'Table {table}: the lower lift limit is not below the upper one.'],
  stillMotion: ['Bàn {table} có chuyển động nhưng tốc độ bằng 0.', 'Table {table} has a motion with zero speed.'],
  blockerStill: ['Blocker {blocker} có hai điểm nhưng nửa chu kỳ bằng 0 nên không di chuyển.', 'Blocker {blocker} has two points but a zero half cycle, so it never moves.'],
};
const parseErrors = {
  json: ['Không đọc được JSON: {details}', 'This is not valid JSON: {details}'],
  stages: ['Thiếu danh sách "stages".', 'The "stages" list is missing.'],
  number: ['Giá trị không phải số ở {details}.', 'A value is not a number at {details}.'],
  stageShape: ['{details} cần có "tables" và "objects".', '{details} needs "tables" and "objects".'],
  objectShape: ['{details} cần ít nhất 8 số.', '{details} needs at least 8 numbers.'],
  objectType: ['Loại vật không có trong game: {details}.', 'Unknown object type: {details}.'],
  objectTable: ['{details} gắn với bàn không tồn tại.', '{details} belongs to a table that does not exist.'],
};
const sizeProblems = {
  type: ['loại không hỗ trợ', 'unsupported type'], size: ['kích thước phải là số nguyên ≥ 1', 'sizes must be whole numbers ≥ 1'],
  axes: ['chỉ được dài theo một trục', 'only one axis may be long'], long: ['quá dài cho loại này', 'too long for this type'],
  model: ['thiếu model', 'missing model'],
};

const el = (tag, className, parent, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
};
const snapTo = (value, step) => (step ? Math.round(value / step) * step : value);
const typeName = type => (typeInfo[type] ? tx(typeInfo[type].vi, typeInfo[type].en) : `#${type}`);

function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
function inPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function createDesigner(root, ctx) {
  let level = null;
  let editable = true;
  let stageIndex = 0;
  let tableIndex = 0;
  let selection = new Set();
  let tool = 'select';
  let palette = { type: 1, length: 1, axis: 1 };
  let snap = .5;
  let autoStack = true;
  let row = 0;
  let clipboard = [];
  let history = [], future = [];
  let lastView = 'front';
  let generating = null;

  root.innerHTML = `
    <p class="note" data-designer="intro"></p>
    <section class="designer-head">
      <div class="field-row">
        <label class="mini-field"><span data-t="name"></span><input id="designer-name" type="text" maxlength="60"></label>
        <label class="mini-field"><span data-t="balls"></span><input id="designer-balls" type="number" min="1" max="99" step="1"></label>
        <label class="mini-field"><span data-t="difficulty"></span><select id="designer-difficulty"></select></label>
      </div>
      <div class="chips" id="designer-stages" role="tablist"></div>
    </section>
    <div class="toolbar designer-tools" role="toolbar">
      <div class="segmented" id="designer-tool"></div>
      <button class="button" id="designer-undo" type="button"></button>
      <button class="button" id="designer-redo" type="button"></button>
      <span class="toolbar-gap"></span>
      <button class="button" id="designer-copy" type="button"></button>
      <button class="button" id="designer-paste" type="button"></button>
      <button class="button" id="designer-duplicate" type="button"></button>
      <button class="button" id="designer-delete" type="button"></button>
      <button class="button" id="designer-rotate" type="button"></button>
      <button class="button" id="designer-tilt" type="button"></button>
      <button class="button" id="designer-mirror" type="button"></button>
      <button class="button" id="designer-drop" type="button"></button>
    </div>
    <div class="toolbar designer-options">
      <label class="mini-field"><span data-t="snap"></span><select id="designer-snap"><option value="1">1</option><option value="0.5">0.5</option><option value="0.25">0.25</option><option value="0">—</option></select></label>
      <label class="check-inline"><input id="designer-stack" type="checkbox" checked><span data-t="stack"></span></label>
      <label class="mini-field"><span data-t="row"></span><input id="designer-row" type="number" step="0.5"></label>
      <label class="mini-field"><span data-t="table"></span><select id="designer-table"></select></label>
      <span class="designer-count" id="designer-count"></span>
    </div>
    <div class="views">
      <figure class="view"><figcaption data-t="front"></figcaption><canvas id="view-front" tabindex="0"></canvas><p class="view-readout" id="readout-front"></p></figure>
      <figure class="view"><figcaption data-t="top"></figcaption><canvas id="view-top" tabindex="0"></canvas><p class="view-readout" id="readout-top"></p></figure>
    </div>
    <p class="note designer-keys" data-t="keys"></p>
    <div class="designer-columns">
      <section class="group" aria-labelledby="palette-title"><h3 class="group-title" id="palette-title" data-t="palette"></h3><div id="designer-palette"></div>
        <div class="field-row"><label class="mini-field"><span data-t="length"></span><select id="designer-length"></select></label>
        <div class="segmented" id="designer-axis"></div></div></section>
      <section class="group" aria-labelledby="inspector-title"><h3 class="group-title" id="inspector-title" data-t="selected"></h3><div id="designer-inspector"></div></section>
      <section class="group" aria-labelledby="table-title"><h3 class="group-title" id="table-title" data-t="tables"></h3><div id="designer-tables"></div></section>
      <section class="group" aria-labelledby="blocker-title"><h3 class="group-title" id="blocker-title" data-t="blockers"></h3><div id="designer-blockers"></div></section>
    </div>
    <section class="default-box" aria-labelledby="check-title">
      <div class="box-head"><h3 class="group-title" id="check-title" data-t="checks"></h3><button class="button" id="designer-settle" type="button"></button></div>
      <p class="check-result" id="designer-settle-result"></p>
      <ul class="issues" id="designer-issues"></ul>
    </section>
    <section class="default-box" aria-labelledby="layout-title">
      <h3 class="group-title" id="layout-title" data-t="layouts"></h3>
      <div class="field-row">
        <label class="mini-field"><span data-t="layout"></span><select id="layout-kind"></select></label>
        <label class="mini-field"><span data-t="cols"></span><input id="layout-cols" type="number" min="1" max="12" value="5"></label>
        <label class="mini-field"><span data-t="rows"></span><input id="layout-rows" type="number" min="1" max="10" value="3"></label>
        <label class="mini-field"><span data-t="type"></span><select id="layout-type"></select></label>
        <label class="mini-field"><span data-t="type2"></span><select id="layout-type2"></select></label>
      </div>
      <div class="toolbar"><button class="button" id="layout-add" type="button"></button><button class="button" id="layout-replace" type="button"></button></div>
    </section>
    <section class="default-box" aria-labelledby="ai-title">
      <h3 class="group-title" id="ai-title" data-t="ai"></h3>
      <p class="note" data-t="aiIntro"></p>
      <textarea id="ai-prompt" rows="2" maxlength="600"></textarea>
      <div class="toolbar"><button class="button button-primary" id="ai-generate" type="button"></button><button class="button" id="ai-stop" type="button" hidden></button></div>
      <p class="check-result" id="ai-status" role="status"></p>
    </section>
    <section class="default-box" aria-labelledby="json-title">
      <h3 class="group-title" id="json-title" data-t="json"></h3>
      <p class="note" data-t="jsonIntro"></p>
      <div class="toolbar">
        <button class="button" id="json-unity" type="button"></button><button class="button" id="json-compact" type="button"></button>
        <button class="button" id="json-copy" type="button"></button><button class="button" id="json-save" type="button"></button>
        <button class="button" id="json-open" type="button"></button><button class="button button-primary" id="json-apply" type="button"></button>
        <input id="json-file" type="file" accept=".json,application/json" hidden>
      </div>
      <textarea id="json-text" rows="6" spellcheck="false"></textarea>
      <p class="check-result" id="json-status" role="status"></p>
    </section>`;
  const $ = id => root.querySelector(`#${id}`);
  const canvases = { front: $('view-front'), top: $('view-top') };
  const views = { front: { transform: null }, top: { transform: null } };
  let drag = null, hover = { view: null, index: -1, point: null };

  // ----- Labels -----------------------------------------------------------------------------------------
  const labels = {
    name: ['Tên màn', 'Name'], balls: ['Số bóng', 'Balls'], difficulty: ['Độ khó', 'Difficulty'],
    snap: ['Bước lưới', 'Grid step'], stack: ['Tự xếp chồng', 'Stack automatically'], row: ['Hàng z (nhìn trước)', 'Row z (front view)'],
    table: ['Bàn', 'Table'], front: ['Nhìn từ trước · ngang và cao', 'Front view · across and up'],
    top: ['Nhìn từ trên · ngang và sâu (pháo ở dưới)', 'Top view · across and away (cannon below)'],
    keys: ['Phím tắt: V chọn · B đặt · E xoá · R xoay 90° · T đặt nằm · M lật · mũi tên dời · PgUp/PgDn lên xuống · [ ] đổi hàng z · Ctrl+Z / Ctrl+Shift+Z · Ctrl+C / Ctrl+V / Ctrl+D · Delete · Esc bỏ chọn · Ctrl+A chọn hết. Shift + nhấp để chọn nhiều, kéo trên nền để quét chọn.',
      'Keys: V select · B place · E erase · R turn 90° · T lay down · M mirror · arrows move · PgUp/PgDn up and down · [ ] change row z · Ctrl+Z / Ctrl+Shift+Z · Ctrl+C / Ctrl+V / Ctrl+D · Delete · Esc clears · Ctrl+A selects all. Shift-click adds to the selection; drag on empty space to box-select.'],
    palette: ['Bảng vật', 'Objects'], length: ['Độ dài', 'Length'], selected: ['Vật đang chọn', 'Selection'],
    tables: ['Bàn và chuyển động', 'Tables and motion'], blockers: ['Blocker', 'Blockers'], checks: ['Kiểm tra màn', 'Level checks'],
    layouts: ['Mẫu dựng nhanh', 'Quick layouts'], layout: ['Mẫu', 'Layout'], cols: ['Cột', 'Columns'], rows: ['Tầng', 'Rows'],
    type: ['Vật chính', 'Main object'], type2: ['Vật phụ', 'Second object'], ai: ['Tạo màn bằng Claude', 'Generate a level with Claude'],
    aiIntro: ['Claude đọc màn đang mở, danh mục vật của game và yêu cầu của bạn, rồi đề xuất một màn mới dạng bản nháp. Bạn sửa tiếp như mọi màn khác.',
      'Claude reads the open level, the game\'s object catalogue and your request, and proposes a new level as a draft. You can edit it like any other level.'],
    json: ['Nhập và xuất JSON', 'JSON in and out'],
    jsonIntro: ['Dạng Unity giống Resources/levels/prod-14/LevelN.json của game; dạng gọn là dữ liệu của editor. Nhập được cả hai. Áp dụng thay toàn bộ màn đang mở và có thể hoàn tác.',
      'The Unity form matches the game\'s Resources/levels/prod-14/LevelN.json; the compact form is the editor\'s own. Both can be read back. Applying replaces the open level and can be undone.'],
  };
  const buttons = {
    'designer-undo': ['Hoàn tác', 'Undo'], 'designer-redo': ['Làm lại', 'Redo'], 'designer-copy': ['Sao chép', 'Copy'],
    'designer-paste': ['Dán', 'Paste'], 'designer-duplicate': ['Nhân đôi', 'Duplicate'], 'designer-delete': ['Xoá', 'Delete'],
    'designer-rotate': ['Xoay 90°', 'Turn 90°'], 'designer-tilt': ['Đặt nằm', 'Lay down'], 'designer-mirror': ['Lật trái phải', 'Mirror'],
    'designer-drop': ['Thả xuống', 'Drop down'], 'designer-settle': ['Thử độ vững', 'Settle test'],
    'layout-add': ['Thêm lên bàn', 'Add to the table'], 'layout-replace': ['Thay mọi vật trên bàn', 'Replace the table\'s objects'],
    'ai-generate': ['Tạo màn', 'Generate'], 'ai-stop': ['Dừng', 'Stop'],
    'json-unity': ['Lấy JSON dạng Unity', 'Unity JSON'], 'json-compact': ['Lấy JSON gọn', 'Compact JSON'],
    'json-copy': ['Sao chép', 'Copy'], 'json-save': ['Tải tệp', 'Save file'], 'json-open': ['Chọn tệp…', 'Open file…'],
    'json-apply': ['Áp dụng vào màn này', 'Apply to this level'],
  };
  function renderLabels() {
    for (const node of root.querySelectorAll('[data-t]')) node.textContent = tx(...labels[node.dataset.t]);
    for (const [id, pair] of Object.entries(buttons)) $(id).textContent = tx(...pair);
    root.querySelector('[data-designer="intro"]').textContent = tx(
      'Chọn bàn, chọn vật trong bảng rồi nhấp lên khung nhìn để đặt. Mọi thay đổi hiện ngay trong game và được lưu thành bản nháp.',
      'Pick a table and an object, then click a view to place it. Every change shows in the game at once and is saved as a draft.');
    $('ai-prompt').placeholder = tx('Ví dụ: khó hơn màn này một chút, một bàn xoay chậm, hai tầng thùng gỗ đỡ hũ sơn, 15 bóng',
      'For example: a little harder than this one, one slowly turning table, two rows of crates holding paint jars, 15 balls');
    $('designer-difficulty').replaceChildren(...[['Thường', 'Normal'], ['Khó', 'Hard'], ['Siêu khó', 'Super Hard']].map((pair, value) => new Option(tx(...pair), value)));
    const tools = [['select', 'Chọn', 'Select', 'V'], ['place', 'Đặt', 'Place', 'B'], ['erase', 'Xoá', 'Erase', 'E']];
    $('designer-tool').replaceChildren(...tools.map(([id, vi, en, key]) => {
      const button = el('button', 'seg', null, `${tx(vi, en)} (${key})`);
      button.type = 'button';
      button.dataset.tool = id;
      button.setAttribute('aria-pressed', String(tool === id));
      button.onclick = () => setTool(id);
      return button;
    }));
    const axes = [[1, 'Đứng', 'Upright'], [0, 'Ngang', 'Across'], [2, 'Sâu', 'Deep']];
    $('designer-axis').replaceChildren(...axes.map(([axis, vi, en]) => {
      const button = el('button', 'seg', null, tx(vi, en));
      button.type = 'button';
      button.dataset.axis = axis;
      button.onclick = () => { palette.axis = axis; renderPalette(); };
      return button;
    }));
    const typeOptions = () => objectTypes.map(info => new Option(tx(info.vi, info.en), info.type));
    $('layout-kind').replaceChildren(...layouts.map(entry => new Option(tx(entry.vi, entry.en), entry.id)));
    $('layout-type').replaceChildren(...typeOptions());
    $('layout-type2').replaceChildren(...typeOptions());
    $('layout-type').value = '41';
    $('layout-type2').value = '1';
    render();
  }

  // ----- State helpers ----------------------------------------------------------------------------------
  const stage = () => level.stages[stageIndex];
  const records = () => stage().objects.map(toRecord);
  const setRecords = list => { stage().objects = list.map(fromRecord); };
  const table = () => stage().tables[tableIndex] ?? stage().tables[0];

  function snapshot() { return JSON.stringify(level); }
  // One finished edit: record the previous state for undo, then hand the level to the game.
  function commit(before) {
    if (!editable || before === snapshot()) { render(); return; }
    history.push(before);
    if (history.length > 100) history.shift();
    future = [];
    render();
    ctx.onChange(clone(level));
  }
  function edit(change) {
    if (!editable) return;
    const before = snapshot();
    change();
    commit(before);
  }
  function undo() {
    if (!history.length) return;
    future.push(snapshot());
    level = JSON.parse(history.pop());
    clampIndexes();
    render();
    ctx.onChange(clone(level));
  }
  function redo() {
    if (!future.length) return;
    history.push(snapshot());
    level = JSON.parse(future.pop());
    clampIndexes();
    render();
    ctx.onChange(clone(level));
  }
  function clampIndexes() {
    stageIndex = Math.min(stageIndex, level.stages.length - 1);
    tableIndex = Math.min(tableIndex, stage().tables.length - 1);
    const count = stage().objects.length;
    selection = new Set([...selection].filter(index => index < count));
  }
  function setTool(next) {
    tool = next;
    for (const button of root.querySelectorAll('[data-tool]')) button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    for (const canvas of Object.values(canvases)) canvas.dataset.tool = tool;
  }

  function paletteSize() {
    const size = [1, 1, 1];
    size[palette.axis] = palette.length;
    return size;
  }
  function newRecord(x, z, y) {
    const record = { type: palette.type, table: tableIndex, size: paletteSize(), pos: [x, 0, z], rot: [0, 0, 0, 1] };
    const half = record.size[1] / 2;
    record.pos[1] = autoStack || y === undefined ? restingY(records(), record) : Math.max(half, snapTo(y - half, snap || .5) + half);
    return record;
  }

  // ----- Views ------------------------------------------------------------------------------------------
  function fit() {
    const deck = deckRect(table());
    const list = records().filter(r => r.table === tableIndex).map(bounds);
    const minX = Math.min(deck.minX, ...list.map(b => b.min[0])) - 1.2;
    const maxX = Math.max(deck.maxX, ...list.map(b => b.max[0])) + 1.2;
    const maxY = Math.max(5, ...list.map(b => b.max[1])) + 1;
    const minZ = Math.min(deck.minZ, ...list.map(b => b.min[2])) - 1.2;
    const maxZ = Math.max(deck.maxZ, ...list.map(b => b.max[2])) + 1.2;
    const size = canvas => [canvas.clientWidth || 300, canvas.clientHeight || 260];
    const [fw, fh] = size(canvases.front), [tw, th] = size(canvases.top);
    const scale = Math.min(fw / (maxX - minX), fh / (maxY + 1.4), tw / (maxX - minX), th / (maxZ - minZ));
    const midX = (minX + maxX) / 2;
    views.front.transform = { scale, ox: fw / 2 - midX * scale, oy: fh - 1.4 * scale * .55 - 6, w: fw, h: fh };
    views.top.transform = { scale, ox: tw / 2 - midX * scale, oy: th / 2 + (minZ + maxZ) / 2 * scale, w: tw, h: th };
  }
  const toScreen = (view, a, b) => {
    const t = views[view].transform;
    return [t.ox + a * t.scale, t.oy - b * t.scale];
  };
  const toWorld = (view, sx, sy) => {
    const t = views[view].transform;
    return [(sx - t.ox) / t.scale, (t.oy - sy) / t.scale];
  };
  const project = (view, p) => (view === 'front' ? [p[0], p[1]] : [p[0], p[2]]);

  // Outline of an object in a view (screen space), drawn as a circle when looking down a round object's axis.
  function shapeOf(view, record) {
    const info = typeInfo[record.type] ?? { shape: 'box' };
    const pts = corners(record).map(p => toScreen(view, ...project(view, p)));
    const longAxis = record.size.findIndex(v => v > 1);
    const axisLocal = [0, 0, 0];
    axisLocal[longAxis < 0 ? 1 : longAxis] = 1;
    const axis = rotatePoint(record.rot, axisLocal);
    const along = view === 'front' ? Math.abs(axis[2]) : Math.abs(axis[1]);
    const center = toScreen(view, ...project(view, record.pos));
    if (info.shape !== 'box' && along > .9) {
      const across = record.size.filter((_, i) => i !== (longAxis < 0 ? 1 : longAxis));
      return { kind: 'circle', center, radius: Math.min(...across) / 2 * views[view].transform.scale * .96 };
    }
    if (info.shape === 'cone' && view === 'front' && Math.abs(axis[1]) > .9) {
      const poly = hull(pts);
      const ys = poly.map(p => p[1]), xs = poly.map(p => p[0]);
      const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      return { kind: 'poly', poly: [[left, bottom], [right, bottom], [(left + right) / 2, top]] };
    }
    return { kind: 'poly', poly: hull(pts), round: info.shape === 'round' };
  }
  const hitShape = (shape, point) => (shape.kind === 'circle'
    ? Math.hypot(point[0] - shape.center[0], point[1] - shape.center[1]) <= shape.radius
    : inPolygon(point, shape.poly));
  const inRow = record => {
    const b = bounds(record);
    return row >= b.min[2] - .01 && row <= b.max[2] + .01;
  };

  function drawView(view) {
    const canvas = canvases[view];
    const ratio = devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const style = getComputedStyle(root);
    const ink = style.getPropertyValue('--stage-fg').trim() || '#e9ebf5';
    const muted = style.getPropertyValue('--stage-muted').trim() || '#9aa0b8';
    const accent = style.getPropertyValue('--accent-fill').trim() || '#ffd166';
    g.fillStyle = style.getPropertyValue('--stage').trim() || '#14161f';
    g.fillRect(0, 0, w, h);
    const t = views[view].transform;
    // Grid: every unit, stronger every 5.
    const [x0, y0] = toWorld(view, 0, h), [x1, y1] = toWorld(view, w, 0);
    g.lineWidth = 1;
    for (let x = Math.ceil(x0); x <= x1; x++) {
      g.strokeStyle = x % 5 === 0 ? '#ffffff22' : '#ffffff0d';
      const [sx] = toScreen(view, x, 0);
      g.beginPath(); g.moveTo(sx + .5, 0); g.lineTo(sx + .5, h); g.stroke();
    }
    for (let y = Math.ceil(y0); y <= y1; y++) {
      g.strokeStyle = y % 5 === 0 ? '#ffffff22' : '#ffffff0d';
      const [, sy] = toScreen(view, 0, y);
      g.beginPath(); g.moveTo(0, sy + .5); g.lineTo(w, sy + .5); g.stroke();
    }
    const deck = deckRect(table());
    g.fillStyle = '#7a4a22';
    g.strokeStyle = '#c98a4a';
    if (view === 'front') {
      const [a, top] = toScreen(view, deck.minX - .13, 0);
      const [b, bottom] = toScreen(view, deck.maxX + .13, -.64);
      g.fillRect(a, top, b - a, bottom - top);
      const [px, py] = toScreen(view, -.25, -.64);
      g.fillStyle = '#5b3a1c';
      g.fillRect(px, py, .5 * t.scale, h - py);
      // Row marker.
      g.fillStyle = muted;
      g.font = '11px ui-monospace, monospace';
      g.fillText(`z = ${row}`, 8, 16);
    } else {
      const [a, top] = toScreen(view, deck.minX - .13, deck.maxZ + .13);
      const [b, bottom] = toScreen(view, deck.maxX + .13, deck.minZ - .13);
      g.fillRect(a, top, b - a, bottom - top);
      g.strokeRect(a + .5, top + .5, b - a - 1, bottom - top - 1);
      const [, rowY] = toScreen(view, 0, row);
      g.setLineDash([4, 4]);
      g.strokeStyle = accent;
      g.beginPath(); g.moveTo(0, rowY); g.lineTo(w, rowY); g.stroke();
      g.setLineDash([]);
      g.fillStyle = muted;
      g.font = '11px ui-sans-serif, system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(tx('▼ phía pháo', '▼ cannon side'), w / 2, h - 6);
      g.textAlign = 'left';
    }
    // Blockers (stage space, shown relative to this table).
    const tpos = table().pos;
    for (const blocker of stage().blockers ?? []) {
      const [width, z, , minX, minY, maxX, maxY, , turn] = blocker;
      const along = 4.5 * width;
      g.save();
      g.strokeStyle = '#ff8a80';
      g.setLineDash([6, 4]);
      if (view === 'front') {
        const [ax, ay] = toScreen(view, minX - tpos[0], minY - tpos[1]);
        const [bx, by] = toScreen(view, maxX - tpos[0], maxY - tpos[1]);
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
        g.setLineDash([]);
        g.translate(ax, ay);
        g.rotate(-turn * Math.PI / 180);
        g.fillStyle = '#ff8a8040';
        g.fillRect(-along / 2 * t.scale, -.435 * t.scale, along * t.scale, .87 * t.scale);
        g.strokeRect(-along / 2 * t.scale, -.435 * t.scale, along * t.scale, .87 * t.scale);
      } else {
        const [ax, ay] = toScreen(view, minX - tpos[0] - along / 2, z - tpos[2]);
        const [bx] = toScreen(view, maxX - tpos[0] + along / 2, z - tpos[2]);
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, ay); g.stroke();
      }
      g.restore();
    }
    // Objects: far first in the front view, low first in the top view.
    const list = records().map((record, index) => ({ record, index })).filter(({ record }) => record.table === tableIndex);
    list.sort((a, b) => (view === 'front' ? b.record.pos[2] - a.record.pos[2] : a.record.pos[1] - b.record.pos[1]));
    for (const { record, index } of list) {
      const shape = shapeOf(view, drag?.moved && selection.has(index) ? dragged(record, index) : record);
      const info = typeInfo[record.type];
      g.globalAlpha = view === 'front' && !inRow(record) ? .32 : 1;
      g.fillStyle = info?.color ?? '#999';
      g.strokeStyle = '#00000080';
      g.lineWidth = 1;
      g.beginPath();
      if (shape.kind === 'circle') g.arc(shape.center[0], shape.center[1], shape.radius, 0, Math.PI * 2);
      else shape.poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
      g.stroke();
      if (shape.round && shape.kind === 'poly') {
        g.fillStyle = '#ffffff26';
        const xs = shape.poly.map(p => p[0]), ys = shape.poly.map(p => p[1]);
        g.fillRect(Math.min(...xs) + 2, Math.min(...ys) + 2, (Math.max(...xs) - Math.min(...xs)) * .22, Math.max(...ys) - Math.min(...ys) - 4);
      }
      const long = Math.max(...record.size);
      if (long > 1 && t.scale > 14) {
        const center = toScreen(view, ...project(view, record.pos));
        g.fillStyle = '#000000aa';
        g.font = '600 11px ui-sans-serif, system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText(String(long), center[0], center[1] + 4);
        g.textAlign = 'left';
      }
      if (selection.has(index) || (hover.view === view && hover.index === index)) {
        g.globalAlpha = 1;
        g.strokeStyle = selection.has(index) ? accent : ink;
        g.lineWidth = selection.has(index) ? 2.5 : 1.5;
        g.beginPath();
        if (shape.kind === 'circle') g.arc(shape.center[0], shape.center[1], shape.radius + 1, 0, Math.PI * 2);
        else shape.poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    // Placement ghost.
    if (tool === 'place' && hover.view === view && hover.point && hover.index < 0 && editable) {
      const [a, b] = hover.point.map(v => snapTo(v, snap));
      const ghost = view === 'front' ? newRecord(a, row, b) : newRecord(a, b);
      const shape = shapeOf(view, ghost);
      g.globalAlpha = .55;
      g.fillStyle = typeInfo[ghost.type]?.color ?? '#fff';
      g.beginPath();
      if (shape.kind === 'circle') g.arc(shape.center[0], shape.center[1], shape.radius, 0, Math.PI * 2);
      else shape.poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
    }
    if (drag?.band && drag.view === view) {
      const [ax, ay] = drag.start, [bx, by] = drag.current;
      g.strokeStyle = accent;
      g.setLineDash([4, 3]);
      g.strokeRect(Math.min(ax, bx) + .5, Math.min(ay, by) + .5, Math.abs(bx - ax), Math.abs(by - ay));
      g.setLineDash([]);
    }
  }
  function drawViews() {
    if (!level) return;
    fit();
    drawView('front');
    drawView('top');
  }

  function hitTest(view, point) {
    const list = records().map((record, index) => ({ record, index })).filter(({ record }) => record.table === tableIndex);
    const hits = list.filter(({ record }) => hitShape(shapeOf(view, record), point));
    if (!hits.length) return -1;
    if (view === 'front') {
      hits.sort((a, b) => (inRow(b.record) - inRow(a.record)) || Math.abs(a.record.pos[2] - row) - Math.abs(b.record.pos[2] - row));
    } else hits.sort((a, b) => bounds(b.record).max[1] - bounds(a.record).max[1]);
    return hits[0].index;
  }
  function dragged(record, index) {
    const start = drag.origin.get(index);
    const pos = [...start];
    if (drag.view === 'front') {
      pos[0] = start[0] + drag.delta[0];
      pos[1] = Math.max(bounds({ ...record, pos: [0, 0, 0] }).max[1], start[1] + drag.delta[1]);
    } else {
      pos[0] = start[0] + drag.delta[0];
      pos[2] = start[2] + drag.delta[1];
    }
    return { ...record, pos };
  }

  function pointer(view, event) {
    const rect = canvases[view].getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }
  for (const view of ['front', 'top']) {
    const canvas = canvases[view];
    canvas.addEventListener('pointerdown', event => {
      if (!level || event.button !== 0) return;
      canvas.focus({ preventScroll: true });
      lastView = view;
      const point = pointer(view, event);
      const index = hitTest(view, point);
      if (tool === 'erase') {
        if (index >= 0) edit(() => {
          const list = records();
          list.splice(index, 1);
          setRecords(list);
          selection.clear();
        });
        return;
      }
      if (tool === 'place' && (index < 0 || event.altKey)) {
        if (!editable) return;
        const [a, b] = toWorld(view, ...point).map(v => snapTo(v, snap));
        const record = view === 'front' ? newRecord(a, row, b) : newRecord(a, b);
        edit(() => {
          const list = records();
          list.push(record);
          setRecords(list);
          selection = new Set([list.length - 1]);
        });
        return;
      }
      if (index >= 0) {
        if (event.shiftKey) {
          if (selection.has(index)) selection.delete(index); else selection.add(index);
        } else if (!selection.has(index)) selection = new Set([index]);
        if (view === 'top' && index >= 0) row = records()[index].pos[2];
        const list = records();
        drag = { view, start: point, current: point, delta: [0, 0], moved: false, origin: new Map([...selection].map(i => [i, [...list[i].pos]])) };
      } else {
        if (!event.shiftKey) selection.clear();
        drag = { view, band: true, start: point, current: point, base: new Set(selection) };
      }
      canvas.setPointerCapture(event.pointerId);
      render();
    });
    canvas.addEventListener('pointermove', event => {
      if (!level) return;
      const point = pointer(view, event);
      hover = { view, index: drag ? hover.index : hitTest(view, point), point: toWorld(view, ...point) };
      if (drag && drag.view === view) {
        drag.current = point;
        if (drag.band) {
          const [ax, ay] = drag.start;
          const [minX, maxX, minY, maxY] = [Math.min(ax, point[0]), Math.max(ax, point[0]), Math.min(ay, point[1]), Math.max(ay, point[1])];
          selection = new Set(drag.base);
          records().forEach((record, index) => {
            if (record.table !== tableIndex) return;
            const [sx, sy] = toScreen(view, ...project(view, record.pos));
            if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY && (view === 'top' || inRow(record) || event.altKey)) selection.add(index);
          });
        } else if (editable) {
          const t = views[view].transform;
          const dx = (point[0] - drag.start[0]) / t.scale, dy = -(point[1] - drag.start[1]) / t.scale;
          drag.delta = [snapTo(dx, snap), snapTo(dy, snap)];
          drag.moved = drag.moved || Math.abs(point[0] - drag.start[0]) + Math.abs(point[1] - drag.start[1]) > 3;
        }
      }
      readout(view);
      drawViews();
    });
    canvas.addEventListener('pointerup', () => {
      if (!drag) return;
      const finished = drag;
      drag = null;
      if (finished.band || !finished.moved || !editable) { render(); return; }
      const before = snapshot();
      const list = records();
      for (const index of selection) list[index] = dragged(list[index], index);
      drag = null;
      if (autoStack && finished.view === 'top') {
        const moving = [...selection].sort((a, b) => list[a].pos[1] - list[b].pos[1]);
        for (const index of moving) list[index].pos[1] = restingY(list, list[index], new Set(moving.filter(i => i >= index && i !== index)));
      }
      setRecords(list);
      commit(before);
    });
    canvas.addEventListener('pointerleave', () => { hover = { view: null, index: -1, point: null }; drawViews(); readout(view); });
    canvas.addEventListener('dblclick', event => {
      const index = hitTest(view, pointer(view, event));
      if (index < 0) return;
      const type = records()[index].type;
      selection = new Set(records().map((r, i) => (r.type === type && r.table === tableIndex ? i : -1)).filter(i => i >= 0));
      render();
    });
  }
  function readout(view) {
    const out = $(`readout-${view}`);
    if (hover.view !== view || !hover.point) { out.textContent = tx('Rê chuột lên khung để xem toạ độ.', 'Hover a view to see coordinates.'); return; }
    const [a, b] = hover.point.map(v => v.toFixed(1));
    const where = view === 'front' ? `x ${a} · y ${b} · z ${row}` : `x ${a} · z ${b}`;
    const record = hover.index >= 0 ? records()[hover.index] : null;
    out.textContent = record ? `${where} · ${typeName(record.type)} ${record.size.join('×')} @ ${record.pos.map(v => +v.toFixed(2)).join(', ')}` : where;
  }

  // ----- Selection operations ---------------------------------------------------------------------------
  const selectedList = () => [...selection].sort((a, b) => a - b);
  function removeSelected() {
    if (!selection.size) return;
    edit(() => {
      const list = records().filter((_, i) => !selection.has(i));
      setRecords(list);
      selection.clear();
    });
  }
  function copySelected() {
    clipboard = selectedList().map(i => clone(records()[i]));
    status(tf('Đã sao chép {n} vật.', 'Copied {n} objects.', { n: clipboard.length }));
  }
  function paste(offset = [1, 0, 0]) {
    if (!clipboard.length) return;
    edit(() => {
      const list = records();
      const start = list.length;
      for (const record of clipboard) {
        const copy = clone(record);
        copy.table = tableIndex;
        copy.pos = copy.pos.map((v, i) => v + offset[i]);
        list.push(copy);
      }
      if (autoStack) for (let i = start; i < list.length; i++) list[i].pos[1] = restingY(list, list[i], new Set([...Array(list.length).keys()].filter(k => k >= i)));
      setRecords(list);
      selection = new Set(list.map((_, i) => i).filter(i => i >= start));
    });
  }
  function transformSelected(fn) {
    if (!selection.size) return;
    edit(() => {
      const list = records();
      for (const index of selection) fn(list[index]);
      setRecords(list);
    });
  }
  const quarterY = [0, Math.SQRT1_2, 0, Math.SQRT1_2], quarterZ = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
  const rotateSelected = quarter => transformSelected(record => {
    record.rot = multiplyQuat(quarter, record.rot).map(v => Math.round(v * 1e6) / 1e6);
    const b = bounds({ ...record, pos: [0, 0, 0] });
    if (record.pos[1] + b.min[1] < 0) record.pos[1] = -b.min[1];
  });
  const mirrorSelected = () => transformSelected(record => {
    record.pos[0] = -record.pos[0];
    record.rot = [record.rot[0], -record.rot[1], -record.rot[2], record.rot[3]];
  });
  function dropSelected() {
    if (!selection.size) return;
    edit(() => {
      const list = records();
      const order = selectedList().sort((a, b) => list[a].pos[1] - list[b].pos[1]);
      order.forEach((index, k) => { list[index].pos[1] = restingY(list, list[index], new Set(order.slice(k))); });
      setRecords(list);
    });
  }
  function nudge(dx, dy, dz) {
    transformSelected(record => {
      record.pos[0] += dx;
      record.pos[2] += dz;
      const b = bounds({ ...record, pos: [0, 0, 0] });
      record.pos[1] = Math.max(-b.min[1], record.pos[1] + dy);
    });
  }

  // ----- Panels -----------------------------------------------------------------------------------------
  function numberField(parent, label, value, step, onCommit, { min, max, id } = {}) {
    const wrap = el('label', 'mini-field', parent);
    el('span', '', wrap, label);
    const input = el('input', '', wrap);
    input.type = 'number';
    input.step = step;
    if (id) input.id = id;
    if (min !== undefined) input.min = min;
    if (max !== undefined) input.max = max;
    input.value = Number.isFinite(value) ? +value.toFixed(4) : '';
    input.disabled = !editable;
    input.addEventListener('change', () => {
      const n = Number(input.value);
      if (!Number.isFinite(n)) { input.value = value; return; }
      onCommit(min !== undefined || max !== undefined ? Math.min(max ?? n, Math.max(min ?? n, n)) : n);
    });
    return input;
  }
  function selectField(parent, label, options, value, onCommit) {
    const wrap = el('label', 'mini-field', parent);
    el('span', '', wrap, label);
    const select = el('select', '', wrap);
    select.replaceChildren(...options.map(([v, text]) => new Option(text, v)));
    select.value = String(value);
    select.disabled = !editable;
    select.addEventListener('change', () => onCommit(select.value));
    return select;
  }

  function renderPalette() {
    const host = $('designer-palette');
    host.replaceChildren();
    for (const family of families) {
      const groupBox = el('div', 'palette-group', host);
      el('span', 'palette-family', groupBox, tx(family.vi, family.en));
      const row = el('div', 'palette-row', groupBox);
      for (const info of objectTypes.filter(entry => entry.family === family.id)) {
        const button = el('button', 'swatch', row);
        button.type = 'button';
        button.title = typeName(info.type);
        button.setAttribute('aria-label', typeName(info.type));
        button.setAttribute('aria-pressed', String(palette.type === info.type));
        button.dataset.shape = info.shape;
        button.style.setProperty('--swatch', info.color);
        button.onclick = () => {
          palette.type = info.type;
          palette.length = Math.min(palette.length, info.max);
          if (tool === 'erase') setTool('place');
          if (selection.size && editable) transformSelected(record => {
            const long = Math.max(...record.size);
            if (long <= info.max) record.type = info.type;
          });
          renderPalette();
        };
      }
    }
    const info = typeInfo[palette.type];
    $('designer-length').replaceChildren(...Array.from({ length: info.max }, (_, i) => new Option(String(i + 1), i + 1)));
    $('designer-length').value = String(palette.length);
    for (const button of root.querySelectorAll('[data-axis]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.axis) === palette.axis));
      button.disabled = palette.length === 1;
    }
  }
  $('designer-length').addEventListener('change', () => { palette.length = Number($('designer-length').value); renderPalette(); });

  function renderInspector() {
    const host = $('designer-inspector');
    host.replaceChildren();
    const list = records();
    const chosen = selectedList();
    if (!chosen.length) {
      el('p', 'note', host, tx('Chưa chọn vật nào. Nhấp một vật trên khung nhìn, hoặc nhấp đúp để chọn mọi vật cùng loại.',
        'Nothing selected. Click an object in a view, or double-click to select every object of that kind.'));
      const counts = {};
      for (const record of list.filter(r => r.table === tableIndex)) counts[record.type] = (counts[record.type] ?? 0) + 1;
      const summary = el('ul', 'tally', host);
      for (const [type, count] of Object.entries(counts)) {
        const item = el('li', '', summary);
        const dot = el('i', 'dot', item);
        dot.style.background = typeInfo[type]?.color ?? '#999';
        el('span', '', item, `${typeName(Number(type))}`);
        el('b', '', item, String(count));
      }
      return;
    }
    if (chosen.length > 1) {
      el('p', 'note', host, tf('{n} vật đang chọn.', '{n} objects selected.', { n: chosen.length }));
      const row = el('div', 'field-row', host);
      selectField(row, tx('Đổi loại', 'Change type'), [['', '—'], ...objectTypes.map(info => [info.type, tx(info.vi, info.en)])], '', value => {
        if (!value) return;
        transformSelected(record => { if (Math.max(...record.size) <= typeInfo[value].max) record.type = Number(value); });
      });
      const tools = el('div', 'toolbar', host);
      for (const [vi, en, fn] of [['Căn giữa', 'Centre', () => {
        const xs = chosen.map(i => list[i].pos[0]);
        const shift = -(Math.min(...xs) + Math.max(...xs)) / 2;
        transformSelected(record => { record.pos[0] += shift; });
      }], ['Thả xuống', 'Drop down', dropSelected], ['Xoá', 'Delete', removeSelected]]) {
        const button = el('button', 'button', tools, tx(vi, en));
        button.type = 'button';
        button.disabled = !editable;
        button.onclick = fn;
      }
      return;
    }
    const index = chosen[0];
    const record = list[index];
    const update = change => edit(() => {
      const next = records();
      change(next[index]);
      setRecords(next);
    });
    el('p', 'note', host, tf('Vật #{n} · {name}', 'Object #{n} · {name}', { n: index + 1, name: typeName(record.type) }));
    const typeRow = el('div', 'field-row', host);
    selectField(typeRow, tx('Loại', 'Type'), objectTypes.map(info => [info.type, tx(info.vi, info.en)]), record.type, value => update(r => {
      r.type = Number(value);
      const max = typeInfo[r.type].max;
      r.size = r.size.map(v => Math.min(v, max));
    }));
    selectField(typeRow, tx('Bàn', 'Table'), stage().tables.map((_, i) => [i, `${tx('Bàn', 'Table')} ${i + 1}`]), record.table, value => update(r => { r.table = Number(value); }));
    const sizeRow = el('div', 'field-row', host);
    // Only one axis can be long: making one axis longer than 1 sets the others back to 1.
    ['X', 'Y', 'Z'].forEach((axis, i) => numberField(sizeRow, `${tx('Cỡ', 'Size')} ${axis}`, record.size[i], 1, value => update(r => {
      const length = Math.round(value);
      r.size = length > 1 ? [1, 1, 1].map((_, k) => (k === i ? length : 1)) : r.size.map((v, k) => (k === i ? 1 : v));
      const b = bounds({ ...r, pos: [0, 0, 0] });
      r.pos[1] = Math.max(r.pos[1], -b.min[1]);
    }), { min: 1, max: typeInfo[record.type]?.max ?? 5 }));
    const posRow = el('div', 'field-row', host);
    ['X', 'Y', 'Z'].forEach((axis, i) => numberField(posRow, `${tx('Vị trí', 'Position')} ${axis}`, record.pos[i], snap || .1, value => update(r => { r.pos[i] = value; })));
    const euler = quatToEuler(record.rot);
    const rotRow = el('div', 'field-row', host);
    ['X', 'Y', 'Z'].forEach((axis, i) => numberField(rotRow, `${tx('Xoay', 'Turn')} ${axis} (°)`, euler[i], 15, value => update(r => {
      const next = quatToEuler(r.rot);
      next[i] = value;
      r.rot = eulerToQuat(next);
    })));
    const b = bounds(record);
    el('p', 'facts-line', host, tf('Đáy ở độ cao {bottom}, đỉnh {top} · khối lượng game {mass}', 'Bottom at {bottom}, top at {top} · game mass {mass}', {
      bottom: b.min[1].toFixed(2), top: b.max[1].toFixed(2), mass: massOf(record),
    }));
  }
  function massOf(record) {
    const volume = record.size[0] * record.size[1] * record.size[2];
    const t = record.type;
    const steps = Math.max(0, Math.min(4, volume - 1));
    if (t <= 3) return t === 2 ? .75 : volume;
    if (t <= 16) return Math.min(3, volume);
    if (t <= 22) return 4 + 2 * steps;
    if (t === 41) return 2.5 + 1.25 * steps;
    return 3 + 1.5 * (t === 61 ? Math.max(0, Math.min(7, volume - 1)) : steps);
  }

  function renderTables() {
    const host = $('designer-tables');
    host.replaceChildren();
    const tables = stage().tables;
    const chips = el('div', 'chips', host);
    tables.forEach((_, i) => {
      const chip = el('button', 'chip', chips, `${tx('Bàn', 'Table')} ${i + 1}`);
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(i === tableIndex));
      chip.onclick = () => { tableIndex = i; selection.clear(); render(); };
    });
    const add = el('button', 'chip chip-add', chips, tx('+ Bàn', '+ Table'));
    add.type = 'button';
    add.disabled = !editable;
    add.onclick = () => edit(() => {
      const last = tables.at(-1);
      tables.push({ pos: [last ? last.pos[0] + last.dim[0] + 1 : 0, 2.9, last?.pos[2] ?? 0], rot: [0, 0, 0, 1], dim: [3, 2, 0] });
      tableIndex = tables.length - 1;
    });
    const t = table();
    const tid = tableIndex;
    const update = change => edit(() => change(stage().tables[tid]));
    const posRow = el('div', 'field-row', host);
    numberField(posRow, 'X', t.pos[0], .5, v => update(tb => { tb.pos[0] = v; }));
    numberField(posRow, tx('Cao (Y)', 'Height (Y)'), t.pos[1], .1, v => update(tb => { tb.pos[1] = v; }), { min: 2.9, max: 9 });
    numberField(posRow, 'Z', t.pos[2], .5, v => update(tb => { tb.pos[2] = v; }));
    numberField(posRow, tx('Xoay (°)', 'Turn (°)'), tableYaw(t), 5, v => update(tb => { tb.rot = yawToRot(v); }));
    const dimRow = el('div', 'field-row', host);
    numberField(dimRow, tx('Rộng', 'Width'), t.dim[0], .5, v => update(tb => { tb.dim[0] = v; }), { min: 1, max: 14 });
    numberField(dimRow, tx('Sâu', 'Depth'), t.dim[1], .5, v => update(tb => { tb.dim[1] = v; }), { min: 1, max: 10 });
    numberField(dimRow, tx('Lệch sâu', 'Depth offset'), t.dim[2], .5, v => update(tb => { tb.dim[2] = v; }));
    const motions = el('div', 'motion-list', host);
    const toggle = (label, key, defaults) => {
      const line = el('label', 'check-inline', motions);
      const box = el('input', '', line);
      box.type = 'checkbox';
      box.checked = t[key] !== undefined;
      box.disabled = !editable;
      el('span', '', line, label);
      box.onchange = () => update(tb => { if (box.checked) tb[key] = defaults; else delete tb[key]; });
    };
    toggle(tx('Bàn xoay', 'Turning table'), 'rotate', 10);
    if (t.rotate !== undefined) numberField(el('div', 'field-row', motions), tx('Tốc độ (°/s, âm là ngược)', 'Speed (°/s, negative turns back)'), t.rotate, 1, v => update(tb => { tb.rotate = v; }));
    toggle(tx('Trượt ngang', 'Slides sideways'), 'moveH', [-1.5, 1.5, 0, 1]);
    if (t.moveH) {
      const r = el('div', 'field-row', motions);
      numberField(r, tx('Trái nhất (x)', 'Leftmost (x)'), t.moveH[0], .5, v => update(tb => { tb.moveH[0] = v; }));
      numberField(r, tx('Phải nhất (x)', 'Rightmost (x)'), t.moveH[1], .5, v => update(tb => { tb.moveH[1] = v; }));
      selectField(r, tx('Đi trước', 'Starts'), [[0, tx('sang trái', 'left')], [1, tx('sang phải', 'right')]], t.moveH[2], v => update(tb => { tb.moveH[2] = Number(v); }));
      numberField(r, tx('Tốc độ (u/s)', 'Speed (u/s)'), t.moveH[3], .1, v => update(tb => { tb.moveH[3] = v; }), { min: 0, max: 6 });
    }
    toggle(tx('Nâng hạ', 'Lifts'), 'moveV', [0, 2, 0, .7]);
    if (t.moveV) {
      const r = el('div', 'field-row', motions);
      numberField(r, tx('Thấp nhất', 'Lowest'), t.moveV[0], .1, v => update(tb => { tb.moveV[0] = v; }));
      numberField(r, tx('Cao nhất', 'Highest'), t.moveV[1], .1, v => update(tb => { tb.moveV[1] = v; }));
      selectField(r, tx('Đi trước', 'Starts'), [[0, tx('lên', 'up')], [1, tx('xuống', 'down')]], t.moveV[2], v => update(tb => { tb.moveV[2] = Number(v); }));
      numberField(r, tx('Tốc độ (u/s)', 'Speed (u/s)'), t.moveV[3], .1, v => update(tb => { tb.moveV[3] = v; }), { min: 0, max: 6 });
    }
    if (tables.length > 1) {
      const remove = el('button', 'button', host, tf('Xoá bàn {n} và vật trên đó', 'Delete table {n} and its objects', { n: tid + 1 }));
      remove.type = 'button';
      remove.disabled = !editable;
      remove.onclick = () => edit(() => {
        const list = records().filter(r => r.table !== tid).map(r => ({ ...r, table: r.table > tid ? r.table - 1 : r.table }));
        stage().tables.splice(tid, 1);
        setRecords(list);
        tableIndex = 0;
        selection.clear();
      });
    }
  }

  function renderBlockers() {
    const host = $('designer-blockers');
    host.replaceChildren();
    el('p', 'note', host, tx('Biển sao treo trên cột, chắn đường bóng. Toạ độ theo chặng; y = 5.4 ngang tầm mặt bàn cao 2.5 đơn vị.',
      'A star sign hanging from a pole across the ball\'s path. Coordinates are stage coordinates; y 5.4 is 2.5 units above the deck.'));
    const blockers = stage().blockers ?? [];
    const fields = [
      [tx('Độ rộng (×4.5)', 'Width (×4.5)'), .1], ['Z', .5], [tx('Bắt đầu (0–1)', 'Start (0–1)'), .1],
      [tx('Đầu X', 'From X'), .5], [tx('Đầu Y', 'From Y'), .1], [tx('Cuối X', 'To X'), .5], [tx('Cuối Y', 'To Y'), .1],
      [tx('Nửa chu kỳ (s)', 'Half cycle (s)'), .1], [tx('Góc đầu (°)', 'Start angle (°)'), 15], [tx('Xoay (°/s)', 'Turn (°/s)'), 5],
    ];
    blockers.forEach((blocker, bi) => {
      const box = el('div', 'blocker-box', host);
      el('span', 'palette-family', box, `${tx('Blocker', 'Blocker')} ${bi + 1}`);
      const row = el('div', 'field-row', box);
      fields.forEach(([label, step], k) => numberField(row, label, blocker[k], step, v => edit(() => { stage().blockers[bi][k] = v; })));
      const remove = el('button', 'button', box, tx('Xoá blocker', 'Delete blocker'));
      remove.type = 'button';
      remove.disabled = !editable;
      remove.onclick = () => edit(() => {
        stage().blockers.splice(bi, 1);
        if (!stage().blockers.length) delete stage().blockers;
      });
    });
    const add = el('button', 'button', host, tx('+ Thêm blocker', '+ Add a blocker'));
    add.type = 'button';
    add.disabled = !editable;
    add.onclick = () => edit(() => {
      stage().blockers ??= [];
      stage().blockers.push([1, -5, 0, 0, 5.4, 0, 5.4, 0, 0, 90]);
    });
  }

  function renderStages() {
    const host = $('designer-stages');
    host.replaceChildren();
    level.stages.forEach((_, i) => {
      const chip = el('button', 'chip', host, `${tx('Chặng', 'Stage')} ${i + 1}`);
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(i === stageIndex));
      chip.onclick = () => { stageIndex = i; tableIndex = 0; selection.clear(); render(); };
    });
    const add = el('button', 'chip chip-add', host, tx('+ Chặng', '+ Stage'));
    add.type = 'button';
    add.disabled = !editable;
    add.onclick = () => edit(() => {
      level.stages.push(clone(blankLevel(0).stages[0]));
      stageIndex = level.stages.length - 1;
      tableIndex = 0;
      selection.clear();
    });
    if (level.stages.length > 1) {
      const remove = el('button', 'chip chip-add', host, tf('Xoá chặng {n}', 'Delete stage {n}', { n: stageIndex + 1 }));
      remove.type = 'button';
      remove.disabled = !editable;
      remove.onclick = () => edit(() => {
        level.stages.splice(stageIndex, 1);
        stageIndex = 0;
        tableIndex = 0;
        selection.clear();
      });
    }
  }

  function renderIssues() {
    const host = $('designer-issues');
    host.replaceChildren();
    const issues = validateStage(stage(), level);
    if (!issues.length) {
      const item = el('li', 'issue', host);
      item.dataset.severity = 'ok';
      el('span', 'pill', item, tx('Ổn', 'OK'));
      el('span', '', item, tx('Không thấy lỗi nào trong chặng này.', 'No problems found in this stage.'));
      return;
    }
    for (const issue of issues.slice(0, 40)) {
      const item = el('li', 'issue', host);
      item.dataset.severity = issue.severity;
      el('span', 'pill', item, issue.severity === 'error' ? tx('Lỗi', 'Error') : tx('Lưu ý', 'Warning'));
      const pair = issueText[issue.code] ?? [issue.code, issue.code];
      let text = tf(pair[0], pair[1], issue.params);
      if (issue.code === 'size') text += ` (${tx(...sizeProblems[issue.params.problem])})`;
      if (issue.objects.length) text += ` · ${issue.objects.map(i => `#${i + 1}`).join(', ')}`;
      const button = el('button', 'issue-text', item, text);
      button.type = 'button';
      button.disabled = !issue.objects.length;
      button.onclick = () => {
        const list = records();
        tableIndex = list[issue.objects[0]]?.table ?? tableIndex;
        selection = new Set(issue.objects);
        row = list[issue.objects[0]]?.pos[2] ?? row;
        render();
      };
    }
    if (issues.length > 40) el('li', 'note', host, tf('… và {n} mục khác.', '… and {n} more.', { n: issues.length - 40 }));
  }

  function renderHead() {
    $('designer-name').value = level.name ?? '';
    $('designer-balls').value = level.balls;
    $('designer-difficulty').value = String(level.difficulty);
    for (const id of ['designer-name', 'designer-balls', 'designer-difficulty']) $(id).disabled = !editable;
    $('designer-table').replaceChildren(...stage().tables.map((_, i) => new Option(`${tx('Bàn', 'Table')} ${i + 1}`, i)));
    $('designer-table').value = String(tableIndex);
    $('designer-row').value = row;
    const total = stage().objects.length;
    $('designer-count').textContent = tf('{n} vật · {s} đang chọn', '{n} objects · {s} selected', { n: total, s: selection.size });
    $('designer-undo').disabled = !history.length || !editable;
    $('designer-redo').disabled = !future.length || !editable;
    for (const id of ['designer-copy', 'designer-delete', 'designer-rotate', 'designer-tilt', 'designer-mirror', 'designer-drop', 'designer-duplicate']) {
      $(id).disabled = !selection.size || (!editable && id !== 'designer-copy');
    }
    $('designer-paste').disabled = !clipboard.length || !editable;
    for (const id of ['layout-add', 'layout-replace', 'json-apply', 'ai-generate']) $(id).disabled = !editable;
  }

  function render() {
    if (!level) return;
    renderHead();
    renderStages();
    renderPalette();
    renderInspector();
    renderTables();
    renderBlockers();
    renderIssues();
    drawViews();
  }

  // ----- Head and toolbar wiring ------------------------------------------------------------------------
  $('designer-name').addEventListener('change', () => edit(() => { level.name = $('designer-name').value.trim() || undefined; }));
  $('designer-balls').addEventListener('change', () => edit(() => { level.balls = Math.max(1, Math.min(99, Math.round(Number($('designer-balls').value) || 1))); }));
  $('designer-difficulty').addEventListener('change', () => edit(() => { level.difficulty = Number($('designer-difficulty').value); }));
  $('designer-table').addEventListener('change', () => { tableIndex = Number($('designer-table').value); selection.clear(); render(); });
  $('designer-row').addEventListener('change', () => { row = Number($('designer-row').value) || 0; drawViews(); });
  $('designer-snap').value = '0.5';
  $('designer-snap').addEventListener('change', () => { snap = Number($('designer-snap').value); });
  $('designer-stack').addEventListener('change', () => { autoStack = $('designer-stack').checked; });
  $('designer-undo').onclick = undo;
  $('designer-redo').onclick = redo;
  $('designer-copy').onclick = copySelected;
  $('designer-paste').onclick = () => paste();
  $('designer-duplicate').onclick = () => { copySelected(); paste(); };
  $('designer-delete').onclick = removeSelected;
  $('designer-rotate').onclick = () => rotateSelected(quarterY);
  $('designer-tilt').onclick = () => rotateSelected(quarterZ);
  $('designer-mirror').onclick = mirrorSelected;
  $('designer-drop').onclick = dropSelected;

  // Keyboard: active while the designer is shown and the focus is not in a text field.
  document.addEventListener('keydown', event => {
    if (!level || root.closest('[hidden]') || root.hidden) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const step = snap || .5;
    const handled = () => event.preventDefault();
    if (mod && key === 'z') { handled(); event.shiftKey ? redo() : undo(); return; }
    if (mod && key === 'y') { handled(); redo(); return; }
    if (mod && key === 'c') { handled(); copySelected(); return; }
    if (mod && key === 'v') { handled(); paste(); return; }
    if (mod && key === 'd') { handled(); copySelected(); paste(); return; }
    if (mod && key === 'a') {
      handled();
      selection = new Set(records().map((r, i) => (r.table === tableIndex ? i : -1)).filter(i => i >= 0));
      render();
      return;
    }
    if (mod || event.altKey) return;
    if (key === 'delete' || key === 'backspace') { handled(); removeSelected(); return; }
    if (key === 'escape') { selection.clear(); render(); return; }
    if (key === 'v') setTool('select');
    else if (key === 'b') setTool('place');
    else if (key === 'e') setTool('erase');
    else if (key === 'r') rotateSelected(quarterY);
    else if (key === 't') rotateSelected(quarterZ);
    else if (key === 'm') mirrorSelected();
    else if (key === '[' || key === ']') { row += key === ']' ? step : -step; renderHead(); drawViews(); }
    else if (key === 'pageup') { handled(); nudge(0, step, 0); }
    else if (key === 'pagedown') { handled(); nudge(0, -step, 0); }
    else if (key.startsWith('arrow')) {
      handled();
      const d = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, step], arrowdown: [0, -step] }[key];
      if (lastView === 'front') nudge(d[0], d[1], 0); else nudge(d[0], 0, d[1]);
    } else if (/^[1-9]$/.test(key)) {
      const info = objectTypes[Number(key) - 1];
      if (info) { palette.type = info.type; palette.length = Math.min(palette.length, info.max); renderPalette(); }
    }
  });

  // ----- Checks -----------------------------------------------------------------------------------------
  $('designer-settle').onclick = async () => {
    const out = $('designer-settle-result');
    out.dataset.state = '';
    out.textContent = tx('Đang thả vật cho đứng yên…', 'Letting the objects settle…');
    const result = await ctx.runStability(stageIndex).catch(() => null);
    if (!result) { out.textContent = tx('Không chạy được: hãy mở màn này trong game trước.', 'Could not run: open this level in the game first.'); return; }
    out.dataset.state = result.fallen.length ? 'fail' : result.moved.length ? '' : 'pass';
    out.textContent = tf('{total} vật: {still} đứng yên, {moved} xê dịch, {fallen} rơi khỏi bàn sau {seconds} s.',
      '{total} objects: {still} stayed put, {moved} shifted, {fallen} fell off after {seconds} s.', {
        total: result.total, still: result.total - result.moved.length - result.fallen.length, moved: result.moved.length,
        fallen: result.fallen.length, seconds: result.seconds.toFixed(1),
      });
    if (result.fallen.length || result.moved.length) {
      selection = new Set([...result.fallen, ...result.moved]);
      render();
    }
  };

  // ----- Quick layouts ----------------------------------------------------------------------------------
  function applyLayout(replace) {
    const kind = layouts.find(entry => entry.id === $('layout-kind').value);
    const params = {
      cols: Math.max(1, Math.min(12, Number($('layout-cols').value) || 5)),
      rows: Math.max(1, Math.min(10, Number($('layout-rows').value) || 3)),
      type: Number($('layout-type').value), type2: Number($('layout-type2').value), seed: Date.now() % 100000,
    };
    edit(() => {
      let list = records();
      if (replace) list = list.filter(r => r.table !== tableIndex).map(r => r);
      const keepCount = list.length;
      const deck = deckRect(table());
      const baseZ = replace ? (deck.minZ + deck.maxZ) / 2 : row;
      const placed = kind.build(params).map(record => ({ ...record, table: tableIndex, pos: [record.pos[0], record.pos[1], record.pos[2] + baseZ] }));
      if (!replace) {
        const lift = Math.max(0, ...list.filter(r => r.table === tableIndex).map(r => {
          const b = bounds(r);
          return Math.abs((b.min[2] + b.max[2]) / 2 - baseZ) < 1 ? b.max[1] : 0;
        }));
        placed.forEach(record => { record.pos[1] += lift; });
      }
      list = [...list, ...placed];
      setRecords(list);
      selection = new Set(list.map((_, i) => i).filter(i => i >= keepCount));
      if (replace) {
        const reindex = records();
        selection = new Set(reindex.map((r, i) => (r.table === tableIndex ? i : -1)).filter(i => i >= 0));
      }
    });
  }
  $('layout-add').onclick = () => applyLayout(false);
  $('layout-replace').onclick = () => applyLayout(true);

  // ----- Claude ------------------------------------------------------------------------------------------
  const aiErrors = {
    not_granted: ['Bạn chưa cho phép trang này hỏi Claude.', 'This page is not allowed to ask Claude.'],
    rate_limited: ['Claude đang bận, thử lại sau ít phút.', 'Claude is busy; try again in a few minutes.'],
    refused: ['Claude từ chối yêu cầu này.', 'Claude declined this request.'],
    cancelled: ['Đã dừng.', 'Stopped.'],
  };
  $('ai-generate').onclick = async () => {
    const out = $('ai-status');
    const sample = await ctx.sample();
    if (!sample) {
      out.dataset.state = 'fail';
      out.textContent = tx('Chỉ dùng được khi mở bản artifact trên claude.ai và đã đăng nhập.', 'Available only in the claude.ai artifact, signed in.');
      return;
    }
    const request = $('ai-prompt').value.trim() || tx('Một màn mới khó hơn màn đang mở một chút.', 'A new level a little harder than the open one.');
    const catalog = objectTypes.map(info => `${info.type} ${info.en} (longest ${info.max})`).join('; ');
    const prompt = [
      'You design levels for Smash Fest, a cannon game: the player shoots balls from the front at objects stacked on tables and must knock every object onto the sand.',
      'Units: one cube = 1. Table space: x across (negative left), y up from the deck top, z away from the cannon. The camera sees about x -4..4 and y 0..9 above a table at the usual height.',
      `Object types: ${catalog}. Size [sx, sy, sz] is whole numbers with at most one axis above 1 (that is a long piece along that axis). Position is the object's centre: y = bottom + sy/2; stack objects so each one rests on the deck or on another (no overlaps, nothing floating). Paint jars break when hit; stone is heavy; ice slides; crates and logs are wood.`,
      'A table: pos [x, 2.9, z] (2.9 is the usual height, higher lifts it), rot as a quaternion [0, sin(a/2), 0, cos(a/2)], dim [width, depth, zOffset]. Optional motion: rotate (degrees per second), moveH [minX, maxX, startDir 0 left|1 right, speed], moveV [min, max, startDir 0 up|1 down, speed].',
      'Optional blockers: [widthFactor, z (negative = between cannon and table, e.g. -5), start 0..1, minX, minY, maxX, maxY, halfCycleSeconds, startAngle, degreesPerSecond]; y 5.4 hangs at mid height.',
      'Reply with JSON only: {"name": string, "balls": integer, "difficulty": 0|1|2, "tables": [...], "objects": [[type, tableIndex, sx, sy, sz, x, y, z]], "blockers": [...] (optional), "reasoning": one sentence}.',
      `The level open in the editor, for reference (same format, inside "stages"): ${JSON.stringify(level).slice(0, 12000)}`,
      `Request: ${request}`,
    ].join('\n\n');
    const controller = new AbortController();
    generating = controller;
    $('ai-stop').hidden = false;
    $('ai-generate').disabled = true;
    out.dataset.state = '';
    out.textContent = tx('Claude đang thiết kế…', 'Claude is designing…');
    try {
      const reply = await sample.json(prompt, { cache: false, signal: controller.signal, modelTier: 'complex' });
      const made = parseLevel(JSON.stringify({ level: 0, name: reply.name, balls: reply.balls, difficulty: reply.difficulty, stages: [{ tables: reply.tables, objects: reply.objects, blockers: reply.blockers ?? [] }] }), 0);
      if (!made.stages[0].blockers?.length) delete made.stages[0].blockers;
      const issues = validateStage(made.stages[0], made).filter(issue => issue.severity === 'error');
      await ctx.createLevel(made);
      out.dataset.state = issues.length ? '' : 'pass';
      out.textContent = `${reply.reasoning ?? ''} ${issues.length ? tf('({n} lỗi cần sửa trong phần Kiểm tra.)', '({n} problems to fix under Level checks.)', { n: issues.length }) : ''}`.trim();
    } catch (error) {
      out.dataset.state = 'fail';
      const pair = aiErrors[error?.code] ?? parseErrors[error?.message];
      out.textContent = pair ? tf(pair[0], pair[1], { details: error.details ?? '' }) : tx('Claude trả về dữ liệu không dùng được. Thử diễn đạt lại yêu cầu.', 'Claude returned something unusable. Try rephrasing the request.');
    } finally {
      generating = null;
      $('ai-stop').hidden = true;
      $('ai-generate').disabled = !editable;
    }
  };
  $('ai-stop').onclick = () => generating?.abort();

  // ----- JSON -------------------------------------------------------------------------------------------
  const jsonOut = $('json-status');
  const fileName = () => `Level${level.level}.json`;
  $('json-unity').onclick = () => { $('json-text').value = JSON.stringify(toUnity(level), null, 2); jsonOut.textContent = ''; };
  $('json-compact').onclick = () => { $('json-text').value = JSON.stringify(level); jsonOut.textContent = ''; };
  $('json-copy').onclick = async () => {
    if (!$('json-text').value) $('json-unity').onclick();
    jsonOut.textContent = (await ctx.copyText($('json-text').value)) ? tx('Đã sao chép.', 'Copied.') : tx('Hãy bôi đen và sao chép thủ công.', 'Select the text and copy it by hand.');
    if (!jsonOut.textContent.startsWith(tx('Đã', 'Cop'))) $('json-text').select();
  };
  $('json-save').onclick = async () => {
    if (!$('json-text').value) $('json-unity').onclick();
    const ok = await ctx.saveFile(fileName(), $('json-text').value, 'application/json');
    jsonOut.textContent = ok ? tf('Đã lưu {file}.', 'Saved {file}.', { file: fileName() }) : tx('Không lưu được tệp ở đây; hãy dùng Sao chép.', 'Could not save a file here; use Copy instead.');
  };
  $('json-open').onclick = () => $('json-file').click();
  $('json-file').onchange = async () => {
    const file = $('json-file').files[0];
    $('json-file').value = '';
    if (file) $('json-text').value = await file.text();
    jsonOut.textContent = tx('Đã đọc tệp. Bấm Áp dụng để dùng.', 'File loaded. Press Apply to use it.');
  };
  $('json-apply').onclick = () => {
    try {
      const made = parseLevel($('json-text').value, level.level);
      made.level = level.level;
      made.name ??= level.name;
      edit(() => { level = made; stageIndex = 0; tableIndex = 0; selection.clear(); });
      jsonOut.dataset.state = 'pass';
      jsonOut.textContent = tx('Đã áp dụng. Bấm Hoàn tác nếu cần quay lại.', 'Applied. Undo brings the previous level back.');
    } catch (error) {
      jsonOut.dataset.state = 'fail';
      const pair = parseErrors[error.message] ?? ['Không dùng được dữ liệu này.', 'This data cannot be used.'];
      jsonOut.textContent = tf(pair[0], pair[1], { details: error.details ?? '' });
    }
  };

  function status(text) { $('designer-count').textContent = text; }

  new ResizeObserver(() => drawViews()).observe(canvases.front);
  onLanguage(renderLabels);
  renderLabels();
  setTool('select');

  return {
    // Show a level (a compact level object) for editing; editable false shows it read-only.
    open(next, { canEdit = true, keepHistory = false } = {}) {
      const sameLevel = level && next.level === level.level;
      level = clone(next);
      editable = canEdit;
      if (!sameLevel || !keepHistory) { history = []; future = []; selection.clear(); stageIndex = 0; tableIndex = 0; row = 0; }
      clampIndexes();
      render();
    },
    get level() { return level ? clone(level) : null; },
    get stageIndex() { return stageIndex; },
    undo, redo,
    get canUndo() { return history.length > 0; },
    get canRedo() { return future.length > 0; },
    redraw: drawViews,
  };
}

export { blankLevel };
