(self.BUILT ||= {})["vault.js"] = 3;
// Kho CV đã mã hoá, nằm trong IndexedDB của trình duyệt (cơ sở dữ liệu "cv-vault"):
//  meta/keys        khoá dữ liệu đã bọc bằng mật khẩu và bằng khoá khôi phục (cùng dạng với meta/keys trên Firestore)
//  meta/keysRev     số rev của khoá trên Firestore mà bản trên máy dựa vào (0 = chưa đưa lên)
//  meta/keysDirty   khoá trên máy vừa đổi (đổi mật khẩu, khoá khôi phục mới) mà chưa đưa lên
//  meta/owner       mã tài khoản Firebase mà kho này đồng bộ cùng (chưa đăng nhập lần nào thì không có)
//  meta/current     mã CV mở gần nhất
//  meta/recoveryOk  người dùng đã xác nhận lưu khoá khôi phục chưa
//  docs/{id}        { id, created, updated, deleted, enc, rev, dirty }: tên và nội dung CV chỉ nằm trong enc (đã mã hoá).
//                   rev: bản trên Firestore mà bản này dựa vào (0 = chưa đưa lên); dirty: có thay đổi chưa đưa lên.
//  device/dek       "Ghi nhớ trên máy này": khoá dữ liệu dạng không xuất ra được + hạn dùng
//                   (30 ngày kể từ lần nhập mật khẩu gần nhất, không tự gia hạn)
// Xoá CV chỉ đánh dấu deleted = true, để bản cũ (từ tab cũ hay máy khác) không làm CV sống lại.
// Bản ghi CV dùng nguyên dạng với Firestore (trừ dirty), nên CV kéo về từ mạng được cất thẳng, không phải mã hoá lại.
const Vault = (() => {
  const REMEMBER_MS = 30 * 864e5;
  let db = null, keys = null, recoveryOk = true, keysRev = 0, keysDirty = false, owner = null;
  let session = null;   // { kid, ring: Map(mã khoá → CryptoKey không xuất được) }
  const tomb = new Map();   // mã CV đã xoá → thời điểm xoá
  const events = new EventTarget();   // "doc" (CV trên máy vừa đổi), "keys" (khoá trên máy vừa đổi)
  const emit = (type, detail) => events.dispatchEvent(new CustomEvent(type, { detail }));
  let chain = Promise.resolve(), pending = 0;

  function open() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open("cv-vault", 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("meta");
        r.result.createObjectStore("docs", { keyPath: "id" });
        r.result.createObjectStore("device");
      };
      r.onsuccess = async () => {
        db = r.result;
        db.onversionchange = () => db.close();   // tab khác đang xoá kho (Xoá dữ liệu trên máy)
        try { await reload(); resolve(); } catch (e) { reject(e); }
      };
      r.onerror = () => reject(r.error);
    });
  }
  async function reload() {
    let ok;
    [keys, ok, keysRev, keysDirty, owner] = await tx("meta", "readonly", s =>
      ["keys", "recoveryOk", "keysRev", "keysDirty", "owner"].map(k => s.get(k)));
    recoveryOk = ok !== false; keysRev = keysRev || 0; keysDirty = !!keysDirty; owner = owner || null;
  }

  // Một giao dịch IndexedDB. fn nhận các object store, trả về request (hoặc mảng request) cần lấy kết quả.
  function tx(names, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(names, mode);
      const req = fn(...[].concat(names).map(n => t.objectStore(n)));
      t.oncomplete = () => resolve(Array.isArray(req) ? req.map(r => r.result) : req?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error("Giao dịch bị huỷ"));
    });
  }
  const get = (store, key) => tx(store, "readonly", s => s.get(key));
  const put = (store, value, key) => tx(store, "readwrite", s => key === undefined ? s.put(value) : s.put(value, key));
  const del = (store, key) => tx(store, "readwrite", s => s.delete(key));
  const putMeta = obj => tx("meta", "readwrite", s => Object.entries(obj).map(([k, v]) => s.put(v, k)));

  // Các lần ghi CV chạy lần lượt theo thứ tự gọi (mã hoá là bất đồng bộ, chạy song song có thể ghi đè bản mới bằng bản cũ).
  function queue(job) {
    pending++;
    const p = chain.then(job);
    chain = p.catch(() => {}).finally(() => pending--);
    return p;
  }

  /* ---------- Khoá ---------- */
  function startSession(dek, kid) { session = { kid, ring: new Map([[kid, dek]]) }; }
  const sessionKey = kid => {
    const k = session?.ring.get(kid);
    if (!k) throw new Error(session ? "Không có khoá để mở dữ liệu này" : "App đang khoá");
    return k;
  };
  async function remember(on) {
    if (!on) return del("device", "dek");
    await put("device", { kid: session.kid, ring: Object.fromEntries(session.ring), until: Date.now() + REMEMBER_MS }, "dek");
  }
  // Máy đã ghi nhớ: "ok" | "expired" (quá 30 ngày, đã xoá khoá) | "none".
  async function tryRemembered() {
    const d = await get("device", "dek");
    if (!d) return "none";
    if (!(d.until > Date.now()) || !keys || d.kid !== keys.current) { await del("device", "dek"); return d.until > Date.now() ? "none" : "expired"; }
    session = { kid: d.kid, ring: new Map(Object.entries(d.ring)) };
    return "ok";
  }
  const passKekOf = (pass, k = keys) => Crypt.passKek(pass, k.kdf.salt, k.kdf.iter);
  // DEK dạng xuất được, chỉ dùng tạm khi cần bọc lại (đổi mật khẩu, khoá khôi phục mới). Sai mật khẩu → null.
  const dekByPass = async pass => Crypt.unwrap(keys.pass, await passKekOf(pass), true);
  // Chỉ giữ đúng các trường của tài liệu khoá (khớp quy tắc Firestore).
  const pickKeys = k => ({ v: 1, kdf: { iter: k.kdf.iter, salt: k.kdf.salt }, current: k.current, pass: { ...k.pass }, recovery: { ...k.recovery }, ring: { ...(k.ring || {}) } });

  async function setup(pass, rememberOn) {
    const dek = await Crypt.newDek(), kid = Crypt.newKid(), salt = Crypt.newSalt();
    const code = Crypt.newRecoveryCode(), rsalt = Crypt.newSalt();
    const rec = {
      v: 1, kdf: { iter: Crypt.ITER, salt }, current: kid,
      pass: await Crypt.wrap(dek, await Crypt.passKek(pass, salt)),
      recovery: { salt: rsalt, ...await Crypt.wrap(dek, await Crypt.recoveryKek(code, rsalt)) },
      ring: {}
    };
    // Hai tab cùng đặt mật khẩu: chỉ tab ghi trước thắng, tab sau báo EXISTS (không ghi đè khoá đang dùng).
    await new Promise((resolve, reject) => {
      const t = db.transaction("meta", "readwrite"), s = t.objectStore("meta"), g = s.get("keys");
      g.onsuccess = () => {
        if (g.result) { reject(new Error("EXISTS")); t.abort(); return; }
        s.put(rec, "keys"); s.put(false, "recoveryOk"); s.put(0, "keysRev"); s.put(false, "keysDirty");
      };
      t.oncomplete = resolve;
      t.onerror = t.onabort = () => reject(t.error || new Error("EXISTS"));
    });
    keys = rec; recoveryOk = false; keysRev = 0; keysDirty = false;
    startSession(await Crypt.lockedCopy(dek), kid);
    await remember(rememberOn);
    return code;
  }
  async function unlock(pass, rememberOn) {
    await reload();
    const dek = await Crypt.unwrap(keys.pass, await passKekOf(pass));
    if (!dek) return false;
    startSession(dek, keys.current);
    await remember(rememberOn);
    return true;
  }
  // Đặt lại bọc mật khẩu cho DEK (đổi mật khẩu / quên mật khẩu): salt mới, khoá khôi phục giữ nguyên.
  async function setPass(dek, pass) {
    const salt = Crypt.newSalt();
    const rec = { ...keys, kdf: { iter: Crypt.ITER, salt }, pass: await Crypt.wrap(dek, await Crypt.passKek(pass, salt)) };
    await putMeta({ keys: rec, keysDirty: true });
    keys = rec; keysDirty = true;
    emit("keys");
  }
  // Quên mật khẩu: "format" (khoá gõ sai dạng) | "wrong" | "ok".
  async function recover(code, newPass, rememberOn) {
    await reload();
    const c = Crypt.cleanCode(code);
    if (!c) return "format";
    const dek = await Crypt.unwrap(keys.recovery, await Crypt.recoveryKek(c, keys.recovery.salt), true);
    if (!dek) return "wrong";
    await setPass(dek, newPass);
    await put("meta", true, "recoveryOk"); recoveryOk = true;   // đã dùng được khoá khôi phục, tức là đã cất nó
    startSession(await Crypt.lockedCopy(dek), keys.current);
    await remember(rememberOn);
    return "ok";
  }
  async function changePass(oldPass, newPass) {
    const dek = await dekByPass(oldPass);
    if (!dek) return false;
    await setPass(dek, newPass);
    // Vừa nhập mật khẩu: máy đang ghi nhớ thì tính lại 30 ngày từ bây giờ.
    if (await get("device", "dek")) await remember(true);
    return true;
  }
  async function newRecovery(pass) {
    const dek = await dekByPass(pass);
    if (!dek) return null;
    const code = Crypt.newRecoveryCode(), salt = Crypt.newSalt();
    const rec = { ...keys, recovery: { salt, ...await Crypt.wrap(dek, await Crypt.recoveryKek(code, salt)) } };
    await putMeta({ keys: rec, recoveryOk: false, keysDirty: true });
    keys = rec; recoveryOk = false; keysDirty = true;
    emit("keys");
    return code;
  }
  async function confirmRecovery() { await put("meta", true, "recoveryOk"); recoveryOk = true; }
  async function rememberedUntil() { return (await get("device", "dek"))?.until || 0; }
  const forget = () => del("device", "dek");
  async function lock() { await del("device", "dek"); session = null; }
  // Xoá cả kho (khi đã quên cả mật khẩu lẫn khoá khôi phục, hoặc đăng xuất và xoá CV trên máy).
  function reset() {
    db?.close();
    return new Promise((resolve, reject) => {
      const r = indexedDB.deleteDatabase("cv-vault");
      r.onsuccess = resolve;
      r.onerror = () => reject(r.error);
      r.onblocked = () => console.warn("Đang chờ các tab CV Builder khác đóng kho…");   // xoá xong khi các tab đó đóng kết nối
    });
  }

  /* ---------- Khoá trên tài khoản (Firestore) ---------- */
  // Khoá của tài khoản mở bằng mật khẩu mã hoá của tài khoản. Sai → null.
  const unwrapRemote = async (R, pass) => Crypt.unwrap(R.pass, await passKekOf(pass, R));
  const unwrapRemoteRecovery = async (R, code) => {
    const c = Crypt.cleanCode(code);
    return c ? Crypt.unwrap(R.recovery, await Crypt.recoveryKek(c, R.recovery.salt), true) : null;
  };
  // Dùng khoá của tài khoản cho kho này (máy mới, hoặc gộp CV của máy vào tài khoản).
  // Xoá mọi bản ghi CV cũ trong kho: người gọi tự ghi lại các CV cần giữ (mã hoá bằng khoá mới).
  async function useAccountKeys(R, dek, uid) {
    await chain;
    const wasRemembered = !!(await get("device", "dek"));
    keys = pickKeys(R); keysRev = R.rev; keysDirty = false; recoveryOk = true; owner = uid;
    await tx(["meta", "docs"], "readwrite", (m, d) => [d.clear(), m.put(keys, "keys"), m.put(keysRev, "keysRev"),
      m.put(false, "keysDirty"), m.put(true, "recoveryOk"), m.put(uid, "owner")]);
    tomb.clear();
    startSession(dek, keys.current);
    return wasRemembered;
  }
  // Máy mới, chưa có kho: mở bằng mật khẩu của tài khoản.
  async function setupFromAccount(R, pass, rememberOn, uid) {
    const dek = await unwrapRemote(R, pass);
    if (!dek) return false;
    await useAccountKeys(R, dek, uid);
    await remember(rememberOn);
    return true;
  }
  // Máy khác vừa đổi mật khẩu / tạo khoá khôi phục mới (cùng khoá dữ liệu): nhận tài liệu khoá mới.
  async function adoptKeys(R) {
    keys = pickKeys(R); keysRev = R.rev; keysDirty = false;
    await putMeta({ keys, keysRev, keysDirty: false });
  }
  // Đã đưa khoá lên (rev mới). Nếu khoá trên máy lại đổi trong lúc gửi thì vẫn còn "chưa đưa lên".
  async function keysPushed(rev, sent) {
    keysRev = rev;
    if (JSON.stringify(pickKeys(keys)) === sent) keysDirty = false;
    await putMeta({ keysRev, keysDirty });
  }
  async function setOwner(uid) { owner = uid; await put("meta", uid, "owner"); }
  // Gộp CV của tài khoản cũ vào tài khoản khác: coi mọi CV trên máy là chưa đưa lên.
  const resetSync = () => queue(async () => {
    const recs = await tx("docs", "readonly", s => s.getAll());
    await tx("docs", "readwrite", s => recs.map(r => s.put({ ...r, rev: 0, dirty: true })));
    keysRev = 0; keysDirty = false;
    await putMeta({ keysRev: 0, keysDirty: false });
  });

  /* ---------- CV ---------- */
  const openText = r => Crypt.decrypt(r.enc, sessionKey(r.enc.kid), r.id);
  const openRecord = async r => JSON.parse(await openText(r));
  // Giải mã toàn bộ CV. CV không giải mã được (khoá khác, dữ liệu hỏng) được giữ nguyên trong kho và đếm vào `bad`.
  async function loadDocs() {
    const [recs, current] = await tx(["docs", "meta"], "readonly", (d, m) => [d.getAll(), m.get("current")]);
    const docs = [];
    let bad = 0;
    tomb.clear();
    for (const r of recs) {
      if (r.deleted) { tomb.set(r.id, r.updated); continue; }
      try { docs.push({ ...await openRecord(r), id: r.id, created: r.created, updated: r.updated }); }
      catch (e) { console.warn("Không giải mã được CV", r.id, e); bad++; }
    }
    return { docs, current, bad };
  }
  // Lưu CV trên máy (đánh dấu chưa đưa lên). Giữ nguyên rev của bản đang có.
  function putDoc(doc) {
    const text = JSON.stringify({ name: doc.name, data: doc.data });   // chụp nội dung ngay lúc gọi
    const { id, created, updated } = doc;
    return queue(async () => {
      const enc = await Crypt.encrypt(text, sessionKey(session?.kid), session.kid, id);
      const old = await get("docs", id);
      await put("docs", { id, created, updated, deleted: false, enc, rev: old?.rev || 0, dirty: true });
      tomb.delete(id);
      emit("doc", id);
    });
  }
  function deleteDoc(id, created) {
    const updated = Date.now();
    return queue(async () => {
      const enc = await Crypt.encrypt("{}", sessionKey(session?.kid), session.kid, id);
      const old = await get("docs", id);
      await put("docs", { id, created, updated, deleted: true, enc, rev: old?.rev || 0, dirty: true });
      tomb.set(id, updated);
      emit("doc", id);
    });
  }
  // CV kéo về từ Firestore: cất nguyên bản mã (đã mã hoá bằng khoá của tài khoản).
  const putRemote = R => queue(async () => {
    await put("docs", { id: R.id, created: R.created, updated: R.updated, deleted: R.deleted, enc: R.enc, rev: R.rev, dirty: false });
    if (R.deleted) tomb.set(R.id, R.updated); else tomb.delete(R.id);
  });
  // Đã đưa lên rev mới. Nếu CV lại được lưu trong lúc gửi (bản mã khác) thì vẫn còn "chưa đưa lên".
  const markPushed = (id, rev, iv) => queue(async () => {
    const r = await get("docs", id);
    if (r) await put("docs", { ...r, rev, dirty: r.enc.iv !== iv });
  });
  // Ghi đè lên bản rev này của máy chủ ở lần gửi tới (giữ bản trên máy khi xung đột).
  const setRev = (id, rev) => queue(async () => {
    const r = await get("docs", id);
    if (r) await put("docs", { ...r, rev, dirty: true });
  });
  const dropRecord = id => queue(async () => { await del("docs", id); tomb.delete(id); });
  const getRecord = id => chain.then(() => get("docs", id));
  const allRecords = () => chain.then(() => tx("docs", "readonly", s => s.getAll()));
  // Đọc lại và giải mã thử: chỉ khi khớp từng ký tự mới coi là đã lưu chắc chắn.
  async function verify(list) {
    await chain;
    for (const d of list) {
      const r = await get("docs", d.id);
      if (!r || r.deleted || await openText(r) !== JSON.stringify({ name: d.name, data: d.data })) throw new Error("Kiểm tra bản mã của CV " + d.id + " không khớp");
    }
  }
  const setCurrent = id => put("meta", id, "current").catch(e => console.warn(e));

  /* ---------- File sao lưu .cvenc ---------- */
  // Mang theo DEK đã bọc bằng mật khẩu lúc tải, nên mở được ở bất cứ đâu bằng mật khẩu đó (kể cả sau này đổi mật khẩu).
  async function exportCvenc(list) {
    const dek = sessionKey(session?.kid);
    return {
      format: "cv-builder-cvenc", v: 1, kdf: keys.kdf, pass: keys.pass, kid: session.kid, made: Date.now(),
      docs: await Promise.all(list.map(async d => ({
        id: d.id, created: d.created, updated: d.updated,
        enc: await Crypt.encrypt(JSON.stringify({ name: d.name, data: d.data }), dek, session.kid, d.id)
      })))
    };
  }
  // askPass(wrong) trả về mật khẩu người dùng gõ, hoặc null nếu huỷ. Trả về [{ name, data }] hoặc null.
  async function importCvenc(f, askPass) {
    const ok = f?.format === "cv-builder-cvenc" && f.v === 1 && Array.isArray(f.docs) && f.pass && f.kdf
      && Number.isInteger(f.kdf.iter) && f.kdf.iter >= 100000 && f.kdf.iter <= 10000000;
    if (!ok) throw new Error("File .cvenc không hợp lệ hoặc của phiên bản khác");
    let dek = session?.ring.get(f.kid);   // file tạo bằng chính khoá của máy này: không cần hỏi mật khẩu
    for (let wrong = false; !dek; wrong = true) {
      const pass = await askPass(wrong);
      if (pass == null) return null;
      dek = await Crypt.unwrap(f.pass, await passKekOf(pass, f));
    }
    const out = [];
    for (const d of f.docs) out.push(JSON.parse(await Crypt.decrypt(d.enc, dek, d.id)));
    return out;
  }

  return {
    open, reload, hasKeys: () => !!keys, tryRemembered, setup, unlock, recover, changePass, newRecovery, confirmRecovery,
    get recoveryOk() { return recoveryOk; }, rememberedUntil, remember, forget, lock, reset, events,
    // Đồng bộ (cloud.js)
    get kid() { return keys?.current; }, get keysRev() { return keysRev; }, get keysDirty() { return keysDirty; }, get owner() { return owner; },
    cloudKeys: () => pickKeys(keys), unwrapRemote, unwrapRemoteRecovery, useAccountKeys, setupFromAccount, adoptKeys, keysPushed, setOwner, resetSync,
    setAccountPass: setPass, lockedCopy: Crypt.lockedCopy,
    loadDocs, putDoc, deleteDoc, putRemote, markPushed, setRev, dropRecord, getRecord, allRecords, openRecord, verify, setCurrent,
    tomb, pending: () => pending, exportCvenc, importCvenc
  };
})();
