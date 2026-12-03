import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveReportFile, usesDesktopBackupDialog } from './save.mjs';

const filename = 'report';
const bytes = new Uint8Array([37, 80, 68, 70, 0, 0x80, 0xff]);
const pdf = () => Promise.resolve(new Blob([bytes], { type: 'application/pdf' }));
const options = { filename, format: 'pdf', getBlob: pdf };
const html = {
  filename, format: 'html', getBlob: async () => new Blob(['<p>Привет</p>'], { type: 'text/html' }),
};

test('пикер Android открывается до генерации файла и получает точные MIME и байты', async () => {
  const events = [];
  const window = {
    Capacitor: {
      isNativePlatform: () => true,
      Plugins: { Share: { share: () => assert.fail('Нужен диалог, меню отправки запрещено') } },
    },
    showSaveFilePicker: async (settings) => {
      events.push(settings);
      return { createWritable: async () => ({
        write: async (blob) => events.push(new Uint8Array(await blob.arrayBuffer())),
        close: async () => events.push('close'),
      }) };
    },
  };
  const result = await saveReportFile(window, {
    ...options, getBlob: () => { events.push('generate'); return pdf(); },
  });
  assert.equal(result, 'finished');
  assert.deepEqual(events, [{
    suggestedName: 'report.pdf', excludeAcceptAllOption: true,
    types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }],
  }, 'generate', bytes, 'close']);

  events.length = 0;
  assert.equal(await saveReportFile(window, html), 'finished');
  assert.deepEqual(events[0].types, [{ description: 'HTML', accept: { 'text/html': ['.html'] } }]);
  assert.equal(new TextDecoder().decode(events[1]), '<p>Привет</p>');
});

test('отмена, запрет или отсутствие диалога не создают файл и не запускают отправку', async () => {
  const withoutGeneration = { ...options, getBlob: () => assert.fail('Файл начинает формироваться после выбора места') };
  const share = () => assert.fail('Нужен именно диалог');
  const window = { Capacitor: { Plugins: { Share: { share } } }, navigator: { share } };
  assert.equal(await saveReportFile(window, withoutGeneration), 'unsupported');
  window.showSaveFilePicker = async () => { throw new DOMException('Cancel', 'AbortError'); };
  assert.equal(await saveReportFile(window, withoutGeneration), 'cancelled');
  window.showSaveFilePicker = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  assert.equal(await saveReportFile(window, withoutGeneration), 'unsupported');
});

test('штатный настольный диалог получает HTML как UTF-8 и PDF как байты', async () => {
  const saved = [];
  const window = {
    showSaveFilePicker: () => assert.fail('Electron SP сам блокирует File System Access'),
    ea: { saveFileDialog: async (...args) => { saved.push(args); return { success: true }; } },
  };
  assert.equal(usesDesktopBackupDialog(window), true);
  await saveReportFile(window, options);
  await saveReportFile(window, html);
  assert.deepEqual(saved, [['report.pdf', bytes], ['report.html', '<p>Привет</p>']]);
});
