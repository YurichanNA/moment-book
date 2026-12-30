const ctx = () => SillyTavern.getContext();
const who = () => ctx().characters[ctx().characterId]?.avatar;
const state = () => {
  const s = (ctx().extensionSettings.momentBook ??= {});
  s.items ??= [];
  s.thoughts ??= {};
  return s;
};
const box = () => (((ctx().extensionSettings.dreamPhone ??= {}))[who()] ??= { dreams: [], phone: {} });
const save = () => ctx().saveSettingsDebounced();

const KINDS = { song: '🎵 เพลง', image: '🖼️ ภาพ', type: '💘 สเปก', fix: '✏️ อยากให้ปรับ', fav: '⭐ ฉากโปรด' };
const HELP = {
  song: ['เพลงที่ฟังแล้วนึกถึงเรื่องของเรา บอทจะสร้างโมเม้นตามอารมณ์เพลง (บอทไม่ได้ยินเพลง ต้องบอกอารมณ์ด้วย)', 'เช่น Die With A Smile อยากได้ฉากกอดกันแบบไม่อยากปล่อย'],
  image: ['ภาพในหัวที่อยากให้เกิดขึ้นจริงในเรื่อง', 'เช่น เขาซบไหล่เราบนรถไฟตอนเย็น'],
  type: ['นิสัยหรือการกระทำที่เราชอบ อยากเห็นจากเขา', 'เช่น ปากแข็งแต่แอบเป็นห่วง'],
  fix: ['สิ่งที่บอททำแล้วเราไม่ชอบ ข้อนี้ส่งให้บอททุกรอบ', 'เช่น เลิกถอนหายใจบ่อย ๆ'],
  fav: ['ฉากที่เคยเกิดแล้วชอบมาก อยากได้บรรยากาศแบบนั้นอีก', 'เช่น ตอนเขาเดินมาส่งกลางฝน'],
};
const QUICK = { 'หึง': 'มีเรื่องให้เขาหึง', 'อ้อน': 'มีจังหวะอ้อนกันใกล้ชิด', 'ดูแลตอนป่วย': 'เรามีอาการไม่สบาย เปิดโอกาสให้เขาดูแล', 'ง้อ': 'เขาหาทางง้อเรา' };
const EVENTS = ['จู่ๆ ฝนก็ตกหนัก', 'ไฟดับกะทันหัน', 'มีคนรู้จักของเขาเข้ามาทัก', 'เจอลูกแมวหลงทาง', 'รถเที่ยวสุดท้ายหมดแล้ว'];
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
const TABS = { next: ['🤫', 'กระซิบ'], list: ['📝', 'ลิสต์'], rel: ['💞', 'เรา'], dream: ['🎴', 'การ์ด'], phone: ['📱', 'มือถือเขา'] };

let busy = false, tab = 'next', view = null, picked = null, armed = '';
let pal = '', big = false, adding = '', removing = false;
const unseen = new Set();
// pal = ตัวละครที่กำลังดู ('' = ตัวหลักของการ์ดบอท)
const mainName = () => ctx().characters[ctx().characterId]?.name || 'เขา';
const person = (n = pal) => {
  const d = box();
  if (!n) return d;
  return ((d.people ??= Object.create(null))[n] ??= { phone: {} });
};
const names = () => ['', ...Object.keys(box().people || {})];
const fill = (text, n = pal) => ctx().substituteParams(n ? text.replaceAll('{{char}}', () => n) : text);
function chooser(body) {
  if (names().length < 2) return;
  const row = el('div', 'mb-chips').appendTo(body);
  names().forEach((n) => row.append(btn(n || mainName(), () => { pal = n; view = null; render(); }).attr('aria-pressed', n === pal)));
}
function goto(t, restore) {
  tab = t;
  big = false;
  if (!$('#mb').length) open();
  restore?.();
  unseen.delete(t);
  render();
}
function notify(t, text, restore) {
  if (tab !== t || !$('#mb').length) unseen.add(t);
  navigator.vibrate?.(80);
  const id = who();
  toastr.success(`${text} แตะเพื่อดู`, 'สมุดโมเม้น', { timeOut: 7000, onclick: () => { if (who() === id) goto(t, restore); } });
}
let job = '', reveal = false, editing = null, deleting = null, draft = '', draftKind = 'song';

/* ---------- ส่งข้อมูลให้บอท ---------- */
const readable = () => state().items.filter((x) => x.read && (!x.who || x.who === who()));
const format = (items) => items.map((x) => `- ${KINDS[x.kind]}: ${x.text}`).join('\n');

// สุ่มหยิบใหม่ (ข้อ "อยากให้ปรับ" ส่งทุกรอบเสมอ)
function reroll() {
  const pool = readable().filter((x) => x.kind !== 'fix');
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  picked = new Set(pool.slice(0, state().pick || pool.length));
}

