import { cp } from 'node:fs/promises';
await cp(new URL('../src/format-conv/package.json', import.meta.url), new URL('../dist-format-conv/package.json', import.meta.url));
