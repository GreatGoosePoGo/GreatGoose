import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { explorerCatalog } from '../build/move_explorer.js';
import { withCurrentCatalogOverrides } from '../build/catalog_overrides.js';

// Inline the plot and generated move catalog together. Only shared site images remain external.
const read = (path) => readFile(path, 'utf8');
const catalog = explorerCatalog(withCurrentCatalogOverrides(JSON.parse(await read('simulator/calculator_data.json'))));
const code = (await read('build/move_explorer.js')).replace(/^\/\/# sourceMappingURL=.*$/m, '');
const styles = await read('apps/moves/styles.css');
const scripts = [code, await read('apps/moves/plot.js'), await read('apps/moves/app.js')].join('\n');
const page = (await read('apps/moves/index.html'))
  .replace('/* styles */', () => styles)
  .replace('<!-- catalog -->', () => JSON.stringify(catalog).replaceAll('<', '\\u003c'))
  .replace('/* scripts */', () => scripts);
await mkdir('dist/moves', { recursive: true });
await writeFile('dist/moves/index.html', page);