function inject() {
  const s = state();
  if (!picked) reroll();
  const l = format(readable().filter((x) => x.kind === 'fix' || picked.has(x)));
  const wish = s.next || s.sent;
  let prompt = l ? `[Moments and traits {{user}} would enjoy. Actively create these moments: when the scene allows, move one of them forward and build on what already happened, staying in character. Items labelled อยากให้ปรับ are corrections to follow. Do not mention this list.\n${l}]` : '';
  if (s.own !== false) prompt += `\n[Write only {{char}} and other non-player characters. Never write {{user}}'s words, actions, thoughts or feelings. Stop where {{user}} needs to respond.]\n[Avoid reusing sentence patterns, gestures and openings from your recent replies. Add something new to the scene each time.]`;
  if (s.inline) prompt += `\n[In each reply, blend {{char}}'s private unspoken thoughts into the narration, written in *italics* starting with 💭, showing what {{char}} really feels about the moment${l ? ' and, when relevant, about the list above' : ''}. {{user}}'s character cannot hear these thoughts.]`;
  prompt += `\n[{{char}} drives the story: in each reply take a concrete new action or bring a new development, instead of waiting for {{user}} or repeating earlier beats and phrasing. Build the relationship step by step from what already happened.]`;
  prompt += `\n[Character fidelity comes first: {{char}}'s established personality, speech and boundaries override every wish or list item. Express a wanted moment the way {{char}} specifically would, or build up to it slowly; never make {{char}} act out of character. Saved favourite scenes show the mood {{user}} likes; do not copy them.]`;
  if (wish) prompt += `\n[{{user}}'s private wish for the next scene: ${wish}. Make it happen through {{char}}'s own initiative and the surroundings, naturally, without mentioning this note.]`;
  ctx().setExtensionPrompt('momentBook', ctx().substituteParams(prompt), 1, 1);
}

// ย้ายคำกระซิบจากช่องพิมพ์ไปเป็น "ส่งแล้ว" (ยังใช้ต่อตอนกดตอบใหม่ จนกว่าจะส่งข้อความถัดไป)
function consume() {
  const s = state();
  s.sent = s.next || '';
  if (s.sent) s.lastSent = s.sent;
  s.next = '';
  armed = '';
}

function commit() {
  reroll();
  save();
  inject();
  render();
}

/* ---------- บอทเขียนให้ ---------- */
async function generate(quietPrompt, done, name, note) {
  if (busy) return;
  busy = true;
  job = name;
  if (!APPS[name]) view = null;
  render();
  try {
    const out = (await ctx().generateQuietPrompt({ quietPrompt }))?.trim();
    if (out) {
      done(out);
      if (note) notify(...note);
    }
    else toastr.warning('บอทไม่ได้ตอบ ลองอีกครั้งนะ');
  } catch (e) {
    console.error(e);
    toastr.error('เปิดไม่สำเร็จ ลองอีกครั้งนะ');
  }
  busy = false;
  job = '';
  save();
  render();
}
function peek() {
  const id = who(), l = format(readable());
  if (!l) return toastr.info('เปิดให้บอทอ่านอย่างน้อย 1 ข้อก่อนนะ');
  generate(ctx().substituteParams(`[Pause the roleplay. {{char}} has secretly read this list of what {{user}} likes:\n${l}\nWrite only {{char}}'s honest private thoughts about it, first person, 3-5 sentences, in Thai, in character. {{char}} may be shy, jealous, amused or unsure.]`), (text) => { state().thoughts[id] = text; }, 'peek', ['next', 'ความคิดของเขามาแล้ว']);
}
function draw() {
  const id = who(), data = box(), about = pal;
  let n = Math.random() * 100;
  const [rank, , desc] = CARDS.find((c) => (n -= c[1]) < 0) || CARDS[0];
  generate(fill(`[Pause the roleplay. Write a collectible card: ${desc}. Base it on what really happened in the chat and match the current closeness, in character. In Thai: a short title on the first line, then 2-4 sentences. It does not change the story.]`), (text) => {
    const d = { title: `${rank} · ${about ? `${about}: ` : ''}${text.split('\n')[0].replace(/[#*]/g, '').slice(0, 40)}`, text };
    data.dreams.unshift(d);
    if (who() === id) { view = d; reveal = true; }
  }, 'draw', ['dream', 'การ์ดเปิดเสร็จแล้ว', () => { const d = data.dreams[0]; view = d; reveal = true; }]);
}
function analyze() {
  const n = pal, data = person(), old = data.rel, label = n || mainName();
  generate(fill(`[Pause the roleplay. Honestly assess the relationship between {{char}} and {{user}} from what has happened in the chat; do not flatter. Judge only {{char}}, never mix in other characters' feelings. Reply with only one JSON object: {"status":"short label","view":"how {{char}} sees {{user}}, first person, 2 sentences","like":0-100,"trust":0-100,"jealous":0-100,"others":["other character name: how {{char}} is related to them, max 6"],"events":["important events between {{char}} and {{user}}, oldest first, max 8"],"memories":["details {{char}} remembers about {{user}}, max 6"]}. All text in Thai. Previous assessment, keep its events and change scores only when the story justifies it: ${JSON.stringify(old || null)}]`), (out) => {
    const x = JSON.parse(out.match(/\{[\s\S]*\}/)[0]);
    const score = (v) => Math.max(0, Math.min(100, Math.round(+v) || 0));
    const many = (v) => (Array.isArray(v) ? v.map(String) : []);
    data.rel = { status: String(x.status || ''), view: String(x.view || ''), like: score(x.like), trust: score(x.trust), jealous: score(x.jealous), others: many(x.others), events: many(x.events), memories: many(x.memories) };
    data.before = old;
  }, 'rel', ['rel', `ความสัมพันธ์กับ ${label} เสร็จแล้ว`, () => { pal = n; view = { rel: true }; }]);
}
function findPeople() {
  generate(ctx().substituteParams(`[Pause the roleplay. List the named characters who have actually appeared in this story and interacted with {{user}}, excluding {{user}}. Reply with only a JSON array of their names, max 12.]`), (out) => {
    const found = JSON.parse(out.match(/\[[\s\S]*\]/)[0]);
    found.map((n) => String(n).trim().slice(0, 40)).filter((n) => n && n !== mainName()).forEach((n) => person(n));
  }, 'find', ['rel', 'ค้นหาตัวละครเสร็จแล้ว']);
}
function app(k, fresh) {
  if (busy && !person().phone[k]) return;
  const id = who(), n = pal, data = person(), [icon, name, desc] = APPS[k];
  const show = () => { view = { title: `${icon} ${name}`, text: data.phone[k], app: k }; };
  show();
  if (data.phone[k] && !fresh) return render();
  generate(fill(`[Pause the roleplay. Show what is on {{char}}'s phone, or its in-world equivalent: ${desc}. In Thai, short plain-text list, one item per line (for messages use "name: message"), consistent with {{char}} and the story so far. No commentary.]`), (text) => {
    data.phone[k] = text;
    if (who() === id && pal === n && view?.app === k) show();
  }, k, ['phone', `${name}ของ ${n || mainName()} โหลดเสร็จแล้ว`, () => { pal = n; view = { title: `${icon} ${name}`, text: data.phone[k], app: k }; }]);
}

