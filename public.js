'use strict';
// 公開サイト用。サーバーの代わりに、書き出した投稿（posts.json）をこのブラウザーの中で探す。探し方は store.py と同じ。
const site = {posts: null, handle: ''};
const UNIT = /[ｦ-ﾝ][ﾞﾟ]|.[\u3099\u309a]|./gsu;

function foldMap(text) { // 全角半角・大小文字・ひらがなカタカナの違いをならし、元の文字位置も返す。
  const out = [], starts = [], ends = [];
  for (const unit of text.matchAll(UNIT)) for (const char of unit[0].normalize('NFKC').toLowerCase()) {
    const code = char.codePointAt(0);
    const plain = code >= 0x30A1 && code <= 0x30F6 ? String.fromCodePoint(code - 0x60) : char;
    out.push(plain);
    for (let i = 0; i < plain.length; i++) { starts.push(unit.index); ends.push(unit.index + unit[0].length); }
  }
  return [out.join(''), starts, ends];
}

const foldAll = text => text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60)); // 全件用の速い版。

function parseQuery(query) {
  const include = [], exclude = [];
  for (const [, minus, phrase, word] of query.matchAll(/([-－−ー]?)(?:["“”]([^"“”]+)["“”]|(\S+))/g)) {
    const term = foldMap(phrase || word)[0].trim();
    if (term) (minus ? exclude : include).push(term);
  }
  return [include, exclude];
}

function segments(text, terms) { // [文字列, 当たったか] の並び。
  const [folded, starts, ends] = foldMap(text), marks = new Array(text.length).fill(false), result = [];
  for (const term of terms) for (let at = folded.indexOf(term); at >= 0; at = folded.indexOf(term, at + term.length))
    marks.fill(true, starts[at], ends[at + term.length - 1]);
  for (let i = 0; i < text.length; i++) {
    const last = result.at(-1);
    if (last && last[1] === marks[i]) last[0] += text[i]; else result.push([text[i], marks[i]]);
  }
  return result;
}

const ORDER = {new: () => 0, old: () => 0, likes: (a, b) => (b.likes ?? -1) - (a.likes ?? -1), views: (a, b) => (b.views ?? -1) - (a.views ?? -1)};

function find({q, period, kind, media, sort, limit, offset}) {
  const [include, exclude] = parseQuery(q);
  const base = site.posts.filter(post => (kind === 'all' || (kind === 'reply') === (!!post.reply_to && post.reply_to.toLowerCase() !== site.handle.toLowerCase())) && (!media || post.media.length && !(media === 'live' && post.media.some(m => m.gone)))
    && include.every(term => post.norm.includes(term)) && !exclude.some(term => post.norm.includes(term)));
  const months = new Map();
  for (const post of base) months.set(post.time.slice(0, 7), (months.get(post.time.slice(0, 7)) || 0) + 1);
  const hits = period ? base.filter(post => post.time.startsWith(period)) : base;
  if (sort === 'old') hits.reverse(); else if (ORDER[sort]) hits.sort(ORDER[sort]); // もとの並びは新しい順。
  const items = hits.slice(+offset, +offset + +limit).map(post => ({...post, text: segments(post.text, include),
    quote: post.quote && {...post.quote, text: segments(post.quote.text, include)}}));
  return {total: hits.length, items, months: [...months]};
}

async function api(path) {
  if (!site.posts) await refresh();
  return find(Object.fromEntries(new URLSearchParams(path.split('?')[1])));
}

let reading;
function refresh() {
  return reading ||= read().catch(() => { reading = null; throw new Error('投稿を読み込めませんでした。通信を確かめて、もう一度試してください。'); });
}

// 限定公開。期限はサーバーの時計で見る。投稿データは owari.yml が期限の後に外す。
const END = Date.parse('2027-01-01T00:00:00+09:00');
const close = () => location.replace('owari.html');

async function left() { // 終わりまでのミリ秒。
  let now = Date.now();
  try { now = Date.parse((await fetch('owari.html?t=' + now, {method: 'HEAD', cache: 'no-store'})).headers.get('Date')) || now; } catch { /* 読めなければ手元の時計で見る。 */ }
  return END - now;
}

async function read() {
  const [response, rest] = await Promise.all([fetch(document.querySelector('meta[name=posts]').content), left()]);
  if (rest <= 0) { close(); return new Promise(() => {}); }
  setTimeout(close, Math.min(rest, 2 ** 31 - 1)); // 開いたままの画面も、時刻になったら閉じる。
  if (!response.ok) throw new Error();
  const data = await response.json();
  site.handle = data.handle;
  const pictures = list => (list || []).map(([type, name]) => ({type: type ? 'video' : 'photo', image: name ? 'https://pbs.twimg.com/' + name : null, gone: name === 0}));
  const clock = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short'});
  site.posts = data.posts.map(([id, ts, text, [likes, reposts, replies, views], media, quote, reply_to]) => ({
    id, time: clock.format(ts * 1000).replace(' ', 'T'), text, likes, reposts, replies, views, media: pictures(media), reply_to: reply_to || null,
    quote: quote ? {author: quote[0], url: /^\d+$/.test(quote[1]) ? `https://x.com/${quote[0]}/status/${quote[1]}` : quote[1], text: quote[2], media: pictures(quote[3])} : null,
    norm: foldAll(text + (!quote ? '' : quote[4] || '\n' + quote[2]))}));
  stored = site.posts.length;
  const [last, first] = [site.posts[0], site.posts.at(-1)].map(post => post.time.slice(0, 10).replaceAll('-', '/'));
  span = [first, last].map(day => Number(day.slice(0, 4)));
  $('handle').dataset.name = data.handle;
  $('handle').replaceChildren(el('a', {href: `https://x.com/${data.handle}`, target: '_blank', rel: 'noreferrer', textContent: '@' + data.handle}));
  $('state').textContent = `${count(stored)}件（${first}〜${last}）　2026年12月31日 23:59までの限定公開`;
  $('state').className = '';
  pin();
}

// 初めて開いたときは絵本で見せる。一覧へ切り替えた後の再読み込みでは、選んだ見せ方のままにする。
if (!location.search && !history.state) history.replaceState(null, '', '?view=book');
