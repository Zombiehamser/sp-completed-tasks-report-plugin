import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasUnsupportedPdfText, htmlDocument, loadReportData, makeReport, pdfDocument, previousMonth, reportMarkup } from './report.mjs';

process.env.TZ = 'Europe/Moscow';

const date = (value) => Date.parse(value);
const period = { start: '2026-11-01', end: '2026-11-30' };
const projectId = 'p';
const completed = (id, when, fields = {}) => ({
  id, title: id, projectId, isDone: true, doneOn: date(when), ...fields,
});

test('ноябрь по Москве, архив, дедупликация, статус родителя и независимые сроки', () => {
  const parent = { id: 'parent', title: 'Открытый <родитель>', projectId, tagIds: ['tag', 'TODAY'] };
  const child = completed('child', '2026-10-31T21:00:00Z', {
    parentId: 'parent', dueDay: '2026-11-01', deadlineWithTime: date('2026-10-31T20:59:59Z'),
  });
  const archived = completed('archived', '2026-11-30T20:59:59Z', {
    dueWithTime: date('2026-11-30T20:59:59Z'), deadlineDay: '2026-11-29',
  });
  const report = makeReport({
    tasks: [parent, child, completed('outside', '2026-11-30T21:00:00Z'),
      completed('cancelled', '2026-11-06T09:00:00Z', { wontDoOn: 1 })],
    archived: [archived, { ...child, title: 'устаревшая копия' }],
    projects: [{ id: projectId, title: 'Проект & отчёт' }], tags: [{ id: 'tag', title: 'Работа' }],
  }, period, date('2026-12-03T10:00:00Z'), 'ru');
  assert.equal(report.metadata[2][1], '2');
  assert.equal(report.metadata[3][1], '1');
  const [last, first] = report.groups[0].days;
  assert.equal(last.label, 'За 30 ноября 2026 года выполнено задач: 1');
  assert.equal(first.label, 'За 01 ноября 2026 года выполнено задач: 1');
  assert.equal(first.rows[0].kind, 'context');
  assert.equal(first.rows[0].cells[2][0].text, 'Открыта');
  const [, tags, , planned, deadline] = first.rows[1].cells;
  assert.equal(tags[0].text, 'От родителя: Работа');
  assert.equal(planned[1].text, 'В срок');
  assert.equal(deadline[1].text, 'Просрочено');
  assert.equal(last.rows[0].cells[3][1].text, 'В срок');
  assert.equal(last.rows[0].cells[4][1].text, 'Просрочено');

  const html = htmlDocument(report, '');
  assert.match(html, /Открытый &lt;родитель&gt;/);
  assert.match(html, /Проект &amp; отчёт/);
  assert.doesNotMatch(html, /<details[^>]+ open|устаревшая копия|cancelled/);
  const pdfTables = pdfDocument(report).content.filter((block) => block.table?.headerRows === 2);
  assert.deepEqual(pdfTables.map(({ table }) => table.body.length), [3, 4]);
  assert.match(JSON.stringify(pdfTables), /Открытый <родитель>/);
});

test('родитель считается в собственный день завершения', () => {
  const parent = completed('parent', '2026-11-07T06:00:00Z', { subTaskIds: ['first', 'second'] });
  const report = makeReport({
    tasks: [parent,
      completed('first', '2026-11-06T08:00:00Z', { parentId: 'parent' }),
      completed('second', '2026-11-07T05:00:00Z', { parentId: 'parent' })],
    archived: [], projects: [], tags: [],
  }, period, undefined, 'ru');
  const [later, earlier] = report.groups[0].days;
  assert.equal(later.count, 2);
  assert.deepEqual(later.rows.map(({ kind }) => kind), ['task', 'child']);
  assert.equal(earlier.count, 1);
  assert.deepEqual(earlier.rows.map(({ kind }) => kind), ['context', 'child']);
  assert.equal(earlier.rows[0].cells[2][1].text, '07.11.2026');
});

test('границы периода, пустой отчёт и предыдущий месяц по Москве', () => {
  const empty = { tasks: [], archived: [], projects: [], tags: [] };
  assert.deepEqual(previousMonth(date('2026-11-30T21:01:00Z')), period);
  assert.throws(() => makeReport(empty, { start: '2026-02-29', end: period.end }), RangeError);
  assert.throws(() => makeReport(empty, { start: period.end, end: period.start }), RangeError);
  const report = makeReport(empty, period);
  assert.match(htmlDocument(report, ''), /lang="en".*No tasks were completed in this period\./s);
  assert.match(JSON.stringify(pdfDocument(report)), /No tasks were completed in this period/);
});

test('оба языка используют одинаковый набор задач и локализуют HTML и PDF', () => {
  const snapshot = {
    tasks: [completed('Купить яблоки', '2026-11-06T09:00:00Z', { deadlineDay: '2026-11-05' })],
    archived: [], projects: [], tags: [],
  };
  const en = makeReport(snapshot, period);
  const ru = makeReport(snapshot, period, undefined, 'ru');
  assert.equal(en.groups[0].days[0].label, 'Completed on 06 November 2026: 1');
  assert.equal(ru.groups[0].days[0].label, 'За 06 ноября 2026 года выполнено задач: 1');
  assert.equal(en.metadata[2][1], ru.metadata[2][1]);
  assert.match(htmlDocument(en, ''), /aria-label="Expand days in project".*Купить яблоки.*Late/s);
  assert.match(htmlDocument(ru, ''), /aria-label="Раскрыть дни проекта".*Купить яблоки.*Просрочено/s);
  assert.match(JSON.stringify(pdfDocument(en)), /Completed Tasks Report.*Купить яблоки.*Late/s);
  assert.match(JSON.stringify(pdfDocument(ru)), /Отчёт по выполненным задачам.*Купить яблоки.*Просрочено/s);
});

