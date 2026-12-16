(self.BUILT ||= {})["app.js"] = 3;
const KEY = "cv-builder-v2";   // nơi bản cũ (chưa mã hoá) lưu CV trong localStorage: chỉ còn dùng để chuyển sang kho mã hoá
const $ = s => document.querySelector(s);
const copy = o => JSON.parse(JSON.stringify(o));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const STEPS = [
  ["template", "1. Mẫu & thiết kế"], ["basics", "2. Thông tin"], ["summary", "3. Giới thiệu"], ["experience", "4. Kinh nghiệm"],
  ["education", "5. Học vấn"], ["skills", "6. Kỹ năng"], ["more", "7. Mục khác"], ["finish", "8. Hoàn tất"]
];
const OWN_STEP = ["summary", "experience", "education", "skills"];

// Tỉ lệ cỡ chữ: bội của 5, trong khoảng 60–160%.
const pct5 = v => Math.min(160, Math.max(60, Math.round((Number(v) || 100) / 5) * 5));
const PCT = (a, b) => Array.from({ length: (b - a) / 5 + 1 }, (_, i) => a + i * 5).map(v => [v, v === 100 ? "100% (chuẩn)" : v + "%"]);
const FONT_OPTS = FONTS.map(f => [f, f]);

// Kiểm tra dữ liệu đọc từ file/trình duyệt, bù các trường thiếu.
function normalize(d) {
  if (!d || typeof d !== "object" || !d.basics || !Array.isArray(d.sections)) throw new Error("Không phải file dữ liệu CV");
  if (d.sections.some(s => s?.type && !s.kind)) throw new Error("File của CV Builder bản cũ, không còn được hỗ trợ");
  const pick = (o, base) => Object.fromEntries(Object.entries(base).map(([k, v]) => [k, typeof o?.[k] === typeof v ? o[k] : v]));
  const settings = pick(d.settings, BASE_SETTINGS);
  if (!TEMPLATES[settings.template]) settings.template = "sidebar";
  if (!FONTS.includes(settings.font)) settings.font = BASE_SETTINGS.font;
  if (!FONTS.includes(settings.headFont)) settings.headFont = "";
  for (const k of Object.keys(RANGES)) settings[k] = snap(k, settings[k]);
  if (!["upper", "none"].includes(settings.headCase)) settings.headCase = "upper";
  if (!["left", "justify"].includes(settings.align)) settings.align = "left";
  if (![0, 400, 500, 600, 700].includes(settings.headWeight)) settings.headWeight = 0;
  if (![0, 1, 2].includes(settings.fitPages)) settings.fitPages = 0;
  const sections = d.sections.filter(s => s && SECTION_KINDS[s.kind]).map(s => {
    const k = SECTION_KINDS[s.kind];
    const out = section(s.kind, pick(s, { title: k.title, column: k.column, hidden: false, showLevels: true, mode: "items", inline: false, font: "", scale: 100, text: "" }));
    if (!FONTS.includes(out.font)) out.font = "";
    if (!["items", "text"].includes(out.mode)) out.mode = "items";
    out.scale = pct5(out.scale);
    const items = Array.isArray(s.items) ? s.items : [];
    out.items = items.map(it => k.type === "levels" ? { name: String(it?.name ?? ""), level: Number(it?.level) || 0 } : pick(it, entry()));
    return out;
  });
  return { fmt: MD_FMT, settings, basics: pick(d.basics, BASICS), sections };
}

/* ---------- Lưu trữ, nhiều CV, hoàn tác ---------- */
// CV đã giải mã chỉ nằm trong bộ nhớ (store); trên máy chỉ có bản mã trong kho (vault.js).
// store = null cho tới khi mở khoá xong (lock.js gọi startApp).
let store = null;
let step = "basics", filter = "All", undoStack = [], redoStack = [], last, timer, open = new Set();
const cur = () => store.docs.find(d => d.id === store.current);
// Bản nháp: trình soạn thảo chỉ sửa `data` và `draft.name`. CV trong danh sách (store) chỉ đổi khi bấm Lưu.
// `saved` là nội dung lúc lưu gần nhất, dùng để biết còn thay đổi chưa lưu hay không.
let data, saved;
const draft = { name: "" };

// Mở khoá xong: giải mã các CV, chuyển CV của bản cũ (localStorage, chưa mã hoá) vào kho, rồi mở CV gần nhất.
async function startApp() {
  const r = await Vault.loadDocs();
  const docs = r.docs.flatMap(d => {
    try { return [{ ...d, name: String(d.name || "CV không tên"), data: normalize(d.data) }]; }
    catch (e) { console.warn(e); r.bad++; return []; }
  });
  store = { current: r.current, docs };
  let migrated = 0;
  try { migrated = await migrateLegacy(); }
  catch (e) { console.error(e); $("#status").textContent = "Chưa chuyển được CV cũ sang kho mã hoá (vẫn giữ nguyên bản cũ, sẽ thử lại lần sau): " + e.message; }
  if (!store.docs.length) {   // lần đầu dùng app: một CV trống
    const now = Date.now(), doc = { id: uid(), name: "CV chính", data: BLANK(), created: now, updated: now };
    store.docs.push(doc);
    await persistDoc(doc);
  }
  if (!store.docs.some(d => d.id === store.current)) store.current = store.docs[0].id;
  setCurrent(store.current);
  if (r.bad) $("#status").textContent = `${r.bad} CV không giải mã được nên không hiện ra. Dữ liệu của chúng vẫn được giữ nguyên trên máy.`;
  return { migrated };
}

