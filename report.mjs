import { reportLanguage, stringsFor } from './strings.mjs';

const LONG_DAY_OPTIONS = { day: '2-digit', month: 'long', year: 'numeric' };
const CLOCK_OPTIONS = { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };

const shortDay = (day) => day.split('-').reverse().join('.');
const isTimestamp = (value) => Number.isFinite(value) && value > 0;
const asText = (segments) => segments.map(({ text }) => text).join('\n');

function dayOf(value) {
  const local = new Date(value);
  const year = String(local.getFullYear()).padStart(4, '0');
  const month = String(local.getMonth() + 1).padStart(2, '0');
  const day = String(local.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

export function previousMonth(now = Date.now()) {
  const local = new Date(now);
  // Determine the month locally and use calendar arithmetic for its end date.
  const end = new Date(Date.UTC(local.getFullYear(), local.getMonth(), 0)).toISOString().slice(0, 10);
  return { start: end.slice(0, 8) + '01', end };
}

function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(day);
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === day;
}

function schedule(day, time, closed, textFor, clock) {
  const timed = isTimestamp(time);
  if (!timed && !validDay(day)) return [{ text: '—', tone: 'muted' }];

  const text = timed ? shortDay(dayOf(time)) + ' ' + clock.format(time) : shortDay(day);
  const segments = [{ text }];
  if (closed) {
    const late = timed ? closed > time : dayOf(closed) > day;
    segments.push({ text: late ? textFor.late : textFor.ontime, tone: late ? 'late' : 'ontime' });
  }
  return segments;
}

function completion(task, context, textFor, clock) {
  if (!task) return [{ text: textFor.unknown, tone: 'neutral' }];
  if (task.wontDoOn) return [{ text: textFor.cancelled, tone: 'neutral' }];
  if (!task.isDone) return [{ text: textFor.open, tone: 'open' }];
  const time = task.doneOn;
  const text = !isTimestamp(time) ? textFor.unknownDate
    : context ? shortDay(dayOf(time)) : clock.format(time);
  return [{ text: textFor.done, tone: 'ontime' }, { text }];
}

function taskRow(task, parent, tags, textFor, clock, context = false) {
  const child = !context && Boolean(task?.parentId);
  const relation = context ? textFor.context : child ? textFor.child
    : task?.subTaskIds?.length ? textFor.parent : '';
  const ownTags = new Set((task?.tagIds ?? []).filter((id) => id !== 'TODAY'));
  const inherited = (parent?.tagIds ?? []).filter((id) => id !== 'TODAY' && !ownTags.has(id));
  const names = (ids) => [...new Set(ids)].map((id) => tags.get(id) || textFor.unknownTag);
  const tagLines = [];
  if (ownTags.size) tagLines.push({ text: names(ownTags).join(', ') });
  if (inherited.length) tagLines.push({ text: textFor.inherited + names(inherited).join(', ') });
  const title = task ? task.title || textFor.unnamed : textFor.missingParent;
  const closed = context ? null : task.doneOn;

  return {
    id: task?.id,
    kind: context ? 'context' : child ? 'child' : 'task',
    cells: [
      [...(relation ? [{ text: relation, tone: 'muted' }] : []), { text: title }],
      tagLines.length ? tagLines : [{ text: '—', tone: 'muted' }],
      completion(task, context, textFor, clock),
      schedule(task?.dueDay, task?.dueWithTime, closed, textFor, clock),
      schedule(task?.deadlineDay, task?.deadlineWithTime, closed, textFor, clock),
    ],
  };
}

export function taskProjectId(task, parent) {
  return task.projectId || parent?.projectId || 'INBOX_PROJECT';
}

export async function loadReportData(api) {
  const [tasks, archived, projects, tags] = await Promise.all([
    api.getTasks(), api.getArchivedTasks(),
    api.getAppState().then(({ projects }) => Object.values(projects)),
    api.getAllTags(),
  ]);
  return { tasks, archived, projects, tags };
}

export function makeReport({ tasks, archived, projects, tags }, { start, end }, now = Date.now(), locale) {
  const language = reportLanguage(locale);
  const textFor = stringsFor(language);
  const byName = new Intl.Collator(language);
  const dateLocale = language === 'ru' ? 'ru-RU' : 'en-GB';
  const clock = new Intl.DateTimeFormat(dateLocale, CLOCK_OPTIONS);
  const longDay = new Intl.DateTimeFormat(dateLocale, LONG_DAY_OPTIONS);
  if (!validDay(start) || !validDay(end) || start > end) {
    throw new RangeError(textFor.invalidPeriod);
  }

  const all = new Map([...archived, ...tasks].map((task) => [task.id, task]));
  const projectNames = new Map(projects.map(({ id, title }) => [id, title]));
  const tagNames = new Map(tags.map(({ id, title }) => [id, title]));
  const buckets = new Map();
  let total = 0;
  let subtasks = 0;
  let undated = 0;

  for (const task of all.values()) {
    if (!task.isDone || task.wontDoOn) continue;
    if (!isTimestamp(task.doneOn)) {
      undated++;
      continue;
    }
    const day = dayOf(task.doneOn);
    if (day < start || day > end) continue;

    const projectId = taskProjectId(task, all.get(task.parentId));
    if (!buckets.has(projectId)) buckets.set(projectId, new Map());
    const dates = buckets.get(projectId);
    if (!dates.has(day)) dates.set(day, []);
    dates.get(day).push(task);
    total++;
    if (task.parentId) subtasks++;
  }

  const groups = [...buckets].map(([id, dates]) => {
    const days = [...dates].sort(([first], [second]) => second.localeCompare(first)).map(([day, entries]) => {
      entries.sort((a, b) => a.doneOn - b.doneOn || byName.compare(a.title, b.title));
      const families = new Map();
      for (const task of entries) {
        const root = task.parentId || task.id;
        if (!families.has(root)) families.set(root, []);
        families.get(root).push(task);
      }

      const rows = [];
      for (const [root, members] of families) {
        const parent = all.get(root);
        const completedRoot = members.find((task) => task.id === root);
        rows.push(taskRow(parent, null, tagNames, textFor, clock, !completedRoot));
        for (const member of members) {
          if (member.id !== root) rows.push(taskRow(member, parent, tagNames, textFor, clock));
        }
      }

      const dateText = longDay.format(new Date(day + 'T12:00:00')).replace(/\sг\.$/u, ' года');
      return { day, count: entries.length, label: textFor.dayCount(dateText, entries.length), rows };
    });
    const name = projectNames.get(id) || (id === 'INBOX_PROJECT' ? textFor.inbox : textFor.unnamedProject);
    return { name, count: days.reduce((sum, { count }) => sum + count, 0), days };
  }).sort((a, b) => b.count - a.count || byName.compare(a.name, b.name));

  return {
    language, groups, undated,
    filename: 'sp-completed-' + start + '--' + end,
    metadata: [
      textFor.name, shortDay(start) + ' – ' + shortDay(end), String(total), String(subtasks),
      shortDay(dayOf(now)) + ' ' + clock.format(now), clock.resolvedOptions().timeZone,
    ].map((value, index) => [textFor.metadata[index], value]),
  };
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function messages(report) {
  const textFor = stringsFor(report.language);
  const lines = [textFor.note];
  if (report.undated) lines.push(textFor.undated(report.undated));
  if (!report.groups.length) lines.push(textFor.empty);
  return lines;
}

export function reportMarkup(report, { taskLinks = false } = {}) {
  const textFor = stringsFor(report.language);
  const metadata = report.metadata.map((row) =>
    '<tr>' + row.map((text) => '<td>' + escapeHtml(text) + '</td>').join('') + '</tr>',
  ).join('');
  const notes = messages(report).map((text) => '<p>' + escapeHtml(text) + '</p>').join('');
  const navigation = report.groups.map(({ name, count }, index) =>
    '<a href="#project-' + index + '">' + escapeHtml(name) + ' <span>' + count + '</span></a>',
  ).join('');
  const columns = textFor.columns.map((column) => '<th scope="col">' + column + '</th>').join('');
  const projects = report.groups.map(({ name, count, days }, index) => {
    const contents = days.map((day) => {
      const rows = day.rows.map(({ id, kind, cells }) => {
        const values = cells.map((segments, column) => {
          const content = segments.map(({ text, tone }) => {
            const escaped = escapeHtml(text);
            if (tone) {
              return '<span class="' + (tone === 'muted' ? 'muted' : 'pill ' + tone) + '">' + escaped + '</span>';
            }
            if (column === 0 && id && taskLinks) {
              return '<button type="button" class="task-link" data-task-id="' + escapeHtml(id) + '">' + escaped + '</button>';
            }
            return escaped;
          }).join('<br>');
          return '<td data-label="' + textFor.columns[column] + '"><div>' + content + '</div></td>';
        }).join('');
        return '<tr class="' + kind + '" data-kind="' + (kind === 'context' ? 'context' : 'completed') + '">' + values + '</tr>';
      }).join('');
      return '<details class="day" data-day="' + day.day + '"><summary>' + day.label + '</summary>'
        + '<table><thead><tr>' + columns + '</tr></thead><tbody>' + rows + '</tbody></table></details>';
    }).join('');
    return '<section class="project" id="project-' + index + '"><div class="project-heading"><h2>' + escapeHtml(name)
      + ' <span class="project-total">' + textFor.doneCount + count + '</span></h2>'
      + '<button type="button" class="project-toggle" aria-expanded="false" aria-label="' + textFor.expandProject
      + '" title="' + textFor.expandProject + '" data-expand="' + textFor.expandProject + '" data-collapse="'
      + textFor.collapseProject + '"><span aria-hidden="true"></span></button></div>' + contents + '</section>';
  }).join('');

  const controls = navigation ? '<nav aria-label="' + textFor.projects + '">' + navigation + '</nav>'
    + '<div class="controls"><button type="button" data-action="expand">' + textFor.expand + '</button>'
    + '<button type="button" data-action="collapse">' + textFor.collapse + '</button></div>' : '';
  return '<header class="overview"><table class="report-meta" aria-label="' + textFor.reportDetails + '"><tbody>'
    + metadata + '</tbody></table>' + notes + '</header>' + controls + projects;
}

export function setDayControls(root) {
  const projects = [];
  for (const project of root.querySelectorAll('.project')) {
    const toggle = project.querySelector('.project-toggle');
    const days = [...project.querySelectorAll('.day')];
    const syncToggle = () => {
      const expanded = days.some((day) => day.open);
      const label = expanded ? toggle.dataset.collapse : toggle.dataset.expand;
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
    };
    const setOpen = (open) => {
      for (const day of days) day.open = open;
      syncToggle();
    };
    toggle.addEventListener('click', () => setOpen(!days.some((day) => day.open)));
    for (const day of days) day.addEventListener('toggle', syncToggle);
    projects.push(setOpen);
  }
  for (const button of root.querySelectorAll('.controls button')) {
    button.addEventListener('click', () => {
      for (const setOpen of projects) setOpen(button.dataset.action === 'expand');
    });
  }
}

export function htmlDocument(report, css) {
  return '<!doctype html><html lang="' + report.language + '"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>' + stringsFor(report.language).name
    + '</title><style>' + css + '</style></head><body><main>' + reportMarkup(report)
    + '</main><script>(' + setDayControls.toString() + ')(document)</script></body></html>';
}

// Check the actual PDF definition, including table cells, headings and context rows.
export function hasUnsupportedPdfText(value, unsupported) {
  if (typeof value === 'string') return unsupported.test(value);
  return value !== null && typeof value === 'object'
    && Object.values(value).some((item) => hasUnsupportedPdfText(item, unsupported));
}

export function pdfDocument(report) {
  const textFor = stringsFor(report.language);
  const content = [
    { layout: 'lightHorizontalLines', table: { widths: [160, '*'], body: report.metadata }, margin: [0, 0, 0, 8] },
    ...messages(report).map((text) => ({ text, margin: [0, 0, 0, 4] })),
  ];
  for (const project of report.groups) {
    content.push({ text: project.name + ' · ' + textFor.doneCount + project.count,
      margin: [0, 10, 0, 5], fontSize: 13, bold: true, headlineLevel: 1 });
    for (const day of project.days) {
      const rows = day.rows.map(({ kind, cells }) => cells.map((segments, column) => ({
        text: asText(segments),
        ...(kind === 'context' ? { fillColor: '#f1f5f8' } : {}),
        ...(kind === 'child' && column === 0 ? { margin: [9, 0, 0, 0] } : {}),
      })));
      content.push({
        layout: 'lightHorizontalLines', margin: [0, 2, 0, 8],
        table: { headerRows: 2, keepWithHeaderRows: 1, dontBreakRows: true,
          widths: ['*', '22%', '13%', '14%', '14%'],
          body: [
            [{ text: day.label, colSpan: 5, bold: true }, {}, {}, {}, {}],
            textFor.columns.map((text) => ({ text, bold: true })), ...rows,
          ] },
      });
    }
  }
  return {
    info: { title: textFor.name },
    pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [28, 26, 28, 26],
    defaultStyle: { fontSize: 9 }, content,
  };
}
