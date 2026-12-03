// Saving a file and copying text, in a claude.ai Artifact (where a page cannot start a download itself
// and saves go through the `downloads` capability) and in a normal browser tab.
export async function saveFile(filename, data, type = 'application/json') {
  const downloads = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
  if (downloads) {
    try { await downloads.save({ filename, data }); return true; } catch { return false; }
  }
  if (window.claude?.use) return false;
  try {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const link = Object.assign(document.createElement('a'), { href: url, download: filename });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch { return false; }
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