// Bản cũ lưu cả danh sách CV dạng chữ rõ trong localStorage. Trả về null nếu không còn gì.
function legacyStore() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    return { raw, current: s?.current, docs: Array.isArray(s?.docs) ? s.docs : [] };
  } catch (e) { return { raw, docs: [], broken: true }; }
}
function legacyDocs(s) {
  return s.docs.flatMap(d => {
    try {
      const data = normalize(d.data);
      // CV lưu trước khi có ngày tạo: lấy thời điểm tạo từ mã CV (mã bắt đầu bằng thời gian lúc tạo).
      const created = Number(d.created) || idTime(d.id) || Date.now();
      return [{ id: String(d.id || uid()), name: String(d.name || "CV không tên"), data, created, updated: Number(d.updated) || created }];
    } catch (e) { console.warn(e); return []; }
  });
}
function idTime(id) {
  const t = parseInt(String(id).slice(0, 8), 36);
  return t > 1.4e12 && t < 4e12 ? t : 0;
}
// Gộp CV của bản cũ vào kho theo ngày sửa (bản nào mới hơn thì giữ; CV đã xoá không sống lại),
// mã hoá, đọc lại kiểm tra, rồi mới xoá bản rõ. Chạy lại bao nhiêu lần cũng được:
// một tab bản cũ còn mở mà bấm Lưu thì lần sau dữ liệu đó lại được gộp vào.
async function migrateLegacy() {
  const s = legacyStore();
  if (!s) return 0;
  if (s.broken) throw new Error("dữ liệu cũ bị hỏng, không đọc được");
  const fresh = [];
  for (const d of legacyDocs(s)) {
    if ((Vault.tomb.get(d.id) ?? -Infinity) >= d.updated) continue;
    const mine = store.docs.find(x => x.id === d.id);
    if (mine && mine.updated >= d.updated) continue;
    if (mine) Object.assign(mine, d); else store.docs.push(d);
    fresh.push(d);
  }
  if (s.current && !store.docs.some(d => d.id === store.current)) store.current = s.current;
  await Promise.all(fresh.map(d => Vault.putDoc(d)));
  await Vault.verify(fresh);
  if (localStorage.getItem(KEY) === s.raw) localStorage.removeItem(KEY);   // tab cũ vừa ghi thêm thì để lần sau gộp tiếp
  return fresh.length;
}
// Tab bản cũ còn mở vừa ghi vào localStorage: gộp ngay.
addEventListener("storage", e => {
  if (e.key !== KEY || !e.newValue || !store) return;
  migrateLegacy().then(n => { if (n && !document.body.classList.contains("editing")) drawHome(); }).catch(err => console.warn(err));
});

/* ---------- Thay đổi từ máy khác (cloud.js gọi) ---------- */
const editingDoc = id => document.body.classList.contains("editing") && store.current === id;
const remoteGone = new Set();   // CV đang mở bị xoá ở máy khác: giữ tới khi người dùng lưu (giữ lại) hoặc rời đi (bỏ)
let askingRemote = false;
// CV trống "CV chính" app tự tạo lúc mới cài: không gửi lên tài khoản đã có CV.
const isPristine = d => d?.name === "CV chính" && !!d.data && (() => {
  try { return JSON.stringify(normalize(d.data)) === JSON.stringify(normalize(BLANK())); } catch (e) { return false; }
})();
function remoteUpdated(d) {
  try { d.data = normalize(d.data); } catch (e) { return console.warn("CV từ máy khác không hợp lệ", d.id, e); }
  d.name = String(d.name || "CV không tên");
  remoteGone.delete(d.id);
  const doc = store.docs.find(x => x.id === d.id);
  const editing = editingDoc(d.id), dirty = editing && isDirty();
  if (doc) Object.assign(doc, d); else store.docs.push(d);
  if (editing && !dirty) { setCurrent(d.id); build(); render(); flash("CV này vừa được cập nhật từ máy khác."); }
  else if (editing) askRemote(d.id);
  refreshHome();
}
// Đang sửa dở mà máy khác vừa lưu bản mới hơn.
async function askRemote(id) {
  if (askingRemote) return;
  askingRemote = true;
  const c = await choose("CV này vừa được lưu từ máy khác", [
    "Bạn đang có thay đổi chưa lưu, trong khi một máy khác vừa lưu bản mới hơn của CV này.",
    "Lấy bản mới: bỏ thay đổi của bạn. Giữ bản của tôi: sửa tiếp, bấm Lưu sẽ ghi đè bản kia. Giữ cả hai: thay đổi của bạn thành một CV riêng."
  ], [["mine", "Giữ bản của tôi"], ["both", "Giữ cả hai"], ["take", "Lấy bản mới", true]]);
  askingRemote = false;
  if (!editingDoc(id)) return;
  if (c === "both") {
    if (!(await addDoc(uniqueName((draft.name.trim() || cur().name) + " (bản của tôi)"), copy(data)))) return;
    flash("Đã lưu thay đổi của bạn thành một CV riêng.");
  }
  if (c === "both" || c === "take") { setCurrent(id); build(); render(); }
}
function remoteDeleted(id) {
  if (editingDoc(id)) { remoteGone.add(id); flash("CV này vừa bị xoá ở máy khác. Bấm Lưu nếu muốn giữ lại."); return; }
  dropLocal(id);
  if (!store.docs.length) afterFirstSync();
}
function dropLocal(id) {
  store.docs = store.docs.filter(d => d.id !== id);
  thumbs.delete(id);
  if (store.current === id && store.docs.length) setCurrent(store.docs[0].id);
  refreshHome();
}
// Rời CV bị xoá ở máy khác mà không lưu: bỏ hẳn.
function purgeRemoteGone() {
  for (const id of remoteGone) if (store.current !== id || !document.body.classList.contains("editing")) { remoteGone.delete(id); dropLocal(id); }
}
const addConflictCopy = (d, label) => addDoc(uniqueName(`${d.name || "CV"} (${label})`), normalize(d.data));
// Lần đồng bộ đầu xong: luôn còn ít nhất 1 CV và CV đang chọn phải tồn tại.
async function afterFirstSync() {
  if (!store.docs.length) {
    const now = Date.now(), doc = { id: uid(), name: "CV chính", data: BLANK(), created: now, updated: now };
    store.docs.push(doc);
    await persistDoc(doc);
  }
  if (!cur()) setCurrent(store.docs[0].id);
}
const refreshHome = () => { if (store && !document.body.classList.contains("editing")) drawHome(); };
// Thông báo ngắn ở cuối màn hình, tự ẩn.
function flash(text) {
  let t = $("#toast");
  if (!t) document.body.append(t = el("div", { id: "toast", role: "status" }));
  t.textContent = text;
  t.classList.add("on");
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => t.classList.remove("on"), 6000);
}

