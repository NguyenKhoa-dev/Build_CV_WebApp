(self.BUILT ||= {})["account.js"] = 3;
// Tài khoản và đồng bộ: đăng nhập (Google hoặc email), hộp thoại Tài khoản, chỉ báo đồng bộ trên thanh trên cùng,
// hỏi mật khẩu mã hoá của tài khoản khi gộp máy này vào tài khoản đã có CV (cloud.js gọi askAccountKey).
// Hai loại mật khẩu khác nhau:
//  - mật khẩu đăng nhập: để vào tài khoản (Firebase giữ), quên thì đặt lại qua email;
//  - mật khẩu mã hoá: để mở CV, không bao giờ rời máy, quên thì chỉ cứu được bằng khoá khôi phục.
// Các hàm dùng chung (screen, passField, choose…) nằm trong lock.js, được nạp ngay sau file này.

const acctdlg = el("dialog", { className: "dlg secdlg" });
const keydlg = el("dialog", { className: "dlg secdlg" });
document.body.append(acctdlg, keydlg);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function authError(e) {
  const c = e?.code || "";
  if (["auth/invalid-credential", "auth/invalid-login-credentials", "auth/wrong-password", "auth/user-not-found"].includes(c))
    return "Sai email hoặc mật khẩu đăng nhập.";
  if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request" || c === "auth/user-cancelled") return "";
  return ({
    "auth/email-already-in-use": "Email này đã có tài khoản. Hãy đăng nhập (nếu trước đây bạn dùng Google thì bấm \"Đăng nhập bằng Google\").",
    "auth/invalid-email": "Email không hợp lệ.",
    "auth/missing-password": "Hãy nhập mật khẩu.",
    "auth/weak-password": "Mật khẩu đăng nhập chưa đủ mạnh.",
    "auth/password-does-not-meet-requirements": "Mật khẩu đăng nhập chưa đủ yêu cầu (8 ký tự trở lên, có chữ hoa, chữ thường, chữ số và ký tự đặc biệt).",
    "auth/popup-blocked": "Trình duyệt đã chặn cửa sổ đăng nhập Google. Hãy cho phép cửa sổ bật lên rồi thử lại, hoặc đăng nhập bằng email.",
    "auth/operation-not-supported-in-this-environment": "Không đăng nhập Google được ở đây. Hãy đăng nhập bằng email, hoặc mở trang bằng Safari/Chrome.",
    "auth/network-request-failed": "Không kết nối được máy chủ. Hãy kiểm tra mạng.",
    "auth/too-many-requests": "Thử quá nhiều lần. Hãy đợi vài phút rồi thử lại.",
    "auth/user-disabled": "Tài khoản này đã bị khoá.",
    "auth/account-exists-with-different-credential": "Email này đã đăng ký bằng cách đăng nhập khác. Hãy dùng cách đã dùng lần đầu.",
    "auth/unauthorized-domain": "Trang này chưa được phép đăng nhập (Firebase → Authentication → Settings → Authorized domains).",
    "auth/operation-not-allowed": "Cách đăng nhập này chưa được bật trong Firebase."
  })[c] || "Không đăng nhập được: " + (e?.message || e);
}
const notCloud = () => el("p", { className: "warn", textContent: "Chưa nạp được phần đồng bộ (có thể do mất mạng lúc mở app). CV vẫn lưu trên máy. Hãy kết nối mạng rồi tải lại trang." });

