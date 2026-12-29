const ctx = () => SillyTavern.getContext();
const KINDS = { song: '🎵 เพลง', image: '🖼️ ภาพ', type: '💘 สเปก', fix: '✏️ อยากให้ปรับ', fav: '⭐ ฉากโปรด' };
const HINT = {
  song: 'ชื่อเพลง + อยากได้โมเม้นแบบไหน เช่น คิดถึงกันตอนฝนตก',
  image: 'เล่าภาพ เช่น เขาซบไหล่เราบนรถไฟตอนเย็น',
  fix: 'สิ่งที่อยากให้ปรับ เช่น เลิกถอนหายใจบ่อย ๆ',
  fav: 'ฉากที่ชอบ',
  type: 'ชอบคนแบบไหน เช่น ปากแข็งแต่ใส่ใจ',
};
const QUICK = { 'หึง': 'มีเรื่องให้เขาหึง', 'อ้อน': 'มีจังหวะอ้อนกันใกล้ชิด', 'ดูแลตอนป่วย': 'เรามีอาการไม่สบาย เปิดโอกาสให้เขาดูแล', 'ง้อ': 'เขาหาทางง้อเรา' };
const EVENTS = ['จู่ๆ ฝนก็ตกหนัก', 'ไฟดับกะทันหัน', 'มีคนรู้จักของเขาเข้ามาทัก', 'เจอลูกแมวหลงทาง', 'รถเที่ยวสุดท้ายหมดแล้ว'];
let busy = false, using = '';
const state = () => (ctx().extensionSettings.momentBook ??= { items: [], thoughts: {} });
const esc = (t) => $('<div>').text(t).html();
const who = () => ctx().characters[ctx().characterId]?.avatar;
const list = () => state().items.filter((x) => x.read && (!x.who || x.who === who())).map((x) => `- ${KINDS[x.kind]}: ${x.text}`).join('\n');