// Ghi một CV vào kho (mã hoá). Trả về false nếu không ghi được.
async function persistDoc(doc) {
  try { await Vault.putDoc(doc); return true; }
  catch (e) {
    console.error(e);
    $("#status").textContent = "Không lưu được vào trình duyệt (" + (e.name === "QuotaExceededError" ? "bộ nhớ đã đầy" : e.message) + "). Hãy bấm \"Sao lưu\" để giữ một bản sao.";
    return false;
  }
}
function commit() {
  clearTimeout(timer);
  const now = JSON.stringify(data);
  if (now === last) return;
  undoStack.push(last); if (undoStack.length > 100) undoStack.shift();
  redoStack = []; last = now; buttons();
}
function changed() { clearTimeout(timer); timer = setTimeout(commit, 600); showSaveState(); render(); }
function restructure() { changed(); commit(); build(); }
function travel(from, to) {
  commit();
  if (!from.length) return;
  to.push(last); last = from.pop();
  data = JSON.parse(last);
  build(); render(); buttons(); showSaveState();
}
// Chọn CV để sửa và tạo bản nháp mới từ nội dung đã lưu
// (chưa vẽ lại trình soạn thảo: việc đó do trang danh sách lo khi mở CV).
function setCurrent(id) {
  clearTimeout(timer);
  store.current = id;
  data = copy(cur().data); draft.name = cur().name;
  last = saved = JSON.stringify(data); undoStack = []; redoStack = [];
  Vault.setCurrent(id); showName(); buttons(); showSaveState();
}
const isDirty = () => JSON.stringify(data) !== saved || draft.name.trim() !== cur().name;
// Ghi bản nháp vào danh sách CV. Trả về false nếu trình duyệt không cho ghi.
// Trong lúc đang mã hoá và ghi, người dùng vẫn gõ tiếp được: chỉ đánh dấu "đã lưu" đúng phần nội dung lúc bấm Lưu.
async function saveDoc() {
  commit();
  const doc = cur(), before = { data: doc.data, name: doc.name, updated: doc.updated };
  const snap = JSON.stringify(data);
  doc.data = JSON.parse(snap); doc.name = draft.name.trim() || "CV không tên"; doc.updated = Date.now();
  if (!(await persistDoc(doc))) { Object.assign(doc, before); showSaveState(); return false; }
  $("#status").textContent = "";
  remoteGone.delete(doc.id);   // CV bị xoá ở máy khác: lưu tức là giữ lại
  saved = snap;
  if (draft.name.trim() === doc.name || !draft.name.trim()) draft.name = doc.name;
  showName(); showSaveState();
  return true;
}
// Bỏ bản nháp, quay về nội dung đã lưu.
const discardChanges = () => setCurrent(store.current);
function showSaveState() {
  if (data === undefined) return;
  const dirty = isDirty();
  $("#save").disabled = !dirty;
  $("#savestate").textContent = dirty ? "● Chưa lưu" : "✓ Đã lưu";
  $("#savestate").classList.toggle("dirty", dirty);
  // Cửa sổ phóng to có nút Lưu và dòng trạng thái riêng, cập nhật cùng lúc.
  const zs = document.querySelector(".zoomdlg .zsave");
  if (zs) {
    zs.disabled = !dirty;
    const st = document.querySelector(".zoomdlg .zstate");
    st.textContent = dirty ? "● Chưa lưu" : "✓ Đã lưu";
    st.classList.toggle("dirty", dirty);
  }
}
// Thêm CV mới vào danh sách và kho. Trả về mã CV, hoặc null nếu không ghi được.
async function addDoc(name, docData) {
  const now = Date.now(), doc = { id: uid(), name, data: docData, created: now, updated: now };
  store.docs.push(doc);
  if (await persistDoc(doc)) return doc.id;
  store.docs = store.docs.filter(d => d !== doc);
  return null;
}
// Đổi tên từ trang danh sách: lưu ngay.
async function renameDoc(doc, name) {
  const before = { name: doc.name, updated: doc.updated };
  doc.name = name.trim() || "CV không tên";
  doc.updated = Date.now();
  if (!(await persistDoc(doc))) Object.assign(doc, before);
  if (doc === cur()) { draft.name = doc.name; showName(); }
}
function showName() {
  const box = $("#docname");
  if (document.activeElement !== box) box.value = draft.name;
  if (document.body.classList.contains("editing")) document.title = (draft.name.trim() || "CV không tên") + " · CV Builder";
}
function buttons() { $("#undo").disabled = !undoStack.length; $("#redo").disabled = !redoStack.length; }

/* ---------- Thành phần form ---------- */
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return n;
}
const button = (text, onclick, props = {}) => el("button", { type: "button", textContent: text, onclick, ...props });
const row = (...kids) => el("div", { className: "two" }, ...kids);

function field(label, obj, key, { rows, type = "text", options, min, max, step: inc, placeholder = "", after } = {}) {
  const input = options ? el("select", {}, ...options.map(([v, t]) => el("option", { value: v, textContent: t })))
    : rows ? el("textarea", { rows, placeholder }) : el("input", { type, placeholder });
  const shown = type === "range" ? el("span", { className: "val", textContent: obj[key] }) : null;
  if (type === "range") Object.assign(input, { min, max, step: inc });
  if (type === "checkbox") {
    input.checked = !!obj[key];
    input.onchange = () => { obj[key] = input.checked; changed(); after?.(); };
    return el("label", { className: "check" }, input, label);
  }
  input.value = obj[key] ?? "";
  input.oninput = () => {
    obj[key] = typeof obj[key] === "number" ? Number(input.value) : input.value;
    if (shown) shown.textContent = input.value;
    changed(); after?.();
  };
  return el("label", {}, label, shown, input);
}

