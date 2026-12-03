import { copyText, saveFile } from './files.js';
import { onLanguage, tx } from './i18n.js';

const fullFrame = { x: 0, y: 0, w: 1, h: 1 };
const maxFrames = 6;
const states = {
  intact: ['Nguyên vẹn', 'Intact'],
  hit: ['Sau va chạm', 'After impact'],
  pieces: ['Mảnh vỡ', 'Fragments'],
};
const timeLabel = seconds => {
  if (!Number.isFinite(seconds)) return '–';
  const ticks = Math.round(seconds * 100);
  return Math.floor(ticks / 6000) + ':' + (ticks % 6000 / 100).toFixed(2).padStart(5, '0');
};
const png = canvas => new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

export function createVideoReference() {
  const get = id => document.getElementById('asset-video-' + id);
  const video = get('player'), stage = get('stage'), timeline = get('time'), play = get('play');
  const cropBox = get('crop'), capture = get('capture'), list = get('frames'), status = get('status');
  let source = null, crop = fullFrame, drag = null, frames = [], captureJob = null;
  let message = ['', ''];
  const note = (vi, en) => {
    message = [vi, en];
    status.textContent = tx(...message);
  };

  function renderPlayer() {
    const length = Number.isFinite(video.duration) ? video.duration : 0;
    timeline.max = length;
    timeline.value = video.currentTime;
    timeline.disabled = !length;
    play.textContent = video.paused ? tx('Phát', 'Play') : tx('Dừng hình', 'Pause');
    get('clock').value = timeLabel(video.currentTime) + ' / ' + timeLabel(video.duration);
    capture.disabled = video.readyState < 2 || video.seeking || !!captureJob || frames.length >= maxFrames;
  }
  function drawCrop(rect) {
    cropBox.hidden = rect === fullFrame;
    cropBox.style.left = 100 * rect.x + '%';
    cropBox.style.top = 100 * rect.y + '%';
    cropBox.style.width = 100 * rect.w + '%';
    cropBox.style.height = 100 * rect.h + '%';
  }
  function clearFrames() {
    for (const frame of frames) URL.revokeObjectURL(frame.url);
    frames = [];
    renderFrames();
  }
  function renderFrames() {
    list.replaceChildren();
    for (const frame of frames) {
      const item = document.createElement('li');
      const image = new Image();
      const label = document.createElement('span');
      const remove = document.createElement('button');
      label.textContent = timeLabel(frame.time) + ' · ' + tx(...states[frame.state]);
      image.src = frame.url;
      image.alt = label.textContent;
      remove.className = 'button';
      remove.type = 'button';
      remove.textContent = tx('Xóa', 'Remove');
      remove.setAttribute('aria-label', tx('Xóa ảnh ', 'Remove frame ') + timeLabel(frame.time));
      remove.onclick = () => {
        URL.revokeObjectURL(frame.url);
        frames = frames.filter(candidate => candidate !== frame);
        renderFrames();
        note('', '');
      };
      item.append(image, label, remove);
      list.append(item);
    }
    get('references').hidden = !frames.length;
    renderPlayer();
  }

  get('open').onclick = () => get('file').click();
  get('file').onchange = ({ target }) => {
    const file = target.files[0];
    target.value = '';
    if (!file) return;
    video.pause();
    get('controls').hidden = true;
    if (source) URL.revokeObjectURL(source);
    clearFrames();
    captureJob = drag = null;
    crop = fullFrame;
    drawCrop(crop);
    source = URL.createObjectURL(file);
    video.src = source;
    note('Đang đọc video…', 'Reading video…');
  };
  video.onloadedmetadata = () => {
    if (!video.videoWidth || !video.videoHeight) return;
    stage.style.aspectRatio = video.videoWidth + ' / ' + video.videoHeight;
    stage.style.setProperty('--video-fit', Math.round(340 * video.videoWidth / video.videoHeight) + 'px');
    get('controls').hidden = false;
    note('', '');
    renderPlayer();
  };
  video.onerror = () => {
    get('controls').hidden = true;
    note('Trình duyệt chưa đọc được video này. Hãy thử MP4 hoặc WebM.',
      'The browser could not read this video. Try MP4 or WebM.');
  };
  play.onclick = () => {
    if (!video.paused) video.pause();
    else video.play().catch(() => note('Không phát được video.', 'Could not play video.'));
  };
  timeline.oninput = () => { video.pause(); video.currentTime = timeline.valueAsNumber; };
  for (const event of ['timeupdate', 'loadeddata', 'seeking', 'seeked', 'play', 'pause']) {
    video.addEventListener(event, renderPlayer);
  }

  function position(event) {
    const rect = stage.getBoundingClientRect();
    const clamp = n => Math.max(0, Math.min(1, n));
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }
  function region(end) {
    return { x: Math.min(drag.start.x, end.x), y: Math.min(drag.start.y, end.y),
      w: Math.abs(drag.start.x - end.x), h: Math.abs(drag.start.y - end.y) };
  }
  stage.onpointerdown = event => {
    if (drag || event.button !== 0) return;
    video.pause();
    drag = { id: event.pointerId, start: position(event) };
    stage.setPointerCapture(event.pointerId);
  };
  stage.onpointermove = event => {
    if (drag?.id === event.pointerId) drawCrop(region(position(event)));
  };
  stage.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const selection = region(position(event));
    if (selection.w >= .025 && selection.h >= .025) crop = selection;
    drag = null;
    drawCrop(crop);
  };
  stage.onlostpointercapture = () => { drag = null; drawCrop(crop); };
  get('full').onclick = () => { crop = fullFrame; drawCrop(crop); };

  capture.onclick = async () => {
    if (capture.disabled) return;
    video.pause();
    const token = captureJob = {};
    const time = video.currentTime, state = get('state').value;
    const width = Math.max(1, Math.floor(crop.w * video.videoWidth));
    const height = Math.max(1, Math.floor(crop.h * video.videoHeight));
    const scale = Math.min(1, 2048 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    renderPlayer();
    try {
      canvas.getContext('2d').drawImage(video, Math.floor(crop.x * video.videoWidth),
        Math.floor(crop.y * video.videoHeight), width, height, 0, 0, canvas.width, canvas.height);
      const blob = await png(canvas);
      if (captureJob !== token) return;
      if (!blob) throw new Error('Could not encode image');
      frames.push({ url: URL.createObjectURL(blob), time, state });
      renderFrames();
      note(`Đã lưu ${frames.length}/${maxFrames} ảnh tham chiếu.`, `Captured ${frames.length}/${maxFrames} reference images.`);
    } catch {
      if (captureJob === token) note('Chưa chụp được ảnh từ video.', 'Could not capture the video frame.');
    } finally {
      if (captureJob === token) captureJob = null;
      renderPlayer();
    }
  };
  get('sheet').onclick = async () => {
    const selected = [...frames];
    if (!selected.length) return;
    const columns = Math.min(selected.length, 2), tileWidth = 640, tileHeight = 540;
    const canvas = document.createElement('canvas');
    canvas.width = columns * tileWidth;
    canvas.height = Math.ceil(selected.length / columns) * tileHeight;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f2f5f7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '20px sans-serif';
    try {
      const images = await Promise.all(selected.map(async frame => {
        const image = new Image();
        image.src = frame.url;
        await image.decode();
        return image;
      }));
      images.forEach((image, index) => {
        const ratio = Math.min((tileWidth - 32) / image.width, (tileHeight - 56) / image.height);
        const w = image.width * ratio, h = image.height * ratio;
        const x = (index % columns) * tileWidth, y = Math.floor(index / columns) * tileHeight;
        ctx.drawImage(image, x + (tileWidth - w) * .5, y + (tileHeight - 36 - h) * .5, w, h);
        ctx.fillStyle = '#172334';
        ctx.fillText(`#${index + 1} · ${timeLabel(selected[index].time)} · ${states[selected[index].state][1]}`, x + 16, y + tileHeight - 16);
      });
      const blob = await png(canvas);
      if (!blob || !await saveFile('smashfest-video-references.png', blob, 'image/png')) throw new Error('Could not save sheet');
      note('Đã tải bảng ảnh. Đính kèm ảnh này vào ChatGPT.', 'Reference sheet downloaded. Attach it in ChatGPT.');
    } catch {
      note('Không lưu được bảng ảnh.', 'Could not save the reference sheet.');
    }
  };
  get('copy').onclick = async () => {
    const name = get('name').value.trim() || tx('Asset từ video', 'Video asset');
    const selectedState = get('state').value;
    if (!frames.some(frame => frame.state === selectedState)) {
      note('Chọn trạng thái đã có ảnh tham chiếu.', 'Choose a state with reference images.');
      return;
    }
    const state = states[selectedState][1];
    const prompt = [
      `Dựng asset 3D "${name}" cho SmashFest từ bảng ảnh mình đính kèm. Trạng thái cần dựng: ${state}.`,
      'Quan sát các ảnh cùng trạng thái, đường viền, tỷ lệ các bộ phận và vật liệu của vật thể đã được cắt. Hỏi lại nếu chưa biết cần dựng vật nào.',
      'Dùng plugin SmashFest Assets Video để gọi build_video_asset và tạo tệp GLB. Dựng mô hình 3D nhiều phần nếu cần, ưu tiên lathe cho hình tròn xoay và extrusion cho đường viền phẳng.',
      'Mẫu dùng trục Y hướng lên, đáy gần Y=0. Ước lượng màu, độ nhám và độ kim loại. Ghi rõ các phần suy dựng vì bị khuất.',
      'Gửi lại link GLB do công cụ trả về để mình tải và mở trong Xưởng 3D.',
    ].join('\n');
    if (await copyText(prompt)) note('Đã chép prompt dựng GLB.', 'GLB build prompt copied.');
    else if (await saveFile('smashfest-video-prompt.txt', prompt, 'text/plain')) {
      note('Đã tải prompt dựng GLB.', 'GLB build prompt downloaded.');
    } else note('Chưa chép được prompt.', 'Could not copy the prompt.');
  };
  get('import').onclick = () => document.getElementById('asset-import').click();
  onLanguage(() => { renderFrames(); status.textContent = tx(...message); });
  return { pause: () => video.pause() };
}