/* ---------- Đăng nhập ---------- */
// Vẽ biểu mẫu đăng nhập / tạo tài khoản / quên mật khẩu đăng nhập vào host. onDone chạy sau khi đăng nhập xong.
function signInForm(host, { intro = [], onDone, back, backText = "← Quay lại" }) {
  const backLink = back ? [linkBtn(backText, back)] : [];
  const emailField = (value = "") => {
    const input = el("input", { type: "email", autocomplete: "username", spellcheck: false, autocapitalize: "off", value, maxLength: 254 });
    return { input, node: el("label", {}, "Email", input) };
  };
  const msgOf = () => host.querySelector(".lockmsg");
  const loginNote = "Mật khẩu đăng nhập nên khác mật khẩu mã hoá CV: mật khẩu đăng nhập được gửi tới máy chủ của Google, mật khẩu mã hoá thì không bao giờ rời máy.";
  function signIn(email = "") {
    const e = emailField(email), p = passField("Mật khẩu đăng nhập", "current-password");
    const google = button("Đăng nhập bằng Google", async () => {
      msgOf().textContent = "";
      google.disabled = true;
      try { await Cloud.signInGoogle(); await onDone(); }
      catch (x) { console.warn(x); if (msgOf()) msgOf().textContent = authError(x); }
      finally { google.disabled = false; }
    }, { className: "googlebtn" });
    screen(host, {
      title: "☁ Đăng nhập để đồng bộ", account: true,
      intro: [...intro, "CV được mã hoá trên máy trước khi gửi lên tài khoản: Google/Firebase chỉ giữ bản mã, không đọc được nội dung.",
        google, navigator.standalone ? el("p", { className: "hint", textContent: "Trên iPhone/iPad, khi mở app từ màn hình chính, đăng nhập Google có thể không chạy: hãy dùng email." }) : "",
        el("p", { className: "orline", textContent: "hoặc dùng email" })],
      fields: [e.node, p.node], submit: "Đăng nhập",
      extra: [el("div", { className: "locklinks" },
        linkBtn("Chưa có tài khoản? Tạo tài khoản bằng email", () => signUp(e.input.value)),
        linkBtn("Quên mật khẩu đăng nhập?", () => reset(e.input.value)), ...backLink)],
      async onSubmit() {
        const email = e.input.value.trim();
        if (!EMAIL_RE.test(email)) return "Hãy nhập đúng email.";
        if (!p.input.value) return "Hãy nhập mật khẩu đăng nhập.";
        try { await Cloud.signInEmail(email, p.input.value); } catch (x) { return authError(x); }
        await onDone();
      }
    });
  }
  function signUp(email = "") {
    const e = emailField(email), p1 = passField("Mật khẩu đăng nhập", "new-password", true), p2 = passField("Nhập lại mật khẩu đăng nhập", "new-password");
    screen(host, {
      title: "Tạo tài khoản", account: true, intro: [loginNote],
      fields: [e.node, p1.node, p2.node], submit: "Tạo tài khoản",
      extra: [el("div", { className: "locklinks" }, linkBtn("← Đã có tài khoản? Đăng nhập", () => signIn(e.input.value)))],
      async onSubmit() {
        const email = e.input.value.trim();
        if (!EMAIL_RE.test(email)) return "Hãy nhập đúng email.";
        const err = checkPass(p1.input.value, p2.input.value);
        if (err) return err;
        try { await Cloud.signUpEmail(email, p1.input.value); } catch (x) { return authError(x); }
        await onDone();
      }
    });
  }
  function reset(email = "") {
    const e = emailField(email);
    screen(host, {
      title: "Quên mật khẩu đăng nhập", account: true,
      intro: ["App sẽ gửi thư có đường link đặt lại mật khẩu đăng nhập tới email của bạn.",
        "Việc này không mở được CV: CV vẫn cần mật khẩu mã hoá (hoặc khoá khôi phục) như cũ."],
      fields: [e.node], submit: "Gửi thư",
      extra: [el("div", { className: "locklinks" }, linkBtn("← Quay lại đăng nhập", () => signIn(e.input.value)))],
      async onSubmit() {
        const email = e.input.value.trim();
        if (!EMAIL_RE.test(email)) return "Hãy nhập đúng email.";
        try { await Cloud.resetLoginPass(email); } catch (x) { return authError(x); }
        host.querySelector(".lockmsg").before(el("p", { className: "okline", textContent: "✓ Nếu email này có tài khoản, thư đã được gửi. Hãy xem cả thư mục Spam." }));
      }
    });
  }
  signIn();
}

