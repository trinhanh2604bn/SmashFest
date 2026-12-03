// Editor language: Vietnamese (default) or English. Static markup carries its English text in data-en
// (and data-en-placeholder, data-en-aria, data-en-title); code asks tx(vi, en) and re-renders on change.
let language = 'vi';
try { language = localStorage.getItem('smashfest.language') === 'en' ? 'en' : 'vi'; } catch {}
const listeners = new Set();

export const lang = () => language;
export const tx = (vi, en) => (language === 'en' ? en : vi);
// tx with {name} placeholders.
export const tf = (vi, en, values) => tx(vi, en).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');

export function onLanguage(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function applyStatic(root = document) {
  for (const node of root.querySelectorAll('[data-en]')) {
    node.dataset.vi ??= node.textContent;
    node.textContent = language === 'en' ? node.dataset.en : node.dataset.vi;
  }
  for (const [attribute, key] of [['placeholder', 'enPlaceholder'], ['aria-label', 'enAria'], ['title', 'enTitle']]) {
    for (const node of root.querySelectorAll(`[data-${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]`)) {
      const viKey = key.replace('en', 'vi');
      node.dataset[viKey] ??= node.getAttribute(attribute) ?? '';
      node.setAttribute(attribute, language === 'en' ? node.dataset[key] : node.dataset[viKey]);
    }
  }
  document.documentElement.lang = language;
}

export function setLanguage(next) {
  language = next === 'en' ? 'en' : 'vi';
  try { localStorage.setItem('smashfest.language', language); } catch {}
  applyStatic();
  for (const listener of listeners) listener(language);
}

export const formatTime = time => new Date(time).toLocaleString(language === 'en' ? 'en-GB' : 'vi-VN', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});
