(self.BUILT ||= {})["lock.js"] = 3;
// Màn hình khoá: đặt mật khẩu lần đầu, mở khoá, quên mật khẩu (dùng khoá khôi phục), xoá dữ liệu khi không còn cách mở.
// Hộp thoại "Bảo mật" ở trang danh sách: khoá ngay, đổi mật khẩu, tạo khoá khôi phục mới, thôi ghi nhớ máy này.
// Đây cũng là nơi khởi động app: kiểm tra đủ file cùng phiên bản → mở kho → mở khoá → startApp() → route().
const BUILD = 3;
// Yêu cầu mật khẩu mã hoá, giống chính sách mật khẩu đặt trong Firebase (Authentication → Settings → Password policy):
// 8–4096 ký tự, có chữ hoa, chữ thường, chữ số và ký tự đặc biệt. Chỉ kiểm tra khi đặt mật khẩu mới;
// mật khẩu đặt trước đây vẫn mở khoá được (giống "Force upgrade on sign-in" đang tắt).
const PASS_MIN = 8, PASS_MAX = 4096;
const PASS_RULES = [
  [p => p.length >= PASS_MIN, `Ít nhất ${PASS_MIN} ký tự`],
  [p => /\p{Lu}/u.test(p), "Chữ hoa (A–Z)"],
  [p => /\p{Ll}/u.test(p), "Chữ thường (a–z)"],
  [p => /\p{Nd}/u.test(p), "Chữ số (0–9)"],
  [p => /[^\p{L}\p{N}\s]/u.test(p), "Ký tự đặc biệt (!@#…)"]
];
// Chữ có dấu gõ kiểu tổ hợp (NFD) tách thành chữ + dấu: ghép lại trước khi kiểm tra, để dấu không bị tính là ký tự đặc biệt.
const passMissing = p => PASS_RULES.filter(([test]) => !test(p.normalize("NFC"))).map(([, text]) => text);
const FILES = ["data.js", "render.js", "editor.js", "crypto.js", "vault.js", "app.js", "home.js", "config.js", "cloud.js", "account.js", "pwa.js", "lock.js"];
let lockPending = false;   // tab khác vừa khoá máy: khoá luôn tab này khi về trang danh sách
const chan = "BroadcastChannel" in self ? new BroadcastChannel("cv-vault") : null;

/* ---------- Thành phần dùng chung ---------- */
const lockCard = el("div", { className: "lockcard" });
const lockBox = el("div", { id: "lock" }, lockCard);
const linkBtn = (text, onclick) => button(text, onclick, { className: "linkbtn" });

// Ô mật khẩu có nút hiện/ẩn. rules = true: kèm danh sách yêu cầu mật khẩu, tự đánh dấu ✓ khi gõ (ô đặt mật khẩu mới).
function passField(label, autocomplete, rules = false) {
  const input = el("input", { type: "password", autocomplete, spellcheck: false, autocapitalize: "off", maxLength: PASS_MAX });
  const eye = button("👁", () => { input.type = input.type === "password" ? "text" : "password"; input.focus(); },
    { className: "eye", title: "Hiện / ẩn mật khẩu", ariaLabel: "Hiện hoặc ẩn mật khẩu" });
  const field = el("label", {}, label, el("span", { className: "pw" }, input, eye));
  if (!rules) return { input, node: field };
  const items = PASS_RULES.map(([, text]) => el("li", { textContent: text }));
  const show = () => { const miss = passMissing(input.value); items.forEach((li, i) => li.classList.toggle("ok", !miss.includes(PASS_RULES[i][1]))); };
  input.addEventListener("input", show);
  show();
  return { input, node: el("div", { className: "pwfield" }, field, el("ul", { className: "pwrules", ariaLabel: "Yêu cầu mật khẩu" }, ...items)) };
}
function rememberBox() {
  const input = el("input", { type: "checkbox", checked: true });
  return { input, node: el("label", { className: "check" }, input, "Ghi nhớ trên máy này 30 ngày (không tích nếu là máy dùng chung)") };
}
function checkPass(p1, p2) {
  const miss = passMissing(p1);
  if (miss.length) return "Mật khẩu chưa đủ yêu cầu, còn thiếu: " + miss.map(t => t.replace(/ \(.*\)$/, "").toLowerCase()).join(", ") + ".";
  if (p1.length > PASS_MAX) return `Mật khẩu dài tối đa ${PASS_MAX} ký tự.`;
  if (p1 !== p2) return "Hai lần nhập mật khẩu không khớp.";
  return "";
}