// Ô nội dung: soạn thấy sao in vậy (editor.js), dữ liệu vẫn lưu kiểu Markdown.
// Thanh công cụ ở trên: đậm, nghiêng, link · gạch đầu dòng, đánh số, tiêu đề con · thụt ra/vào · câu gợi ý.
function richField(label, obj, key, rows, kind) {
  const btns = {};
  const rte = richEditor(obj[key], md => { obj[key] = md; changed(); }, {
    rows, label,
    placeholder: kind === "summary" ? "Vài câu giới thiệu bản thân: kinh nghiệm, thế mạnh, mục tiêu…"
      : "Gõ - rồi dấu cách để bắt đầu gạch đầu dòng. Mỗi ý một dòng.",
    onHistory: redo => rteHistory(rte, redo),
    onState: st => {
      btns.bold.classList.toggle("on", st.bold); btns.italic.classList.toggle("on", st.italic);
      for (const k of ["ul", "ol", "h"]) btns[k].classList.toggle("on", st.k === k);
    }
  });
  // mousedown chặn mặc định để bấm nút không làm mất chỗ đang chọn trong ô soạn.
  const tb = (cmd, text, title, cls = "") => btns[cmd] = button(text, () => rte.cmd(cmd),
    { className: "mini " + cls, title, ariaLabel: title, onmousedown: e => e.preventDefault() });
  const sep = () => el("span", { className: "sep" });
  const ideas = PHRASES[kind] && el("select", { className: "ideas", title: "Chèn một câu mẫu rồi sửa lại cho đúng với bạn" },
    el("option", { value: "", textContent: "💡 Câu gợi ý…" }),
    ...PHRASES[kind].map(p => el("option", { value: p, textContent: p })));
  if (ideas) ideas.onchange = () => {
    if (ideas.value) rte.insertIdea(ideas.value, kind === "summary");
    ideas.value = "";
  };
  const bar = el("div", { className: "rtebar" },
    tb("bold", "B", "In đậm (Ctrl+B)", "bold"), tb("italic", "I", "In nghiêng (Ctrl+I)", "ital"), tb("link", "🔗", "Gắn link cho chữ đang bôi đen (Ctrl+K)"),
    sep(), tb("ul", "•", "Gạch đầu dòng"), tb("ol", "1.", "Đánh số"), tb("h", "H", "Tiêu đề con", "bold"),
    sep(), tb("outdent", "⇤", "Thụt ra (Shift+Tab)"), tb("indent", "⇥", "Thụt vào thành ý con (Tab)"),
    sep(), tb("right", "⇢|", "Đẩy phần chữ phía sau con trỏ sang lề phải (vd. vai trò, thời gian)"),
    ideas);
  const help = el("details", { className: "rtehelp" }, el("summary", { textContent: "Mẹo gõ nhanh" }), el("ul", { innerHTML: [
    "Gõ <kbd>-</kbd> rồi dấu cách ở đầu dòng để có gạch đầu dòng, <kbd>1.</kbd> để đánh số, <kbd>#</kbd> để có tiêu đề con.",
    "<kbd>Enter</kbd> sang ý mới. Bấm <kbd>Enter</kbd> ở một ý trống để thôi gạch đầu dòng.",
    "<kbd>Tab</kbd> thụt vào thành ý con, <kbd>Shift+Tab</kbd> thụt ra.",
    "<kbd>Ctrl+B</kbd> in đậm, <kbd>Ctrl+I</kbd> in nghiêng, <kbd>Ctrl+K</kbd> gắn link. Gõ <kbd>**chữ**</kbd> cũng thành chữ đậm.",
    "Đặt con trỏ trước chữ cần căn phải (vd. vai trò, thời gian) rồi bấm <kbd>⇢|</kbd>: phần sau dấu ⇢ sẽ nằm sát lề phải trên CV. Xoá dấu ⇢ để bỏ.",
    "Dán từ Word hay Google Docs: các dấu • được giữ thành gạch đầu dòng.",
    "<kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd>: hoàn tác / làm lại."].map(x => `<li>${x}</li>`).join("") }));
  const zoomBtn = button("⤢ Phóng to", () => openZoom(wrap),
    { className: "linkbtn", title: "Soạn trong cửa sổ lớn", onmousedown: e => e.preventDefault() });
  const wrap = el("div", { className: "rtef" }, el("div", { className: "rtelbl" }, el("span", { textContent: label }), zoomBtn), bar, rte.box, help);
  // Tiêu đề cửa sổ phóng to, vd. "Mô tả — Kỹ sư phần mềm · Công ty ABC".
  wrap._title = () => [label, [obj.title, obj.org].filter(x => x?.trim()).join(" · ")].filter(Boolean).join(" — ");
  wrap._rte = rte;
  return wrap;
}
// Ctrl+Z / Ctrl+Y trong ô soạn: dùng hoàn tác của app, rồi đặt con trỏ lại đúng ô và đúng chỗ cũ.
// Mỗi ô soạn có số thứ tự data-i (đặt trong build), nên tìm lại được cả khi ô đang nằm trong cửa sổ phóng to.
function rteHistory(rte, redo) {
  const i = rte.box.closest(".rtef")?.dataset.i, pos = rte.getPos();
  travel(redo ? redoStack : undoStack, redo ? undoStack : redoStack);
  const box = document.querySelector(`.rtef[data-i="${i}"] .rte`);
  if (!box || box === rte.box) return;
  box.focus();
  if (pos) box._setPos?.(pos);
}

