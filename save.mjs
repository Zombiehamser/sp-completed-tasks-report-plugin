const HTML = { description: 'HTML', mime: 'text/html', extension: '.html' };
const PDF = { description: 'PDF', mime: 'application/pdf', extension: '.pdf' };

export function isNativeApp(window) {
  return Boolean(window.SUPAndroid || window.Capacitor?.isNativePlatform?.());
}

export function usesSystemFilePicker(window) {
  // The desktop app disallows Chromium file-system permissions.
  return !window.ea && typeof window.showSaveFilePicker === 'function';
}

export function usesDesktopPdfDialog(window) {
  return typeof window.ea?.saveFileDialog === 'function';
}

async function saveWithPicker(window, name, { description, mime, extension }, getBlob) {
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

export async function saveHtml(window, { filename, renderHtml, downloadFile, saveFileToDevice }) {
  const name = filename + HTML.extension;
  const makeHtmlBlob = () => new Blob([renderHtml()], { type: HTML.mime });
  if (isNativeApp(window) && saveFileToDevice) {
    return saveFileToDevice(name, makeHtmlBlob());
  }
  if (usesSystemFilePicker(window)) {
    return saveWithPicker(window, name, HTML, makeHtmlBlob);
  }
  // Older native clients may download to app storage without ever showing a dialog.
  if (isNativeApp(window)) return 'unsupported';

  await downloadFile(name, renderHtml());
  return 'finished';
}

export async function savePdf(window, { filename, renderPdf, saveFileToDevice }) {
  const name = filename + PDF.extension;
  if (isNativeApp(window) && saveFileToDevice) {
    return saveFileToDevice(name, await renderPdf());
  }
  if (usesSystemFilePicker(window)) {
    return saveWithPicker(window, name, PDF, renderPdf);
  }

  if (!usesDesktopPdfDialog(window)) return 'unsupported';
  const blob = await renderPdf();
  const result = await window.ea.saveFileDialog(name, new Uint8Array(await blob.arrayBuffer()));
  return result?.success ? 'finished' : 'cancelled';
}