// Vẽ một biểu mẫu vào `host` (thẻ khoá hoặc hộp thoại). onSubmit trả về chuỗi lỗi để hiện, hoặc không trả gì.
function screen(host, { title, intro = [], fields = [], submit, danger, onSubmit, extra = [], account = false }) {
  const msg = el("p", { className: "lockmsg", role: "alert" });
  const go = el("button", { type: "submit", className: danger ? "dangerbtn" : "primary", textContent: submit });
  // Ô tên đăng nhập ẩn để trình quản lý mật khẩu biết mật khẩu này thuộc về đâu
  // (biểu mẫu đăng nhập tài khoản thì có ô email riêng).
  const user = !account && el("input", { type: "text", name: "username", autocomplete: "username", value: "CV Builder", hidden: true });
  const f = el("form", { className: "lockform", noValidate: true }, user, el("h2", { textContent: title }),
    ...intro.filter(Boolean).map(t => typeof t === "string" ? el("p", { textContent: t }) : t),
    ...fields, msg, el("div", { className: "dlgbtns" }, go), ...extra);
  f.onsubmit = async e => {
    e.preventDefault();
    if (go.disabled) return;
    const label = go.textContent;
    msg.textContent = ""; go.disabled = true; go.textContent = "Đang xử lý…";
    try { const err = await onSubmit(); if (err) msg.textContent = err; }
    catch (x) { console.error(x); msg.textContent = "Có lỗi: " + (x?.message || x); }
    finally { if (go.isConnected) { go.disabled = false; go.textContent = label; } }
  };
  host.replaceChildren(f);
  f.querySelector("input:not([hidden]):not([type=checkbox])")?.focus();
  return f;
}

// Hộp thoại chung (hỏi chọn, hỏi mật khẩu file .cvenc).
const mdlg = el("dialog", { className: "dlg" });
const secdlg = el("dialog", { className: "dlg secdlg" });
document.body.append(mdlg, secdlg);
// Trả về giá trị của nút được bấm; Esc trả về "cancel". buttons: [giá trị, chữ, là nút chính?] (bỏ qua mục rỗng).
function choose(title, paras, buttons) {
  mdlg.replaceChildren(el("h3", { textContent: title }), ...paras.filter(Boolean).map(t => el("p", { textContent: t })),
    el("div", { className: "dlgbtns" }, ...buttons.filter(Boolean).map(([value, text, primary], i) =>
      el("button", { type: "button", value, textContent: text, className: primary ? "primary" : "", style: i === 0 ? "margin-right:auto" : "" }))));
  mdlg.showModal();
  mdlg.querySelector("button.primary")?.focus();
  return new Promise(resolve => {
    const done = v => { mdlg.onclick = mdlg.oncancel = null; mdlg.close(); resolve(v); };
    mdlg.onclick = e => { const v = e.target.closest("button")?.value; if (v) done(v); };
    mdlg.oncancel = e => { e.preventDefault(); done("cancel"); };
  });
}
// Mật khẩu để mở file .cvenc tạo bằng khoá khác (máy khác, hoặc trước khi đặt lại dữ liệu). null nếu huỷ.
function askPassword(fileName, wrong) {
  const p = passField("Mật khẩu", "current-password");
  return new Promise(resolve => {
    const done = v => { mdlg.oncancel = null; mdlg.close(); resolve(v); };
    screen(mdlg, {
      title: "Mở file sao lưu mã hoá",
      intro: [`File "${fileName}" được mã hoá bằng một mật khẩu khác. Nhập mật khẩu đã dùng lúc tải file này.`],
      fields: [p.node], submit: "Mở file",
      extra: [el("div", { className: "locklinks" }, linkBtn("Huỷ", () => done(null)))],
      onSubmit: () => p.input.value ? done(p.input.value) : "Hãy nhập mật khẩu."
    });
    if (wrong) mdlg.querySelector(".lockmsg").textContent = "Sai mật khẩu.";
    mdlg.oncancel = e => { e.preventDefault(); done(null); };
    mdlg.showModal();
    p.input.focus();
  });
}