/* ---------- Phóng to ô soạn ---------- */
// Chuyển nguyên ô soạn (thanh công cụ + nội dung) vào một cửa sổ lớn; chỗ cũ trong cột trái để một dòng giữ chỗ.
// Thu nhỏ (nút ⤡, Esc, bấm ra ngoài) thì chuyển về chỗ cũ. Nội dung, con trỏ, hoàn tác đều giữ nguyên.
const zoomDlg = el("dialog", { className: "zoomdlg" });
document.body.append(zoomDlg);
let zoomPh = null;
function openZoom(wrap) {
  if (zoomDlg.open) closeZoom();
  const pos = wrap._rte.getPos();
  zoomPh = el("div", { className: "rtef-ph" }, el("span", { textContent: "⤢ Đang soạn trong cửa sổ lớn" }),
    button("Thu nhỏ", closeZoom, { className: "mini" }));
  wrap.replaceWith(zoomPh);
  // Nút Lưu ngay trong cửa sổ: lưu xong vẫn soạn tiếp, con trỏ không rời ô soạn (mousedown chặn mất focus).
  const saveBtn = button("💾 Lưu", async () => {
    if (!(await saveDoc())) {
      const st = zoomDlg.querySelector(".zstate");
      if (st) { st.textContent = "⚠ Không lưu được"; st.classList.add("dirty"); }
    }
  },{ className: "primary zsave", title: "Lưu thay đổi (Ctrl+S)", onmousedown: e => e.preventDefault() });
  zoomDlg.replaceChildren(el("div", { className: "zoomhead" },
    el("h3", { textContent: wrap._title() }),
    el("span", { className: "zstate", role: "status" }),
    saveBtn,
    button("⤡ Thu nhỏ", closeZoom, { title: "Thu nhỏ (Esc)" })), wrap);
  showSaveState();
  zoomDlg.showModal();
  fitZoom();
  const box = wrap._rte.box;
  box.focus();
  if (pos) wrap._rte.setPos(pos); else box._setPos({ line: box.children.length - 1, off: Infinity });
}
function closeZoom() {
  if (!zoomDlg.open) return;
  const wrap = zoomDlg.querySelector(".rtef"), pos = wrap?._rte.getPos(), back = wrap && zoomPh?.isConnected;
  if (back) zoomPh.replaceWith(wrap);
  zoomPh = null;
  zoomDlg.replaceChildren();
  zoomDlg.close();   // trình duyệt trả focus về chỗ cũ, nên đặt lại con trỏ sau bước này
  fitZoom();
  if (back) {
    if (pos) { wrap._rte.box.focus({ preventScroll: true }); wrap._rte.setPos(pos); }
    wrap.scrollIntoView({ block: "nearest" });
  }
}
// Điện thoại: bàn phím ảo che mất phần dưới màn hình nhưng không làm trang ngắn lại.
// Đặt cửa sổ phóng to vừa đúng phần còn nhìn thấy, và giữ dòng đang gõ trong tầm nhìn.
const phoneZoom = matchMedia("(max-width:860px)");
function fitZoom() {
  const vv = window.visualViewport;
  if (!zoomDlg.open || !vv || !phoneZoom.matches) {
    zoomDlg.style.height = zoomDlg.style.top = "";
    zoomDlg.classList.remove("kb");
    return;
  }
  zoomDlg.style.height = vv.height + "px";
  zoomDlg.style.top = vv.offsetTop + "px";
  zoomDlg.classList.toggle("kb", vv.height < innerHeight * 0.8);
  keepCaretVisible();
}
function keepCaretVisible() {
  const box = zoomDlg.querySelector(".rte"), s = getSelection();
  if (!box || !s.rangeCount || !box.contains(s.anchorNode)) return;
  let r = s.getRangeAt(0).getBoundingClientRect();
  if (!r.height) {   // con trỏ ở dòng trống: lấy khung của cả dòng
    const n = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
    r = n.getBoundingClientRect();
  }
  const b = box.getBoundingClientRect();
  if (r.bottom > b.bottom - 8) box.scrollTop += r.bottom - b.bottom + 24;
  else if (r.top < b.top + 8) box.scrollTop -= b.top - r.top + 24;
}
window.visualViewport?.addEventListener("resize", fitZoom);
window.visualViewport?.addEventListener("scroll", fitZoom);
phoneZoom.addEventListener?.("change", fitZoom);
zoomDlg.addEventListener("input", () => phoneZoom.matches && keepCaretVisible());
zoomDlg.addEventListener("cancel", e => { e.preventDefault(); closeZoom(); });          // phím Esc
zoomDlg.addEventListener("mousedown", e => { if (e.target === zoomDlg) closeZoom(); });  // bấm ra vùng tối bên ngoài

// Thanh trượt kèm ô số để gõ giá trị chính xác. Giới hạn lấy từ RANGES.
function slider(label, obj, key, unit) {
  const [min, max, inc] = RANGES[key];
  const range = el("input", { type: "range", min, max, step: inc, value: obj[key] });
  const num = el("input", { type: "number", min, max, step: inc, value: obj[key], className: "num", ariaLabel: label });
  const set = (v, from) => {
    obj[key] = snap(key, v);
    if (from !== range) range.value = obj[key];
    if (from !== num) num.value = obj[key];
    changed();
  };
  range.oninput = () => set(range.value, range);
  num.oninput = () => { if (num.value !== "" && +num.value >= min && +num.value <= max) set(num.value, num); };
  num.onchange = () => set(num.value === "" ? obj[key] : num.value);
  return el("div", { className: "field slider" },
    el("div", { className: "lbl" }, el("span", { textContent: label }), el("span", { className: "numwrap" }, num, el("small", { textContent: unit }))), range);
}

// Hàng nút chọn nhanh: [tên, các giá trị sẽ đặt, đang được chọn?].
function presets(label, list) {
  return el("div", { className: "presets" }, el("span", { textContent: label + ":" }),
    ...list.map(([name, values, on]) => button(name, () => { Object.assign(data.settings, values); restructure(); }, { className: "chip" + (on ? " on" : "") })));
}

// Lề trang: 4 ô số quanh hình trang giấy thu nhỏ; nút xích ở giữa để khoá 4 lề bằng nhau.
function marginBox(st) {
  const SIDES = [["mTop", "Trên"], ["mLeft", "Trái"], ["mRight", "Phải"], ["mBottom", "Dưới"]];
  const inner = el("div", { className: "mpage-in" });
  const link = button("", () => {
    st.marginLink = !st.marginLink;
    if (st.marginLink) for (const [k] of SIDES) st[k] = st.mTop;
    sync(); changed();
  }, { className: "mlink" });
  const page = el("div", { className: "mpage" }, inner, link);
  const inputs = {};
  const sync = () => {
    const k = 120 / 210;   // px trên mỗi mm của hình trang thu nhỏ
    inner.style.inset = `${st.mTop * k}px ${st.mRight * k}px ${st.mBottom * k}px ${st.mLeft * k}px`;
    for (const [key, inp] of Object.entries(inputs)) if (document.activeElement !== inp) inp.value = st[key];
    link.textContent = st.marginLink ? "🔒" : "🔓";
    link.title = st.marginLink ? "Đang khoá: 4 lề bằng nhau. Bấm để chỉnh riêng từng lề" : "Đang chỉnh riêng từng lề. Bấm để khoá 4 lề bằng nhau";
    link.classList.toggle("on", st.marginLink);
  };
  const box = el("div", { className: "mbox" }, page);
  for (const [key, name] of SIDES) {
    const [min, max, inc] = RANGES[key];
    const inp = inputs[key] = el("input", { type: "number", min, max, step: inc, className: "num", ariaLabel: "Lề " + name.toLowerCase() });
    const set = v => {
      v = snap(key, v);
      for (const [k] of st.marginLink ? SIDES : [[key]]) st[k] = v;
      sync(); changed();
    };
    inp.oninput = () => { if (inp.value !== "" && +inp.value >= min && +inp.value <= max) set(inp.value); };
    inp.onchange = () => { set(inp.value === "" ? st[key] : inp.value); inp.value = st[key]; };
    box.append(el("label", { className: "m-" + key }, name, el("span", { className: "numwrap" }, inp, el("small", { textContent: "mm" }))));
  }
  sync();
  return el("div", { className: "field" }, el("div", { className: "lbl" }, el("span", { textContent: "Lề trang (mm)" })), box);
}

