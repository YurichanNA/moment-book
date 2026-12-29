const ctx = () => SillyTavern.getContext();
const who = () => ctx().characters[ctx().characterId]?.avatar;
let busy = false;
// ลูกเล่น: ความสัมพันธ์ + การ์ด + โทรศัพท์เขา (เก็บแยกตามบอท ไม่แทรกเข้าแชท)
const CARDS = [
  ['⚪ N', 60, 'a small everyday thought {{char}} had about {{user}}'],
  ['🔵 R', 28, 'a moment with {{user}} that {{char}} secretly keeps replaying'],
  ['🟣 SR', 10, 'something {{char}} wants to do with {{user}} but has not dared to say'],
  ['🌟 SSR', 2, 'the deepest hidden feeling {{char}} has about {{user}}, as an unsent letter'],
];
const APPS = {
  msg: ['💬', 'ข้อความ', 'recent text message threads with several contacts, including an unsent draft to {{user}}'],
  note: ['📝', 'บันทึก', 'private notes and to-do lists'],
  wallet: ['👛', 'กระเป๋าเงิน', 'the balance and recent transactions, in a currency that fits the setting'],
  web: ['🧭', 'ค้นหา', 'recent searches or things recently looked up'],
  map: ['📍', 'ที่ไปมา', 'places visited recently, with times'],
};
let tab = '', view = null;
const box = () => (((ctx().extensionSettings.dreamPhone ??= {}))[who()] ??= { dreams: [], phone: {} });
function renderFun() {
  const el = $('#dp .mb-fun').empty();
  if (!tab || !who()) return;
  const btn = (label, fn) => $('<button>').text(label).prop('disabled', busy).on('click', fn);
  const data = box();
  if (tab === 'rel') return renderRel(el, data, btn);
  const row = $('<div class="mb-grid">').appendTo(el);
  if (tab === 'dream') [1, 2, 3].forEach(() => row.append(btn('🎴\nเลือกใบนี้', draw)));
  else Object.entries(APPS).forEach(([k, a]) => row.append(btn(`${a[0]}\n${a[1]}`, () => app(k))));
  if (busy) el.append($('<div class="mb-out">').text('…กำลังเปิดดู'));
  else if (view) {
    el.append($('<div class="mb-out">').text(`${view.title}\n\n${view.text}`));
    if (view.app) el.append(btn('🔄 อัปเดต', () => app(view.app, true)));
  }
  if (tab === 'dream' && data.dreams.length) {
    const old = $('<details><summary>การ์ดที่สะสม</summary></details>').appendTo(el);
    data.dreams.forEach((d) => old.append(btn(d.title, () => { view = d; renderFun(); })));
  }
}
async function generate(quietPrompt, done) {
  busy = true;
  view = null;
  renderFun();
  try {
    const out = (await ctx().generateQuietPrompt({ quietPrompt }))?.trim();
    if (out) done(out);
    else toastr.warning('บอทไม่ได้ตอบ ลองอีกครั้งนะ');
  } catch (e) {
    console.error(e);
    toastr.error('เปิดไม่สำเร็จ ลองอีกครั้งนะ');
  }
  busy = false;
  ctx().saveSettingsDebounced();
  renderFun();
}
function draw() {
  const id = who(), data = box();
  let n = Math.random() * 100;
  const [rank, , desc] = CARDS.find((c) => (n -= c[1]) < 0) || CARDS[0];
  generate(ctx().substituteParams(`[Pause the roleplay. Write a collectible card: ${desc}. Base it on what really happened in the chat and match the current closeness, in character. In Thai: a short title on the first line, then 2-4 sentences. It does not change the story.]`), (text) => {
    const d = { title: `${rank} · ${text.split('\n')[0].replace(/[#*]/g, '').slice(0, 40)}`, text };
    data.dreams.unshift(d);
    if (who() === id) view = d;
  });
}
function analyze() {
  const data = box(), old = data.rel;
  generate(ctx().substituteParams(`[Pause the roleplay. Honestly assess the relationship between {{char}} and {{user}} from what has happened in the chat; do not flatter. Reply with only one JSON object: {"status":"short label","view":"how {{char}} sees {{user}}, first person, 2 sentences","like":0-100,"trust":0-100,"jealous":0-100,"events":["important events, oldest first, max 8"],"memories":["details {{char}} remembers about {{user}}, max 6"]}. All text in Thai. Previous assessment, keep its events and change scores only when the story justifies it: ${JSON.stringify(old || null)}]`), (out) => {
    const x = JSON.parse(out.match(/\{[\s\S]*\}/)[0]);
    const score = (v) => Math.max(0, Math.min(100, Math.round(+v) || 0));
    const many = (v) => (Array.isArray(v) ? v.map(String) : []);
    data.rel = { status: String(x.status || ''), view: String(x.view || ''), like: score(x.like), trust: score(x.trust), jealous: score(x.jealous), events: many(x.events), memories: many(x.memories) };
    data.before = old;
  });
}
function renderRel(el, data, btn) {
  const x = data.rel;
  el.append(btn(x ? '🔄 อัปเดตความสัมพันธ์' : '💞 ดูความสัมพันธ์ของเรา', analyze));
  if (busy) return el.append($('<div class="mb-out">').text('…กำลังทบทวนเรื่องของเรา'));
  if (!x) return;
  const out = $('<div class="mb-out">').appendTo(el);
  const line = (text) => $('<div>').text(text).appendTo(out);
  line(`สถานะ: ${x.status}`);
  line(`💭 ${x.view}`);
  [['like', '💗 ชอบ'], ['trust', '🤝 ไว้ใจ'], ['jealous', '🔥 หึง']].forEach(([k, label]) => {
    const diff = data.before ? x[k] - data.before[k] : 0;
    line(`${label} ${x[k]}/100${diff ? ` (${diff > 0 ? '+' : ''}${diff})` : ''}`);
    $('<progress max="100">').val(x[k]).appendTo(out);
  });
  [['🕰️ เหตุการณ์สำคัญ', x.events], ['🧠 สิ่งที่เขาจำได้', x.memories]].forEach(([head, items]) => {
    if (!items.length) return;
    $('<b>').text(head).appendTo(out);
    items.forEach((t) => line(`• ${t}`));
  });
}
function app(k, fresh) {
  const id = who(), data = box(), [icon, name, desc] = APPS[k];
  const show = () => { view = { title: `${icon} ${name}`, text: data.phone[k], app: k }; };
  if (data.phone[k] && !fresh) { show(); return renderFun(); }
  generate(ctx().substituteParams(`[Pause the roleplay. Show what is on {{char}}'s phone, or its in-world equivalent: ${desc}. In Thai, short plain-text list, consistent with {{char}} and the story so far. No commentary.]`), (text) => {
    data.phone[k] = text;
    if (who() === id) show();
  });
}
function open() {
  if ($('#dp').length) return;
  if (!who()) return toastr.info('เปิดแชทกับบอทก่อนนะ');
  $(document.documentElement).append(`<div id="dp">
    <div class="mb-top"><b>💞 เรื่องของเรา</b><button class="mb-x" aria-label="ปิด">✕</button></div>
    <div class="mb-tabs"><button data-tab="rel">💞 ความสัมพันธ์</button><button data-tab="dream">🎴 การ์ด</button><button data-tab="phone">📱 โทรศัพท์เขา</button></div>
    <div class="mb-fun"></div></div>`);
  $('#dp .mb-x').on('click', () => $('#dp').remove());
  $('#dp .mb-tabs button').on('click', function () {
    tab = this.dataset.tab;
    view = null;
    renderFun();
  });
  tab ||= 'rel';
  renderFun();
}
const CSS = `
#dp{position:fixed;left:8px;right:8px;top:calc(48px + env(safe-area-inset-top,0px));height:max-content;max-height:calc(100dvh - 130px);overflow-y:auto;max-width:400px;margin:auto;z-index:31000;box-sizing:border-box;padding:12px;border-radius:22px;background:var(--SmartThemeBlurTintColor,#2b2230);border:3px double var(--SmartThemeQuoteColor,#d9a0b5);color:var(--SmartThemeBodyColor,#eee)}
#dp button{color:inherit;background:var(--SmartThemeBlurTintColor,#2b2230);border:1px solid var(--SmartThemeQuoteColor,#d9a0b5);border-radius:14px;padding:6px 10px;margin:0}
#dp .mb-top{display:flex;justify-content:space-between;align-items:center}
#dp .mb-out progress{width:100%;accent-color:var(--SmartThemeQuoteColor,#d9a0b5)}
#dp .mb-out b{display:block;margin-top:8px}
#dp .mb-tabs,#dp .mb-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}
#dp .mb-grid button{white-space:pre-line;min-height:64px}
#dp .mb-out{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0;padding:10px;border:1px solid var(--SmartThemeQuoteColor,#d9a0b5);border-radius:14px;font-size:14px}
#dp details button{display:block;width:100%;margin-top:4px}
`;
jQuery(() => {
  $('head').append(`<style>${CSS}</style>`);
  $('#extensionsMenu').append('<div id="dp_open" class="list-group-item flex-container flexGap5 interactable" tabindex="0">💞 <span>เรื่องของเรา</span></div>');
  $('#dp_open').on('click', () => setTimeout(open, 50));
  ctx().eventSource.on(ctx().eventTypes.CHAT_CHANGED, () => { view = null; $('#dp').remove(); });
});