/* ---------- Màn hình khoá ---------- */
function showSetup(note = "") {
  const legacy = legacyStore(), old = legacy && !legacy.broken ? legacyDocs(legacy) : [];
  const p1 = passField("Mật khẩu", "new-password", true), p2 = passField("Nhập lại mật khẩu", "new-password"), rem = rememberBox();
  screen(lockCard, {
    title: "Đặt mật khẩu bảo vệ CV",
    intro: [note && el("p", { className: "okline", textContent: note }),
      "CV sẽ được mã hoá ngay trên máy này. Không có mật khẩu thì không ai đọc được nội dung, kể cả khi lấy được dữ liệu của trình duyệt.",
      old.length ? `Có ${old.length} CV đang lưu trên máy ở dạng chưa mã hoá: chúng sẽ được mã hoá ngay sau bước này.` : "",
      el("p", { className: "warn", textContent: "Quên mật khẩu thì chỉ mở lại được bằng khoá khôi phục ở bước sau. Mất cả hai thì không ai cứu được dữ liệu." })],
    fields: [p1.node, p2.node, rem.node], submit: "Tiếp tục",
    extra: [Cloud.available && !note && el("div", { className: "locklinks" },
      linkBtn(Cloud.user ? `☁ Lấy CV từ tài khoản ${Cloud.status().email}` : "☁ Đã dùng CV Builder ở máy khác? Đăng nhập để lấy CV về", showAccountSignIn))],
    async onSubmit() {
      const err = checkPass(p1.input.value, p2.input.value);
      if (err) return err;
      let code;
      try { code = await Vault.setup(p1.input.value, rem.input.checked); }
      catch (e) {
        if (e.message !== "EXISTS") throw e;
        await Vault.reload();
        return showUnlock("Máy này vừa được đặt mật khẩu ở một cửa sổ khác. Hãy nhập mật khẩu đó.");
      }
      showRecovery(lockCard, code, enter, { backup: old });
    }
  });
}