test('границы месяца, архив, сроки и отображение в часовом поясе устройства', (t) => {
  const prior = process.env.TZ;
  t.after(() => { process.env.TZ = prior; });
  process.env.TZ = 'America/Los_Angeles';

  assert.deepEqual(previousMonth(date('2026-12-01T07:59:59Z')), {
    start: '2026-10-01', end: '2026-10-31',
  });
  assert.deepEqual(previousMonth(date('2026-12-01T08:00:00Z')), period);

  const snapshot = {
    tasks: [
      completed('outside-start', '2026-11-01T06:59:59Z'),
      completed('first-day', '2026-11-01T07:00:00Z', { dueDay: '2026-11-01' }),
      completed('outside-end', '2026-12-01T08:00:00Z'),
    ],
    archived: [completed('last-day', '2026-12-01T07:59:59Z', {
      dueDay: '2026-11-30', deadlineWithTime: date('2026-12-01T07:59:58Z'),
    })],
    projects: [],
    tags: [],
  };
  const report = makeReport(snapshot, period, date('2026-12-01T08:01:05Z'));
  assert.equal(report.metadata[2][1], '2');
  assert.equal(report.metadata[4][1], '01.12.2026 00:01:05');
  assert.equal(report.metadata[5][1], 'America/Los_Angeles');
  const [last, first] = report.groups[0].days;
  assert.equal(last.day, '2026-11-30');
  assert.equal(first.day, '2026-11-01');
  assert.equal(first.rows[0].cells[2][1].text, '00:00:00');
  const lastCells = last.rows[0].cells;
  assert.equal(lastCells[2][1].text, '23:59:59');
  assert.deepEqual(lastCells[3].map(({ text }) => text), ['30.11.2026', 'On time']);
  assert.deepEqual(lastCells[4].map(({ text }) => text), ['30.11.2026 23:59:58', 'Late']);
  const html = htmlDocument(report, '');
  const pdf = JSON.stringify(pdfDocument(report));
  for (const output of [html, pdf]) {
    assert.match(output, /America\/Los_Angeles/);
    assert.match(output, /last-day/);
    assert.doesNotMatch(output, /outside-start|outside-end|MSK/);
  }
  process.env.TZ = 'Asia/Tokyo';
  assert.deepEqual(previousMonth(date('2026-11-30T15:00:00Z')), period);
  const tokyo = makeReport(snapshot, period, date('2026-12-01T08:01:05Z'));
  assert.equal(tokyo.metadata[5][1], 'Asia/Tokyo');
  assert.equal(tokyo.metadata[4][1], '01.12.2026 17:01:05');
  assert.deepEqual(tokyo.groups[0].days[0].rows.map(({ id }) => id), ['outside-start', 'first-day']);
});


test('предпросмотр открывает задачу по ID, а HTML и PDF остаются самостоятельными отчётами', () => {
  const task = completed('id" & <1>', '2026-11-06T09:00:00Z', { title: 'Проверить <таблицу>' });
  const report = makeReport({ tasks: [task], archived: [], projects: [], tags: [] }, period);
  assert.match(reportMarkup(report, { taskLinks: true }),
    /data-task-id="id&quot; &amp; &lt;1&gt;">Проверить &lt;таблицу&gt;<\/button>/);
  assert.doesNotMatch(htmlDocument(report, ''), /data-task-id/);
  assert.match(JSON.stringify(pdfDocument(report)), /Проверить <таблицу>/);
});

test('завершённые проекты сохраняют отдельные названия в предпросмотре, HTML и PDF', async () => {
  const projects = ['Сад', 'Кухня'].map((title, id) => ({ id: String(id), title, isArchived: true }));
  const archived = projects.map(({ id }) =>
    completed('task-' + id, '2026-11-06T09:00:00Z', { projectId: id }));
  const data = await loadReportData({
    getTasks: async () => [], getArchivedTasks: async () => archived, getAllTags: async () => [],
    getAppState: async () => ({ projects: Object.fromEntries(projects.map((p) => [p.id, p])) }),
    getAllProjects: async () => [],
  });
  const report = makeReport(data, period, Date.now(), 'ru');
  assert.equal(report.groups.length, 2);
  for (const output of [reportMarkup(report), htmlDocument(report, ''), JSON.stringify(pdfDocument(report))]) {
    assert.match(output, /Сад/);
    assert.match(output, /Кухня/);
    assert.doesNotMatch(output, /Проект без названия/);
  }
});

test('проверка PDF охватывает заголовки проектов, задачи, теги и родителей только за выбранный период', () => {
  const unsupported = /[😀漢]/u;
  const task = completed('task', '2026-11-06T09:00:00Z', { tagIds: ['tag'], parentId: 'parent' });
  const parent = { id: 'parent', title: 'Родитель', projectId };
  const projects = [{ id: projectId, title: 'Проект' }];
  const tags = [{ id: 'tag', title: 'Тег' }];
  const check = () => hasUnsupportedPdfText(pdfDocument(makeReport({
    tasks: [task, parent, completed('outside', '2026-12-10T09:00:00Z', { title: '😀' })],
    archived: [], projects, tags,
  }, period, Date.now(), 'ru')), unsupported);
  assert.equal(check(), false);
  for (const item of [projects[0], task, tags[0], parent]) {
    const original = item.title;
    item.title = original + '漢😀';
    assert.equal(check(), true);
    item.title = original;
  }
});
