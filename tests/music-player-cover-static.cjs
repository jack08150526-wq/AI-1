const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'music-player-cover-preview.html'), 'utf8');
const match = html.match(/<script>\s*'use strict';([\s\S]*?)<\/script>/);
assert(match, 'preview player script found');
const source = `'use strict';${match[1]}`.replace(/\}\)\(\);\s*$/, `globalThis.__test = {
  pair, generatedCover, parseSRT, updateCover, drawLyrics,
  show: (track, entries, time) => {active=track; cues=entries; preview=false; requestedTime=time; drawLyrics(true)}
};})();`);
new vm.Script(source, {filename: 'music-player-cover-preview.html'});

const objects = new Map(), imageQueue = [], revoked = [], currentStyles = new Map();
function element(id) {
  if (!objects.has(id)) objects.set(id, {
    id, textContent: '', dataset: {}, children: [],
    style: {setProperty: (key, value) => currentStyles.set(key, value)},
    classList: {toggle: () => {}, remove: () => {}, add: () => {}},
    setAttribute() {}, addEventListener() {}, replaceChildren() {}, append() {},
    pause() {}, load() {},
    getContext: () => ({}),
    paused: true, seeking: false, currentTime: 0,
  });
  return objects.get(id);
}
element('lyrics').children = Array.from({length: 5}, (_, i) => element(`line${i}`));
const ids = ['audio', 'songs', 'play', 'seek', 'wave', 'albumArt', 'lyricMode', 'notice', 'songName', 'refresh', 'local', 'files', 'guide', 'close', 'help', 'repeat', 'mute', 'volume', 'expand', 'prev', 'next'];
for (const id of ids) element(id);
const context = vm.createContext({
  document: {getElementById: element, documentElement: {style: {setProperty: (key, value) => currentStyles.set(key, value)}}, addEventListener() {}, body: {classList: {contains: () => false}}},
  window: {addEventListener() {}}, matchMedia: () => ({matches: false}),
  Image: class {set src(value) {this._src = value; imageQueue.push(this)} get src() {return this._src}},
  URL: {createObjectURL: () => 'blob:fixture-cover', revokeObjectURL: url => revoked.push(url)},
  console,
  setTimeout,
  clearTimeout,
});
vm.runInContext(source, context);
const t = context.__test;
let checks = 0;
function check(description, fn) {
  fn();checks++;console.log('PASS', description);
}
const music = path.join(root, 'music');
const files = fs.readdirSync(music).filter(name => /\.(mp3|srt)$/i.test(name)).map(name => ({path: `music/${name}`, sha: `file-${name}`}));
const expected = [
  ['把十二個星期六，掛在聖誕樹上', 10.7, '【主歌一】從陌生到遇見'],
  ['有你同行的日子', 18.3, '這幾天的陽光特別暖'],
  ['歲月裡的浪漫', 7.7, '你說拍張照吧 就像平常'],
];
const tracks = t.pair(files, 'GitHub');
check('all three real MP3s pair with corresponding SRT by exact stem', () => {
  assert.equal(tracks.length, 3);
  for (const [title] of expected) {
    const track = tracks.find(x => x.title === title);
    assert(track, `missing ${title}`);
    assert.equal(track.sub.path, `music/${title}.srt`);
    assert.equal(track.cover, null);
  }
});
check('SRT parser and center line at each real first cue', () => {
  for (const [title, time, text] of expected) {
    const entries = t.parseSRT(fs.readFileSync(path.join(music, title + '.srt'), 'utf8'));
    assert(entries.length > 5, `${title} has subtitles`);
    assert.equal(entries[0].text, text);
    assert(entries[0].start <= time && time < entries[0].end);
    t.show(tracks.find(x => x.title === title), entries, time);
    assert.equal(element('lyrics').children[2].textContent, text);
    assert.equal(element('lyricMode').textContent, '同步歌詞');
  }
});
check('each title yields distinct deterministic SVG design with readable title', () => {
  const art = expected.map(([title]) => t.generatedCover(title));
  assert.equal(new Set(art).size, 3);
  assert.deepEqual(art, expected.map(([title]) => t.generatedCover(title)));
  for (let i = 0; i < expected.length; i++) {
    assert(art[i].startsWith('data:image/svg+xml;charset=UTF-8,'));
    const svg = decodeURIComponent(art[i].split(',')[1]);
    assert(svg.includes('<svg') && svg.includes('600 600'));
    assert(svg.includes(expected[i][0].slice(0, 6)));
  }
});
const withCover = t.pair([...files, {path: 'another/歲月裡的浪漫.png', sha: 'wrong-dir'}, {path: 'music/歲月裡的浪漫.png', sha: 'same-dir'}], 'GitHub');
const imageSong = withCover.find(x => x.title === '歲月裡的浪漫');
const otherSong = tracks.find(x => x.title === '有你同行的日子');
check('same stem image in MP3 directory takes priority', () => {
  assert.equal(imageSong.cover.sha, 'same-dir');
  assert.equal(otherSong.cover, null);
});
check('loaded image replaces generated cover, and switch resets to new design', () => {
  t.updateCover(imageSong);
  assert.equal(element('albumArt').dataset.coverSource, 'generated');
  const first = imageQueue.at(-1);
  first.onload();
  assert.equal(element('albumArt').dataset.coverSource, 'image');
  assert(currentStyles.get('--art').includes('music/'));
  t.updateCover(otherSong);
  assert.equal(element('albumArt').dataset.coverSource, 'generated');
  assert(currentStyles.get('--art').includes('data:image/svg+xml'));
});
check('late loading image cannot overwrite a newer selected song', () => {
  t.updateCover(imageSong);
  const stale = imageQueue.at(-1);
  t.updateCover(otherSong);
  stale.onload();
  assert.equal(element('albumArt').dataset.coverSource, 'generated');
  assert(currentStyles.get('--art').includes('data:image/svg+xml'));
});
check('image load failure preserves generated fallback', () => {
  t.updateCover(imageSong);
  imageQueue.at(-1).onerror();
  assert.equal(element('albumArt').dataset.coverSource, 'generated');
});
check('local sidecar cover is preferred and object URL is revoked on switch', () => {
  const local = t.pair([
    {path: '新歌.mp3', local: {name: '新歌.mp3'}},
    {path: '新歌.srt', local: {name: '新歌.srt'}},
    {path: '新歌.jpg', local: {name: '新歌.jpg'}},
  ], '本機')[0];
  assert.equal(local.sub.path, '新歌.srt');
  assert.equal(local.cover.path, '新歌.jpg');
  t.updateCover(local);
  imageQueue.at(-1).onload();
  assert.equal(element('albumArt').dataset.coverSource, 'image');
  t.updateCover(otherSong);
  assert(revoked.includes('blob:fixture-cover'));
});
console.log(`STATIC TEST SUMMARY: ${checks} passed`);