/* ---------- Lấy CV từ tài khoản ở máy mới (màn hình đặt mật khẩu) ---------- */
function showAccountSignIn() {
  if (Cloud.user) return afterLockSignIn();
  signInForm(lockCard, { intro: ["Đăng nhập tài khoản đã dùng ở máy kia để lấy CV về máy này."], onDone: afterLockSignIn, back: () => showSetup() });
}
async function afterLockSignIn() {
  lockCard.replaceChildren(el("p", { className: "lockwait", textContent: "Đang lấy dữ liệu tài khoản…" }));
  let R;
  try { R = await Cloud.fetchKeys(); }
  catch (e) {
    console.warn(e);
    return showSetup("Chưa lấy được dữ liệu tài khoản (" + (e.code === "permission-denied" ? "máy chủ từ chối" : "mất mạng?") + "). Bạn vẫn có thể đặt mật khẩu và dùng app: CV sẽ được đồng bộ khi kết nối lại.");
  }
  if (!R) return showSetup(`Tài khoản ${Cloud.status().email} chưa có CV nào. Hãy đặt mật khẩu mã hoá: CV làm ở máy này sẽ được đồng bộ lên tài khoản.`);
  showAccountUnlock(R);
}
function showAccountUnlock(R) {
  const p = passField("Mật khẩu mã hoá", "current-password"), rem = rememberBox();
  screen(lockCard, {
    title: "Mở CV trong tài khoản",
    intro: [`Đã đăng nhập: ${Cloud.status().email}.`, "Nhập mật khẩu mã hoá đã đặt ở máy kia (không phải mật khẩu đăng nhập). Từ nay máy này cũng mở khoá bằng mật khẩu đó."],
    fields: [p.node, rem.node], submit: "Mở khoá",
    extra: [el("div", { className: "locklinks" },
      linkBtn("Quên mật khẩu mã hoá? Dùng khoá khôi phục", () => showAccountRecover(R)),
      linkBtn("Đăng xuất / dùng tài khoản khác", async () => { await Cloud.signOut(); showSetup(); }))],
    async onSubmit() {
      if (!p.input.value) return "Hãy nhập mật khẩu mã hoá.";
      if (!(await Vault.setupFromAccount(R, p.input.value, rem.input.checked, Cloud.user.uid))) { p.input.select(); return "Sai mật khẩu mã hoá."; }
      await enter();
    }
  });
}
function showAccountRecover(R) {
  const code = codeInput(), p1 = passField("Mật khẩu mã hoá mới", "new-password", true), p2 = passField("Nhập lại mật khẩu mới", "new-password"), rem = rememberBox();
  screen(lockCard, {
    title: "Đặt lại mật khẩu mã hoá", intro: ["Nhập khoá khôi phục 24 ký tự của tài khoản, rồi chọn mật khẩu mã hoá mới. Các máy khác cũng sẽ dùng mật khẩu mới này."],
    fields: [el("label", {}, "Khoá khôi phục", code), p1.node, p2.node, rem.node], submit: "Đặt mật khẩu mới",
    extra: [el("div", { className: "locklinks" }, linkBtn("← Quay lại", () => showAccountUnlock(R)))],
    async onSubmit() {
      const err = checkPass(p1.input.value, p2.input.value);
      if (err) return err;
      if (!Crypt.cleanCode(code.value)) return "Khoá khôi phục gồm 24 chữ và số (có thể gõ kèm dấu gạch nối).";
      const dek = await Vault.unwrapRemoteRecovery(R, code.value);
      if (!dek) return "Khoá khôi phục không đúng.";
      await Vault.useAccountKeys(R, await Vault.lockedCopy(dek), Cloud.user.uid);
      await Vault.setAccountPass(dek, p1.input.value);
      await Vault.remember(rem.input.checked);
      await enter();
    }
  });
}
const codeInput = () => el("input", { autocomplete: "off", spellcheck: false, autocapitalize: "characters", placeholder: "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX", className: "codein" });

// Mở khoá trên máy này thất bại trong khi đang đăng nhập: có thể mật khẩu / khoá khôi phục vừa đổi ở máy khác
// mà máy này chưa kịp nhận. Lấy tài liệu khoá mới nhất của tài khoản (cùng khoá dữ liệu) rồi để người gọi thử lại.
async function adoptCloudKeys() {
  if (!Cloud.available || !navigator.onLine) return false;
  await Cloud.ready(3000);
  if (!Cloud.user || !Vault.owner || Vault.owner !== Cloud.user.uid) return false;
  const R = await Cloud.fetchKeys().catch(() => null);
  if (!R || R.current !== Vault.kid || R.rev <= Vault.keysRev) return false;
  await Vault.adoptKeys(R);
  return true;
}