// Hiện khoá khôi phục và chỉ cho đi tiếp khi người dùng đã tải file khoá hoặc gõ đúng 4 ký tự cuối.
function showRecovery(host, code, then, { note = "", backup = [] } = {}) {
  const pretty = Crypt.showCode(code);
  let saved = false;
  const copyBtn = button("Sao chép", async () => {
    try { await navigator.clipboard.writeText(pretty); copyBtn.textContent = "✓ Đã chép"; } catch (e) { copyBtn.textContent = "Không chép được"; }
  });
  const fileBtn = button("Tải file khoá (.txt)", () => {
    download(`CV Builder: khoá khôi phục\r\n\r\n${pretty}\r\n\r\nDùng khoá này để đặt lại mật khẩu khi quên (màn hình khoá → "Quên mật khẩu?").\r\n` +
      `Ai có khoá này đều mở được CV của bạn: hãy cất nơi an toàn, đừng gửi cho người khác.\r\n\r\nTạo lúc: ${fmtTime(Date.now())}\r\nTrang: ${location.origin + location.pathname}\r\n`,
      "text/plain", "CV-Builder-khoa-khoi-phuc.txt");
    saved = true; fileBtn.textContent = "✓ Đã tải file khoá";
  });
  const last4 = el("input", { maxLength: 4, autocomplete: "off", spellcheck: false, autocapitalize: "characters", className: "code4" });
  const backupBtn = backup.length ? button(`Tải bản sao lưu mã hoá của ${backup.length} CV cũ (.cvenc)`, async () => {
    download(JSON.stringify(await Vault.exportCvenc(backup)), "application/octet-stream", "CV-Builder-sao-luu.cvenc");
    backupBtn.textContent = "✓ Đã tải bản sao lưu";
  }) : null;
  screen(host, {
    title: "Khoá khôi phục",
    intro: [note, "Dùng khoá này khi quên mật khẩu. App chỉ hiện khoá một lần: hãy in ra hoặc cất trong trình quản lý mật khẩu."],
    fields: [el("div", { className: "codebox", textContent: pretty }), el("div", { className: "tools left" }, copyBtn, fileBtn),
      backupBtn && el("p", { className: "hint" }, "Nên tải thêm một bản sao lưu trước khi chuyển dữ liệu: ", backupBtn),
      el("label", {}, "Gõ 4 ký tự cuối của khoá để xác nhận đã lưu (hoặc bấm \"Tải file khoá\")", last4)],
    submit: "Tôi đã lưu khoá, tiếp tục",
    async onSubmit() {
      if (!saved && Crypt.cleanCode("00000000000000000000" + last4.value)?.slice(-4) !== code.slice(-4))
        return "Hãy tải file khoá hoặc gõ đúng 4 ký tự cuối để xác nhận bạn đã lưu khoá.";
      await Vault.confirmRecovery();
      await then();
    }
  });
}

function showUnlock(note = "") {
  const p = passField("Mật khẩu", "current-password"), rem = rememberBox();
  screen(lockCard, {
    title: "Mở khoá CV", intro: [note, "Nhập mật khẩu mã hoá đã đặt trên máy này."],
    fields: [p.node, rem.node], submit: "Mở khoá",
    extra: [el("div", { className: "locklinks" },
      linkBtn("Quên mật khẩu? Dùng khoá khôi phục", showForgot),
      linkBtn("Không còn cách nào mở? Xoá dữ liệu trên máy", showReset))],
    async onSubmit() {
      if (!p.input.value) return "Hãy nhập mật khẩu.";
      if (!(await Vault.unlock(p.input.value, rem.input.checked)) &&
        !((await adoptCloudKeys()) && await Vault.unlock(p.input.value, rem.input.checked))) { p.input.select(); return "Sai mật khẩu."; }
      // Lần trước đóng app khi chưa xác nhận đã lưu khoá khôi phục: tạo khoá mới ngay (đang có mật khẩu trong tay).
      if (!Vault.recoveryOk) return showRecovery(lockCard, await Vault.newRecovery(p.input.value), enter,
        { note: "Lần trước bạn chưa xác nhận đã lưu khoá khôi phục, nên app tạo khoá mới. Khoá cũ (nếu có) không còn dùng được." });
      await enter();
    }
  });
}

function showForgot() {
  const code = el("input", { autocomplete: "off", spellcheck: false, autocapitalize: "characters", placeholder: "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX", className: "codein" });
  const p1 = passField("Mật khẩu mới", "new-password", true), p2 = passField("Nhập lại mật khẩu mới", "new-password"), rem = rememberBox();
  screen(lockCard, {
    title: "Đặt lại mật khẩu", intro: ["Nhập khoá khôi phục 24 ký tự đã lưu lúc đặt mật khẩu, rồi chọn mật khẩu mới."],
    fields: [el("label", {}, "Khoá khôi phục", code), p1.node, p2.node, rem.node], submit: "Đặt mật khẩu mới",
    extra: [el("div", { className: "locklinks" }, linkBtn("← Quay lại", () => showUnlock()))],
    async onSubmit() {
      const err = checkPass(p1.input.value, p2.input.value);
      if (err) return err;
      let r = await Vault.recover(code.value, p1.input.value, rem.input.checked);
      if (r === "wrong" && await adoptCloudKeys()) r = await Vault.recover(code.value, p1.input.value, rem.input.checked);
      if (r === "format") return "Khoá khôi phục gồm 24 chữ và số (có thể gõ kèm dấu gạch nối).";
      if (r === "wrong") return "Khoá khôi phục không đúng.";
      await enter();
    }
  });
}

