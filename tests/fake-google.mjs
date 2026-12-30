import { randomUUID } from 'node:crypto';

/** Nachbau der wenigen Google-Dienste, die Code.gs benutzt. */
export function fakeGoogle() {
  const sheets = {};
  const lock = { held: false };
  const sheet = (name) => ({
    getRange: (row, col, rows, cols) => ({
      setNumberFormat() {},
      setValues([values]) {
        if (col !== 1 || rows !== 1 || cols !== values.length || !sheets[name][row - 1]) throw new Error('Bereich');
        sheets[name][row - 1] = [...values];
      },
    }),
    appendRow: (row) => sheets[name].push([...row]),
    getDataRange: () => ({ getValues: () => sheets[name].map((r) => [...r]) }),
    deleteRow: (n) => sheets[name].splice(n - 1, 1),
  });
  const doc = {
    getSheetByName: (name) => (sheets[name] ? sheet(name) : null),
    insertSheet: (name) => ((sheets[name] = []), sheet(name)),
  };
  const globals = {
    SpreadsheetApp: { getActiveSpreadsheet: () => doc, flush() {} },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => void (lock.held = true),
        hasLock: () => lock.held,
        releaseLock: () => void (lock.held = false),
      }),
    },
    Utilities: { getUuid: randomUUID },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType: () => ({ text }) }),
    },
  };
  return { sheets, globals, lock };
}