/* ---------- Gộp máy này vào tài khoản đã có khoá khác (cloud.js → joinAccount) ---------- */
// Trả về { dek } (mật khẩu), { dek, dekExtractable, newPass } (khoá khôi phục + mật khẩu mới), hoặc null (huỷ → đăng xuất).
function askAccountKey(R, email, nLocal) {
  return new Promise(resolve => {
    const done = v => { keydlg.oncancel = null; keydlg.close(); resolve(v); };
    const cancel = linkBtn("Huỷ (đăng xuất, CV trên máy giữ nguyên)", () => done(null));
    function byPass() {
      const p = passField("Mật khẩu mã hoá của tài khoản", "current-password");
      screen(keydlg, {
        title: "Mở CV trong tài khoản",
        intro: [`Tài khoản ${email} đã có CV, được mã hoá bằng mật khẩu đặt ở máy khác. Nhập mật khẩu mã hoá đó (không phải mật khẩu đăng nhập).`,
          nLocal ? `${nLocal} CV trên máy này sẽ được mã hoá lại bằng khoá của tài khoản và gộp vào tài khoản.` : "",
          "Từ nay máy này cũng mở khoá bằng mật khẩu đó."],
        fields: [p.node], submit: "Mở và gộp",
        extra: [el("div", { className: "locklinks" }, linkBtn("Quên mật khẩu mã hoá? Dùng khoá khôi phục", byCode), cancel)],
        async onSubmit() {
          if (!p.input.value) return "Hãy nhập mật khẩu mã hoá.";
          const dek = await Vault.unwrapRemote(R, p.input.value);
          if (!dek) { p.input.select(); return "Sai mật khẩu mã hoá."; }
          done({ dek });
        }
      });
    }
    function byCode() {
      const code = codeInput(), p1 = passField("Mật khẩu mã hoá mới", "new-password", true), p2 = passField("Nhập lại mật khẩu mới", "new-password");
      screen(keydlg, {
        title: "Đặt lại mật khẩu mã hoá", intro: ["Nhập khoá khôi phục 24 ký tự của tài khoản, rồi chọn mật khẩu mã hoá mới cho mọi máy."],
        fields: [el("label", {}, "Khoá khôi phục", code), p1.node, p2.node], submit: "Đặt mật khẩu mới",
        extra: [el("div", { className: "locklinks" }, linkBtn("← Quay lại", byPass), cancel)],
        async onSubmit() {
          const err = checkPass(p1.input.value, p2.input.value);
          if (err) return err;
          if (!Crypt.cleanCode(code.value)) return "Khoá khôi phục gồm 24 chữ và số (có thể gõ kèm dấu gạch nối).";
          const dek = await Vault.unwrapRemoteRecovery(R, code.value);
          if (!dek) return "Khoá khôi phục không đúng.";
          done({ dek: await Vault.lockedCopy(dek), dekExtractable: dek, newPass: p1.input.value });
        }
      });
    }
    byPass();
    keydlg.oncancel = e => e.preventDefault();   // phải chọn: mở hoặc huỷ
    if (acctdlg.open) acctdlg.close();
    keydlg.showModal();
  });
}

