// The editor workbench around the game: tabs for tuning, levels, the level designer, versions, play-test
// numbers, the 3D workshop, checks and status, and the bar above the stage. Drafts, versions, sessions
// and the tuning draft go to the store (the artifact's shared database, or this browser when local).
import { levels } from '../levels.js';
import { applyLevelData, loadOriginalLevel, makeLevelEntry, pristineData } from '../original-levels.js';
import { onTuning, setTuning, tuning, tuningDefaults, tuningDefs, tuningGroups, tuningSections } from '../tuning.js';
import { createDesigner } from './designer.js';
import { createStore } from './store.js';
import { copyText, saveFile } from './files.js';
import { applyStatic, formatTime, lang, onLanguage, setLanguage, tf, tx } from './i18n.js';
import { blankLevel, clone, describe, featureBits, materialBits } from './level-data.js';
import { originalIndexInfo } from '../original-levels.js';

const $ = id => document.getElementById(id);
const el = (tag, className, parent, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
};
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};
const fold = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();
const build = typeof __BUILD__ === 'object' ? __BUILD__ : { version: 'dev', commit: 'local', time: Date.now() };

let samplePromise;
const getSample = () => (samplePromise ??= window.claude?.use ? window.claude.use('sample').catch(() => null) : Promise.resolve(null));