function tools(list, i, what, extra) {
  const move = d => { [list[i], list[i + d]] = [list[i + d], list[i]]; restructure(); };
  return el("div", { className: "tools" }, extra,
    button("↑", () => move(-1), { className: "mini", title: "Đưa lên", disabled: i === 0 }),
    button("↓", () => move(1), { className: "mini", title: "Đưa xuống", disabled: i === list.length - 1 }),
    button("Xoá", () => { if (confirm("Xoá " + what + " này?")) { list.splice(i, 1); restructure(); } }, { className: "mini" }));
}

function sectionEditor(s) {
  const k = SECTION_KINDS[s.kind], i = data.sections.indexOf(s);
  const box = el("div", { className: "card" },
    tools(data.sections, i, "mục", button(s.hidden ? "Hiện" : "Ẩn", () => { s.hidden = !s.hidden; restructure(); }, { className: "mini" })),
    row(field("Tên mục trên CV", s, "title"), field("Cột (mẫu 2 cột)", s, "column", { options: [["main", "Cột chính"], ["side", "Cột bên"]] })),
    row(field("Font của mục", s, "font", { options: [["", "Theo cả CV"], ...FONT_OPTS] }), field("Cỡ chữ của mục", s, "scale", { options: PCT(70, 150) })));
  if (s.hidden) box.classList.add("off");
  if (k.type === "text") box.append(richField("Nội dung", s, "text", 7, s.kind));
  if (k.type === "list") box.append(richField("Nội dung", s, "text", 5));
  if (k.type === "levels") {
    // Cách nhập: từng dòng có mức độ thành thạo, hoặc gõ tự do như ô mô tả (không có mức độ).
    const setMode = m => {
      if (s.mode === m) return;
      // Lần đầu chuyển sang dạng mô tả: đưa các dòng đã nhập thành gạch đầu dòng để khỏi gõ lại.
      if (m === "text" && !s.text.trim()) s.text = s.items.map(it => it.name.trim()).filter(Boolean).map(x => "- " + x).join("\n");
      s.mode = m; restructure();
    };
    box.append(el("div", { className: "presets" }, el("span", { textContent: "Cách nhập:" }),
      button("Thêm từng " + KIND_LABELS[s.kind].toLowerCase() + " (có mức độ)", () => setMode("items"), { className: "chip" + (s.mode !== "text" ? " on" : "") }),
      button("Nhập dạng mô tả", () => setMode("text"), { className: "chip" + (s.mode === "text" ? " on" : "") })));
  }
  if (k.type === "levels" && s.mode === "text") box.append(richField("Nội dung", s, "text", 6));
  else if (k.type === "levels") {
    box.append(field("Hiện mức độ thành thạo trên CV", s, "showLevels", { type: "checkbox", after: restructure }));
    s.items.forEach((it, j) => box.append(el("div", { className: "item" }, tools(s.items, j, "dòng"),
      field(k.f[0], it, "name"),
      field(s.showLevels ? "Mức độ thành thạo" : "Mức độ thành thạo (đang ẩn trên CV)", it, "level", { options: [[0, "Không hiện thanh"], [1, "1/5 – Mới làm quen"], [2, "2/5 – Cơ bản"], [3, "3/5 – Làm được việc"], [4, "4/5 – Thành thạo"], [5, "5/5 – Chuyên sâu"]] }))));
    box.append(button("+ Thêm", () => { s.items.push({ name: "", level: s.kind === "skills" ? 3 : 0 }); restructure(); }));
  }
  if (k.type === "entries") {
    box.append(field(`${k.f[0]}, ${k.f[1].toLowerCase()} và thời gian nằm chung 1 dòng trên CV`, s, "inline", { type: "checkbox" }));
    s.items.forEach((it, j) => {
      const label = () => [it.title, it.org].filter(Boolean).join(" · ") || "(mục mới)";
      const sum = el("summary", { textContent: label() });
      const refresh = () => sum.textContent = label();
      const end = field("Kết thúc", it, "end", { placeholder: "Jun 2025" });
      const lock = () => end.querySelector("input").disabled = it.present;
      const d = el("details", { className: "item", open: open.has(it) || s.items.length === 1 }, sum,
        tools(s.items, j, "mục con"),
        field(k.f[0], it, "title", { after: refresh }), field(k.f[1], it, "org", { after: refresh }),
        field("Địa điểm", it, "location"),
        row(field("Bắt đầu", it, "start", { placeholder: "Jun 2023" }), end),
        field("Đến hiện tại", it, "present", { type: "checkbox", after: lock }),
        richField("Mô tả", it, "desc", 7, s.kind));
      d.ontoggle = () => d.open ? open.add(it) : open.delete(it);
      lock();
      box.append(d);
    });
    box.append(button("+ Thêm", () => { const it = entry(); s.items.push(it); open.add(it); restructure(); }));
  }
  return box;
}

function addSection(kind) {
  const type = SECTION_KINDS[kind].type;
  data.sections.push(section(kind, type === "entries" ? { items: [entry()] } : type === "levels" ? { items: [{ name: "", level: 0 }] } : {}));
  restructure();
}

function loadPhoto(file) {
  const img = new Image();
  img.onload = () => {
    const side = Math.min(img.width, img.height), c = el("canvas", { width: 400, height: 400 });
    c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 400, 400);
    data.basics.photo = c.toDataURL("image/jpeg", 0.88);
    URL.revokeObjectURL(img.src);
    restructure();
  };
  img.onerror = () => alert("Không đọc được ảnh này.");
  img.src = URL.createObjectURL(file);
}

