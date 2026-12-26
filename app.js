'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const count = n => n.toLocaleString('ja-JP');
const DEFAULTS = {q: '', period: '', kind: 'post', media: '', sort: 'new', view: '', page: '1'};
const NARROW = {q: '', period: '', kind: 'post', media: ''};
const state = {...DEFAULTS};
let total = 0, request = null, stored = 0, span = [], posts = [], shots = [], shot = 0;
history.scrollRestoration = 'manual';

const size = (view = state.view) => ({photo: 60, book: 2})[view] || 50;
const wait = time => new Promise(done => setTimeout(done, time));
const pages = () => Math.max(1, Math.ceil(total / size()));

function readUrl() {
  const params = new URLSearchParams(location.search);
  for (const key in DEFAULTS) state[key] = params.get(key) || DEFAULTS[key];
  if (!(state.page >= 1)) state.page = '1';
  state.page = String(Math.floor(state.page));
  $('q').value = state.q;
  controls();
}

function controls() {
  $('kind').value = state.kind;
  $('sort').value = state.sort;
  $('media').checked = state.media === '1';
  $('mediaBox').hidden = state.view === 'photo';
  document.body.classList.toggle('reading', state.view === 'book');
  $('asList').setAttribute('aria-pressed', !state.view);
  $('asPhoto').setAttribute('aria-pressed', state.view === 'photo');
  $('asBook').setAttribute('aria-pressed', state.view === 'book');
}

function writeUrl(replace) {
  const params = new URLSearchParams();
  for (const key in DEFAULTS) if (state[key] !== DEFAULTS[key]) params.set(key, state[key]);
  const url = params.size ? '?' + params : location.pathname;
  if (replace) return history.replaceState({top: scrollY}, '', url);
  history.replaceState({top: scrollY}, ''); // 「戻る」で、いま読んでいる位置へ戻れるようにする。
  history.pushState({top: 0}, '', url);
}



const rich = parts => parts.map(([text, hit]) => hit ? el('mark', {textContent: text}) : text);

function picture(media, post, index) {
  const label = media.type === 'photo' ? '画像' : '動画';
  if (media.gone) return el('span', {className: 'gone', textContent: `${label}は残っていません`});
  if (!media.image) return el('span', {className: 'gone wait', textContent: `${label}を取得中…`});
  const button = el('button', {type: 'button', className: media.type, title: '拡大する'});
  const image = el('img', {src: media.image + '?name=small', loading: 'lazy', alt: `${index < 0 ? '引用先' : post.time.slice(0, 10)}の${label}を拡大`});
  image.onerror = () => {
    const retry = el('button', {type: 'button', className: 'gone', textContent: `${label}を読み込めません。押してもう一度`});
    retry.onclick = () => retry.replaceWith(picture(media, post, index));
    button.replaceWith(retry);
  };
  button.append(image);
  button.onclick = () => view(post, index);
  return button;
}

const link = post => `https://x.com/${$('handle').dataset.name}/status/${post.id}`;
// 引用先の写真は、番号を -1, -2… として自分の写真と区別する。
const quotePics = post => el('div', {className: 'pics quoted'}, ...post.quote.media.map((media, index) => picture(media, post, -1 - index)));
const pics = post => el('div', {className: 'pics'}, ...post.media.map((media, index) => picture(media, post, index)));

function tile(post) {
  const item = el('li', {}, pics(post), el('time', {dateTime: post.time, textContent: post.time.slice(0, 10).replaceAll('-', '/')}));
  return item;
}

function view(post, index) {
  shots = posts.flatMap(p => [...(p.quote && state.view !== 'photo' ? p.quote.media.map((media, i) => ({post: p, media, i: -1 - i})) : []), ...p.media.map((media, i) => ({post: p, media, i}))]).filter(x => x.media.image && !x.media.gone);
  shot = shots.findIndex(x => x.post.id === post.id && x.i === index);
  history.replaceState({top: scrollY}, '');
  history.pushState({top: scrollY}, ''); // 「戻る」では、拡大だけを閉じる。
  $('viewer').showModal();
  draw();
}

