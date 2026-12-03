import { getModelEdits, getReskin, lightingPatch, normalizeModelEdits, normalizeSkin, skinDefaults } from '../reskins.js';
import { onLanguage, tx } from './i18n.js';

const storageKey = 'smashfest.modelDrafts.v1';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const get = id => document.getElementById(id);

export function createModelActions(readModel, exportModel, isKnownAsset) {
  const saved = new Map();
  try {
    const legacy = JSON.parse(localStorage.getItem('smashfest.reskinDrafts.v1')) ?? {};
    const drafts = JSON.parse(localStorage.getItem(storageKey)) ?? {};
    for (const [key, skin] of Object.entries(legacy)) {
      if (isKnownAsset(key)) saved.set(key, { skin: normalizeSkin(skin), model: normalizeModelEdits() });
    }
    for (const [key, value] of Object.entries(drafts)) {
      if (isKnownAsset(key)) saved.set(key, { skin: normalizeSkin(value?.skin), model: normalizeModelEdits(value?.model) });
    }
  } catch {}
  const save = get('asset-save-model');
  const load = get('asset-apply-model');
  const applyAll = get('asset-apply-all');
  const undo = get('asset-undo-lighting');
  const restore = get('reskin-revert');
  const status = get('asset-action-status');
  let store;
  let busy = false;
  let subject;
  let fileSaved;
  let message = null;

  function current() {
    const entry = readModel();
    if (!entry) return null;
    return { ...entry, look: { skin: normalizeSkin(entry.skin), model: normalizeModelEdits(entry.model) },
      game: { skin: getReskin(entry.key) ?? skinDefaults, model: getModelEdits(entry.key) } };
  }

  function changesForAll(entry) {
    if (!entry?.skin) return {};
    const global = normalizeSkin(store?.lighting);
    return lightingPatch(Object.fromEntries(Object.entries(entry?.look.skin ?? {}).filter(([name, value]) => value !== global[name])));
  }

  function sync() {
    const entry = current();
    if (subject !== entry?.subject) {
      subject = entry?.subject;
      fileSaved = message = null;
    }
    const writable = store?.writable && store.ready;
    const savedLook = entry?.key ? saved.get(entry.key) ?? entry.game : fileSaved;
    const dirty = entry && !same(entry.look, savedLook ?? entry.original);
    save.disabled = busy || !dirty;
    load.disabled = busy || !writable || !entry?.key || same(entry.look, entry.game);
    applyAll.disabled = busy || !writable || !entry
      || (!Object.keys(changesForAll(entry)).length && (!entry.key || same(entry.look, entry.game)));
    undo.hidden = !store?.canUndo;
    undo.disabled = busy || !writable;
    restore.disabled = busy || !writable || !entry?.key || !store.hasModel(entry.key);
    const hint = !entry ? null : !entry.key
      ? ['Model riêng có thể lưu thành tệp GLB.', 'Save this standalone model as a GLB file.']
      : dirty ? ['Có chỉnh sửa chưa lưu.', 'You have unsaved changes.']
      : !same(entry.look, entry.game) ? ['Bản đã lưu có thể nhập vào game.', 'Your saved model is ready to import.']
      : ['Model đang khớp với bản trong game.', 'This model matches the game version.'];
    status.textContent = tx(...(message ?? hint ?? ['', '']));
  }

  function keep(key, look) {
    localStorage.setItem(storageKey, JSON.stringify({ ...Object.fromEntries(saved), [key]: look }));
    saved.set(key, look);
  }

  async function perform(action, completed) {
    busy = true;
    message = ['Đang cập nhật…', 'Updating…'];
    sync();
    try {
      await action();
      message = completed;
    } catch {
      message = ['Không hoàn tất được thao tác. Hãy thử lại.', 'Could not complete the action. Try again.'];
    } finally {
      busy = false;
      sync();
    }
  }

  save.onclick = () => {
    const entry = current();
    if (save.disabled || !entry) return;
    return perform(async () => {
      if (entry.key) keep(entry.key, entry.look);
      else {
        if (!await exportModel()) throw new Error('GLB save failed');
        if (subject === entry.subject) fileSaved = entry.look;
      }
    }, entry.key ? ['Đã lưu model trên trình duyệt này.', 'Model saved in this browser.'] : ['Đã tải model GLB.', 'GLB model downloaded.']);
  };
  load.onclick = () => {
    const entry = current();
    if (load.disabled) return;
    return perform(async () => {
      keep(entry.key, entry.look);
      await store.change(entry.key, entry.look);
    }, store.hasActiveModel(entry.key)
      ? ['Đã nhập model vào game.', 'Model imported into the game.']
      : ['Đã nhập. Thay đổi sẽ hiện ở màn có model này.', 'Imported. The change appears in levels that use this model.']);
  };
  applyAll.onclick = () => {
    if (applyAll.disabled) return;
    const entry = current();
    const changes = changesForAll(entry);
    return perform(async () => {
      // The look goes to every 3D asset; this model also keeps its own scale, position, rotation and material edits.
      if (Object.keys(changes).length) await store.applyLighting(changes);
      if (entry.key) {
        keep(entry.key, entry.look);
        await store.change(entry.key, entry.look);
      }
    }, ['Đã nhập vào game cho tất cả model 3D.', 'Imported into the game for all 3D models.']);
  };
  undo.onclick = () => {
    if (undo.disabled) return;
    return perform(() => store.undoLighting(), ['Đã hoàn tác lần áp dụng cho tất cả model.', 'Apply-to-all undone.']);
  };
  restore.onclick = () => {
    if (restore.disabled) return;
    const { key } = current();
    return perform(() => store.change(key, null), ['Đã khôi phục model gốc trong game.', 'Original game model restored.']);
  };

  onLanguage(sync);
  return {
    getSaved: key => saved.get(key),
    setStore(value) { store = value; sync(); },
    report(vi, en) { message = [vi, en]; sync(); },
    sync,
    edited() { if (!busy) message = null; sync(); },
  };
}
