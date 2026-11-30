import { unzipSync } from './vendor/fflate.mjs';
import { readExportFiles } from './import.mjs';

self.onmessage = async event => {
  try {
    const result = await readExportFiles(event.data.files, unzipSync, message => self.postMessage({ type: 'progress', message }));
    self.postMessage({ type: 'result', result });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'No pudimos leer esta exportación.' });
  }
};