function showReset() {
  const typed = el("input", { autocomplete: "off", spellcheck: false });
  screen(lockCard, {
    title: "Xoá dữ liệu trên máy này",
    intro: [el("p", { className: "warn", textContent: "Toàn bộ CV đã mã hoá trên máy này sẽ bị xoá vĩnh viễn. Chỉ làm khi bạn đã quên cả mật khẩu lẫn khoá khôi phục." }),
      "Sau đó bạn đặt mật khẩu mới và có thể mở lại các file sao lưu: file .json, hoặc file .cvenc nếu còn nhớ mật khẩu lúc tải file đó."],
    fields: [el("label", {}, "Gõ chữ XOÁ để xác nhận", typed)], submit: "Xoá vĩnh viễn", danger: true,
    extra: [el("div", { className: "locklinks" }, linkBtn("← Quay lại", () => showUnlock()))],
    async onSubmit() {
      if (!["XOÁ", "XOA"].includes(typed.value.trim().toUpperCase())) return "Hãy gõ đúng chữ XOÁ.";
      chan?.postMessage("lock");
      await Vault.reset();
      location.reload();
    }
  });
}

function fatal(text, reload) {
  lockCard.replaceChildren(el("div", { className: "lockform" }, el("h2", { textContent: "Chưa mở được CV Builder" }),
    el("p", { textContent: text }), reload && el("div", { className: "dlgbtns" }, button("Tải lại trang", () => location.reload(), { className: "primary" }))));
}

/* ---------- Hộp thoại Bảo mật (trang danh sách) ---------- */
async function openSecurity(start) {
  const host = el("div");
  secdlg.replaceChildren(host);
  const back = () => el("div", { className: "locklinks" }, linkBtn("← Quay lại", menu));
  async function menu() {
    const until = await Vault.rememberedUntil();
    host.replaceChildren(el("div", { className: "lockform" },
      el("h2", { textContent: "🔐 Bảo mật" }),
      el("p", { textContent: "CV trên máy này được mã hoá bằng AES-256. Chỉ mở được bằng mật khẩu của bạn hoặc khoá khôi phục." }),
      el("p", { className: "hint", textContent: until > Date.now()
        ? `Máy này được ghi nhớ đến ${fmtTime(until)}. Sau đó app sẽ hỏi lại mật khẩu.`
        : "Máy này không được ghi nhớ: đóng app là phải nhập lại mật khẩu." }),
      !Vault.recoveryOk && el("p", { className: "warn", textContent: "Bạn chưa lưu khoá khôi phục. Quên mật khẩu sẽ mất toàn bộ CV." }),
      el("div", { className: "secbtns" },
        button("🔒 Khoá ngay", lockNow, { className: "primary" }),
        button("Đổi mật khẩu", changePass),
        button("Tạo khoá khôi phục mới", newRecovery),
        until > Date.now() && button("Thôi ghi nhớ máy này", async () => { await Vault.forget(); menu(); })),
      el("div", { className: "dlgbtns" }, el("span", { className: "sp" }), button("Đóng", () => secdlg.close()))));
  }
  function changePass() {
    const o = passField("Mật khẩu hiện tại", "current-password"), p1 = passField("Mật khẩu mới", "new-password", true), p2 = passField("Nhập lại mật khẩu mới", "new-password");
    screen(host, {
      title: "Đổi mật khẩu", intro: ["Khoá khôi phục giữ nguyên. Các file .cvenc đã tải trước đây vẫn mở bằng mật khẩu cũ."],
      fields: [o.node, p1.node, p2.node], submit: "Đổi mật khẩu", extra: [back()],
      async onSubmit() {
        const err = checkPass(p1.input.value, p2.input.value);
        if (err) return err;
        if (!(await Vault.changePass(o.input.value, p1.input.value))) return "Mật khẩu hiện tại không đúng.";
        await menu();
        host.querySelector(".hint")?.before(el("p", { className: "okline", textContent: "✓ Đã đổi mật khẩu." }));
      }
    });
  }
  function newRecovery() {
    const o = passField("Mật khẩu hiện tại", "current-password");
    screen(host, {
      title: "Tạo khoá khôi phục mới", intro: ["Khoá khôi phục cũ sẽ không dùng được nữa."],
      fields: [o.node], submit: "Tạo khoá mới", extra: [back()],
      async onSubmit() {
        const code = await Vault.newRecovery(o.input.value);
        if (!code) return "Mật khẩu không đúng.";
        drawHome();
        showRecovery(host, code, async () => { drawHome(); await menu(); });
      }
    });
  }
  start === "recovery" ? newRecovery() : await menu();
  if (!secdlg.open) secdlg.showModal();
}
async function lockNow() {
  await Vault.lock();
  chan?.postMessage("lock");
  location.reload();
}
// Tab khác vừa khoá: khoá luôn tab này, trừ khi đang có thay đổi chưa lưu (khoá khi quay về danh sách).
if (chan) chan.onmessage = e => {
  if (e.data !== "lock") return;
  lockPending = true;
  if (!document.body.classList.contains("editing") || !isDirty()) location.reload();
  else $("#status").textContent = "Máy này vừa được khoá ở một cửa sổ khác. Hãy lưu CV này rồi quay về danh sách: app sẽ khoá lại.";
};