function draw() {
  const {post, media, i} = shots[shot], quote = i < 0 && post.quote;
  const image = el('img', {src: media.image + '?name=large', alt: '投稿の画像'});
  image.onerror = () => $('shot').replaceChildren(el('p', {textContent: '画像を読み込めませんでした。'}));
  $('shot').replaceChildren(image);
  $('where').textContent = `${post.time.slice(0, 10).replaceAll('-', '/')}　このページの ${shot + 1} / ${shots.length}枚`;
  $('caption').replaceChildren(...(quote ? [`引用した @${quote.author} の投稿　`, ...rich(quote.text)] : rich(post.text)));
  $('open').href = quote ? quote.url : link(post);
  $('open').textContent = media.type === 'photo' ? 'Xで開く' : 'Xで動画を見る';
  $('before').disabled = shot === 0;
  $('after').disabled = shot === shots.length - 1;
}

function step(by) {
  if (!shots[shot + by]) return;
  shot += by;
  draw();
}

// 絵本のページ。空の色は投稿した時刻、挿絵は投稿の言葉で決める。
const ART = [['snowman', /雪|寒い|寒過ぎ|冬/], ['bear', /ぬいぐるみ|ぬい|くま|しろたん/], ['bowl', /らーめん|ラーメン|麺|ごはん|カレー|そば/],
  ['bass', /ベース|ライブ|バンド|スタジオ|レコーディング|演奏|ギター|譜面/], ['moon', /ねむ|眠|寝|夜|おやすみ/],
  ['game', /ゲーム|アプリ|AI|仕事|パソコン/], ['book', /絵本|漫画|マンガ|アニメ|映画|本屋/]];
// どのページも、上から 日付とページ番号・本文・写真・下の段（いいねなどと、外側の隅の小さな挿絵）の順で、場所を変えない。
function page(side, tone, time, sheet, pictures, foot, name, number) {
  return el('li', {className: `page ${side} ${tone}`}, time, sheet, el('div', {className: 'plate'}, ...pictures), foot, el('div', {className: 'base'}, scene(name)), el('span', {className: 'number', textContent: number}));
}

function sheet(post, i, left) {
  const [time, body] = row(post).children, hour = Number(post.time.slice(11, 13)), text = post.text.map(([part]) => part).join('');
  const number = count((state.page - 1) * 2 + i + 1);
  const plain = ['tree', 'cat', 'letter'], turn = Number(post.id.slice(-3));
  let name = ART.find(([, words]) => words.test(text))?.[0] || plain[turn % 3];
  if (name === left) name = plain[turn % 3] === left ? plain[(turn + 1) % 3] : plain[turn % 3]; // 左右に同じ絵を並べない。
  // 自分の写真が無ければ、引用の枠を写真の場所まで広げて、引用先の写真を大きく置く。両方あれば、引用の枠の中に小さく残す。
  const pictures = [...body.querySelectorAll(post.media.length ? ':scope > .pics' : '.pics')];
  const foot = body.querySelector('.foot');
  pictures.forEach(node => node.remove());
  foot.remove();
  const inner = el('div', {className: 'sheet', tabIndex: 0}, body);
  inner.setAttribute('role', 'group');
  inner.setAttribute('aria-label', `${number}ページ`);
  const node = page(i ? 'recto' : 'verso', hour < 5 || hour > 18 ? 'night' : hour < 10 ? 'morning' : hour < 16 ? 'day' : 'evening', time, inner, pictures, foot, name, number);
  node.classList.toggle('quoting', pictures.some(box => box.matches('.quoted')));
  return node;
}

function scene(name) {
  const art = el('img', {className: 'art', src: theme.art(name), alt: ''});
  art.dataset.art = name;
  return art;
}

function lay() {
  const pages = [];
  posts.forEach((post, i) => pages.push(sheet(post, i, pages[0]?.querySelector('.art').dataset.art)));
  if (pages.length === 1) pages.push(page('recto', 'last', el('time'), el('div', {className: 'sheet'}, el('p', {textContent: 'おしまい'})), [], el('div', {className: 'foot'}), 'bear', ''));
  return pages;
}

// 画面の持ち方。low はスマホを横にした見開き、thin はスマホを縦にした1ページずつ。
const low = () => matchMedia('(orientation:landscape) and (max-height:500px) and (min-width:560px) and (max-width:1024px)').matches;
const thin = () => matchMedia('(max-width:800px)').matches && !low();
const toShelf = () => scrollY + $('shelf').getBoundingClientRect().top - 4;

