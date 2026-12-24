// Turns players-worker/index.js and the libraries it uses into one file for the page.
const esbuild = require('esbuild');
const path = require('node:path');

const root = path.join(__dirname, '..');
const node = (name) => path.join(root, 'players-worker', 'node', `${name}.js`);

esbuild.buildSync({
  entryPoints: [path.join(root, 'players-worker', 'index.js')],
  outfile: path.join(root, 'src', 'js', 'players-worker.js'),
  bundle: true,
  minify: true,
  platform: 'browser',
  target: 'es2022',
  // What the libraries expect from Node.js.
  alias: { assert: node('assert'), axios: node('axios'), fs: node('fs'), zlib: node('zlib'), path: 'path-browserify' },
  inject: [node('globals')],
  define: { __dirname: '"/"', global: 'self' },
  legalComments: 'none',
});
