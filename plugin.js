let dialog;
let host;

let currentLanguage;
let unloaded = false;

async function showReport() {
  if (dialog?.open) return;
  const config = await PluginAPI.getConfig();
  if (unloaded || dialog?.open) return;
  const language = reportLanguage(config?.language);
  if (!dialog || currentLanguage !== language) {
    host?.remove();
    installDialog(language);
    currentLanguage = language;
  }
  dialog.showModal();
}

function installDialog(language) {
  const ui = stringsFor(language);
  const nativeApp = isNativeApp(window);
  const saveFileToDevice = nativeApp && 'saveFileToDevice' in PluginAPI
    ? (name, file) => PluginAPI.saveFileToDevice(name, file) : undefined;
  const systemPicker = usesSystemFilePicker(window);
  let mobileSaveUnavailable = nativeApp && !saveFileToDevice && !systemPicker;
  const htmlButton = nativeApp || systemPicker ? ui.html : ui.downloadHtml;
  host = document.createElement('div');
  host.id = 'sp-completed-task-report';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<style>' + REPORT_CSS + '</style>'
    + '<dialog lang="' + language + '" aria-labelledby="dialog-title">'
    + '<header class="dialog-heading"><h2 id="dialog-title">' + ui.name + '</h2>'
    + '<button type="button" class="dismiss">' + ui.close + '</button></header>'
    + '<form><fieldset><label>' + ui.start + ' <input type="date" name="start" required></label>'
    + '<label>' + ui.end + ' <input type="date" name="end" required></label>'
    + '<button type="submit">' + ui.generate + '</button></fieldset></form>'
    + '<p class="status" role="status"></p>'
    + '<p class="mobile-save-note muted" hidden>' + ui.noNativePicker + '</p>'
    + '<div class="report-actions" hidden>'
    + '<button type="button" data-export="html">' + htmlButton + '</button>'
    + '<button type="button" data-export="pdf">' + ui.pdf + '</button></div>'
    + '<p class="desktop-save-note muted" hidden>' + ui.desktopSaveNote + '</p>'
    + '<div class="preview"></div></dialog>';
  document.body.append(host);

  dialog = shadow.querySelector('dialog');
  const form = shadow.querySelector('form');
  const fieldset = form.querySelector('fieldset');
  const start = form.elements.namedItem('start');
  const end = form.elements.namedItem('end');
  const initial = previousMonth();
  start.value = initial.start;
  end.value = initial.end;
  const preview = shadow.querySelector('.preview');
  const status = shadow.querySelector('.status');
  const actions = shadow.querySelector('.report-actions');
  const mobileSaveNote = shadow.querySelector('.mobile-save-note');
  mobileSaveNote.hidden = !mobileSaveUnavailable;
  const desktopSaveNote = shadow.querySelector('.desktop-save-note');
  const exportButtons = [...actions.querySelectorAll('button')];
  let report;

  function setStatus(message, failed = false) {
    status.textContent = message;
    status.classList.toggle('error', failed);
  }

  function clearReport() {
    report = null;
    preview.replaceChildren();
    actions.hidden = true;
    desktopSaveNote.hidden = true;
    setStatus('');
    end.setCustomValidity('');
  }

  shadow.querySelector('.dismiss').addEventListener('click', () => dialog.close());
  form.addEventListener('input', clearReport);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (fieldset.disabled) return;
    if (start.value > end.value) {
      end.setCustomValidity(ui.invalidPeriod);
      end.reportValidity();
      return;
    }
    const period = { start: start.value, end: end.value };
    clearReport();
    fieldset.disabled = true;
    setStatus(ui.loading);
    try {
      const [tasks, archived, projects, tags] = await Promise.all([
        PluginAPI.getTasks(), PluginAPI.getArchivedTasks(), PluginAPI.getAllProjects(), PluginAPI.getAllTags(),
      ]);
      report = makeReport({ tasks, archived, projects, tags }, period, Date.now(), language);
      preview.innerHTML = reportMarkup(report);
      setDayControls(preview);
      actions.hidden = mobileSaveUnavailable;
      desktopSaveNote.hidden = !usesDesktopPdfDialog(window);
      setStatus('');
    } catch {
      setStatus(ui.reportError, true);
    } finally {
      fieldset.disabled = false;
    }
  });

  preview.addEventListener('click', (event) => {
    const link = event.target.closest('nav a');
    if (!link) return;
    event.preventDefault();
    shadow.getElementById(link.hash.slice(1))?.scrollIntoView({ block: 'start' });
  });

  for (const button of exportButtons) {
    button.addEventListener('click', async () => {
      if (!report || button.disabled) return;
      const exported = report;
      const format = button.dataset.export;

      for (const control of exportButtons) control.disabled = true;
      fieldset.disabled = true;
      setStatus(ui.saving);
      try {
        const result = format === 'html'
          ? await saveHtml(window, {
            filename: exported.filename, saveFileToDevice,
            renderHtml: () => htmlDocument(exported, REPORT_CSS),
            downloadFile: (name, data) => PluginAPI.downloadFile(name, data),
          })
          : await savePdf(window, {
            filename: exported.filename, saveFileToDevice,
            renderPdf: () => getPdfMake().createPdf(pdfDocument(exported)).getBlob(),
          });
        if (result === 'unsupported') {
          if (nativeApp) {
            mobileSaveUnavailable = true;
            actions.hidden = true;
            mobileSaveNote.hidden = false;
            setStatus('');
          } else {
            setStatus(ui.noPicker, true);
          }
        } else {
          setStatus(result === 'saved' ? ui.saved : result === 'cancelled' ? ui.saveCancelled : '');
        }
      } catch {
        setStatus(ui.saveError, true);
      } finally {
        for (const control of exportButtons) control.disabled = false;
        fieldset.disabled = false;
      }
    });
  }
}

const entry = { label: stringsFor('en').name, icon: 'fact_check', onClick: showReport };
PluginAPI.registerHeaderButton(entry);
PluginAPI.registerMenuEntry(entry);
PluginAPI.onUnload?.(() => {
  unloaded = true;
  dialog?.close();
  host?.remove();
  dialog = undefined;
  host = undefined;
});
