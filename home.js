// Trang "CV của bạn": danh sách CV đã lưu với ảnh thu nhỏ, ngày tạo, lần cập nhật cuối;
// tạo / mở / đổi tên / nhân bản / tải về / xoá. Địa chỉ #/ là trang danh sách, #/cv/<mã> là trang soạn một CV.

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
    if (choice === "stay" || (choice === "save" && !saveDoc())) { stayHere(); return; }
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
function createDoc() {
  const id = addDoc(uniqueName("CV mới"), BLANK());
  step = "basics";
  openDoc(id);
}
function duplicateDoc(doc) {
  const id = addDoc(uniqueName(doc.name + " (bản sao)"), copy(doc.data));
  drawHome(id);
}
function deleteDoc(doc) {
  if (store.docs.length === 1) return alert("Cần giữ lại ít nhất 1 CV.");
  if (!confirm(`Xoá CV "${doc.name}"?\nKhông hoàn tác được. Nên bấm "Tải JSON" để sao lưu trước.`)) return;
  clearTimeout(timer);
  store.docs = store.docs.filter(d => d !== doc);
  thumbs.delete(doc.id);
  if (doc.id === store.current) setCurrent(store.docs[0].id);
  persist();
  drawHome();
}
function exportDoc(doc) {
  download(JSON.stringify(saveData(doc.data), null, 2), "application/json", safeName(doc.name) + ".json");
}
$("#file").onchange = async e => {
  let added = null;
  for (const f of e.target.files) {
    try { added = addDoc(uniqueName(f.name.replace(/\.json$/i, "")), normalize(JSON.parse(await f.text()))); }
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
        button("Mở file .json", () => $("#file").click(), { title: "Thêm CV từ file đã lưu" }),
        button("+ Tạo CV mới", createDoc, { className: "primary" }))),
    el("div", { className: "home-tools" }, search, el("label", { className: "sortlbl" }, "Sắp xếp ", sort)),
    el("div", { id: "cvlist" }));
}
function drawHome(flash) {
  const box = $("#homeview");
  if (!box.firstChild) box.append(homeShell());
  $("#homecount").textContent = `${store.docs.length} CV · lưu trong trình duyệt này. Bấm "Tải JSON" trên mỗi CV để có bản sao lưu.`;
  drawGrid(flash);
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
      if (save && input.value.trim() && input.value.trim() !== doc.name) renameDoc(doc, input.value);
      drawGrid();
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
      button("Tải JSON", () => exportDoc(doc), { title: "Tải file .json để sao lưu" }),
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
  document.body.classList.contains("editing") ? render() : drawHome();
});
route();