/* ---------- Khởi động ---------- */
async function enter() {
  lockCard.replaceChildren(el("p", { className: "lockwait", textContent: "Đang mở CV…" }));
  try {
    const { migrated } = await startApp();
    lockBox.remove();
    document.body.classList.remove("locked");
    route();
    Cloud.start();
    if (migrated) $("#status").textContent = `Đã mã hoá ${migrated} CV cũ. Bản chưa mã hoá đã được xoá khỏi trình duyệt.`;
  } catch (e) {
    console.error(e);
    fatal("Không mở được kho CV: " + e.message, true);
  }
}
async function boot() {
  document.getElementById("boot")?.remove();
  document.body.prepend(lockBox);
  // Các file phải cùng một phiên bản (mạng chập chờn lúc cập nhật có thể lẫn file cũ từ bộ nhớ đệm): lệch thì tải lại một lần.
  const stale = FILES.filter(f => self.BUILT?.[f] !== BUILD);
  if (stale.length) {
    console.warn("File khác phiên bản:", stale);
    const last = Number(sessionStorage.getItem("cv-build-reload")) || 0;
    if (Date.now() - last > 60000) { sessionStorage.setItem("cv-build-reload", Date.now()); location.reload(); return; }
    return fatal("App đang cập nhật dở (một số file vẫn là bản cũ). Hãy kết nối mạng rồi tải lại trang.", true);
  }
  if (!self.isSecureContext || !self.crypto?.subtle || !self.indexedDB)
    return fatal("Trình duyệt này không cho dùng mã hoá ở đây. Hãy mở CV Builder qua https (trang trên mạng) hoặc http://localhost, bằng Chrome, Edge, Safari hoặc Firefox bản mới.");
  try {
    await Vault.open();
    if (!Vault.hasKeys()) return showSetup();
    const r = await Vault.tryRemembered();
    if (r === "ok") return await enter();
    showUnlock(r === "expired" ? "Đã quá 30 ngày kể từ lần nhập mật khẩu gần nhất trên máy này." : "");
  } catch (e) {
    console.error(e);
    fatal("Không mở được bộ nhớ của trình duyệt (" + e.message + "). Nếu đang ở chế độ ẩn danh, hãy thử cửa sổ thường.", true);
  }
}
boot();
