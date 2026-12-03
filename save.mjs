const SAVE_TYPES = {
  html: { description: 'HTML', mime: 'text/html', extension: '.html' },
  pdf: { description: 'PDF', mime: 'application/pdf', extension: '.pdf' },
};

export function usesDesktopBackupDialog(window) {
  return typeof window.ea?.saveFileDialog === 'function';
}

export async function saveReportFile(window, { filename, format, getBlob }) {
  const { description, mime, extension } = SAVE_TYPES[format];
  const name = filename + extension;

  // SP's Electron session denies Chromium file-system permissions. Its native
  // backup dialog still works if the user chooses the existing All Files filter.
  if (usesDesktopBackupDialog(window)) {
    const blob = await getBlob();
    const data = format === 'pdf' ? new Uint8Array(await blob.arrayBuffer()) : await blob.text();
    const result = await window.ea.saveFileDialog(name, data);
    return result?.success ? 'finished' : 'cancelled';
  }

  if (typeof window.showSaveFilePicker !== 'function') return 'unsupported';

  let file;
  try {
    file = await window.showSaveFilePicker({
      suggestedName: name,
      excludeAcceptAllOption: true,
      types: [{ description, accept: { [mime]: [extension] } }],
    });
  } catch (error) {
    if (error?.name === 'AbortError') return 'cancelled';
    if (['SecurityError', 'NotAllowedError', 'NotSupportedError'].includes(error?.name)) {
      return 'unsupported';
    }
    throw error;
  }

  const blob = await getBlob();
  const writer = await file.createWritable();
  try {
    await writer.write(blob);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
  return 'finished';
}
