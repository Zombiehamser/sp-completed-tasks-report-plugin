const UI = {
  en: {
    name: 'Completed Tasks Report',
    columns: ['Task', 'Tags', 'Completed (local)', 'Planned for', 'Deadline'],
    metadata: ['Report', 'Period', 'Completed tasks', 'Of which subtasks', 'Exported from Super Productivity', 'Time zone'],
    note: 'The report compares the current planned date and deadline separately with the completion time. A date without a time ends at midnight. A parent shown for context does not count towards the daily total.',
    invalidPeriod: 'Enter a start date and an end date on or after it.',
    late: 'Late', ontime: 'On time', unknown: 'Status unknown', cancelled: 'Won’t do',
    open: 'Open', done: 'Completed', unknownDate: 'Completion date unknown',
    context: 'Parent for context', child: 'Subtask', parent: 'Parent task',
    unknownTag: 'Unnamed tag', inherited: 'From parent: ',
    unnamed: 'Untitled task', missingParent: 'Parent task unavailable',
    inbox: 'Inbox', unnamedProject: 'Unnamed project', doneCount: 'Completed tasks: ',
    dayCount: (date, count) => 'Completed on ' + date + ': ' + count,
    undated: (count) => 'Completed tasks without a date: ' + count + '. Their reporting period is unknown.',
    empty: 'No tasks were completed in this period.',
    projects: 'Projects', expand: 'Expand all days', collapse: 'Collapse all days',
    expandProject: 'Expand days in project', collapseProject: 'Collapse days in project',
    reportDetails: 'Report details',
    close: 'Close', start: 'From', end: 'To (inclusive)', generate: 'Generate report',
    html: 'Save HTML…', downloadHtml: 'Download HTML', pdf: 'Save PDF…',
    loading: 'Reading Super Productivity tasks…', reportError: 'Could not generate the report. Try again.',
    saving: 'Preparing the file…', saveError: 'Could not save the file. Try again.',
    saved: 'File saved.', saveCancelled: 'Save cancelled.',
    noPicker: 'This client does not provide a system save dialog.',
    noNativePicker: 'This version of the mobile app supports report preview. To save HTML or PDF, open the report in Super Productivity on a computer.',
    desktopSaveNote: 'In the desktop save dialog, select All Files. The suggested PDF name already has its extension.',
  },
  ru: {
    name: 'Отчёт по выполненным задачам',
    columns: ['Задача', 'Теги', 'Завершение (местное)', 'Срок по плану', 'Дедлайн'],
    metadata: ['Отчёт', 'Период', 'Выполнено задач', 'Из них подзадач', 'Выгрузка из Super Productivity', 'Часовой пояс'],
    note: 'Просрочка рассчитана отдельно по сроку и дедлайну, указанным в задаче. Дата без времени действует до конца дня. Родитель, показанный справочно, не входит в итог дня.',
    invalidPeriod: 'Укажи даты. Дата окончания должна совпадать с датой начала или быть позже неё.',
    late: 'Просрочено', ontime: 'В срок', unknown: 'Статус неизвестен', cancelled: 'Не будет выполнена',
    open: 'Открыта', done: 'Выполнена', unknownDate: 'Дата завершения неизвестна',
    context: 'Родитель · справочно', child: 'Подзадача', parent: 'Родительская задача',
    unknownTag: 'Тег без названия', inherited: 'От родителя: ',
    unnamed: 'Задача без названия', missingParent: 'Родительская задача недоступна',
    inbox: 'Входящие', unnamedProject: 'Проект без названия', doneCount: 'Выполнено задач: ',
    dayCount: (date, count) => 'За ' + date + ' выполнено задач: ' + count,
    undated: (count) => 'Выполненные задачи без даты завершения: ' + count + '. Для них нельзя определить отчётный период.',
    empty: 'За выбранный период задач не завершено.',
    projects: 'Проекты', expand: 'Раскрыть все дни', collapse: 'Свернуть все дни',
    expandProject: 'Раскрыть дни проекта', collapseProject: 'Свернуть дни проекта',
    reportDetails: 'Сведения об отчёте',
    close: 'Закрыть', start: 'С даты', end: 'По дату включительно', generate: 'Сформировать отчёт',
    html: 'Сохранить HTML…', downloadHtml: 'Скачать HTML', pdf: 'Сохранить PDF…',
    loading: 'Читаю задачи Super Productivity…', reportError: 'Не удалось сформировать отчёт. Повтори попытку.',
    saving: 'Готовлю файл…', saveError: 'Не удалось сохранить файл. Повтори попытку.',
    saved: 'Файл сохранён.', saveCancelled: 'Сохранение отменено.',
    noPicker: 'В этом клиенте системный диалог сохранения недоступен.',
    noNativePicker: 'В этой версии мобильного приложения доступен предпросмотр. Чтобы сохранить HTML или PDF, открой отчёт в Super Productivity на компьютере.',
    desktopSaveNote: 'В диалоге SP выбери «Все файлы». Имя файла уже содержит расширение .pdf.',
  },
};

export function reportLanguage(value) {
  return value === 'ru' ? 'ru' : 'en';
}

export function stringsFor(language) {
  return UI[reportLanguage(language)];
}