// ページをめくる音。最初に触ったときに用意し、4種類から前と違うものを選ぶ。
const sound = {on: localStorage.getItem('oto') !== 'off', files: null, buffers: [], last: -1, playing: null};
async function tune() { // 音は、人が触った後でないと出せない決まりになっている。
  if (!sound.on || state.view !== 'book') return;
  try {
    sound.context ||= new (window.AudioContext || window.webkitAudioContext)();
    if (sound.context.state !== 'running') sound.context.resume();
    sound.files ||= Promise.all([1, 2, 3, 4].map(async n => {
      const response = await fetch(`art/mekuru-${n}.mp3`);
      if (response.ok) sound.buffers.push(await sound.context.decodeAudioData(await response.arrayBuffer()));
    }));
    await sound.files;
  } catch { sound.files = null; } // 音が用意できなくても、めくれるようにする。
}
async function rustle() {
  if (!sound.on || !sound.context) return;
  if (!sound.buffers.length) await Promise.race([sound.files, wait(250)]);
  const {context, buffers} = sound;
  if (!buffers.length || context.state !== 'running') return;
  let pick = Math.floor(Math.random() * buffers.length);
  if (pick === sound.last) pick = (pick + 1) % buffers.length;
  sound.last = pick;
  sound.playing?.gain.setTargetAtTime(0, context.currentTime, .03); // 続けてめくったとき、前の音を重ねない。
  const source = context.createBufferSource(), volume = sound.playing = context.createGain();
  source.buffer = buffers[pick];
  source.playbackRate.value = .95 + Math.random() * .1;
  source.connect(volume).connect(context.destination);
  source.start();
}

// 長い文だけ、文字を少し小さくする。それでも入らなければ、ページの中で送る。
function fit(item) {
  const box = item.querySelector('.sheet');
  for (const size of low() ? [16, 15, 14, 13] : [20, 18, 17, 16, 15]) { // 最後は行間も詰め、写真を低くする。
    item.style.setProperty('--size', size + 'px');
    item.classList.toggle('tight', size < (low() ? 14 : 16));
    if (box.scrollHeight <= box.clientHeight) break;
  }
  box.onscroll = () => item.classList.toggle('long', box.scrollHeight - box.clientHeight - box.scrollTop > 4);
  box.onscroll();
}
const fitAll = () => $('list').querySelectorAll('.book>.page').forEach(fit);

// 紙を1枚めくる。めくり終わるまで、下に古いページの写しを残しておく。
// 閉じた本。読み込む間に置き、投稿がそろったら表紙を開く。
let tome = null, asked = null;
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
function place() {
  const list = $('list');
  Object.assign(tome.style, {left: list.offsetLeft + 'px', top: list.offsetTop + 'px', width: list.offsetWidth + 'px', height: (thin() ? Math.min(list.offsetHeight, innerHeight * .7, 520) : list.offsetHeight) + 'px'});
  tome.classList.toggle('thin', thin());
}
function shut(top) {
  leaveTome();
  $('list').replaceChildren();
  $('list').className = 'book';
  const front = el('div', {className: 'front'}, scene('hyoshi'), el('b', {}), el('p', {textContent: 'さがしています…'}));
  front.firstChild.className = '';
  tome = el('div', {id: 'tome', inert: true}, el('div', {className: 'brim'}), el('div', {className: 'lid'}, front, el('div', {className: 'inside'})));
  tome.setAttribute('aria-hidden', 'true');
  $('shelf').append(tome);
  place();
  aim(top);
}
function aim(top) { // 閉じた本が画面に収まる所まで送る。
  if (low()) scrollTo(0, toShelf());
  else if (top !== undefined) scrollTo(0, top);
}
function leaveTome() {
  tome?.remove();
  tome = null;
  $('list').getAnimations().forEach(move => move.cancel());
}
function openTome() {
  const mine = tome, [brim, lid] = tome.children, single = thin(), timing = {duration: 1300, easing: 'cubic-bezier(.5,.05,.25,1)', fill: 'both'};
  place();
  if (!single) { // 表紙の裏には、開いた後の左半分をそのまま写しておく。開き終わると、下の本物と重なる。
    const copy = $('list').cloneNode(true);
    copy.querySelectorAll('img').forEach(image => { image.loading = 'eager'; image.decoding = 'sync'; });
    lid.lastChild.append(copy);
  }
  mine.classList.add('open');
  rustle();
  const slide = [{transform: 'translateX(-25%)'}, {transform: 'none'}];
  if (!single) {
    mine.animate(slide, timing);
    $('list').animate(slide, timing);
    $('list').animate([{clipPath: 'inset(-60px -60px -60px 50%)'}, {clipPath: 'inset(-60px -60px -60px 50%)'}], timing); // 左半分は、表紙が開き終わるまで見せない。
  }
  brim.animate([{opacity: 1}, {opacity: 0}], {...timing, duration: 700});
  if (single) lid.animate([{opacity: 1, offset: .6}, {opacity: 0}], timing);
  lid.animate([{transform: 'rotateY(0)'}, {transform: `rotateY(${single ? -110 : -180}deg)`}], timing).finished.then(() => { if (tome === mine) leaveTome(); }, () => {});
}

