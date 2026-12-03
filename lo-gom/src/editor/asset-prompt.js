import { assetPrompt, suggestAssetEdit, validateAssetEdit } from './asset-edit.js';
import { copyText, saveFile } from './files.js';
import { onLanguage, tx } from './i18n.js';

export function createAssetPrompt(getContext, applyEdit) {
  const get = id => document.getElementById('asset-prompt-' + id);
  const request = document.getElementById('asset-prompt');
  const json = get('json'), status = get('status'), claude = get('ai');
  const stop = get('stop'), suggest = get('suggest'), apply = get('apply');
  let message = ['', ''];
  let model = null, generation = null, samplePromise;
  const redraw = () => { status.textContent = tx(...message); };
  function note(vi, en) {
    message = [vi, en];
    redraw();
  }
  function withRequest() {
    const context = getContext();
    if (!context) {
      note('Chọn một model trước.', 'Choose a model first.');
      return null;
    }
    if (!request.value.trim()) {
      note('Nhập mô tả chỉnh sửa trước.', 'Enter an edit description first.');
      request.focus();
      return null;
    }
    return context;
  }
  const show = edit => { json.value = JSON.stringify(edit, null, 2); };
  suggest.onclick = () => {
    const context = withRequest();
    if (!context) return;
    try {
      show(suggestAssetEdit(request.value, !!context.skin));
      note('Đã tạo gợi ý từ mẫu có sẵn. Bấm Xem thử để so sánh.', 'Preset suggested. Choose Preview edits to compare.');
    } catch {
      note('Chưa tìm được mẫu phù hợp. Hãy thử màu, vật liệu, ánh sáng hoặc chép prompt cho ChatGPT.',
        'No matching preset. Try a color, material, lighting, or copy the prompt for ChatGPT.');
    }
  };
  get('copy').onclick = async () => {
    const context = withRequest();
    if (!context) return;
    const prompt = assetPrompt(request.value, context,
      'If the SmashFest Assets plugin is available, validate your edit with prepare_asset_edit and return the resulting JSON.');
    if (await copyText(prompt)) note('Đã chép prompt. Dán vào ChatGPT, chọn SmashFest Assets nếu đã kết nối, rồi đưa JSON về đây.',
      'Prompt copied. Paste it in ChatGPT, select SmashFest Assets if connected, then bring the JSON back here.');
    else if (await saveFile('smashfest-asset-prompt.txt', prompt, 'text/plain'))
      note('Đã tải prompt. Mở tệp để chép vào ChatGPT.', 'Prompt downloaded. Open the file to copy it into ChatGPT.');
    else note('Không chép được prompt.', 'Could not copy the prompt.');
  };
  claude.hidden = !window.claude?.use;
  function updateBusy() {
    const busy = !!generation;
    claude.disabled = suggest.disabled = apply.disabled = busy;
    stop.hidden = !busy;
  }
  function cancel() {
    generation?.abort();
    generation = null;
    updateBusy();
  }
  stop.onclick = () => {
    cancel();
    note('Đã dừng.', 'Stopped.');
  };
  claude.onclick = async () => {
    const context = withRequest();
    if (!context || generation) return;
    const controller = new AbortController();
    generation = controller;
    updateBusy();
    note('Claude đang tạo đề xuất…', 'Claude is preparing edits…');
    try {
      const prompt = assetPrompt(request.value.trim(), context);
      samplePromise ??= window.claude.use('sample').catch(() => null);
      const sample = await samplePromise;
      controller.signal.throwIfAborted();
      if (!sample) throw new Error('Claude unavailable');
      const edit = await sample.json(prompt, { cache: false, signal: controller.signal });
      if (generation !== controller) return;
      show(validateAssetEdit(edit));
      note('Đề xuất của Claude đã sẵn sàng. Bấm Xem thử để so sánh.',
        'Claude’s proposal is ready. Choose Preview edits to compare.');
    } catch {
      if (generation === controller) note('Claude chưa trả được đề xuất. Bạn có thể dùng Gợi ý mẫu hoặc ChatGPT.',
        'Claude could not return a proposal. Try Suggest preset or ChatGPT.');
    } finally {
      if (generation === controller) {
        generation = null;
        updateBusy();
      }
    }
  };
  apply.onclick = () => {
    const context = getContext();
    if (!context) {
      note('Chọn một model trước.', 'Choose a model first.');
      return;
    }
    try {
      // Chat clients often wrap their JSON response in a Markdown code block.
      const content = json.value.trim().replace(/^```(?:json)?\s*(.*?)\s*```$/is, '$1');
      const edit = validateAssetEdit(JSON.parse(content));
      if (edit.skin && !context.skin) {
        note('Model này hỗ trợ chỉnh studio và camera bằng prompt.', 'This model supports studio and camera edits by prompt.');
        return;
      }
      applyEdit(edit);
      note(edit.skin ? 'Đã xem thử. Dùng Lưu reskin để giữ phần vật liệu.'
        : 'Đã xem thử thiết lập studio và camera.',
      edit.skin ? 'Previewed. Use Save reskin to keep the material edits.' : 'Studio and camera settings previewed.');
    } catch (error) {
      const detail = error instanceof SyntaxError ? '' : ' · ' + error.message;
      note('JSON chỉnh sửa không hợp lệ' + detail, 'Invalid edit JSON' + detail);
    }
  };
  onLanguage(redraw);
  return {
    select(next) {
      if (model === next) return;
      model = next;
      cancel();
      json.value = '';
      note('', '');
    },
  };
}
