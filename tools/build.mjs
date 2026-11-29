import { execFileSync } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { URL } from 'node:url';

const project = new URL('../', import.meta.url);
const dist = new URL('dist/', project);
const assets = {
  'index.html': 'text/html; charset=utf-8',
  'styles.css': 'text/css; charset=utf-8',
  'app.mjs': 'text/javascript; charset=utf-8',
  'ledger.mjs': 'text/javascript; charset=utf-8',
  'languages.mjs': 'text/javascript; charset=utf-8',
  'assets/plus-jakarta-sans.woff2': 'font/woff2',
  'assets/plus-jakarta-sans-italic.woff2': 'font/woff2',
  'assets/plus-jakarta-sans-OFL.txt': 'text/plain; charset=utf-8',
};
const stylesheetTag = '<link rel="stylesheet" href="styles.css">';
const scriptTag = '<script type="module" src="app.mjs"></script>';
const appImport = /^import[\t ]+\{([^}]+)\}[\t ]+from[\t ]+['"]\.\/(ledger|languages)\.mjs['"];?[\t ]*(?:\r?\n|$)/u;

async function build() {
  const sources = Object.fromEntries(await Promise.all(
    Object.entries(assets).map(async ([file, mime]) =>
      [file, await readFile(new URL(file, project), mime === 'font/woff2' ? undefined : 'utf8')]),
  ));
  const { 'index.html': html, 'styles.css': css, 'app.mjs': application } = sources;
  if (!html.includes(stylesheetTag) || !html.includes(scriptTag)) {
    throw new Error('The entry document changed. Update the standalone demo build to match.');
  }

  let appBody = application;
  const modules = [];
  while (appImport.test(appBody)) {
    const [line, names, file] = appBody.match(appImport);
    const exports = names.trim();
    const moduleBody = sources[`${file}.mjs`].replace(/^export (?=function )/gmu, '');
    modules.push(`const { ${exports} } = (() => {\n${moduleBody}\nreturn { ${exports} };\n})();`);
    appBody = appBody.slice(line.length);
  }
  if (modules.length !== 2) throw new Error('Expected ledger and language imports in app.mjs.');

  const module = [...modules, appBody].join('\n');
  const script = module.replace(/<(?=\/script)/giu, '\\x3c');
  execFileSync(process.execPath, ['--check', '--input-type=module', '-'], { input: script });
  const embeddedCss = css.replace(/url\("(assets\/[^"]+\.woff2)"\)/g, (_, file) =>
    `url("data:font/woff2;base64,${sources[file].toString('base64')}")`);
  const embedded = html
    .replace(stylesheetTag, () => `<style>\n${embeddedCss.replace(/<(?=\/style)/giu, '\\3c ')}\n</style>`)
    .replace(scriptTag, () => `<script type="module">\n${script}\n</script>`);

  await mkdir(new URL('assets/', dist), { recursive: true });
  await Promise.all([
    ...Object.entries(sources).map(([file, value]) => writeFile(new URL(file, dist), value)),
    writeFile(new URL('BolKhata.html', project), embedded),
  ]);

  console.log('Built dist/ for Android and BolKhata.html for the browser demo.');
  const expoPreview = new URL('bolkhata-expo/', project);
  const hasExpoPreview = await stat(new URL('App.js', expoPreview)).then(() => true, error => {
    if (error.code !== 'ENOENT') throw error;
    return false;
  });
  if (hasExpoPreview) {
    await writeFile(new URL('bolkhata-content.js', expoPreview), `export default ${JSON.stringify(embedded)}\n`);
    console.log('Refreshed the Expo Go preview.');
  }
}

function serve() {
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? '127.0.0.1';
  createServer(async (request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (!Object.hasOwn(assets, file)) {
      response.writeHead(404).end('Not found');
      return;
    }

    try {
      const contents = await readFile(new URL(file, project));
      response.writeHead(200, { 'Content-Type': assets[file], 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      const status = error.code === 'ENOENT' ? 404 : 500;
      response.writeHead(status).end(status === 404 ? 'Not found' : 'Could not read file');
    }
  }).listen(port, host, () => console.log(`BolKhata is listening on ${host}:${port}`));
}

if (process.argv.includes('--serve')) {
  serve();
} else {
  await build();
}