/* ---------- Các bước ---------- */
const VIEWS = {
  template() {
    const st = data.settings, two = TWO_COL.includes(st.template);
    const tags = ["All", ...new Set(Object.values(TEMPLATES).flatMap(t => t.tags))];
    const chips = el("div", { className: "chips" }, ...tags.map(t => button(t, () => { filter = t; build(); }, { className: t === filter ? "chip on" : "chip" })));
    const grid = el("div", { className: "grid" }, ...Object.entries(TEMPLATES)
      .filter(([, t]) => filter === "All" || t.tags.includes(filter))
      .map(([id, t]) => button("", () => { st.template = id; restructure(); },
        { className: "tpl" + (id === st.template ? " on" : ""), innerHTML: `<div class="thumb ${id}"><i></i><i></i><i></i></div>${t.name}` })));
    const colors = el("div", { className: "chips" }, ...COLORS.map(c => button("", () => { st.accent = c; restructure(); },
      { className: "swatch" + (c === st.accent ? " on" : ""), style: "background:" + c, title: c })));
    return [chips, grid, el("h3", { textContent: "Màu" }), colors, field("Màu tự chọn", st, "accent", { type: "color" }),
      el("h3", { textContent: "Chữ" }),
      presets("Mật độ nhanh", DENSITY.map(([name, v]) => [name, v, Object.entries(v).every(([k, x]) => st[k] === x)])),
      row(field("Font nội dung", st, "font", { options: FONT_OPTS }), field("Font tiêu đề", st, "headFont", { options: [["", "Giống nội dung"], ...FONT_OPTS] })),
      row(slider("Cỡ chữ nội dung", st, "size", "pt"), slider("Giãn dòng", st, "spacing", "×")),
      el("h4", { textContent: "Cỡ chữ từng phần (so với cỡ chữ nội dung)" }),
      row(slider("Họ tên", st, "nameSize", "%"), slider("Chức danh dưới tên", st, "roleSize", "%")),
      row(slider("Tiêu đề mục", st, "headSize", "%"), slider("Tên công việc, trường…", st, "itemSize", "%")),
      row(slider("Ngày tháng, nơi làm, liên hệ", st, "metaSize", "%"), el("div")),
      el("h4", { textContent: "Kiểu chữ" }),
      row(field("Độ đậm tiêu đề mục", st, "headWeight", { options: [[0, "Theo mẫu"], [400, "Thường"], [500, "Vừa"], [600, "Đậm vừa"], [700, "Đậm"]] }),
        field("Chữ tiêu đề mục", st, "headCase", { options: [["upper", "VIẾT HOA"], ["none", "Như đã nhập"]] })),
      field("Căn lề đoạn văn và gạch đầu dòng", st, "align", { options: [["left", "Căn trái"], ["justify", "Căn đều hai bên"]] }),
      el("p", { className: "hint", textContent: "Muốn chỉnh riêng một mục: mở mục đó và chọn \"Font của mục\" / \"Cỡ chữ của mục\"." }),
      el("h3", { textContent: "Khoảng cách" }),
      row(slider("Giữa các mục", st, "sectionGap", "mm"), slider("Giữa các mục con", st, "itemGap", "mm")),
      row(slider("Giữa các dòng, các ý", st, "lineGap", "mm"), slider("Dòng để trống", st, "blankSize", "%")),
      el("p", { className: "hint", textContent: "\"Dòng để trống\" là dòng bạn bấm Enter bỏ trống trong ô nội dung, vd. để tách các dự án. 100% = cao bằng 1 dòng chữ; giảm % để khoảng trống đó hẹp lại." }),
      el("h3", { textContent: "Trang" }),
      presets("Lề nhanh", MARGIN_PRESETS.map(([name, m]) => [name + " " + m, { mTop: m, mBottom: m, mLeft: m, mRight: m, marginLink: true },
        [st.mTop, st.mBottom, st.mLeft, st.mRight].every(x => x === m)])),
      marginBox(st),
      two ? row(slider("Khoảng cách giữa 2 cột", st, "gutter", "mm"),
        field("Độ rộng cột bên", st, "sideWidth", { options: [[0, "Theo mẫu"], ...Array.from({ length: 11 }, (_, i) => 50 + i * 5).map(v => [v, v + " mm"])] }))
        : el("p", { className: "hint", textContent: "Mẫu này chỉ có 1 cột. Chọn mẫu 2 cột để chỉnh khoảng cách giữa 2 cột và độ rộng cột bên." }),
      field("Tự thu nhỏ chữ cho vừa", st, "fitPages", { options: [[0, "Tắt"], [1, "Vừa 1 trang"], [2, "Vừa 2 trang"]] }),
      el("p", { className: "hint", id: "fitinfo", textContent: fitText }),
      field("Hiện ảnh đại diện", st, "photo", { type: "checkbox" }),
      el("div", { className: "tools left resetrow" }, button("↺ Đưa chữ, khoảng cách và lề về mặc định", () => {
        for (const k of [...Object.keys(RANGES), "headFont", "headWeight", "headCase", "align", "marginLink", "fitPages"]) st[k] = BASE_SETTINGS[k];
        restructure();
      }))];
  },
  basics() {
    const b = data.basics;
    const pick = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp" });
    pick.onchange = () => pick.files[0] && loadPhoto(pick.files[0]);
    return [
      el("label", {}, "Ảnh đại diện (tự cắt vuông)", pick),
      b.photo && button("Bỏ ảnh", () => { b.photo = ""; restructure(); }),
      field("Họ tên", b, "name"), field("Chức danh", b, "title"),
      row(field("Email", b, "email", { type: "email" }), field("Điện thoại", b, "phone")),
      field("Địa chỉ", b, "address"),
      row(field("LinkedIn", b, "linkedin"), field("GitHub", b, "github")),
      row(field("Website", b, "website"), field("Ngày sinh", b, "birth"))];
  },
  more() {
    const others = data.sections.filter(s => !OWN_STEP.includes(s.kind));
    const add = el("div", { className: "chips" }, ...Object.keys(SECTION_KINDS).filter(k => !OWN_STEP.includes(k))
      .map(k => button("+ " + KIND_LABELS[k], () => addSection(k), { className: "chip" })));
    return [el("h3", { textContent: "Thêm mục" }), add, ...others.map(sectionEditor)];
  },
  finish() {
    const tips = review(data);
    const order = data.sections.map((s, i) => el("div", { className: "orderrow" },
      el("span", { textContent: s.title + (s.hidden ? " (đang ẩn)" : "") }), tools(data.sections, i, "mục")));
    const name = field("Tên của CV này (trong danh sách)", draft, "name", { after: showName });
    return [name,
      el("h3", { textContent: "Kiểm tra CV" }),
      tips.length ? el("ul", { className: "tips" }, ...tips.map(t => el("li", { textContent: t }))) : el("p", { textContent: "✔ Không thấy vấn đề nào." }),
      el("h3", { textContent: "Thứ tự các mục" }), ...order,
      el("h3", { textContent: "Tải về" }),
      row(button("Xuất PDF", () => $("#print").click(), { className: "primary" }), button("Tải Word", () => $("#word").click()))];
  }
};