const STRIPS = 12;
function flip(old, by) {
  leaveTome();
  $('list').querySelectorAll('.leaf,.stay,.cast').forEach(node => node.remove());
  rustle();
  if (old.length < 2 || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  if (thin()) return $('list').animate([{transform: `translateX(${by > 0 ? 40 : -40}px)`, opacity: .3}, {}], {duration: 260, easing: 'ease-out'});
  const fresh = [...$('list').children].map(node => node.cloneNode(true));
  const [front, back, stay] = by > 0 ? [old[1], fresh[0], old[0]] : [old[0], fresh[1], old[1]];
  const side = by > 0 ? 'right' : 'left';
  const other = by > 0 ? 'left' : 'right', copies = [];
  const paper = page => {
    const copy = el('div', {className: page.className}, ...[...page.childNodes].map(node => node.cloneNode(true)));
    copy.style.cssText = page.style.cssText;
    copy.querySelectorAll('img').forEach(image => { image.loading = 'eager'; image.decoding = 'sync'; });
    copies.push([copy, page.top || 0]);
    return copy;
  };
  const cover = (className, ...nodes) => { const node = el('li', {className, inert: true}, ...nodes); node.setAttribute('aria-hidden', 'true'); return node; };
  // 紙を縦に細く分け、とじ目の側から順につなぐ。1本ずつ少し曲げると、厚い紙がしなって見える。
  const wide = $('list').querySelector('.page').getBoundingClientRect().width, slim = wide / STRIPS, strips = [];
  const face = (page, className, i) => {
    const copy = paper(page);
    copy.style.width = wide + 'px';
    copy.style.left = (page.matches('.recto') ? -i * slim : (i + 1) * slim + 1 - wide) + 'px';
    return el('div', {className: 'face ' + className}, copy);
  };
  for (let i = 0; i < STRIPS; i++) {
    strips.push(el('div', {className: 'strip'}, face(front, 'front', i), face(back, 'back', i)));
    if (i) strips[i - 1].append(strips[i]);
  }
  strips.at(-1).append(el('div', {className: 'rim'}));
  const leaf = cover('leaf ' + side, strips[0]), under = cover('stay ' + other, paper(stay)), shades = [cover('cast ' + side), cover('cast ' + other)];
  leaf.style.setProperty('--strip', slim + 'px');
  $('list').append(under, ...shades, leaf);
  for (const [copy, top] of copies) if (top) copy.querySelector('.sheet').scrollTop = top; // 送った長文を先頭へ戻さない。
  // 指でつまんだ外側が先に持ち上がり、後半は空気に押されて外側が遅れる。
  const times = Array.from({length: 31}, (_, n) => n / 30), timing = {duration: 950, fill: 'forwards'};
  const base = t => 180 * (t < .5 ? 2 ** 1.4 * t ** 2.4 : 1 - 2 ** 1.4 * (1 - t) ** 2.4), bend = t => (66 * Math.sin(2 * Math.PI * t) + 26 * Math.sin(Math.PI * t) ** 2) / STRIPS, way = by > 0 ? -1 : 1;
  const cos = degree => Math.cos(degree * Math.PI / 180), night = theme.now === 'yoru' ? 1.5 : 1;
  const run = strips[0].animate(times.map(t => ({transform: `rotateY(${way * base(t)}deg)`})), timing);
  const joint = times.map(t => ({transform: `rotateY(${way * bend(t)}deg)`}));
  strips.forEach((strip, i) => {
    if (i) strip.animate(joint, timing);
    const angle = t => Math.min(180, base(t) + i * bend(t)), dim = page => page.matches('.verso') ? .4 * night : .2 * night; // 光は左上から当たる。
    strip.children[0].animate(times.map(t => ({'--dim': dim(front) * (1 - cos(angle(t)))})), timing);
    strip.children[1].animate(times.map(t => ({'--dim': dim(back) * (1 + cos(angle(t)))})), timing);
  });
  shades[0].animate(times.map(t => ({opacity: .5 * Math.max(0, cos(base(t)))})), timing);
  shades[1].animate(times.map(t => ({opacity: .55 * Math.max(0, -cos(base(t))) * Math.min(1, (1 - t) * 8)})), timing);
  run.finished.then(() => [leaf, under, ...shades].forEach(node => node.remove()), () => {});
}

const turn = by => { const page = Number(state.page) + by; if (page >= 1 && page <= pages()) change({page: String(page)}); };

function row(post) {
  const url = link(post);
  const [date, clock] = post.time.split('T');
  const [year, month, day] = date.split('-').map(Number);
  const week = '日月火水木金土'[new Date(year, month - 1, day).getDay()];
  const body = el('div', {className: 'post'});
  if (post.reply_to) body.append(el('p', {className: 'to', textContent: post.reply_to.toLowerCase() === $('handle').dataset.name?.toLowerCase() ? '自分の投稿への返信' : `@${post.reply_to} への返信`}));
  if (post.text.length) body.append(el('div', {className: 'text'}, ...rich(post.text)));
  if (post.quote) {
    const from = `@${post.quote.author} の投稿を引用`, words = post.quote.text.length;
    const box = el('div', {className: 'quote'}, el('p', {className: 'to'}, words ? from : el('a', {href: post.quote.url, target: '_blank', rel: 'noreferrer', textContent: from})), ...(words ? [el('div', {className: 'text'}, ...rich(post.quote.text))] : []));
    if (post.quote.media.length) box.append(quotePics(post));
    body.append(box);
  }
  if (post.media.length) body.append(pics(post));
  const foot = el('div', {className: 'foot'});
  for (const [label, value] of [['いいね', post.likes], ['リポスト', post.reposts], ['返信', post.replies], ['表示', post.views]])
    foot.append(el('span', {className: value === null ? 'none' : ''}, el('span', {textContent: label}), el('b', {textContent: value === null ? '–' : count(value)})));
  foot.append(el('a', {href: url, target: '_blank', rel: 'noreferrer', textContent: 'Xで開く'}));
  body.append(foot);
  return el('li', {}, el('time', {dateTime: post.time}, el('b', {textContent: `${year}/${month}/${day}`}), `${week}曜 ${clock}`), body);
}

function fold(item) {
  const text = item.querySelector('.post > .text');
  if (!text || text.offsetHeight < 420 || text.querySelector('mark')) return;
  item.classList.add('long');
  const open = el('button', {type: 'button', className: 'more', textContent: '全文を表示'});
  open.onclick = () => { item.classList.remove('long'); open.remove(); };
  text.after(open);
}

function periods(months) {
  const years = new Map();
  for (let year = span[0]; year <= span[1]; year++) years.set(String(year), 0); // 該当がない年も残して、並びを動かさない。
  for (const [month, n] of months) years.set(month.slice(0, 4), (years.get(month.slice(0, 4)) || 0) + n);
  const chosen = state.period.slice(0, 4);
  if (chosen && !years.has(chosen)) years.set(chosen, 0);
  const most = Math.max(1, ...years.values());
  const button = (className, period, ...children) => {
    const node = el('button', {type: 'button', className}, ...children);
    node.dataset.period = period;
    node.setAttribute('aria-pressed', state.period === period);
    node.onclick = () => change({period: state.period === period ? (period.length > 4 ? chosen : '') : period});
    return node;
  };
  const number = n => el('span', {className: 'n', textContent: count(n)});
  const nodes = [button('all', '', 'すべての期間', number([...years.values()].reduce((a, b) => a + b, 0)))];
  for (const [year, n] of [...years].sort((a, b) => b[0] - a[0])) {
    const bar = el('span', {className: 'bar'});
    bar.style.setProperty('--w', n / most * 100 + '%');
    const node = button('year', year, year, bar, number(n));
    node.disabled = !n && year !== chosen;
    nodes.push(node);
    if (year !== chosen) continue;
    const found = new Map(months);
    nodes.push(el('div', {className: 'months'}, ...Array.from({length: 12}, (_, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      const node = button('month', key, `${i + 1}月`, number(found.get(key) || 0));
      node.disabled = !found.has(key) && state.period !== key;
      return node;
    })));
  }
  if (!chosen) nodes.push(el('p', {className: 'noyear', textContent: '年を選ぶと、月ごとに絞れます'})); // 絵本で、月の段の高さを保つ。
  const focused = document.activeElement?.dataset?.period, left = $('periods').scrollLeft;
  $('periods').replaceChildren(...nodes);
  $('periods').scrollLeft = left;
  const picked = $('periods').querySelector('[aria-pressed=true]');
  if ((thin() || low()) && picked) $('periods').scrollLeft = picked.offsetLeft - $('periods').offsetLeft - 60;
  if (!thin() && !low() && picked) { // 選んだ年と月の欄が枠の外に隠れないようにする。
    const box = $('periods'), year = box.querySelector(`[data-period="${chosen}"]`) || picked;
    const start = year.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop, end = (box.querySelector('.months') || year).getBoundingClientRect().bottom - year.getBoundingClientRect().top + start;
    if (end > box.scrollTop + box.clientHeight) box.scrollTop = Math.min(start, end - box.clientHeight + 8);
    if (start < box.scrollTop) box.scrollTop = start;
  }
  if (focused !== undefined) $('periods').querySelector(`[data-period="${focused}"]`)?.focus({preventScroll: true});
}

function ending() {
  const end = $('end');
  end.className = 'box';
  end.hidden = !!total;
  if (total) return;

  const narrowed = state.period || state.kind !== 'all' || state.media;
  end.replaceChildren(scene('sorry'), el('p', {className: 'none', textContent: '該当する投稿がありません'}),
    narrowed ? el('button', {type: 'button', textContent: state.kind === 'post' && !state.period && !state.media ? '返信も含めて探す' : '期間と種類の絞り込みを外す', onclick: () => change({...NARROW, kind: 'all', q: state.q})})
      : el('button', {type: 'button', textContent: '検索の言葉を消す', onclick: () => { change({q: ''}); $('q').focus(); }}));
}

function heading() {
  const [year, month] = state.period.split('-');
  const names = [year && year + '年' + (month ? Number(month) + '月' : ''), state.q && `「${state.q}」`,
    {all: '投稿と返信', reply: '返信だけ'}[state.kind], state.media && state.view !== 'photo' && '画像・動画つき'].filter(Boolean);
  const from = (state.page - 1) * size();
  $('total').replaceChildren(names.length ? el('i', {textContent: names.join('・'), title: names.join('・')}) : '', el('b', {textContent: `${count(total)}件`}),
    total > size() ? el('span', {textContent: `${count(from + 1)}〜${count(from + posts.length)}件目`}) : '');
  $('clear').hidden = !names.length;
}

function pager() {
  const last = pages(), now = Number(state.page);
  $('pager').hidden = last < 2;
  const go = (page, text, props = {}) => el('button', {type: 'button', textContent: text, onclick: () => change({page: String(page)}), ...props});
  const nodes = [go(now - 1, '前へ', {disabled: now === 1, className: 'side'})];
  let previous = 0;
  for (const page of [...new Set([1, now - 2, now - 1, now, now + 1, now + 2, last])].filter(p => p >= 1 && p <= last).sort((a, b) => a - b)) {
    if (page - previous > 1) nodes.push(el('span', {textContent: '…'}));
    const node = go(page, count(page), {className: 'number', ariaLabel: `${page}${state.view === 'book' ? '見開き目' : 'ページ目'}`});
    if (page === now) node.setAttribute('aria-current', 'page');
    nodes.push(node);
    previous = page;
  }
  const jump = el('input', {type: 'number', min: 1, max: last, value: now, ariaLabel: '移動するページ'});
  jump.onchange = () => change({page: String(Math.min(last, Math.max(1, Math.floor(jump.value) || now)))});
  nodes.push(el('label', {className: 'jump'}, jump, `/ ${count(last)}${state.view === 'book' ? '見開き' : 'ページ'}`), go(now + 1, '次へ', {disabled: now === last, className: 'side'}));
  $('pager').replaceChildren(...nodes);
}

const search = signal => api('/api/search?' + new URLSearchParams({q: state.q, period: state.period, kind: state.kind, sort: state.sort,
  media: state.view === 'photo' ? 'live' : state.media, limit: size(), offset: (state.page - 1) * size()}), null, signal);

let settle = true;
async function load(top, by = 0) {
  request?.abort();
  const mine = request = new AbortController();
  const paging = $('pager').contains(document.activeElement);
  $('list').setAttribute('aria-busy', 'true');
  $('end').hidden = true; // 前の「該当なし」を、次の検索中に残さない。
  // 初めて開くときと、言葉を変えて探すときは、閉じた本から始める。
  if (state.view === 'book' && !by && !calm() && (asked !== state.q || $('list').className !== 'book')) {
    if (!tome || tome.matches('.open')) shut(top);
    else { place(); aim(top); } // もう閉じた本が出ていれば、そのまま使う。
  }
  asked = state.q;
  let shown = 0;
  const show = () => { shown = performance.now(); $('loading').hidden = false; };
  const timer = setTimeout(show, by ? 250 : 0); // ページをめくるときは、遅いときだけ出す。
  try {
    const data = await search(mine.signal);
    clearTimeout(timer);
    if (shown) await wait(450 - (performance.now() - shown)); // 一瞬だけ光って消えないようにする。
    if (mine !== request) return;
    total = data.total;
    if (state.page > pages()) { // 絞り込みや削除でページが減ったとき。
      state.page = String(pages());
      writeUrl(true);
      return load(top);
    }
    const old = by && $('list').className === 'book' ? [...$('list').children].filter(node => node.matches('.page')).map(node => Object.assign(node.cloneNode(true), {top: node.querySelector('.sheet').scrollTop})) : [];
    posts = data.items;
    $('list').className = {photo: 'photos', book: posts.length ? 'book' : ''}[state.view] || '';
    $('list').replaceChildren(...(state.view === 'book' ? posts.length ? lay() : [] : posts.map(state.view ? tile : row)));
    $('prev').hidden = $('next').hidden = state.view !== 'book' || !total;
    $('prev').disabled = state.page === '1';
    $('next').disabled = Number(state.page) === pages();
    if (!state.view) [...$('list').children].forEach(fold);
    heading();
    periods(data.months);
    ending();
    pager();
    $('list').style.setProperty('--read', pages() > 1 ? (state.page - 1) / (pages() - 1) : .5); // 左右の紙の束の厚み。
    fitAll(); // 本の幅と高さが決まってから測る。
    if (tome && !(state.view === 'book' && total)) leaveTome();
    if (tome && !tome.matches('.open')) openTome(); // まだ閉じていれば開く。
    else if (by) flip(old, by);
    if (settle && state.view === 'book') $('list').focus({preventScroll: true}); // すぐ左右キーでめくれるように。
    settle = false;
    if (state.view === 'book' && total && low()) top = toShelf();
    if (by && thin()) top = scrollY + $('shelf').getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pinned')) - 16;
    if (top !== undefined) scrollTo(0, top);
    if (paging) $('list').focus({preventScroll: true});
    fill(mine);
  } catch (error) {
    if (error.name === 'AbortError' || mine !== request) return;
    $('end').hidden = false;
    $('end').className = 'box';
    $('end').replaceChildren(el('p', {textContent: error.message}), el('button', {type: 'button', textContent: 'もう一度試す', onclick: () => load(top)}));
    leaveTome();
    $('list').replaceChildren();
    $('pager').hidden = $('prev').hidden = $('next').hidden = true;
  } finally {
    clearTimeout(timer);
    if (mine === request) { $('list').removeAttribute('aria-busy'); $('loading').hidden = true; }
  }
}

// 画像の場所を取得中の投稿は、届いたものから画像の部分だけを差し替える。
async function fill(mine) {
  const waiting = post => post.media.some(media => !media.image && !media.gone);

  if (mine === request) posts.forEach((post, i) => {
    for (const node of $('list').children[i].querySelectorAll('.wait'))
      node.replaceWith(el('a', {className: 'gone', href: link(post), target: '_blank', rel: 'noreferrer', textContent: 'まだ取れていません。Xで見る'}));
  });
}

function change(next) {
  const same = Object.keys(next).every(key => state[key] === next[key]);
  if (same) return;
  // 一覧と絵本を切り替えても、いま見ている投稿の近くを開く。
  const near = 'view' in next && next.view !== 'photo' && state.view !== 'photo' ? Math.floor((state.page - 1) * size() / size(next.view)) + 1 : 1;
  const by = state.view === 'book' && next.page ? next.page - state.page : 0;
  Object.assign(state, {page: String(near)}, next);
  writeUrl(!!by); // めくるたびに「戻る」の履歴を増やさない。
  if ('q' in next) $('q').value = state.q;
  controls();
  pin();
  load(by ? undefined : next.view === 'book' ? start() : Math.min(scrollY, start()), by);
}

// 検索欄だけが上に残るように、見出しの高さぶん隠して固定する。
const pinned = () => parseFloat(getComputedStyle(document.querySelector('header')).top) || 0;
const start = () => document.querySelector('.body').offsetTop - document.querySelector('header').offsetHeight - pinned();
function pin() {
  const header = document.querySelector('header');
  header.style.top = -$('form').offsetTop + 'px';
  document.documentElement.style.setProperty('--pinned', header.offsetHeight + pinned() + 'px');
}

let polling, filling = false;


function problem(error) {
  $('state').textContent = error.message;
  $('state').className = 'bad';
  
}



$('form').onsubmit = event => {
  event.preventDefault();
  const q = $('q').value.trim();
  settle = true;
  if (q === state.q) load(); else change({q}); // 同じ言葉でも、押したら探し直す。
};
$('kind').onchange = () => change({kind: $('kind').value});
$('sort').onchange = () => change({sort: $('sort').value});
$('media').onchange = () => change({media: $('media').checked ? '1' : ''});

$('clear').onclick = () => change({...NARROW});
$('asList').onclick = () => change({view: ''});
$('asPhoto').onclick = () => change({view: 'photo'});
$('asBook').onclick = () => { settle = true; change({view: 'book'}); };
$('prev').onclick = () => turn(-1);
$('next').onclick = () => turn(1);
let touch;
$('shelf').addEventListener('touchstart', event => { touch = event.touches.length === 1 ? event.touches[0] : null; }, {passive: true});
$('shelf').addEventListener('touchend', event => {
  if (!touch || state.view !== 'book') return;
  const x = event.changedTouches[0].clientX - touch.clientX, y = event.changedTouches[0].clientY - touch.clientY;
  if (Math.abs(x) > 60 && Math.abs(y) < 50) turn(x < 0 ? 1 : -1);
}, {passive: true});
$('before').onclick = () => step(-1);
$('after').onclick = () => step(1);
$('closeViewer').onclick = () => history.back();
$('viewer').oncancel = event => { event.preventDefault(); history.back(); };
$('viewer').onclick = event => { if (event.target === $('viewer') || event.target === $('shot')) history.back(); };
addEventListener('keydown', event => {
  if ($('viewer').open) return event.key === 'ArrowLeft' ? step(-1) : event.key === 'ArrowRight' ? step(1) : undefined;
  if (state.view === 'book' && /^Arrow(Left|Right)$/.test(event.key) && !event.target.matches('input,select') && !document.querySelector('dialog[open]')) return turn(event.key === 'ArrowLeft' ? -1 : 1);
  if (event.key !== '/' || event.target.matches('input,select') || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  $('q').select();
});
addEventListener('popstate', event => {
  if ($('viewer').open) return $('viewer').close();
  clearTimeout(saving);
  readUrl();
  load(event.state?.top || 0);
});
let saving;
addEventListener('scroll', () => { // 「進む」と再読み込みでも、読んでいた位置に戻す。
  clearTimeout(saving);
  saving = setTimeout(() => { if (!$('list').hasAttribute('aria-busy')) history.replaceState({top: scrollY}, ''); }, 150);
}, {passive: true});
let lying = low();
addEventListener('resize', () => {
  pin();
  $('list').querySelectorAll('.leaf,.stay,.cast').forEach(node => node.remove());
  if (tome) tome.matches('.open') ? leaveTome() : place();
  fitAll();
  if (low() !== lying && (lying = low()) && state.view === 'book' && total) scrollTo(0, toShelf()); // 横に持ち替えたら、本を画面に合わせる。
});
$('sound').setAttribute('aria-pressed', sound.on);
$('sound').onclick = () => {
  sound.on = !sound.on;
  localStorage.setItem('oto', sound.on ? 'on' : 'off');
  $('sound').setAttribute('aria-pressed', sound.on);
  tune().then(rustle); // 入れたときに、どんな音か分かるように1回鳴らす。
};
for (const name of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(name, tune, {capture: true, passive: true});

for (const name of ['hyoshi', 'sorry', 'bear', 'tree', 'cat', 'letter', ...ART.map(([name]) => name)]) new Image().src = theme.art(name); // めくる途中で絵が遅れて出ないように、先に読む。
readUrl();
pin();
if (state.view === 'book' && !calm()) { // 件数や投稿を読み終える前から、閉じた本を見せる。
  $('q').focus({preventScroll: true}); // autofocus に任せると、後から画面が上へ戻される。
  shut(history.state?.top ?? start());
}
refresh().then(() => { load(history.state?.top ?? (state.view === 'book' ? start() : undefined));  }).catch(error => { problem(error); load(); });
