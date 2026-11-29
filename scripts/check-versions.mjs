// One version, four places. A release that forgets one of them fails CI.
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const version = read('VERSION').trim();
const lib = (read('border-beam.js').match(/version:\s*'([\d.]+)'/) || [])[1];
const pkg = JSON.parse(read('package.json')).version;
const changelog = (read('CHANGELOG.md').match(/^## ([\d.]+)/m) || [])[1];

const rows = [
  ['border-beam.js', lib],
  ['package.json', pkg],
  ['CHANGELOG.md', changelog],
];
let bad = 0;
for (const [file, got] of rows) {
  const ok = got === version;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file.padEnd(15)} ${got || '(missing)'}`);
}
console.log(`     VERSION         ${version}`);
process.exit(bad ? 1 : 0);