function build() {
  const box = $("#editor"), scroll = box.dataset.step === step ? box.scrollTop : 0;
  // Đang phóng to một ô soạn (vd. bấm Ctrl+Z trong đó): vẽ lại xong thì mở lại đúng ô ấy.
  const zoomed = zoomDlg.open && box.dataset.step === step ? zoomDlg.querySelector(".rtef")?.dataset.i : undefined;
  if (zoomDlg.open) { zoomPh = null; zoomDlg.replaceChildren(); zoomDlg.close(); }
  let kids;
  if (VIEWS[step]) kids = VIEWS[step]();
  else {
    const mine = data.sections.filter(s => s.kind === step);
    kids = [...mine.map(sectionEditor), !mine.length && button("+ Thêm mục " + KIND_LABELS[step], () => addSection(step))];
  }
  const i = STEPS.findIndex(s => s[0] === step);
  const go = d => { step = STEPS[i + d][0]; build(); };
  box.replaceChildren(el("h2", { textContent: STEPS[i][1].slice(3) }), ...kids.filter(Boolean),
    el("div", { className: "nav" }, button("← Quay lại", () => go(-1), { disabled: i === 0 }),
      button("Tiếp theo →", () => go(1), { className: "primary", disabled: i === STEPS.length - 1 })));
  box.dataset.step = step;
  box.scrollTop = scroll;
  box.querySelectorAll(".rtef").forEach((f, i) => f.dataset.i = i);
  const again = zoomed !== undefined && box.querySelector(`.rtef[data-i="${zoomed}"]`);
  if (again) openZoom(again);
  $("#steps").replaceChildren(...STEPS.map(([id, t]) => button(t, () => { step = id; build(); }, { className: id === step ? "on" : "" })));
}

/* ---------- Xem trước ---------- */
let fitText = "";   // số trang và cỡ chữ sau khi tự thu nhỏ, hiện ở bước Mẫu & thiết kế
function render() {
  const st = data.settings, result = renderDoc($("#pages"), data);
  $("#status").textContent = result.tooTall ? "Có một đoạn quá dài so với trang và bị cắt. Hãy chia nhỏ đoạn đó."
    : st.fitPages && result.count > st.fitPages ? `Nội dung quá nhiều, thu nhỏ chữ tới 7pt vẫn không vừa ${st.fitPages} trang.` : "";
  fitText = `CV đang có ${result.count} trang` +
    (st.fitPages && result.size < st.size ? `, chữ nội dung đã thu nhỏ còn ${result.size}pt (bạn chọn ${st.size}pt).` : ".");
  if ($("#fitinfo")) $("#fitinfo").textContent = fitText;
  zoom();
}
function zoom() {
  if (!$("#preview").clientWidth) return;   // đang ở trang danh sách CV
  const pages = $("#pages");
  pages.style.transform = "none"; pages.style.height = ""; pages.style.marginLeft = "";
  const k = Math.min(1, ($("#preview").clientWidth - 40) / pages.offsetWidth);
  if (k < 1) {
    pages.style.transform = `scale(${k})`;
    pages.style.marginLeft = "0";
    pages.style.height = pages.scrollHeight * k + "px";
  }
}

/* ---------- Thanh trên ---------- */
const fileName = ext => (data.basics.name.trim().replace(/[^\p{L}\p{N}]+/gu, "_") || "CV") + ext;
function download(text, type, name) {
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("#print").onclick = () => {
  const old = document.title;
  document.title = fileName("_CV");   // tên mặc định của file PDF
  window.print();
  document.title = old;
};
$("#word").onclick = () => download("﻿" + wordHtml(data), "application/msword", fileName("_CV.doc"));
// Sao lưu bản đang soạn (kể cả phần chưa bấm Lưu): chọn bản mã hoá hoặc bản thường, xem home.js.
$("#export").onclick = () => backupDialog([{ ...cur(), name: draft.name.trim() || cur().name, data: copy(data) }], fileName("_CV"));
$("#docname").oninput = e => { draft.name = e.target.value; showName(); showSaveState(); };
$("#docname").onblur = () => showName();
$("#docname").onkeydown = e => { if (e.key === "Enter") e.target.blur(); };
$("#undo").onclick = () => travel(undoStack, redoStack);
$("#redo").onclick = () => travel(redoStack, undoStack);
window.addEventListener("resize", zoom);
$("#save").onclick = () => saveDoc();
addEventListener("keydown", e => {   // Ctrl+S / Cmd+S để lưu
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && document.body.classList.contains("editing")) {
    e.preventDefault();
    if (isDirty()) saveDoc();
  }
});
// Đóng tab / tải lại trang khi còn thay đổi chưa lưu hoặc đang ghi dở vào kho: trình duyệt hỏi lại.
addEventListener("beforeunload", e => {
  if ((document.body.classList.contains("editing") && isDirty()) || Vault.pending()) { e.preventDefault(); e.returnValue = ""; }
});
// Mở khoá xong lock.js mới gọi startApp(); trình soạn thảo và bản xem trước được vẽ khi mở một CV (xem home.js).