export function createWorkbench(game) {
  let store = null;
  const drafts = new Map(); // level number -> { data, status: 'draft' | 'new', updatedAt, updatedBy }
  let sessions = [];
  let versions = [];
  const sessionLog = [];
  const tabs = [...document.querySelectorAll('.tab[data-tab]')];
  const isPlay = () => location.hash === '#play';

  // ----- Tabs and language ------------------------------------------------------------------------------
  function showTab(name) {
    for (const tab of tabs) {
      const on = tab.dataset.tab === name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      $(`panel-${tab.dataset.tab}`).hidden = !on;
    }
    try { localStorage.setItem('smashfest.tab', name); } catch {}
    game.workshop(!isPlay() && name === 'workshop');
    if (name === 'designer') designer.redraw();
    if (name === 'status') renderStatus();
    if (name === 'playtest') renderPlaytest();
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => showTab(tab.dataset.tab));
    tab.addEventListener('keydown', event => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (event.key === 'Home' || event.key === 'End' || step) {
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (i + step + tabs.length) % tabs.length;
        tabs[next].focus();
        showTab(tabs[next].dataset.tab);
      }
    });
  });
  const languageButtons = document.querySelectorAll('.language-switch button');
  function renderLanguage() {
    for (const button of languageButtons) button.setAttribute('aria-pressed', String(button.value === lang()));
  }
  for (const button of languageButtons) {
    button.addEventListener('click', () => { if (button.value !== lang()) setLanguage(button.value); });
  }
  renderLanguage();
  onLanguage(() => {
    renderLanguage();
    renderAll();
  });

  // ----- Levels: names, drafts, list ---------------------------------------------------------------------
  const levelNumber = index => levels[index]?.original?.level ?? null;
  const labelOf = index => {
    const level = levels[index];
    const number = levelNumber(index);
    const draft = number !== null ? drafts.get(number) : null;
    const base = level.custom ? (level.original.name ?? `${tx('Màn mới', 'New level')} ${number}`) : number !== null ? `${tx('Màn', 'Level')} ${number}` : level.name;
    const named = !level.custom && level.original?.name ? `${base} · ${level.original.name}` : base;
    return `${named}${draft ? ` · ${draft.status === 'new' ? tx('mới', 'new') : tx('nháp', 'draft')}` : ''}`;
  };
  function renderSelect() {
    const select = $('levels');
    const current = game.index;
    select.replaceChildren(...levels.map((_, index) => new Option(`${index + 1}. ${labelOf(index)}`, index)));
    select.value = String(current);
  }
  $('levels').addEventListener('change', () => game.loadLevel(Number($('levels').value)));

  const filters = { text: '', difficulty: 'all', features: new Set(), edited: false, limit: 60 };
  const chipDefs = [
    ['rotate', 'Bàn xoay', 'Turning'], ['slide', 'Bàn trượt', 'Sliding'], ['lift', 'Nâng hạ', 'Lifting'], ['blocker', 'Blocker', 'Blocker'],
    ['tables', 'Nhiều bàn', 'Several tables'], ['jar', 'Hũ sơn', 'Paint jars'], ['stone', 'Đá', 'Stone'], ['box', 'Thùng', 'Crates'],
    ['log', 'Khúc gỗ', 'Logs'], ['ice', 'Băng', 'Ice'],
  ];
  function levelFacts(index) {
    const level = levels[index];
    if (!level.original) return { objects: level.stages.reduce((s, st) => s + (st.layout.pieces?.length ?? 0), 0), materials: 0, features: 0, difficulty: 0 };
    const number = level.original.level;
    if (level.original.stages) {
      const d = describe(level.original);
      let materials = 0, features = 0;
      for (const stage of level.original.stages) {
        for (const o of stage.objects) materials |= o[0] <= 3 ? 1 : o[0] <= 16 ? 2 : o[0] <= 22 ? 4 : o[0] === 41 ? 8 : o[0] === 42 ? 16 : 32;
        for (const t of stage.tables) features |= (t.rotate !== undefined ? 1 : 0) | (t.moveH ? 2 : 0) | (t.moveV ? 4 : 0);
        features |= (stage.blockers?.length ? 8 : 0) | (stage.tables.length > 1 ? 16 : 0);
      }
      return { objects: d.objects, materials, features, difficulty: level.original.difficulty };
    }
    const info = originalIndexInfo(number);
    return { objects: info?.objects ?? 0, materials: info?.materials ?? 0, features: info?.features ?? 0, difficulty: level.original.difficulty };
  }
  function matches(index) {
    const level = levels[index];
    const facts = levelFacts(index);
    if (filters.difficulty !== 'all' && String(facts.difficulty) !== filters.difficulty) return false;
    if (filters.edited && !drafts.has(levelNumber(index))) return false;
    for (const key of filters.features) {
      const bit = featureBits[key] ?? 0, mat = materialBits[key] ?? 0;
      if (bit && !(facts.features & bit)) return false;
      if (mat && !(facts.materials & mat)) return false;
    }
    if (filters.text) {
      const query = fold(filters.text.trim());
      const number = String(levelNumber(index) ?? '');
      if (!(number === query || fold(labelOf(index)).includes(query) || String(index + 1) === query)) return false;
    }
    return true;
  }
  function renderLevelList() {
    const list = $('level-list');
    const found = levels.map((_, index) => index).filter(matches);
    list.replaceChildren();
    for (const index of found.slice(0, filters.limit)) {
      const item = el('li', '', list);
      const button = el('button', 'level-row', item);
      button.type = 'button';
      button.setAttribute('aria-current', String(index === game.index));
      const facts = levelFacts(index);
      const number = levelNumber(index);
      const draft = number !== null ? drafts.get(number) : null;
      el('span', 'level-title', button, labelOf(index).split(' · ').slice(0, 2).join(' · '));
      const side = el('span', 'level-badges', button);
      if (draft) el('span', 'badge', side, draft.status === 'new' ? tx('mới', 'new') : tx('nháp', 'draft'));
      if (facts.difficulty) el('span', `badge badge-${facts.difficulty === 2 ? 'super' : 'hard'}`, side, facts.difficulty === 2 ? tx('Siêu khó', 'Super Hard') : tx('Khó', 'Hard'));
      const moving = [facts.features & 1 && tx('xoay', 'turns'), facts.features & 2 && tx('trượt', 'slides'), facts.features & 4 && tx('nâng hạ', 'lifts'), facts.features & 8 && 'blocker'].filter(Boolean);
      el('span', 'level-meta', button, [
        tf('{n} vật', '{n} objects', { n: facts.objects }), tf('{n} bóng', '{n} balls', { n: levels[index].shots }), ...moving,
      ].join(' · '));
      button.onclick = () => { game.loadLevel(index); };
      button.ondblclick = () => { game.loadLevel(index); showTab('designer'); };
    }
    $('level-found').textContent = tf('{n} màn khớp bộ lọc', '{n} levels match', { n: found.length });
    $('level-more').hidden = found.length <= filters.limit;
  }
  function renderFilters() {
    const chips = $('level-chips');
    chips.replaceChildren(...chipDefs.map(([key, vi, en]) => {
      const chip = el('button', 'chip', null, tx(vi, en));
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(filters.features.has(key)));
      chip.onclick = () => {
        if (filters.features.has(key)) filters.features.delete(key); else filters.features.add(key);
        filters.limit = 60;
        renderFilters();
        renderLevelList();
      };
      return chip;
    }));
  }
  $('level-search').addEventListener('input', () => { filters.text = $('level-search').value; filters.limit = 60; renderLevelList(); });
  $('level-difficulty').addEventListener('change', () => { filters.difficulty = $('level-difficulty').value; renderLevelList(); });
  $('level-edited').addEventListener('change', () => { filters.edited = $('level-edited').checked; renderLevelList(); });
  $('level-more').addEventListener('click', () => { filters.limit += 60; renderLevelList(); });

  // ----- Drafts -------------------------------------------------------------------------------------------
  const canEdit = () => store?.canWrite !== false && (store?.role !== 'player');
  function indexOfNumber(number) { return levels.findIndex(level => level.original?.level === number); }
  async function currentData() {
    const level = levels[game.index];
    if (!level.original) return null;
    await loadOriginalLevel(level);
    return clone({ ...level.original, stages: level.original.stages });
  }
  function nextCustomNumber() {
    return Math.max(1000, ...levels.filter(level => level.custom).map(level => level.original.level)) + 1;
  }
  function addCustomLevel(data) {
    const entry = makeLevelEntry(data);
    const insertAt = levels.findIndex(level => !level.original);
    levels.splice(insertAt < 0 ? levels.length : insertAt, 0, entry);
    return levels.indexOf(entry);
  }
  function saveDraft(data, status) {
    const record = { data, status, updatedAt: Date.now(), updatedBy: store?.userId ?? 'local' };
    drafts.set(data.level, record);
    store?.save(`levels/${data.level}`, record);
  }
  let previewTimer = 0;
  function onDesignerChange(data) {
    const index = indexOfNumber(data.level);
    if (index < 0) return;
    applyLevelData(levels[index], data);
    const custom = levels[index].custom;
    saveDraft(data, custom ? 'new' : 'draft');
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => game.preview(index, designer.stageIndex), 90);
    renderSelect();
    renderLevelList();
    renderLevelButtons();
  }
  async function openInDesigner() {
    const data = await currentData();
    if (!data) {
      $('designer-empty').hidden = false;
      $('designer-root').hidden = true;
      return;
    }
    $('designer-empty').hidden = true;
    $('designer-root').hidden = false;
    designer.open(data, { canEdit: canEdit(), keepHistory: true });
  }
  async function newLevel() {
    const number = nextCustomNumber();
    const data = blankLevel(number, `${tx('Màn mới', 'New level')} ${number - 1000}`);
    const index = addCustomLevel(data);
    saveDraft(data, 'new');
    await game.loadLevel(index);
    showTab('designer');
    renderAll();
  }
  async function duplicateLevel() {
    const data = await currentData();
    if (!data) return;
    const number = nextCustomNumber();
    const copy = { ...clone(data), level: number, name: tf('Bản sao {name}', 'Copy of {name}', { name: labelOf(game.index).split(' · ')[0] }) };
    const index = addCustomLevel(copy);
    saveDraft(copy, 'new');
    await game.loadLevel(index);
    renderAll();
  }
  let confirmDiscard = 0;
  async function discardLevel() {
    const number = levelNumber(game.index);
    if (number === null || !drafts.has(number)) return;
    if (Date.now() - confirmDiscard > 3000) {
      confirmDiscard = Date.now();
      $('level-discard').textContent = tx('Bấm lần nữa để xác nhận', 'Press again to confirm');
      setTimeout(renderLevelButtons, 3000);
      return;
    }
    confirmDiscard = 0;
    const level = levels[game.index];
    drafts.delete(number);
    store?.discard(`levels/${number}`);
    if (level.custom) {
      levels.splice(game.index, 1);
      await game.loadLevel(Math.max(0, Math.min(game.index, levels.length - 1)));
    } else {
      const pristine = pristineData(level);
      if (pristine) applyLevelData(level, pristine);
      await game.preview(game.index, 0);
      openInDesigner();
    }
    renderAll();
  }
  function renderLevelButtons() {
    const number = levelNumber(game.index);
    const draft = number !== null ? drafts.get(number) : null;
    const level = levels[game.index];
    $('level-discard').hidden = !draft;
    $('level-discard').textContent = level?.custom ? tx('Xoá màn này', 'Delete this level') : tx('Bỏ bản nháp', 'Discard draft');
    for (const id of ['level-new', 'level-duplicate', 'level-discard']) $(id).disabled = !canEdit();
    $('level-duplicate').disabled = !canEdit() || !level?.original;
    $('level-current').textContent = level ? labelOf(game.index) : '';
    const facts = level ? levelFacts(game.index) : null;
    $('level-current-meta').textContent = facts ? [tf('{n} vật', '{n} objects', { n: facts.objects }), tf('{n} bóng', '{n} balls', { n: level.shots }),
      draft ? tf('sửa lúc {time}', 'edited {time}', { time: formatTime(draft.updatedAt) }) : ''].filter(Boolean).join(' · ') : '';
  }
  $('level-new').onclick = newLevel;
  $('level-duplicate').onclick = duplicateLevel;
  $('level-discard').onclick = discardLevel;
  $('level-edit').onclick = () => showTab('designer');
  $('level-export-all').onclick = async () => {
    const bundle = [...drafts.values()].map(entry => entry.data);
    const ok = await saveFile('smashfest-levels.json', JSON.stringify(bundle, null, 1));
    $('level-status').textContent = ok ? tf('Đã lưu {n} màn đã sửa.', 'Saved {n} edited levels.', { n: bundle.length }) : tx('Không lưu được tệp ở đây.', 'Could not save a file here.');
  };

  const designer = createDesigner($('designer-root'), {
    onChange: onDesignerChange,
    runStability: stage => game.settleTest(stage),
    sample: getSample,
    saveFile, copyText,
    createLevel: async made => {
      const number = nextCustomNumber();
      const data = { ...made, level: number, name: made.name || `${tx('Màn mới', 'New level')} ${number - 1000}` };
      const index = addCustomLevel(data);
      saveDraft(data, 'new');
      await game.loadLevel(index);
      renderAll();
    },
  });

  // ----- Tuning -------------------------------------------------------------------------------------------
  let tuningHistory = [], tuningFuture = [], tuningBase = { ...tuning };
  let savedDefaults = { ...tuningDefaults };
  let tuningQuery = '';
  function commitTuning(before) {
    if (JSON.stringify(before) === JSON.stringify(tuning)) return;
    tuningHistory.push(before);
    if (tuningHistory.length > 100) tuningHistory.shift();
    tuningFuture = [];
    store?.save('config/tuning', { values: { ...tuning }, updatedBy: store.userId, updatedAt: Date.now() });
    renderTuningButtons();
  }
  function renderTuning() {
    const host = $('tuning-groups');
    host.replaceChildren();
    const query = fold(tuningQuery);
    let shown = 0;
    const applyNote = { shot: ['từ phát bắn sau', 'from the next shot'], level: ['khi vào lại màn', 'when the level reloads'] };
    const grids = {};
    for (const group of tuningGroups) {
      const defs = tuningDefs.filter(def => def.group === group.id
        && (!query || fold(`${def.vi} ${def.en} ${def.key} ${group.vi} ${group.en} ${def.desc?.join(' ') ?? ''}`).includes(query)));
      if (!defs.length) continue;
      if (!grids[group.section]) {
        const info = tuningSections.find(item => item.id === group.section);
        const block = el('section', 'tuning-section', host);
        el('h2', 'tuning-section-title', block, tx(info.vi, info.en));
        if (info.note) el('p', 'note', block, tx(...info.note));
        grids[group.section] = el('div', 'tuning-grid', block);
      }
      const section = el('section', 'group', grids[group.section]);
      const head = el('div', 'group-head', section);
      el('h3', 'group-title', head, tx(group.vi, group.en));
      if (group.preview) {
        const play = el('button', 'button button-small', head, tx('Xem thử', 'Preview'));
        play.type = 'button';
        play.title = tf('Phát hiệu ứng {name} trên bàn', 'Play {name} on the table', { name: tx(group.vi, group.en) });
        play.onclick = () => game.previewFx?.(group.preview);
      }
      if (group.where) el('p', 'group-where', section, tx(...group.where));
      for (const def of defs) {
        shown++;
        const field = el('div', 'field', section);
        field.dataset.changed = String(tuning[def.key] !== savedDefaults[def.key]);
        const label = el('label', '', field, `${tx(def.vi, def.en)}${def.unit ? ` (${def.unit})` : ''}`);
        label.htmlFor = `tune-${def.key}`;
        if (def.applies && applyNote[def.applies]) el('span', 'tag', label, ` · ${tx(...applyNote[def.applies])}`);
        const side = el('span', 'field-side', field);
        const number = el('input', 'tune-number', side);
        number.type = 'number';
        number.min = def.min; number.max = def.max; number.step = def.step;
        number.value = tuning[def.key];
        number.setAttribute('aria-label', tx(def.vi, def.en));
        const reset = el('button', 'icon-button', side, '↺');
        reset.type = 'button';
        reset.title = tf('Về mặc định ({v})', 'Back to default ({v})', { v: savedDefaults[def.key] });
        reset.setAttribute('aria-label', reset.title);
        reset.hidden = tuning[def.key] === savedDefaults[def.key];
        const range = el('input', '', field);
        range.type = 'range';
        range.id = `tune-${def.key}`;
        range.min = def.min; range.max = def.max; range.step = def.step;
        range.value = tuning[def.key];
        if (def.desc) {
          const desc = el('p', 'field-desc', field, tx(...def.desc));
          desc.id = `tune-${def.key}-desc`;
          range.setAttribute('aria-describedby', desc.id);
        }
        const defaultText = String(savedDefaults[def.key]).replace('.', lang() === 'vi' ? ',' : '.');
        el('p', 'field-orig', field, def.orig
          ? tf('Bản gốc: {o} · mặc định {d}', 'Original: {o} · default {d}', { o: tx(...def.orig), d: defaultText })
          : tf('Mặc định {d}', 'Default {d}', { d: defaultText }));
        let before = null;
        const live = value => {
          before ??= { ...tuning };
          setTuning({ [def.key]: value });
          number.value = value;
          range.value = value;
        };
        const done = () => {
          if (!before) return;
          const previous = before;
          before = null;
          commitTuning(previous);
          field.dataset.changed = String(tuning[def.key] !== savedDefaults[def.key]);
          reset.hidden = tuning[def.key] === savedDefaults[def.key];
        };
        range.addEventListener('input', () => live(Number(range.value)));
        range.addEventListener('change', done);
        number.addEventListener('change', () => {
          const value = Math.min(def.max, Math.max(def.min, Number(number.value)));
          if (!Number.isFinite(value)) { number.value = tuning[def.key]; return; }
          live(value);
          done();
        });
        reset.onclick = () => { live(savedDefaults[def.key]); done(); };
        for (const input of [range, number]) input.disabled = !canEdit();
      }
    }
    $('tuning-empty').hidden = shown > 0;
    renderTuningButtons();
  }
  function renderTuningButtons() {
    $('tuning-undo').disabled = !tuningHistory.length || !canEdit();
    $('tuning-redo').disabled = !tuningFuture.length || !canEdit();
    $('tuning-reset').disabled = !canEdit();
    const changed = tuningDefs.filter(def => tuning[def.key] !== savedDefaults[def.key]);
    $('default-status').textContent = changed.length
      ? tf('{n} thông số khác mặc định.', '{n} values differ from the defaults.', { n: changed.length })
      : tx('Đang dùng đúng mặc định.', 'Using the defaults.');
    $('default-propose').disabled = !changed.length || !(store?.canEdit ?? true);
  }
  function restoreTuning(values) {
    const before = { ...tuning };
    setTuning(values);
    commitTuning(before);
    renderTuning();
  }
  $('tuning-search').addEventListener('input', () => { tuningQuery = $('tuning-search').value; renderTuning(); });
  $('tuning-undo').onclick = () => {
    if (!tuningHistory.length) return;
    tuningFuture.push({ ...tuning });
    setTuning(tuningHistory.pop());
    store?.save('config/tuning', { values: { ...tuning }, updatedBy: store.userId, updatedAt: Date.now() });
    renderTuning();
  };
  $('tuning-redo').onclick = () => {
    if (!tuningFuture.length) return;
    tuningHistory.push({ ...tuning });
    setTuning(tuningFuture.pop());
    store?.save('config/tuning', { values: { ...tuning }, updatedBy: store.userId, updatedAt: Date.now() });
    renderTuning();
  };
  $('tuning-reset').onclick = () => restoreTuning(savedDefaults);
  $('tuning-copy').onclick = async () => {
    const text = JSON.stringify(Object.fromEntries(tuningDefs.map(def => [def.key, tuning[def.key]])), null, 2);
    const done = await copyText(text).then(() => true, () => false);
    $('tuning-copy').textContent = done ? tx('Đã chép', 'Copied') : tx('Không chép được', 'Could not copy');
    setTimeout(() => { $('tuning-copy').textContent = tx('Chép giá trị', 'Copy values'); }, 1600);
  };
  $('default-propose').onclick = () => {
    const list = $('default-changes');
    list.replaceChildren(...tuningDefs.filter(def => tuning[def.key] !== savedDefaults[def.key]).map(def => {
      const item = el('li');
      el('span', '', item, `${tx(def.vi, def.en)}: `);
      el('span', 'was', item, String(savedDefaults[def.key]));
      el('span', '', item, ` → ${tuning[def.key]}`);
      return item;
    }));
    list.hidden = false;
    $('default-confirm').hidden = false;
    $('default-cancel').hidden = false;
    $('default-propose').hidden = true;
  };
  const closeDefault = () => {
    $('default-changes').hidden = true;
    $('default-confirm').hidden = true;
    $('default-cancel').hidden = true;
    $('default-propose').hidden = false;
  };
  $('default-cancel').onclick = closeDefault;
  $('default-confirm').onclick = () => {
    savedDefaults = { ...tuning };
    store?.save('config/defaults', { values: savedDefaults, updatedBy: store.userId, updatedAt: Date.now() }, 0);
    closeDefault();
    renderTuning();
  };

  // ----- Versions -----------------------------------------------------------------------------------------
  let restoreUndo = null;
  $('version-save').onclick = async () => {
    const note = $('version-note').value.trim();
    const levelsSnapshot = [...drafts.values()].map(entry => ({ data: entry.data, status: entry.status }));
    const version = { note, tuning: { ...tuning }, levels: levelsSnapshot, createdAt: Date.now(), createdBy: store?.userId ?? 'local', build: build.version };
    if (JSON.stringify(version).length > 240000) {
      $('versions-note').textContent = tx('Phiên bản quá lớn để lưu (quá nhiều màn đã sửa).', 'This version is too large to save (too many edited levels).');
      return;
    }
    await store?.add('versions', version);
    $('version-note').value = '';
    $('versions-note').textContent = tx('Đã lưu phiên bản.', 'Version saved.');
  };
  function renderVersions() {
    const list = $('versions-list');
    list.replaceChildren();
    const sorted = [...versions].sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
    if (!sorted.length) el('li', 'note', list, tx('Chưa có phiên bản nào. Ghi chú và bấm Lưu phiên bản để chụp lại tinh chỉnh và các màn đã sửa.',
      'No versions yet. Add a note and press Save version to keep the tuning and edited levels.'));
    for (const version of sorted) {
      const item = el('li', 'version', list);
      const head = el('div', 'version-head', item);
      el('span', '', head, formatTime(version.createdAt));
      el('span', '', head, version.createdBy === store?.userId ? tx('bạn', 'you') : tx('thành viên khác', 'another member'));
      const differs = tuningDefs.filter(def => version.tuning?.[def.key] !== undefined && version.tuning[def.key] !== tuning[def.key]).length;
      el('span', '', head, tf('{n} màn · {d} thông số khác hiện tại', '{n} levels · {d} values differ from now', { n: version.levels?.length ?? 0, d: differs }));
      if (!differs && sameLevels(version)) el('span', 'badge', head, tx('đang dùng', 'in use'));
      const note = el('p', 'version-note', item, version.note || tx('(không có ghi chú)', '(no note)'));
      note.dataset.empty = String(!version.note);
      const actions = el('div', 'toolbar', item);
      const use = el('button', 'button', actions, tx('Dùng lại', 'Use this'));
      use.type = 'button';
      use.disabled = !canEdit();
      use.onclick = () => restoreVersion(version);
      const remove = el('button', 'button', actions, tx('Xoá', 'Delete'));
      remove.type = 'button';
      remove.disabled = !canEdit();
      let armed = false;
      remove.onclick = () => {
        if (!armed) { armed = true; remove.textContent = tx('Bấm lần nữa để xoá', 'Press again to delete'); setTimeout(() => { armed = false; remove.textContent = tx('Xoá', 'Delete'); }, 3000); return; }
        store?.remove(`versions/${version.id}`);
      };
    }
  }
  function sameLevels(version) {
    const mine = JSON.stringify([...drafts.values()].map(entry => entry.data).sort((a, b) => a.level - b.level));
    const theirs = JSON.stringify((version.levels ?? []).map(entry => entry.data).sort((a, b) => a.level - b.level));
    return mine === theirs;
  }
  async function restoreVersion(version) {
    restoreUndo = { tuning: { ...tuning }, drafts: [...drafts.values()].map(entry => clone(entry)) };
    await applyDraftSet((version.levels ?? []).map(entry => ({ ...entry, updatedAt: Date.now() })), true);
    restoreTuning(version.tuning ?? tuningDefaults);
    $('version-undo').hidden = false;
    $('versions-note').textContent = tx('Đã dùng lại phiên bản. Bấm Hoàn tác để quay về.', 'Version restored. Undo brings the previous state back.');
  }
  $('version-undo').onclick = async () => {
    if (!restoreUndo) return;
    const saved = restoreUndo;
    restoreUndo = null;
    await applyDraftSet(saved.drafts, true);
    restoreTuning(saved.tuning);
    $('version-undo').hidden = true;
    $('versions-note').textContent = tx('Đã quay về trạng thái trước.', 'Back to the previous state.');
  };
  // Replace every draft with this set (writing them to the store when asked).
  async function applyDraftSet(set, write) {
    const wanted = new Map(set.map(entry => [entry.data.level, entry]));
    for (const [number] of drafts) {
      if (wanted.has(number)) continue;
      const index = indexOfNumber(number);
      if (index >= 0) {
        if (levels[index].custom) levels.splice(index, 1);
        else { const pristine = pristineData(levels[index]); if (pristine) applyLevelData(levels[index], pristine); }
      }
      drafts.delete(number);
      if (write) store?.discard(`levels/${number}`);
    }
    for (const entry of set) await takeDraft(entry, write);
    renderAll();
    if (levels[game.index]) game.preview(game.index, 0);
  }
  async function takeDraft(entry, write) {
    const number = entry.data.level;
    let index = indexOfNumber(number);
    if (index < 0) {
      if (entry.status !== 'new') return;
      index = addCustomLevel(entry.data);
    } else {
      if (!levels[index].custom) await loadOriginalLevel(levels[index]);
      applyLevelData(levels[index], entry.data);
    }
    drafts.set(number, entry);
    if (write) store?.save(`levels/${number}`, { ...entry, updatedBy: store.userId, updatedAt: Date.now() });
  }

  // ----- Play-test ----------------------------------------------------------------------------------------
  game.onAttempt(attempt => {
    const record = { ...attempt, build: build.version, device: innerWidth < 600 ? 'phone' : innerWidth < 1100 ? 'tablet' : 'desktop', viewer: store?.userId ?? 'local', recordedAt: Date.now() };
    sessionLog.unshift(record);
    if (store?.canWrite !== false) store?.add('sessions', record).catch(() => {});
    renderSessionLog();
    if (!$('panel-playtest').hidden) renderPlaytest();
  });
  function renderPlaytest() {
    const scope = $('playtest-scope').value;
    const rows = (sessions ?? []).filter(entry => scope === 'all' || entry.build === build.version);
    const byLevel = new Map();
    for (const entry of rows) {
      const key = entry.level ?? entry.name;
      if (!byLevel.has(key)) byLevel.set(key, []);
      byLevel.get(key).push(entry);
    }
    const body = $('playtest-rows');
    body.replaceChildren();
    const keys = [...byLevel.keys()].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))));
    for (const key of keys) {
      const list = byLevel.get(key);
      const wins = list.filter(entry => entry.won);
      const row = el('tr', '', body);
      el('td', '', row, typeof key === 'number' ? `${tx('Màn', 'Level')} ${key}` : String(key));
      el('td', '', row, String(list.length));
      el('td', '', row, String(new Set(list.map(entry => entry.viewer)).size));
      el('td', '', row, `${Math.round(wins.length / list.length * 100)}%`);
      const used = median(wins.map(entry => entry.used));
      el('td', '', row, used === null ? '–' : `${used}/${list[0].balls}`);
      const seconds = median(wins.map(entry => entry.seconds));
      el('td', '', row, seconds === null ? '–' : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`);
      const fps = median(list.map(entry => entry.fps).filter(Boolean));
      const low = median(list.map(entry => entry.fpsLow).filter(Boolean));
      el('td', '', row, fps ? `${fps}${low ? ` / ${low}` : ''}` : '–');
    }
    $('playtest-table').hidden = !keys.length;
    $('playtest-note').textContent = keys.length
      ? tf('{n} lượt chơi được ghi.', '{n} plays recorded.', { n: rows.length })
      : tx('Chưa có lượt chơi nào. Thắng hoặc hết bóng ở một màn là ghi một lượt; người chơi thử dùng đường dẫn có #play.',
        'No plays yet. Each win or out-of-balls ends one play; play-testers use the link ending in #play.');
  }
  function renderSessionLog() {
    const list = $('session-log');
    list.replaceChildren(...sessionLog.slice(0, 30).map(entry => {
      const item = el('li');
      el('strong', '', item, entry.name);
      el('span', 'level-meta', item, ` ${entry.won ? tx('Thắng', 'Won') : tx('Hết bóng', 'Out of balls')} · ${tf('{u}/{b} bóng · {s} s · {f} khung/s', '{u}/{b} balls · {s} s · {f} fps', { u: entry.used, b: entry.balls, s: entry.seconds, f: entry.fps ?? '–' })}`);
      return item;
    }));
    $('session-empty').hidden = sessionLog.length > 0;
  }
  $('playtest-refresh').onclick = renderPlaytest;
  $('playtest-scope').onchange = renderPlaytest;

  // ----- Checks -------------------------------------------------------------------------------------------
  const checks = {
    webgl: async () => {
      const stats = game.stats();
      return { pass: true, detail: stats.webgl2 ? 'WebGL 2' : 'WebGL 1' };
    },
    audio: async () => {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return { pass: false, detail: tx('Không có Web Audio', 'No Web Audio') };
      const context = new Context();
      await context.resume().catch(() => {});
      const detail = `${context.state} · ${context.sampleRate} Hz`;
      context.close();
      return { pass: true, detail };
    },
    fullscreen: async () => {
      const target = $('stage-panel');
      if (!target.requestFullscreen) return { pass: false, detail: tx('Trình duyệt không hỗ trợ', 'Not supported here') };
      try {
        await target.requestFullscreen();
        await document.exitFullscreen();
        return { pass: true, detail: tx('vào và thoát được', 'entered and left') };
      } catch (error) { return { pass: false, detail: error.message }; }
    },
    database: async () => {
      if (!store || store.kind !== 'shared') return { pass: false, detail: tx('Đang lưu trên máy này (không có db chung)', 'Saving on this device (no shared database)') };
      try {
        const id = await store.add('probes', { check: 'write', at: Date.now() });
        await store.remove(`probes/${id}`);
        return { pass: true, detail: tx('ghi và xoá được', 'wrote and deleted') };
      } catch (error) { return { pass: false, detail: error.code ?? error.message }; }
    },
    performance: async () => {
      const fps = game.stats().fps;
      return { pass: (fps ?? 0) >= 45, detail: tf('{f} khung/giây lúc này', '{f} frames per second now', { f: fps ?? '–' }) };
    },
  };
  for (const [name, run] of Object.entries(checks)) {
    $(`check-${name}`).onclick = async () => {
      const out = $(`result-${name}`);
      out.dataset.state = '';
      out.textContent = tx('đang chạy…', 'running…');
      const result = await run().catch(error => ({ pass: false, detail: error.message }));
      out.dataset.state = result.pass ? 'pass' : 'fail';
      out.textContent = `${result.pass ? tx('đạt', 'pass') : tx('không đạt', 'fail')} · ${result.detail}`;
    };
  }

  // ----- Status -------------------------------------------------------------------------------------------
  function renderStatus() {
    const stats = game.stats();
    $('fact-version').textContent = build.version;
    $('fact-commit').textContent = build.commit;
    $('fact-built').textContent = formatTime(build.time);
    $('fact-connection').textContent = !store ? tx('đang kết nối…', 'connecting…') : store.kind === 'shared' ? tx('db chung của artifact', 'the artifact\'s shared database') : tx('chỉ trên máy này', 'this device only');
    $('fact-role').textContent = { owner: tx('chủ sở hữu', 'owner'), editor: tx('người sửa', 'editor'), contributor: tx('người đóng góp', 'contributor'), player: tx('người chơi', 'player') }[store?.role] ?? '–';
    $('fact-attempts').textContent = String(sessions?.length ?? 0);
    $('fact-fps').textContent = stats.fps ?? '–';
    $('fact-scene').textContent = tf('{b} thân vật lý · {t} vật · {d} lệnh vẽ · {tri} tam giác', '{b} bodies · {t} targets · {d} draw calls · {tri} triangles', {
      b: stats.bodies, t: stats.targets, d: stats.drawCalls, tri: stats.triangles.toLocaleString(),
    });
    const custom = levels.filter(level => level.custom).length;
    const originals = levels.filter(level => level.original && !level.custom).length;
    $('fact-levels').textContent = tf('{o} màn gốc · {c} màn mới · {d} bản nháp · {l} bố cục cũ', '{o} original · {c} new · {d} drafts · {l} older layouts', {
      o: originals, c: custom, d: [...drafts.values()].filter(entry => entry.status === 'draft').length, l: levels.length - originals - custom,
    });
  }
  setInterval(() => { if (!$('panel-status').hidden) renderStatus(); }, 1000);

  // ----- Stage bar and play mode --------------------------------------------------------------------------
  // The level controls sit in the panel while editing and on top of the game in play mode, where the panel
  // is hidden.
  const controls = $('play-controls');
  const controlsHome = controls.previousElementSibling;
  function applyMode() {
    const play = isPlay();
    document.body.classList.toggle('is-play', play);
    if (play) $('stage-panel').prepend(controls);
    else controlsHome.after(controls);
    $('editor-mode').hidden = !play || !(store?.canEdit ?? true);
    if (play) game.workshop(false);
    else if ($('panel-workshop') && !$('panel-workshop').hidden) game.workshop(true);
  }
  addEventListener('hashchange', applyMode);
  $('level-home').onclick = () => game.goHome();

  game.onLevel(() => {
    $('levels').value = String(game.index);
    renderLevelButtons();
    renderLevelList();
    openInDesigner();
  });

  function renderAll() {
    applyStatic();
    renderSelect();
    renderFilters();
    renderLevelList();
    renderLevelButtons();
    renderTuning();
    renderVersions();
    renderPlaytest();
    renderSessionLog();
    if (!$('panel-status').hidden) renderStatus();
    $('build-label').textContent = `build ${build.version}+${build.commit}`;
    if (store) {
      $('store-note').textContent = store.role === 'player'
        ? tx('Bạn đang ở quyền người chơi: xem và chơi được, không sửa được.', 'You are a player here: you can look and play, not edit.')
        : store.kind === 'shared'
          ? tx('Bản nháp, phiên bản và lượt chơi thử được lưu chung cho mọi người có quyền sửa artifact này.', 'Drafts, versions and play-test sessions are shared with everyone who can edit this artifact.')
          : tx('Đang chạy cục bộ: bản nháp và phiên bản chỉ lưu trong trình duyệt này.', 'Running locally: drafts and versions stay in this browser.');
    }
  }

  // ----- Start --------------------------------------------------------------------------------------------
  let startTab = 'levels';
  try { startTab = localStorage.getItem('smashfest.tab') || 'levels'; } catch {}
  showTab(tabs.some(tab => tab.dataset.tab === startTab) ? startTab : 'levels');
  applyMode();
  renderAll();
  onTuning(() => { if (!$('panel-tuning').hidden) renderTuningButtons(); });

  createStore().then(ready => {
    store = ready;
    game.connectReskins(store);
    store.watch('levels', async rows => {
      if (!rows) return;
      const incoming = rows.filter(row => row?.data?.level !== undefined && !store.hasPending(`levels/${row.id}`));
      const known = new Set(incoming.map(row => row.data.level));
      for (const row of incoming) {
        const current = drafts.get(row.data.level);
        if (current && current.updatedAt >= row.updatedAt) continue;
        await takeDraft(row, false);
      }
      for (const [number, entry] of [...drafts]) {
        if (known.has(number) || store.hasPending(`levels/${number}`)) continue;
        if (Date.now() - entry.updatedAt < 4000) continue;
        const index = indexOfNumber(number);
        if (index >= 0) {
          if (levels[index].custom) levels.splice(index, 1);
          else { const pristine = pristineData(levels[index]); if (pristine) applyLevelData(levels[index], pristine); }
        }
        drafts.delete(number);
      }
      renderAll();
    });
    store.watch('config', rows => {
      if (!rows) return;
      const defaults = rows.find(row => row.id === 'defaults');
      if (defaults?.values) savedDefaults = { ...tuningDefaults, ...defaults.values };
      const draft = rows.find(row => row.id === 'tuning');
      if (draft?.values && !store.hasPending('config/tuning')) setTuning({ ...tuningDefaults, ...draft.values });
      else if (!draft) setTuning(savedDefaults);
      tuningBase = { ...tuning };
      renderTuning();
    });
    store.watch('versions', rows => { versions = rows ?? []; renderVersions(); });
    store.watch('sessions', rows => { sessions = rows ?? []; renderPlaytest(); if (!$('panel-status').hidden) renderStatus(); });
    applyMode();
    renderAll();
  });

  return {
    showStage() {},
    record() {},
  };
}
