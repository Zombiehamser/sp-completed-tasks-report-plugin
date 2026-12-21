import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeFileSaver, saveHtml, savePdf } from './save.mjs';

const filename = 'report';
const russianHtml = '<p>Привет</p>';
const bytes = new Uint8Array([37, 80, 68, 70, 0, 0x80, 0xff]);
const pdf = () => Promise.resolve(new Blob([bytes], { type: 'application/pdf' }));
const options = { filename, renderPdf: pdf };
const html = {
  filename, renderHtml: () => russianHtml, downloadFile: () => assert.fail('В этом сценарии доступен диалог'),
};

test('новый мобильный клиент использует UTF-8 HTML и base64 PDF через существующий downloadFile', async () => {
  const downloads = [];
  const window = {
    Capacitor: {
      isNativePlatform: () => true,
      isPluginAvailable: (name) => name === 'FileExport',
    },
    FileReader: class {
      async readAsDataURL(file) {
        this.result = 'data:' + file.type + ';base64,' + Buffer.from(await file.arrayBuffer()).toString('base64');
        this.onload();
      }
    },
  };
  const api = { downloadFile: async (...args) => downloads.push(args) };
  const saveFileToDevice = nativeFileSaver(window, api);
  assert.equal(await saveHtml(window, { ...html, saveFileToDevice }), 'finished');
  assert.equal(await savePdf(window, { ...options, saveFileToDevice }), 'finished');
  assert.deepEqual(downloads, [
    ['report.html', russianHtml],
    ['report.pdf', 'data:application/pdf;base64,' + Buffer.from(bytes).toString('base64')],
  ]);
  assert.equal(nativeFileSaver({ Capacitor: { isNativePlatform: () => true } }, api), undefined);
});

test('пикер Android открывается до генерации файла и получает точные MIME и байты', async () => {
  const events = [];
  const window = {
    Capacitor: { isNativePlatform: () => true },
    showSaveFilePicker: async (settings) => {
      events.push(settings);
      return { createWritable: async () => ({
        write: async (blob) => events.push(new Uint8Array(await blob.arrayBuffer())),
        close: async () => events.push('close'),
      }) };
    },
  };
  const result = await savePdf(window, {
    ...options, renderPdf: () => { events.push('generate'); return pdf(); },
  });
  assert.equal(result, 'finished');
  assert.deepEqual(events, [{
    suggestedName: 'report.pdf', excludeAcceptAllOption: true,
    types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }],
  }, 'generate', bytes, 'close']);

  events.length = 0;
  assert.equal(await saveHtml(window, html), 'finished');
  assert.deepEqual(events[0].types, [{ description: 'HTML', accept: { 'text/html': ['.html'] } }]);
  assert.equal(new TextDecoder().decode(events[1]), russianHtml);
});

test('отмена или запрет выбора не запускают генерацию или загрузку файла', async () => {
  const withoutGeneration = { ...options, renderPdf: () => assert.fail('PDF создаётся после выбора места') };
  assert.equal(await savePdf({}, withoutGeneration), 'unsupported');
  const window = { showSaveFilePicker: async () => { throw new DOMException('Cancel', 'AbortError'); } };
  assert.equal(await savePdf(window, withoutGeneration), 'cancelled');
  assert.equal(await saveHtml(window, { ...html, renderHtml: () => assert.fail('Пользователь отменил выбор') }), 'cancelled');
  window.showSaveFilePicker = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  assert.equal(await savePdf(window, withoutGeneration), 'unsupported');
});

test('HTML скачивается через публичный текстовый API, даже если доступен настольный мост', async () => {
  const saved = [];
  for (const window of [{}, {
    ea: { saveFileDialog: () => assert.fail('HTML использует публичный метод') },
    showSaveFilePicker: () => assert.fail('Electron SP блокирует этот диалог'),
  }]) {
    assert.equal(await saveHtml(window, {
      ...html, downloadFile: async (...args) => saved.push(args),
    }), 'finished');
  }
  assert.deepEqual(saved, [['report.html', russianHtml], ['report.html', russianHtml]]);
});

test('настольный диалог сохраняет именно двоичный PDF', async () => {
  const saved = [];
  const window = {
    ea: { saveFileDialog: async (...args) => { saved.push(args); return { success: true }; } },
  };
  assert.equal(await savePdf(window, options), 'finished');
  assert.deepEqual(saved, [['report.pdf', bytes]]);
});

test('мобильное приложение передаёт форматы системному диалогу, сохраняя исходные байты', async () => {
  const saved = [];
  const window = {
    Capacitor: { isNativePlatform: () => true },
    showSaveFilePicker: () => assert.fail('В приложении диалог открывает Super Productivity'),
  };
  const saveFileToDevice = async (name, blob) => {
    saved.push([name, blob.type, new Uint8Array(await blob.arrayBuffer())]);
    return 'saved';
  };

  assert.equal(await saveHtml(window, { ...html, saveFileToDevice }), 'saved');
  assert.equal(await savePdf(window, { ...options, saveFileToDevice }), 'saved');
  assert.deepEqual(saved, [
    ['report.html', 'text/html', new TextEncoder().encode(russianHtml)],
    ['report.pdf', 'application/pdf', bytes],
  ]);
  assert.equal(await savePdf(window, { ...options, saveFileToDevice: () => 'cancelled' }), 'cancelled');
});

test('старые iOS и Android не скачивают HTML в скрытую папку приложения', async () => {
  for (const window of [{ Capacitor: { isNativePlatform: () => true } }, { SUPAndroid: {} }]) {
    assert.equal(await saveHtml(window, {
      ...html, renderHtml: () => assert.fail('Диалог недоступен'),
    }), 'unsupported');
    assert.equal(await savePdf(window, {
      ...options, renderPdf: () => assert.fail('Диалог недоступен'),
    }), 'unsupported');
  }
});