// ส่งเฉพาะข้อที่อนุญาตให้บอทอ่าน
function inject() {
  const l = list();
  let prompt = l ? `[Moments and traits {{user}} would enjoy. Actively create these moments: when the scene allows, move one of them forward and build on what already happened, staying in character. Items labelled อยากให้ปรับ are corrections to follow. Do not mention this list.\n${l}]` : '';
  if (state().own !== false) prompt += `\n[Write only {{char}} and other non-player characters. Never write {{user}}'s words, actions, thoughts or feelings. Stop where {{user}} needs to respond.]\n[Avoid reusing sentence patterns, gestures and openings from your recent replies. Add something new to the scene each time.]`;
  if (state().inline) prompt += `\n[In each reply, blend {{char}}'s private unspoken thoughts into the narration, written in *italics* starting with 💭, showing what {{char}} really feels about the moment${l ? ' and, when relevant, about the list above' : ''}. {{user}}'s character cannot hear these thoughts.]`;
  prompt += `\n[{{char}} drives the story: in each reply take a concrete new action or bring a new development, instead of waiting for {{user}} or repeating earlier beats and phrasing. Build the relationship step by step from what already happened.]`;
  prompt += `\n[Character fidelity comes first: {{char}}'s established personality, speech and boundaries override every wish or list item. Express a wanted moment the way {{char}} specifically would, or build up to it slowly; never make {{char}} act out of character. Saved favourite scenes show the mood {{user}} likes; do not copy them.]`;
  const wish = state().next || state().sent;
  if (wish) prompt += `\n[{{user}}'s private wish for the next scene: ${wish}. Make it happen through {{char}}'s own initiative and the surroundings, naturally, without mentioning this note.]`;
  ctx().setExtensionPrompt('momentBook', ctx().substituteParams(prompt), 1, 1);
}
function commit() {
  ctx().saveSettingsDebounced();
  inject();
  render();
}
function status() {
  const sent = state().sent;
  $('#mb .mb-sent').toggle(!!sent);
  $('#mb .mb-sent span').text(sent ? `ส่งแล้ว: ${sent}` : '');
}
function render() {
  $('#mb .mb-list').html(state().items.map((x, i) => x.who && x.who !== who() ? '' : `<div class="mb-item" data-i="${i}">
    <span>${KINDS[x.kind]}<br>${esc(x.text)}</span>
    <button class="mb-read">${x.read ? '👀 บอทอ่านได้' : '🔒 ซ่อนอยู่'}</button>
    <button class="mb-scope">${x.who ? '👤 บอทนี้' : '👥 ทุกบอท'}</button>
    <button class="mb-edit" aria-label="แก้ไข">✏️</button>
    <button class="mb-del" aria-label="ลบ">🗑️</button></div>`).join(''));
  status();
  const t = state().thoughts[who()];
  $('#mb .mb-thought').text(busy ? '…เขากำลังคิด' : t || '');
  $('#mb .mb-peek').prop('disabled', busy);
}
async function peek() {
  const c = ctx(), id = who(), l = list();
  if (!id) return toastr.info('เปิดแชทกับบอทหนึ่งตัวก่อนนะ');
  if (!l) return toastr.info('เปิดให้บอทอ่านอย่างน้อย 1 ข้อก่อนนะ');
  busy = true;
  render();
  try {
    const out = await c.generateQuietPrompt({ quietPrompt: `[Pause the roleplay. {{char}} has secretly read this list of what {{user}} likes:\n${l}\nWrite only {{char}}'s honest private thoughts about it, first person, 3-5 sentences, in Thai, in character. {{char}} may be shy, jealous, amused or unsure.]` });
    if (out?.trim()) state().thoughts[id] = out.trim();
    else toastr.warning('บอทไม่ได้ตอบ ลองอีกครั้งนะ');
  } catch (e) {
    console.error(e);
    toastr.error('แอบฟังไม่สำเร็จ ลองอีกครั้งนะ');
  }
  busy = false;
  c.saveSettingsDebounced();
  render();
}
function open() {
  if ($('#mb').length) return;
  $(document.documentElement).append(`<div id="mb">
    <div class="mb-row"><b>📔 สมุดโมเม้น</b><button class="mb-x" aria-label="ปิด">✕</button></div>
    <h4>📝 ลิสต์ที่เราชอบ (เก็บไว้ตลอด)</h4>
    <div class="mb-row"><select>${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button class="mb-add">➕ เพิ่ม</button></div>
    <textarea rows="2" placeholder="${HINT.song}"></textarea>
    <div class="mb-list"></div>
    <h4>⚙️ ตั้งค่า</h4>
    <label class="mb-check"><input type="checkbox" class="mb-own"> 🚫 ห้ามโรลแทนเรา + ไม่บรรยายซ้ำ</label>
    <label class="mb-check"><input type="checkbox" class="mb-inline"> 💭 ใส่ความคิดในใจรวมในบทบรรยาย</label>
    <h4>🎬 กระซิบฉากต่อไป (ใช้รอบเดียว)</h4>
    <textarea class="mb-next" rows="2" placeholder="🎬 กระซิบ: ฉากต่อไปอยากให้เกิดอะไร"></textarea>
    <button class="mb-clear">✖ ล้างคำกระซิบ</button>
    <div class="mb-sent"><span></span><button class="mb-reuse">↩️ ใช้ซ้ำ</button></div>
    <div class="mb-quick">${Object.keys(QUICK).map((k) => `<button>${k}</button>`).join('')}<button>🎲 สุ่มเหตุการณ์</button></div>
    <h4>✨ อื่น ๆ</h4>
    <button class="mb-star">⭐ เก็บคำตอบล่าสุดของบอท</button>
    <button class="mb-peek">🤫 แอบดูความคิดเขา</button>
    <div class="mb-thought"></div></div>`);
  const g = $('#mb');
  g.find('.mb-x').on('click', () => g.remove());
  g.find('select').on('change', function () { g.find('textarea:not(.mb-next)').attr('placeholder', HINT[this.value]); });
  g.find('.mb-add').on('click', () => {
    const text = g.find('textarea:not(.mb-next)').val().trim();
    if (!text) return;
    state().items.push({ kind: g.find('select').val(), text, read: true });
    g.find('textarea:not(.mb-next)').val('');
    commit();
  });
  g.on('click', '.mb-edit', function () {
    const item = state().items[+$(this).parent().data('i')];
    const text = prompt('แก้ไขรายการ', item.text)?.trim();
    if (!text) return;
    item.text = text;
    commit();
  });
  g.on('click', '.mb-read, .mb-scope, .mb-del', function () {
    const i = +$(this).parent().data('i');
    if ($(this).hasClass('mb-del')) state().items.splice(i, 1);
    else if ($(this).hasClass('mb-scope')) {
      if (!who()) return toastr.info('เปิดแชทกับบอทก่อนนะ');
      state().items[i].who = state().items[i].who ? '' : who();
    } else state().items[i].read = !state().items[i].read;
    commit();
  });
  g.find('.mb-peek').on('click', peek);
  g.find('.mb-quick button').on('click', function () {
    const k = $(this).text();
    g.find('.mb-next').val(QUICK[k] || EVENTS[Math.floor(Math.random() * EVENTS.length)]).trigger('input');
  });
  g.find('.mb-clear').on('click', () => { state().sent = ''; g.find('.mb-next').val('').trigger('input'); status(); });
  g.find('.mb-reuse').on('click', () => g.find('.mb-next').val(state().sent).trigger('input'));
  g.find('.mb-star').on('click', () => {
    const m = [...ctx().chat].reverse().find((x) => !x.is_user && !x.is_system);
    if (!m || !who()) return toastr.info('ยังไม่มีคำตอบของบอทให้เก็บ');
    state().items.push({ kind: 'fav', text: m.mes.slice(0, 300), read: true, who: who() });
    commit();
  });
  g.find('.mb-next').val(state().next || '').on('input', function () { state().next = this.value.trim(); ctx().saveSettingsDebounced(); inject(); });
  g.find('.mb-own').prop('checked', state().own !== false).on('change', function () { state().own = this.checked; commit(); });
  g.find('.mb-inline').prop('checked', !!state().inline).on('change', function () { state().inline = this.checked; commit(); });
  render();
}
const CSS = `
#mb{position:fixed;left:8px;right:8px;top:calc(48px + env(safe-area-inset-top,0px));height:max-content;max-height:calc(100dvh - 130px);overflow-y:auto;max-width:400px;margin:auto;z-index:31000;box-sizing:border-box;padding:12px;border-radius:22px;background:var(--SmartThemeBlurTintColor,#2b2230);border:3px double var(--SmartThemeQuoteColor,#d9a0b5);color:var(--SmartThemeBodyColor,#eee)}
#mb button,#mb select,#mb textarea{color:inherit;background:var(--SmartThemeBlurTintColor,#2b2230);border:1px solid var(--SmartThemeQuoteColor,#d9a0b5);border-radius:14px;padding:6px 10px;margin:0}
#mb textarea{width:100%;box-sizing:border-box}
.mb-row{display:flex;justify-content:space-between;gap:6px;margin-bottom:6px}
.mb-item{display:flex;align-items:center;gap:6px;margin:6px 0;font-size:13px}
.mb-item span{flex:1;min-width:0;overflow-wrap:anywhere}
#mb .mb-peek{width:100%;margin-top:6px}
.mb-quick{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
#mb .mb-star{width:100%}
#mb h4{margin:12px 0 6px;padding-top:8px;border-top:1px dashed var(--SmartThemeQuoteColor,#d9a0b5);font-size:14px}
#mb .mb-check{display:flex;flex-direction:row;align-items:center;gap:8px;margin:6px 0;text-align:left}
#mb .mb-check input{flex:none;margin:0}
.mb-sent{display:flex;align-items:center;gap:6px;margin:4px 0;font-size:13px}
.mb-sent span{flex:1;min-width:0;overflow-wrap:anywhere}
.mb-thought{white-space:pre-wrap;font-style:italic;margin-top:8px}
`;
jQuery(() => {
  $('head').append(`<style>${CSS}</style>`);
  $('#extensionsMenu').append('<div id="mb_open" class="list-group-item flex-container flexGap5 interactable" tabindex="0">📔 <span>สมุดโมเม้น</span></div>');
  $('#mb_open').on('click', () => setTimeout(open, 50));
  // sent = คำกระซิบที่ส่งไปแล้ว ไม่โชว์ในช่อง แต่เก็บไว้ให้กดตอบใหม่ได้จนกว่าจะส่งข้อความถัดไป
  const put = (sent) => { state().sent = sent; state().next = ''; $('#mb .mb-next').val(''); status(); ctx().saveSettingsDebounced(); inject(); };
  const on = (name, fn) => ctx().eventSource.on(ctx().eventTypes[name], fn);
  on('CHAT_CHANGED', () => { using = ''; put(''); render(); });
  on('MESSAGE_SENT', () => put(state().next || ''));
  // กรณีกดตอบใหม่/ปัด หรือส่งช่องว่าง: ล้างเมื่อบอทตอบเสร็จ (ไม่ล้างคำที่พิมพ์ใหม่ระหว่างรอ)
  on('GENERATION_AFTER_COMMANDS', (type, opts, dryRun) => { if (!dryRun && type !== 'quiet') using = state().next || ''; });
  on('MESSAGE_RECEIVED', (id, type) => { if (type !== 'first_message' && using && state().next === using) put(using); using = ''; });
  inject();
});