/* ---------- Hộp thoại Tài khoản ---------- */
function syncLabel(s) {
  if (!s.available) return null;
  if (!s.signedIn) return ["☁ Đăng nhập để đồng bộ", "off"];
  if (s.problem) return ["⚠ Chưa đồng bộ được", "bad"];
  if (s.failed.length) return ["⚠ Lỗi đồng bộ", "bad"];
  if (!s.joined) return ["☁ Đang kết nối…", "busy"];
  if (!s.online) return [s.waiting ? `☁ Ngoại tuyến · ${s.waiting} CV chờ gửi` : "☁ Ngoại tuyến", "off"];
  if (s.busy) return ["⟳ Đang đồng bộ…", "busy"];
  if (s.waiting) return [`☁ ${s.waiting} CV chờ gửi`, "busy"];
  return ["☁ Đã đồng bộ", "ok"];
}
function statusLines(s) {
  const [label] = syncLabel(s);
  return [
    el("p", {}, "Tài khoản: ", el("b", { textContent: s.email })),
    el("p", { textContent: "Trạng thái: " + label.replace(/^\S+ /, "") + (s.lastSync ? ` · lần nhận gần nhất ${fmtTime(s.lastSync)}` : "") }),
    s.problem && el("p", { className: "warn", textContent: s.problem }),
    ...[...new Set(s.failed)].map(t => el("p", { className: "warn", textContent: t })),
    !s.online && el("p", { className: "hint", textContent: "Không có mạng: CV vẫn lưu trên máy và sẽ được gửi khi có mạng lại." })
  ];
}
function openAccount() {
  if (!Cloud.available) {
    acctdlg.replaceChildren(el("div", { className: "lockform" }, el("h2", { textContent: "☁ Đồng bộ" }), notCloud(),
      el("div", { className: "dlgbtns" }, button("Đóng", () => acctdlg.close()))));
  } else if (!Cloud.user) {
    signInForm(acctdlg, { onDone: accountPanel, back: () => acctdlg.close(), backText: "Để sau" });
  } else accountPanel();
  if (!acctdlg.open) acctdlg.showModal();
}
function accountPanel() {
  if (!Cloud.user) return openAccount();
  const box = el("div", { className: "acctstatus" }, ...statusLines(Cloud.status()));
  acctdlg.replaceChildren(el("div", { className: "lockform" },
    el("h2", { textContent: "☁ Tài khoản và đồng bộ" }), box,
    el("p", { className: "hint", textContent: "CV được mã hoá trên máy trước khi gửi lên: Google/Firebase chỉ giữ bản mã. Mở CV ở máy khác cần mật khẩu mã hoá của bạn." }),
    el("div", { className: "secbtns" },
      button("⟳ Đồng bộ ngay", () => Cloud.syncNow(), { className: "primary" }),
      button("Đăng xuất", signOutFlow)),
    el("div", { className: "dlgbtns" }, el("span", { className: "sp" }), button("Đóng", () => acctdlg.close()))));
}
async function signOutFlow() {
  const s = Cloud.status();
  const c = await choose("Đăng xuất", [
    s.waiting ? `⚠ Còn ${s.waiting} CV chưa gửi lên tài khoản (chưa có mạng?). Nếu xoá CV trên máy, các thay đổi đó sẽ mất.` : "",
    "Giữ CV trên máy: vẫn xem và sửa ở đây bằng mật khẩu mã hoá như cũ; đăng nhập lại thì đồng bộ tiếp.",
    "Xoá CV trên máy: nên chọn nếu đây là máy dùng chung. CV đã đồng bộ vẫn còn trong tài khoản."
  ], [["cancel", "Huỷ"], ["wipe", "Đăng xuất và xoá CV trên máy"], ["keep", "Đăng xuất, giữ CV", true]]);
  if (c === "keep") { await Cloud.signOut(); acctdlg.close(); flash("Đã đăng xuất. CV vẫn ở trên máy này."); }
  if (c === "wipe") {
    await Cloud.signOut();
    chan?.postMessage("lock");
    await Vault.reset();
    location.reload();
  }
}

/* ---------- Chỉ báo đồng bộ trên thanh trên cùng ---------- */
Cloud.watch(s => {
  const b = $("#syncstate"), l = syncLabel(s);
  if (b) {
    b.hidden = !l;
    if (l) { b.textContent = l[0]; b.className = "sync-" + l[1]; b.title = s.signedIn ? `Đồng bộ với ${s.email}. Bấm để xem chi tiết.` : "Đăng nhập để mở CV ở mọi máy"; }
  }
  // Hộp thoại Tài khoản đang mở: cập nhật trạng thái.
  const box = acctdlg.open && acctdlg.querySelector(".acctstatus");
  if (box && s.signedIn) box.replaceChildren(...statusLines(s).filter(Boolean));
  else if (acctdlg.open && box && !s.signedIn) acctdlg.close();
  if (store && $("#homecount")) drawHomeCount();
});
$("#syncstate").onclick = openAccount;
