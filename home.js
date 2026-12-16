(self.BUILT ||= {})["home.js"] = 3;
// Trang "CV của bạn": danh sách CV đã lưu với ảnh thu nhỏ, ngày tạo, lần cập nhật cuối;
// tạo / mở / đổi tên / nhân bản / sao lưu / xoá. Địa chỉ #/ là trang danh sách, #/cv/<mã> là trang soạn một CV.

const SORTS = {
  updated: ["Cập nhật gần nhất", (a, b) => b.updated - a.updated],
  created: ["Mới tạo nhất", (a, b) => b.created - a.created],
  name: ["Tên A → Z", (a, b) => a.name.localeCompare(b.name, "vi")]
};
let sortBy = SORTS[localStorage.getItem("cv-sort")] ? localStorage.getItem("cv-sort") : "updated", query = "";
const thumbs = new Map();   // mã CV → { json, node, pages }: chỉ vẽ lại ảnh thu nhỏ khi CV đổi

const pad = n => String(n).padStart(2, "0");
const fmtDay = t => { const d = new Date(t); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const fmtTime = t => { const d = new Date(t); return `${fmtDay(t)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function ago(t) {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "Vừa xong";
  if (m < 60) return m + " phút trước";
  const h = Math.floor(m / 60);
  if (h < 24) return h + " giờ trước";
  const d = Math.floor(h / 24);
  return d < 7 ? d + " ngày trước" : fmtDay(t);
}
const safeName = s => (s.trim().replace(/[^\p{L}\p{N}]+/gu, "_") || "CV");
const uniqueName = base => {
  const names = new Set(store.docs.map(d => d.name));
  if (!names.has(base)) return base;
  let i = 2; while (names.has(`${base} (${i})`)) i++;
  return `${base} (${i})`;
};

/* ---------- Điều hướng ---------- */
const openDoc = id => { location.hash = "#/cv/" + id; };
async function route() {
  if (!store) return;               // chưa mở khoá
  if ($("#savedlg").open) return;   // đang hỏi lưu: chờ người dùng chọn
  const id = decodeURIComponent((location.hash.match(/^#\/cv\/(.+)$/) || [])[1] || "");
  const doc = id && store.docs.find(d => d.id === id);
  if (id && !doc) { location.replace("#/"); return; }
  const editing = document.body.classList.contains("editing");
  const leaving = editing && (!doc || doc.id !== store.current);
  if (leaving) closeZoom();   // đang phóng to ô soạn mà bấm Back: thu nhỏ lại trước
  // Rời trình soạn thảo (nút "Tất cả CV", logo, nút Back của trình duyệt) khi còn thay đổi chưa lưu: hỏi trước.
  if (leaving && isDirty()) {
    const choice = await askSave();
    const stayHere = () => history.pushState(null, "", "#/cv/" + store.current);   // pushState không gây hashchange
    if (choice === "stay" || (choice === "save" && !(await saveDoc()))) { stayHere(); return; }
    if (choice === "discard") discardChanges();
    route();   // đi tiếp tới địa chỉ đã chọn, lần này không còn gì chưa lưu
    return;
  }
  document.body.classList.toggle("editing", !!doc);
  if (doc) {
    if (!editing || doc.id !== store.current) setCurrent(doc.id);   // mở CV: luôn bắt đầu từ bản đã lưu
    showName(); build(); render();
  } else {
    if (leaving) discardChanges();   // không còn thay đổi nào, chỉ dọn bản nháp
    if (lockPending) { location.reload(); return; }   // tab khác vừa bấm "Khoá ngay" (lock.js)
    purgeRemoteGone();   // CV bị xoá ở máy khác mà không bấm Lưu để giữ lại
    document.title = "CV Builder";
    drawHome();
  }
}
addEventListener("hashchange", route);

// Hộp thoại 3 lựa chọn. Trả về "save", "discard" hoặc "stay" (cả khi bấm Esc).
function askSave() {
  const dlg = $("#savedlg");
  dlg.querySelector("p").textContent =
    `CV "${draft.name.trim() || cur().name}" có thay đổi chưa lưu. Nếu chọn "Không lưu", CV sẽ giữ nguyên như lần lưu trước.`;
  dlg.showModal();
  // Bắt cú bấm trên từng nút (không dựa vào sự kiện "close": trình duyệt không phải lúc nào cũng phát nó).
  return new Promise(resolve => {
    const done = choice => { dlg.onclick = dlg.oncancel = null; dlg.close(); resolve(choice); };
    dlg.onclick = e => { const choice = e.target.closest("button")?.value; if (choice) done(choice); };
    dlg.oncancel = e => { e.preventDefault(); done("stay"); };   // phím Esc
  });
}

/* ---------- Thao tác ---------- */
async function createDoc() {
  const id = await addDoc(uniqueName("CV mới"), BLANK());
  if (!id) return;
  step = "basics";
  openDoc(id);
}
async function duplicateDoc(doc) {
  const id = await addDoc(uniqueName(doc.name + " (bản sao)"), copy(doc.data));
  if (id) drawHome(id);
}
async function deleteDoc(doc) {
  if (store.docs.length === 1) return alert("Cần giữ lại ít nhất 1 CV.");
  if (!confirm(`Xoá CV "${doc.name}"?\nKhông hoàn tác được. Nên bấm "Sao lưu" để giữ một bản trước.`)) return;
  try { await Vault.deleteDoc(doc.id, doc.created); }
  catch (e) { return alert("Không xoá được: " + e.message); }
  clearTimeout(timer);
  store.docs = store.docs.filter(d => d !== doc);
  thumbs.delete(doc.id);
  if (doc.id === store.current) setCurrent(store.docs[0].id);
  drawHome();
}

// Sao lưu một hoặc nhiều CV. Mặc định là bản mã hoá (.cvenc); bản thường (.json) chỉ khi có đúng 1 CV.
async function backupDialog(docs, base) {
  const one = docs.length === 1;
  const choice = await choose("Sao lưu CV", [
    "🔒 Bản mã hoá (.cvenc): chỉ mở được bằng mật khẩu hiện tại của bạn. Sau này có đổi mật khẩu thì file này vẫn mở bằng mật khẩu lúc tải.",
    one ? "Bản thường (.json): mở được ở mọi nơi nhưng ai có file cũng đọc được toàn bộ nội dung CV." : ""
  ], [["cancel", "Huỷ"], one && ["json", "Bản thường (.json)"], ["cvenc", "🔒 Bản mã hoá (.cvenc)", true]]);
  if (choice === "cvenc") download(JSON.stringify(await Vault.exportCvenc(docs)), "application/octet-stream", safeName(base) + ".cvenc");
  if (choice === "json" && one) download(JSON.stringify(saveData(docs[0].data), null, 2), "application/json", safeName(base) + ".json");
}
const exportDoc = doc => backupDialog([doc], doc.name);

// Mở file sao lưu: .json (bản thường, mọi phiên bản) hoặc .cvenc (bản mã hoá).
$("#file").onchange = async e => {
  let added = null;
  for (const f of e.target.files) {
    try {
      const obj = JSON.parse(await f.text()), base = f.name.replace(/\.(json|cvenc)$/i, "");
      if (obj?.format === "cv-builder-cvenc") {
        const list = await Vault.importCvenc(obj, wrong => askPassword(f.name, wrong));
        for (const d of list || []) added = await addDoc(uniqueName(String(d.name || base)), normalize(d.data)) || added;
      } else added = await addDoc(uniqueName(base), normalize(obj)) || added;
    }
    catch (err) { alert(`Không mở được file "${f.name}": ${err.message}`); }
  }
  e.target.value = "";
  if (added) drawHome(added);
};

/* ---------- Vẽ trang danh sách ---------- */
// Phần đầu trang (tiêu đề, nút, ô tìm) chỉ tạo một lần; lưới CV vẽ lại mỗi khi có thay đổi.
function homeShell() {
  const search = el("input", { type: "search", placeholder: "Tìm theo tên CV, họ tên, chức danh…", className: "search" });
  search.oninput = () => { query = search.value; drawGrid(); };
  const sort = el("select", { title: "Sắp xếp" }, ...Object.entries(SORTS).map(([k, [t]]) => el("option", { value: k, textContent: t })));
  sort.value = sortBy;
  sort.onchange = () => { sortBy = sort.value; localStorage.setItem("cv-sort", sortBy); drawGrid(); };
  return el("div", { className: "home-inner" },
    el("div", { className: "home-head" },
      el("div", {}, el("h1", { textContent: "CV của bạn" }), el("p", { className: "hint", id: "homecount" })),
      el("div", { className: "home-actions" },
        button("🔐 Bảo mật", openSecurity, { title: "Khoá máy này, đổi mật khẩu, khoá khôi phục" }),
        button("Mở file sao lưu", () => $("#file").click(), { title: "Thêm CV từ file .cvenc hoặc .json" }),
        button("+ Tạo CV mới", createDoc, { className: "primary" }))),
    el("div", { className: "home-tools" }, search, el("label", { className: "sortlbl" }, "Sắp xếp ", sort)),
    el("div", { id: "cvlist" }));
}
function drawHome(flash) {
  const box = $("#homeview");
  if (!box.firstChild) box.append(homeShell());
  drawHomeCount();
  drawGrid(flash);
}
function drawHomeCount() {
  const s = Cloud.status(), n = `${store.docs.length} CV · 🔒 đã mã hoá`;
  $("#homecount").textContent = s.joined ? `${n}, đồng bộ với tài khoản ${s.email}.`
    : `${n}, lưu trong trình duyệt này. Bấm "Sao lưu" trên mỗi CV để có bản sao${s.available && !s.signedIn ? ", hoặc đăng nhập để mở CV ở mọi máy" : ""}.`;
  // Chưa xác nhận đã cất khoá khôi phục (vd. đóng app giữa chừng lúc đặt mật khẩu): nhắc tạo khoá mới.
  $("#homecount").append(!Vault.recoveryOk ? el("span", { className: "warnline" }, " ⚠ Bạn chưa lưu khoá khôi phục. ",
    button("Tạo khoá khôi phục", () => openSecurity("recovery"), { className: "linkbtn" })) : "");
}
function drawGrid(flash) {
  const q = query.trim().toLowerCase();
  const docs = store.docs
    .filter(d => !q || [d.name, d.data.basics.name, d.data.basics.title].some(s => s.toLowerCase().includes(q)))
    .sort(SORTS[sortBy][1]);
  const cards = docs.map(card);
  const list = $("#cvlist");
  list.replaceChildren(
    q && !docs.length ? el("p", { className: "empty", textContent: `Không có CV nào khớp với "${query.trim()}".` }) : "",
    el("div", { className: "cvgrid" }, ...cards, !q && button("", createDoc, { className: "newcard", innerHTML: "<span>+</span>Tạo CV mới" })));
  docs.forEach((d, i) => drawThumb(d, cards[i].querySelector(".thumbbox")));
  if (flash) {
    const c = list.querySelector(`[data-id="${CSS.escape(flash)}"]`);
    c?.scrollIntoView({ block: "nearest" });
    c?.classList.add("flash");
  }
}

function card(doc) {
  const b = doc.data.basics, tpl = TEMPLATES[doc.data.settings.template]?.name || "";
  const nameEl = el("button", { type: "button", className: "cvname", textContent: doc.name, title: "Mở " + doc.name, onclick: () => openDoc(doc.id) });
  const rename = () => {
    const input = el("input", { value: doc.name, className: "cvname-edit", maxLength: 80 });
    let done = false;
    const finish = save => {
      if (done) return; done = true;
      const p = save && input.value.trim() && input.value.trim() !== doc.name ? renameDoc(doc, input.value) : null;
      drawGrid();
      p?.then(() => drawGrid());   // không ghi được thì tên cũ hiện lại
    };
    input.onkeydown = e => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); };
    input.onblur = () => finish(true);
    nameEl.replaceWith(input);
    input.focus(); input.select();
  };
  const current = doc.id === store.current;
  return el("article", { className: "cvcard" + (current ? " current" : "") },
    el("button", { type: "button", className: "thumbbox", title: "Mở để sửa", onclick: () => openDoc(doc.id) },
      current && el("span", { className: "badge", textContent: "Mở gần nhất" })),
    el("div", { className: "cvmeta" },
      nameEl,
      el("div", { className: "cvsub", textContent: [b.name, b.title].filter(s => s.trim()).join(" · ") || "Chưa có thông tin", title: b.title }),
      el("dl", { className: "cvdates" },
        el("dt", { textContent: "Ngày tạo" }), el("dd", { textContent: fmtTime(doc.created) }),
        el("dt", { textContent: "Cập nhật" }), el("dd", { textContent: ago(doc.updated), title: fmtTime(doc.updated) }),
        el("dt", { textContent: "Mẫu" }), el("dd", { className: "pagesinfo", textContent: tpl }))),
    el("div", { className: "cvtools" },
      button("Đổi tên", rename),
      button("Nhân bản", () => duplicateDoc(doc)),
      button("Sao lưu", () => exportDoc(doc), { title: "Tải bản sao lưu (mã hoá hoặc thường)" }),
      button("Xoá", () => deleteDoc(doc), { className: "danger" })));
}

// Ảnh thu nhỏ: trang đầu của CV, vẽ bằng đúng bộ dàn trang của bản xem trước.
function drawThumb(doc, box) {
  const article = box.closest(".cvcard");
  article.dataset.id = doc.id;
  const json = JSON.stringify(doc.data);
  let t = thumbs.get(doc.id);
  if (!t || t.json !== json) {
    const node = el("div", { className: "cvpreview" });
    box.append(node);
    const r = renderDoc(node, doc.data);
    node.querySelectorAll(".page:not(:first-child)").forEach(p => p.remove());
    t = { json, node, pages: r.count };
    thumbs.set(doc.id, t);
  } else box.append(t.node);
  const info = article.querySelector(".pagesinfo");
  info.textContent = [info.textContent, t.pages + " trang"].filter(Boolean).join(" · ");
  fitThumb(box);
}
function fitThumb(box) {
  const mini = box.querySelector(".cvpreview");
  if (!mini) return;
  const k = Math.min(0.26, (box.clientWidth - 28) / mini.offsetWidth);
  mini.style.transform = `scale(${k})`;
  mini.style.left = (box.clientWidth - mini.offsetWidth * k) / 2 + "px";
}
addEventListener("resize", () => document.querySelectorAll("#homeview .thumbbox").forEach(fitThumb));

// Font tải xong thì ảnh thu nhỏ vẽ lúc trước bị sai kích thước chữ: vẽ lại.
document.fonts.ready.then(() => {
  thumbs.clear();
  if (!store) return;   // chưa mở khoá: lúc mở xong sẽ vẽ
  document.body.classList.contains("editing") ? render() : drawHome();
});
// Trang đầu tiên được vẽ sau khi mở khoá (lock.js gọi route()).