/* ---------- สำรอง / นำเข้า ---------- */
function exportData() {
  const { momentBook, dreamPhone } = ctx().extensionSettings;
  const url = URL.createObjectURL(new Blob([JSON.stringify({ momentBook, dreamPhone }, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'moment-book-backup.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.momentBook?.items)) throw new Error('bad file');
    const s = state(), key = (x) => JSON.stringify([x.kind, x.text, x.who || '']);
    const have = new Set(s.items.map(key));
    let added = 0;
    data.momentBook.items.forEach((x) => {
      if (!KINDS[x?.kind] || typeof x.text !== 'string' || have.has(key(x))) return;
      s.items.push({ kind: x.kind, text: x.text, read: !!x.read, who: typeof x.who === 'string' ? x.who : '' });
      have.add(key(x));
      added++;
    });
    // ความสัมพันธ์/การ์ด/มือถือ: เติมเฉพาะบอทที่ยังไม่มีข้อมูล ไม่ทับของเดิม
    const dp = (ctx().extensionSettings.dreamPhone ??= {});
    Object.entries(data.dreamPhone || {}).forEach(([id, v]) => {
      const old = dp[id];
      const empty = !old || (!old.rel && !old.dreams?.length && !old.people && !Object.keys(old.phone || {}).length);
      if (empty && Array.isArray(v?.dreams)) dp[id] = { ...v, phone: v.phone || {} };
    });
    commit();
    toastr.success(`นำเข้าแล้ว เพิ่มในลิสต์ ${added} ข้อ`);
  } catch (e) {
    console.error(e);
    toastr.error('ไฟล์นี้ไม่ใช่ไฟล์สำรองของสมุดโมเม้น');
  }
}

/* ---------- หน้าจอ ---------- */
const el = (tag, cls, text) => {
  const $e = $(`<${tag}>`);
  if (cls) $e.addClass(cls);
  if (text !== undefined) $e.text(text);
  return $e;
};
const btn = (label, fn, cls) => el('button', cls, label).attr('type', 'button').on('click', fn);
const loading = (body, text) => el('div', 'mb-paper mb-wait', text).appendTo(body);

const PAGES = {
  next(body) {
    const s = state();
    const area = el('textarea', 'mb-next').attr({ rows: 3, placeholder: 'ฉากต่อไปอยากให้เกิดอะไร' }).val(s.next || '')
      .on('input', function () { state().next = this.value.trim(); save(); inject(); });
    const set = (v) => area.val(v).trigger('input');
    el('div', 'mb-note').append(el('b', '', 'กระซิบฉากต่อไป'), area, el('small', '', 'ใช้รอบเดียว ส่งข้อความแล้วช่องนี้จะว่างเอง')).appendTo(body);
    const chips = el('div', 'mb-chips').appendTo(body);
    Object.entries(QUICK).forEach(([k, v]) => chips.append(btn(k, () => set(v))));
    chips.append(btn('🎲 สุ่มเหตุการณ์', () => set(EVENTS[Math.floor(Math.random() * EVENTS.length)])));
    chips.append(btn('✖ ล้าง', () => set('')));
    if (s.lastSent) {
      el('div', 'mb-sent').append(el('span', '', `ส่งแล้ว: ${s.lastSent}`), btn('ใช้อีกรอบ', () => { state().next = state().lastSent; save(); inject(); render(); })).appendTo(body);
    }
    body.append(btn('⭐ เก็บคำตอบล่าสุดของบอท', () => {
      const m = [...ctx().chat].reverse().find((x) => !x.is_user && !x.is_system);
      if (!m || !who()) return toastr.info('ยังไม่มีคำตอบของบอทให้เก็บ');
      state().items.push({ kind: 'fav', text: m.mes.slice(0, 300), read: true, who: who() });
      commit();
      toastr.success('เก็บเป็นฉากโปรดแล้ว');
    }, 'mb-wide'));
    body.append(btn('🫣 แอบดูความคิดเขา', peek, 'mb-wide').prop('disabled', busy));
    const thought = state().thoughts[who()];
    if (job === 'peek') loading(body, '…เขากำลังคิด');
    else if (thought) el('div', 'mb-paper', thought).appendTo(body);
  },

  list(body) {
    const s = state();
    el('p', 'mb-intro', 'จดสิ่งที่อยากเจอในโรล แล้วบอทจะค่อย ๆ หยิบไปใส่ในเรื่อง เลือกหมวดก่อนนะ').appendTo(body);
    const kinds = el('div', 'mb-kinds').appendTo(body);
    Object.entries(KINDS).forEach(([k, v]) => kinds.append(btn(v, () => { draftKind = k; render(); }).attr('aria-pressed', k === draftKind)));
    const [what, example] = HELP[draftKind];
    const area = el('textarea').attr({ rows: 3, placeholder: example }).val(draft).on('input', function () { draft = this.value; });
    el('div', 'mb-add').append(el('div', 'mb-help', what), area, btn(`เพิ่มในหมวด ${KINDS[draftKind]}`, () => {
      if (!draft.trim()) return;
      state().items.push({ kind: draftKind, text: draft.trim(), read: true });
      draft = '';
      commit();
    }, 'mb-main mb-wide')).appendTo(body);

    const mine = s.items.filter((x) => !x.who || x.who === who());
    if (!mine.length) el('p', 'mb-empty', 'ยังไม่มีรายการ พิมพ์ข้อแรกในช่องด้านบนได้เลย').appendTo(body);
    mine.forEach((x) => {
      const card = el('div', `mb-item${x.read ? '' : ' mb-off'}`).appendTo(body);
      el('b', '', KINDS[x.kind]).appendTo(card);
      const tools = el('div', 'mb-tools');
      if (editing === x) {
        const input = el('textarea').attr('rows', 3).val(x.text).appendTo(card);
        tools.append(btn('บันทึก', () => {
          const text = input.val().trim();
          if (!text) return;
          x.text = text;
          editing = null;
          commit();
        }, 'mb-main'), btn('ยกเลิก', () => { editing = null; render(); }));
      } else {
        el('div', 'mb-text', x.text).appendTo(card);
        tools.append(
          btn(x.read ? '👀 บอทอ่านได้' : '🔒 ซ่อนอยู่', () => { x.read = !x.read; commit(); }),
          btn(x.who ? '👤 บอทนี้' : '👥 ทุกบอท', () => {
            if (!who()) return toastr.info('เปิดแชทกับบอทก่อนนะ');
            x.who = x.who ? '' : who();
            commit();
          }),
          btn('แก้ไข', () => { editing = x; deleting = null; render(); }),
          btn(deleting === x ? 'ยืนยันลบ' : '🗑️', () => {
            if (deleting !== x) { deleting = x; return render(); }
            state().items.splice(state().items.indexOf(x), 1);
            deleting = null;
            commit();
          }, deleting === x ? 'mb-danger' : '').attr('aria-label', 'ลบ'),
        );
        if (deleting === x) tools.append(btn('ไม่ลบ', () => { deleting = null; render(); }));
      }
      tools.appendTo(card);
    });

    const set = el('details', 'mb-settings').append(el('summary', '', 'ตั้งค่าและสำรองข้อมูล')).appendTo(body);
    const pick = el('select');
    [[0, 'ทุกข้อ'], [2, 'สุ่ม 2 ข้อ'], [3, 'สุ่ม 3 ข้อ']].forEach(([v, t]) => pick.append(el('option', '', t).val(v)));
    pick.val(s.pick || 0).on('change', function () { state().pick = +this.value; commit(); });
    el('label', 'mb-row').append(el('span', '', 'ส่งลิสต์ให้บอทรอบละ'), pick).appendTo(set);
    const check = (label, on, change) => el('label', 'mb-check').append(
      $('<input type="checkbox">').prop('checked', on).on('change', function () { change(this.checked); commit(); }),
      el('span', '', label),
    ).appendTo(set);
    check('ห้ามโรลแทนเรา และไม่บรรยายซ้ำ', s.own !== false, (v) => { state().own = v; });
    check('ใส่ความคิดในใจรวมในบทบรรยาย', !!s.inline, (v) => { state().inline = v; });
    const file = $('<input type="file" accept=".json,application/json" hidden>').on('change', function () { if (this.files[0]) importData(this.files[0]); });
    el('div', 'mb-row').append(btn('สำรองข้อมูล', exportData), btn('นำเข้าข้อมูล', () => file.trigger('click')), file).appendTo(set);
  },

  rel(body) {
    if (!view?.rel) {
      el('p', 'mb-intro', 'แตะการ์ดเพื่อดูความสัมพันธ์ของแต่ละคน').appendTo(body);
      const grid = el('div', 'mb-people').appendTo(body);
      names().forEach((n) => {
        const x = person(n).rel, label = n || mainName();
        grid.append(btn('', () => { pal = n; view = { rel: true }; removing = false; render(); }).append(
          el('i', '', [...label][0]), el('b', '', label),
          el('span', '', x ? x.status : 'ยังไม่ได้ดู'),
          el('small', '', x ? `💗 ${x.like}  🤝 ${x.trust}` : ''),
        ));
      });
      const input = el('input').attr({ type: 'text', placeholder: 'ชื่อตัวละคร', maxlength: 40 }).val(adding).on('input', function () { adding = this.value; });
      el('div', 'mb-row').append(input, btn('เพิ่มคน', () => {
        const n = adding.trim();
        if (!n || n === mainName()) return;
        person(n);
        adding = '';
        save();
        render();
      })).appendTo(body);
      body.append(btn('🔍 ค้นหาตัวละครจากในเรื่อง', findPeople, 'mb-wide').prop('disabled', busy));
      if (job === 'find') loading(body, '…กำลังหาว่ามีใครบ้าง');
      return;
    }
    const data = person(), x = data.rel, label = pal || mainName();
    body.append(btn('‹ ทุกคน', () => { view = null; render(); }));
    el('div', 'mb-owner', `${label} กับเรา`).appendTo(body);
    body.append(btn(x ? 'อัปเดตความสัมพันธ์' : 'ดูความสัมพันธ์', analyze, 'mb-main mb-wide').prop('disabled', busy));
    if (job === 'rel') loading(body, '…กำลังทบทวนเรื่องของเรา');
    else if (x) {
      const out = el('div', 'mb-paper').appendTo(body);
      el('b', '', x.status).appendTo(out);
      el('div', '', x.view).appendTo(out);
      [['like', '💗 ชอบ'], ['trust', '🤝 ไว้ใจ'], ['jealous', '🔥 หึง']].forEach(([k, text]) => {
        const diff = data.before ? x[k] - data.before[k] : 0;
        el('div', 'mb-score', `${text} ${x[k]}/100${diff ? ` (${diff > 0 ? '+' : ''}${diff})` : ''}`).appendTo(out);
        $('<progress max="100">').val(x[k]).appendTo(out);
      });
      [['ใครเป็นอะไรกับใคร', x.others], ['เหตุการณ์สำคัญ', x.events], ['สิ่งที่เขาจำได้', x.memories]].forEach(([head, items]) => {
        if (!items?.length) return;
        el('b', '', head).appendTo(out);
        const ul = el('ul').appendTo(out);
        items.forEach((t) => el('li', '', t).appendTo(ul));
      });
    }
    if (pal) body.append(btn(removing ? `ยืนยันลบ ${label}` : 'ลบตัวละครนี้', () => {
      if (!removing) { removing = true; return render(); }
      delete box().people[pal];
      pal = '';
      view = null;
      removing = false;
      save();
      render();
    }, removing ? 'mb-danger' : '').prop('disabled', busy));
  },

  dream(body) {
    const data = box();
    if (job !== 'draw' && !view) chooser(body);
    if (job === 'draw') {
      el('div', 'mb-stage').append(el('div', 'mb-card mb-spin', '✦'), el('div', 'mb-wait', 'กำลังเปิดการ์ด…')).appendTo(body);
      return;
    }
    if (view) {
      const [rank, ...name] = view.title.split(' · ');
      const tier = rank.split(' ').pop().toLowerCase();
      const card = el('div', `mb-card mb-face mb-${tier}${reveal ? ' mb-flip' : ''}`).append(el('b', '', rank), el('strong', '', name.join(' · ')), el('div', '', view.text.split('\n').slice(1).join('\n').trim() || view.text));
      const stage = el('div', 'mb-stage').append(card).appendTo(body);
      if (reveal) for (let i = 0; i < 14; i++) el('span', `mb-spark mb-${tier}`, '✦').css({ '--x': `${Math.cos(i / 14 * 6.283) * 140}px`, '--y': `${Math.sin(i / 14 * 6.283) * 170}px` }).appendTo(stage);
      reveal = false;
      body.append(btn('สุ่มใบใหม่', () => { view = null; render(); }, 'mb-main mb-wide'));
    } else {
      el('p', 'mb-intro', 'เลือกการ์ดหนึ่งใบ เพื่อเปิดดูเรื่องที่เขาเก็บไว้ในใจ').appendTo(body);
      const deck = el('div', 'mb-deck').appendTo(body);
      [1, 2, 3].forEach(() => deck.append(btn('✦', draw, 'mb-card').attr('aria-label', 'เปิดการ์ด').prop('disabled', busy)));
    }
    if (data.dreams.length) {
      const old = el('details', 'mb-settings').append(el('summary', '', `การ์ดที่สะสม ${data.dreams.length} ใบ`)).appendTo(body);
      data.dreams.forEach((d) => old.append(btn(d.title, () => { view = d; reveal = true; render(); }, 'mb-wide')));
    }
  },

  phone(body) {
    const data = person(), k = view?.app;
    if (!big) chooser(body);
    const time = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const phone = el('div', 'mb-phone').appendTo(body);
    el('div', 'mb-status').append(el('span', '', time), el('i'), btn(big ? '✕ ย่อ' : '⛶ จอใหญ่', () => { big = !big; render(); }, 'mb-zoom')).appendTo(phone);
    const screen = el('div', 'mb-screen').appendTo(phone);
    const home = () => { view = null; render(); };
    if (!k) {
      el('div', 'mb-clock', time).appendTo(screen);
      el('div', 'mb-owner', `มือถือของ ${pal || mainName()}`).appendTo(screen);
      const grid = el('div', 'mb-apps').appendTo(screen);
      Object.entries(APPS).forEach(([key, a]) => grid.append(btn('', () => app(key), `mb-app-${key}`).append(el('i', '', a[0]), el('span', '', a[1]))));
    } else {
      el('div', 'mb-appbar').append(btn('‹', home).attr('aria-label', 'กลับ'), el('b', '', APPS[k][1]), btn('↻', () => app(k, true)).attr('aria-label', 'อัปเดต').prop('disabled', busy)).appendTo(screen);
      const list = el('div', `mb-feed mb-feed-${k}`).appendTo(screen);
      if (job === k) el('div', 'mb-dots', '● ● ●').appendTo(list);
      else String(data.phone[k] || '').split('\n').map((t) => t.replace(/\*\*|^#+\s*/g, '').trim()).filter(Boolean).forEach((t) => {
        const m = k === 'msg' && t.match(/^(?:[-•\d.]+\s*)?([^:：]{1,30})[:：]\s*(.+)$/);
        if (m) el('div', 'mb-chat').append(el('i', '', [...m[1].trim()][0]), el('div').append(el('b', '', m[1]), el('span', '', m[2]))).appendTo(list);
        else el('div', 'mb-row-item', t).appendTo(list);
      });
    }
    phone.append(btn('', home, 'mb-home').attr('aria-label', 'หน้าหลัก'));
  },
};

function render() {
  const g = $('#mb');
  if (!g.length) return;
  g.find('nav button').each(function () { $(this).attr('aria-current', this.dataset.tab === tab ? 'page' : null).toggleClass('mb-new', unseen.has(this.dataset.tab)); });
  g.toggleClass('mb-big', big && tab === 'phone');
  const body = g.find('.mb-body').empty();
  if (!who() && ['rel', 'dream', 'phone'].includes(tab)) return el('p', 'mb-empty', 'เปิดแชทกับบอทหนึ่งตัวก่อนนะ').appendTo(body);
  PAGES[tab](body);
}

function open() {
  if ($('#mb').length) return;
  const g = el('div').attr('id', 'mb');
  g.append(el('header').append(el('span', '', 'สมุดโมเม้น'), btn('✕', () => { big = false; g.remove(); }).attr('aria-label', 'ปิด')), el('div', 'mb-body'));
  const nav = el('nav').appendTo(g);
  Object.entries(TABS).forEach(([k, [icon, name]]) => nav.append(btn('', () => {
    tab = k;
    if (!unseen.delete(k)) view = null;
    editing = deleting = null;
    removing = false;
    render();
    $('#mb .mb-body').scrollTop(0);
  }).attr('data-tab', k).append(el('i', '', icon), el('span', '', name))));
  $(document.documentElement).append(g);
  render();
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Mali:wght@500;700&family=IBM+Plex+Sans+Thai+Looped:wght@400;600&display=swap');
#mb{--text:#d6d1df;--bg:#1b1922;--card:#25222e;--line:#3a3546;--rose:#c58aa3;position:fixed;left:8px;right:8px;top:calc(48px + env(safe-area-inset-top,0px));height:min(680px,calc(100dvh - 120px));max-width:400px;margin:0 auto;z-index:31000;display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box;border-radius:28px;border:1px solid var(--line);background:var(--bg);color:var(--text);font:14px/1.65 'IBM Plex Sans Thai Looped',sans-serif;text-align:left;text-shadow:none;color-scheme:dark}
#mb *{box-sizing:border-box;text-shadow:none}
#mb header{display:flex;justify-content:space-between;align-items:center;padding:10px 12px 10px 20px;font:700 18px 'Mali',cursive;border-bottom:1px solid var(--line)}
#mb button,#mb textarea,#mb select{font:inherit;color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:12px;margin:0;box-shadow:none}
#mb button{padding:6px 12px;min-height:36px;cursor:pointer}
#mb button:disabled{opacity:.45;cursor:default}
#mb :focus-visible{outline:2px solid var(--rose);outline-offset:2px}
#mb header button{background:transparent;border:0;font-size:18px}
#mb .mb-body{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
#mb .mb-body>*{flex:none;margin:0}
#mb textarea{width:100%;padding:8px 10px;resize:vertical;background:var(--bg)}
#mb select{padding:6px 10px;height:36px;width:auto}
#mb .mb-main,#mb .mb-kinds button[aria-pressed=true]{background:#5a3a4b;border-color:var(--rose)}
#mb .mb-wide{width:100%}
#mb .mb-note,#mb .mb-add,#mb .mb-item,#mb .mb-settings,#mb .mb-paper{background:var(--card);border-radius:18px;padding:12px}
#mb .mb-note b,#mb .mb-paper b{display:block;font-family:'Mali',cursive;margin-bottom:6px}
#mb small,#mb .mb-intro,#mb .mb-help{opacity:.75}
#mb .mb-note small{display:block}
#mb .mb-help{margin-bottom:8px}
#mb .mb-add button{margin-top:8px}
#mb .mb-chips,#mb .mb-kinds,#mb .mb-tools{display:flex;flex-wrap:wrap;gap:6px}
#mb .mb-chips button,#mb .mb-kinds button{border-radius:99px}
#mb .mb-tools button{font-size:12px}
#mb .mb-sent{display:flex;gap:8px;align-items:center;background:#22322f;border-radius:18px 18px 4px 18px;padding:8px 8px 8px 14px}
#mb .mb-sent span{flex:1;min-width:0;overflow-wrap:anywhere}
#mb .mb-paper{white-space:pre-wrap;overflow-wrap:anywhere}
#mb .mb-paper ul{margin:4px 0;padding-left:20px;white-space:normal}
#mb .mb-wait{font-style:italic;opacity:.7;text-align:center}
#mb .mb-row{display:flex;flex-direction:row;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin:6px 0 0}
#mb .mb-text{overflow-wrap:anywhere;white-space:pre-wrap;margin:2px 0 8px}
#mb .mb-off .mb-text,#mb .mb-off>b{opacity:.45}
#mb .mb-danger{background:#6e2836;border-color:#b3606f}
#mb .mb-empty{text-align:center;padding:16px;opacity:.7}
#mb summary{cursor:pointer;font-weight:600}
#mb .mb-settings .mb-wide{margin-top:6px}
#mb .mb-check{display:flex;flex-direction:row;align-items:center;gap:8px;margin:10px 0}
#mb .mb-check input{flex:none;margin:0;accent-color:var(--rose)}
#mb .mb-score{margin-top:8px}
#mb progress{width:100%;height:10px;accent-color:var(--rose)}
#mb nav{display:grid;grid-template-columns:repeat(5,1fr);gap:2px;padding:6px;border-top:1px solid var(--line)}
#mb nav button{display:flex;flex-direction:column;align-items:center;padding:4px 0;border:0;background:transparent;font-size:11px;line-height:1.5}
#mb nav i,#mb .mb-apps i{font-style:normal;font-size:18px}
#mb nav button[aria-current]{background:var(--line)}
#mb .mb-deck{display:flex;justify-content:center;padding:36px 0}
#mb .mb-card{display:flex;align-items:center;justify-content:center;width:110px;aspect-ratio:2/3;border:4px double #9c8ac0;border-radius:14px;background:repeating-linear-gradient(45deg,#2d2640 0 8px,#332b49 8px 16px);font-size:30px;color:#cbbce8}
#mb .mb-deck button{width:31%;transition:transform .2s;animation:mb-float 3s ease-in-out infinite}
#mb .mb-deck button:nth-child(1){transform:rotate(-7deg)}
#mb .mb-deck button:nth-child(2){animation-delay:.4s}
#mb .mb-deck button:nth-child(3){animation-delay:.8s}
#mb .mb-deck button:hover,#mb .mb-deck button:active{translate:0 -12px}
#mb .mb-stage{position:relative;display:flex;flex-direction:column;align-items:center;gap:14px;padding:16px 0;perspective:900px}
#mb .mb-spin{animation:mb-spin 1.3s linear infinite}
#mb .mb-face{--glow:#8d8996;flex-direction:column;justify-content:flex-start;gap:8px;width:230px;min-height:320px;aspect-ratio:auto;padding:18px 14px;font-size:14px;text-align:center;white-space:pre-wrap;color:var(--text);background:#2a2537;border-color:var(--glow);box-shadow:0 0 28px -6px var(--glow)}
#mb .mb-face strong{font:700 17px 'Mali',cursive}
#mb .mb-r{--glow:#6f9fd8}
#mb .mb-sr{--glow:#ab7fd6}
#mb .mb-ssr{--glow:#d9b25f}
#mb .mb-flip{animation:mb-flip .9s cubic-bezier(.2,.8,.3,1.2)}
#mb .mb-spark{position:absolute;top:45%;left:48%;color:var(--glow,#aaa);pointer-events:none;animation:mb-burst 1.1s .45s ease-out both}
@keyframes mb-float{50%{margin-top:-10px}}
@keyframes mb-spin{to{transform:rotateY(360deg)}}
@keyframes mb-flip{from{transform:rotateY(180deg) scale(.6)}to{transform:none}}
@keyframes mb-burst{0%{opacity:0;transform:none}20%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y))}}
#mb .mb-body>.mb-phone{flex:1;min-height:420px;display:flex;flex-direction:column;width:100%;max-width:300px;margin:0 auto;padding:8px;border:2px solid #55505f;border-radius:36px;background:#0e0d12}
#mb .mb-status{gap:6px;display:flex;justify-content:space-between;align-items:center;padding:0 14px 6px;font-size:11px}
#mb .mb-status i{width:70px;height:18px;border-radius:12px;background:#000;border:1px solid #222}
#mb .mb-screen{flex:1;min-height:0;display:flex;flex-direction:column;overflow-y:auto;border-radius:24px;padding:10px;background:linear-gradient(165deg,#2c2a45,#3d2c40 60%,#1f2933)}
#mb .mb-clock{text-align:center;font-size:44px;font-weight:600;margin-top:14px;line-height:1.3}
#mb .mb-owner{text-align:center;opacity:.75;margin-bottom:24px}
#mb .mb-apps{display:grid;grid-template-columns:repeat(3,1fr);gap:14px 6px}
#mb .mb-apps button{display:flex;flex-direction:column;align-items:center;gap:4px;padding:0;border:0;background:transparent;font-size:11px}
#mb .mb-apps i{display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:15px;font-size:26px;background:#4d6b58}
#mb .mb-app-note i{background:#7a6a43}
#mb .mb-app-wallet i{background:#594c78}
#mb .mb-app-web i{background:#44607a}
#mb .mb-app-map i{background:#7a4b52}
#mb .mb-appbar{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
#mb .mb-appbar button{border:0;background:transparent;font-size:22px}
#mb .mb-feed{display:flex;flex-direction:column;gap:6px;overflow-wrap:anywhere}
#mb .mb-row-item,#mb .mb-chat{background:rgba(14,13,18,.55);border-radius:14px;padding:8px 10px}
#mb .mb-feed-note .mb-row-item{border-left:3px solid #c2a85f}
#mb .mb-chat{display:flex;gap:8px}
#mb .mb-chat i{flex:none;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:#594c78;font-style:normal}
#mb .mb-chat b,#mb .mb-chat span{display:block}
#mb .mb-dots{text-align:center;padding:30px;animation:mb-blink 1s infinite alternate}
@keyframes mb-blink{to{opacity:.2}}
#mb .mb-home{align-self:center;width:90px;height:5px;min-height:5px!important;padding:0!important;margin-top:8px!important;background:#77717f!important;border:0!important}
#mb input[type=text]{flex:1;min-width:0;font:inherit;color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:12px;padding:6px 10px;margin:0;height:36px}
#mb .mb-chips button[aria-pressed=true]{background:#5a3a4b;border-color:var(--rose)}
#mb .mb-people{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
#mb .mb-people button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:14px 8px;min-width:0;border:4px double #6d6088;border-radius:16px;overflow-wrap:anywhere}
#mb .mb-people i{display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:50%;background:#594c78;font-style:normal;font-size:20px}
#mb .mb-people b{font-family:'Mali',cursive}
#mb .mb-people span{font-size:12px}
#mb nav button{position:relative}
#mb nav button.mb-new::after{content:'';position:absolute;top:3px;right:22%;width:9px;height:9px;border-radius:50%;background:#e8788f}
#mb .mb-zoom{min-height:24px;padding:0 8px;font-size:11px;border:0;background:transparent}
#mb.mb-big{left:0;right:0;top:0;height:100dvh;max-width:none;border-radius:0;border:0;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}
#mb.mb-big header,#mb.mb-big nav{display:none}
#mb.mb-big .mb-body{padding:6px}
#mb.mb-big .mb-body>.mb-phone{max-width:560px;min-height:0;font-size:17px}
@media (prefers-reduced-motion:reduce){#mb *{animation:none!important;transition:none!important}#mb .mb-spark{display:none}}
`;

jQuery(() => {
  $('head').append(`<style>${CSS}</style>`);
  $('#extensionsMenu').append('<div id="mb_open" class="list-group-item flex-container flexGap5 interactable" tabindex="0">📔 <span>สมุดโมเม้น</span></div>');
  $('#mb_open').on('click', () => setTimeout(open, 50));
  const { eventSource: ev, eventTypes: T } = ctx();
  const update = () => { save(); inject(); render(); };

  ev.on(T.CHAT_CHANGED, () => {
    Object.assign(state(), { next: '', sent: '', lastSent: '' });
    armed = '';
    view = editing = deleting = picked = null;
    pal = adding = '';
    big = removing = false;
    unseen.clear();
    $('#mb').remove();
    update();
  });
  ev.on(T.GENERATION_STARTED, (type, _opts, dryRun) => {
    if (!dryRun && type !== 'quiet') armed = state().next || '';
  });
  // กดส่งข้อความ = กระซิบถูกใช้แล้ว และสุ่มลิสต์รอบใหม่
  ev.on(T.MESSAGE_SENT, () => { consume(); reroll(); update(); });
  // กรณีให้บอทตอบต่อโดยเราไม่ได้พิมพ์ข้อความ
  ev.on(T.MESSAGE_RECEIVED, (_id, type) => {
    if (type !== 'first_message' && armed && armed === state().next) { consume(); update(); }
  });
  inject();
});
