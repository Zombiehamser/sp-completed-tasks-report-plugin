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

async function openTaskProject(projectId) {
  const route = '#/project/' + encodeURIComponent(projectId) + '/tasks';
  if (location.hash.split('?')[0] === route) return;
  if ('openProject' in PluginAPI) {
    await PluginAPI.openProject(projectId);
    return;
  }

  // Older hosts use the same hash route. Wait for the router to commit it
  // before selecting the task, since the router clears selection on navigation.
  location.hash = route;
  const deadline = performance.now() + 5000;
  while (location.hash === route && performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    if (location.hash === route && history.state?.navigationId) return;
  }
  throw new Error('Project navigation did not complete');
}

function installDialog(language) {
  const ui = stringsFor(language);
  const nativeApp = isNativeApp(window);
  const saveFileToDevice = nativeFileSaver(window, PluginAPI);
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
    + '<div class="dialog-scroll"><div class="report-view">'
    + '<form><fieldset><label>' + ui.start + ' <input type="date" name="start" required></label>'
    + '<label>' + ui.end + ' <input type="date" name="end" required></label>'
    + '<button type="submit">' + ui.generate + '</button></fieldset></form>'
    + '<p class="status" role="status"></p>'
    + '<p class="mobile-save-note muted" hidden>' + ui.noNativePicker + '</p>'
    + '<div class="report-actions" hidden>'
    + '<button type="button" data-export="html">' + htmlButton + '</button>'
    + '<button type="button" data-export="pdf">' + ui.pdf + '</button></div>'
    + '<p class="desktop-save-note muted" hidden>' + ui.desktopSaveNote + '</p>'
    + '<div class="preview"></div></div>'
    + '<section class="task-details" aria-labelledby="task-details-title" hidden>'
    + '<button type="button" class="back-to-report">' + ui.backToReport + '</button>'
    + '<p class="task-location muted"></p><h3 id="task-details-title" tabindex="-1"></h3>'
    + '<dl class="task-fields"></dl><section class="task-notes" hidden><h4>' + ui.taskNotes
    + '</h4><p></p></section><section class="task-subtasks" hidden><h4>' + ui.taskSubtasks
    + '</h4><ul></ul></section></section></div></dialog>';
  document.body.append(host);

  dialog = shadow.querySelector('dialog');
  const scroll = shadow.querySelector('.dialog-scroll');
  const reportView = shadow.querySelector('.report-view');
  const taskDetails = shadow.querySelector('.task-details');
  const taskTitle = shadow.querySelector('#task-details-title');
  const taskLocation = shadow.querySelector('.task-location');
  const taskFields = shadow.querySelector('.task-fields');
  const taskNotes = shadow.querySelector('.task-notes');
  const taskSubtasks = shadow.querySelector('.task-subtasks');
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
  let reportTasks = new Map();
  let openedFrom;
  let reportScrollTop = 0;
  let openingTask = false;

  function setStatus(message, failed = false) {
    status.textContent = message;
    status.classList.toggle('error', failed);
  }

  function clearReport() {
    report = null;
    reportTasks.clear();
    preview.replaceChildren();
    actions.hidden = true;
    desktopSaveNote.hidden = true;
    setStatus('');
    end.setCustomValidity('');
  }

  function showTaskDetails(link, { task, isArchived }) {
    openedFrom = link;
    reportScrollTop = scroll.scrollTop;
    taskTitle.textContent = link.textContent;
    taskLocation.textContent = isArchived ? ui.archivedTask : '';
    taskLocation.hidden = !isArchived;
    taskFields.replaceChildren();
    for (const cell of [...link.closest('tr').cells].slice(1)) {
      const label = document.createElement('dt');
      label.textContent = cell.dataset.label;
      const value = document.createElement('dd');
      value.append(cell.firstElementChild.cloneNode(true));
      taskFields.append(label, value);
    }
    taskNotes.querySelector('p').textContent = task.notes || '';
    taskNotes.hidden = !task.notes?.trim();
    const subtasks = (task.subTaskIds ?? []).map((id) => reportTasks.get(id)?.task).filter(Boolean);
    taskSubtasks.querySelector('ul').replaceChildren(...subtasks.map((subtask) => {
      const item = document.createElement('li');
      item.textContent = subtask.title || ui.unnamed;
      return item;
    }));
    taskSubtasks.hidden = !subtasks.length;
    reportView.hidden = true;
    taskDetails.hidden = false;
    scroll.scrollTop = 0;
    taskTitle.focus({ preventScroll: true });
  }

  function backToReport() {
    if (taskDetails.hidden) return;
    taskDetails.hidden = true;
    reportView.hidden = false;
    scroll.scrollTop = reportScrollTop;
    if (dialog.open) openedFrom?.focus({ preventScroll: true });
    openedFrom = undefined;
  }

  shadow.querySelector('.dismiss').addEventListener('click', () => dialog.close());
  shadow.querySelector('.back-to-report').addEventListener('click', backToReport);
  dialog.addEventListener('close', backToReport);
  dialog.addEventListener('cancel', (event) => {
    if (taskDetails.hidden) return;
    event.preventDefault();
    backToReport();
  });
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
        PluginAPI.getTasks(), PluginAPI.getArchivedTasks(),
        PluginAPI.getAppState().then(({ projects }) => Object.values(projects)),
        PluginAPI.getAllTags(),
      ]);
      report = makeReport({ tasks, archived, projects, tags }, period, Date.now(), language);
      reportTasks = new Map([
        ...archived.map((task) => [task.id, { task, isArchived: true }]),
        ...tasks.map((task) => [task.id, { task, isArchived: false }]),
      ]);
      preview.innerHTML = reportMarkup(report, { taskLinks: true });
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

  preview.addEventListener('click', async (event) => {
    const projectLink = event.target.closest('nav a');
    if (projectLink) {
      event.preventDefault();
      shadow.getElementById(projectLink.hash.slice(1))?.scrollIntoView({ block: 'start' });
      return;
    }

    const taskLink = event.target.closest('button[data-task-id]');
    const taskId = taskLink?.dataset.taskId;
    const record = reportTasks.get(taskId);
    if (!record || openingTask) return;
    const reportDialog = dialog;
    if (record.isArchived || !('selectTask' in PluginAPI)) {
      showTaskDetails(taskLink, record);
      return;
    }

    openingTask = true;
    try {
      const { task } = record;
      await openTaskProject(taskProjectId(task, reportTasks.get(task.parentId)?.task));
      if (!reportDialog.open) return;
      const selectedTask = 'getSelectedTask' in PluginAPI ? await PluginAPI.getSelectedTask() : null;
      if (reportDialog.open && selectedTask?.id !== taskId) await PluginAPI.selectTask(taskId);
      if (reportDialog.open) reportDialog.close();
    } catch {
      setStatus(ui.openTaskError, true);
      scroll.scrollTop = 0;
    } finally {
      openingTask = false;
    }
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
        const pdf = format === 'pdf' ? pdfDocument(exported) : null;
        if (pdf && hasUnsupportedPdfText(pdf, unsupportedPdfCharacter)) {
          setStatus(ui.unsupportedPdfText, true);
          return;
        }
        const result = format === 'html'
          ? await saveHtml(window, {
            filename: exported.filename, saveFileToDevice,
            renderHtml: () => htmlDocument(exported, REPORT_CSS),
            downloadFile: (name, data) => PluginAPI.downloadFile(name, data),
          })
          : await savePdf(window, {
            filename: exported.filename, saveFileToDevice,
            renderPdf: () => getPdfMake().createPdf(pdf).getBlob(),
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
