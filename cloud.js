(self.BUILT ||= {})["cloud.js"] = 3;
// Đăng nhập (Firebase Auth) và đồng bộ CV đã mã hoá qua Firestore.
// Mọi thứ gửi lên đều đã mã hoá trên máy (vault.js): Firebase chỉ thấy bản mã, mã CV, ngày tạo/sửa, số rev.
//
//  users/{uid}/meta/keys         khoá dữ liệu đã bọc (giống meta/keys trong kho trên máy) + rev
//  users/{uid}/keyHistory/{rev}  bản sao mỗi lần ghi khoá (chỉ thêm được, xem firebase/firestore.rules)
//  users/{uid}/cvs/{id}          { id, created, updated, deleted, at, rev, enc }
//
// Đồng bộ từng CV theo số rev: mỗi lần gửi phải là rev của máy chủ + 1, nên máy nào gửi dựa trên bản cũ
// sẽ bị máy chủ từ chối → app biết có xung đột. Xung đột giữa hai bản đã lưu: giữ cả hai (bản cũ hơn thành CV riêng).
// Đang sửa dở mà máy khác vừa lưu: hỏi người dùng (app.js, remoteUpdated).
// Không có mạng: CV vẫn lưu trên máy (dirty) và được gửi khi có mạng lại.
const Cloud = (() => {
  let auth = null, db = null, user = null, authReady = Promise.resolve();
  let started = false, joined = false, unsub = [], firstSnap = true, retryTimer = 0;
  let keysBusy = false, lastSync = 0, dirtyCount = 0, problem = "";
  const inflight = new Set(), failed = new Map(), lastRemote = new Map(), chains = new Map(), watchers = new Set();

  function init() {
    if (typeof FB === "undefined" || typeof FIREBASE_CONFIG === "undefined") { console.warn("Chưa nạp được Firebase: chỉ lưu trên máy."); return; }
    try {
      const app = FB.initializeApp(FIREBASE_CONFIG);
      auth = FB.initializeAuth(app, {
        persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence],
        popupRedirectResolver: FB.browserPopupRedirectResolver
      });
      db = FB.initializeFirestore(app, { localCache: FB.memoryLocalCache() });
      // Chạy thử trên máy với Firebase Emulator: http://localhost:<cổng>/?emulator=1 (không có tác dụng trên trang thật).
      if (["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).has("emulator")) {
        FB.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
        FB.connectFirestoreEmulator(db, "127.0.0.1", 8085);
      }
      authReady = new Promise(resolve => FB.onAuthStateChanged(auth, u => {
        const changed = u?.uid !== user?.uid;
        user = u;
        resolve();
        if (changed) { stop(); if (user) start(); }
        notify();
      }));
    } catch (e) { console.error("Không khởi động được Firebase:", e); auth = null; }
  }
  // Chờ Firebase biết đã đăng nhập hay chưa (tối đa ms mili-giây, vd. khi mất mạng).
  const ready = (ms = 4000) => Promise.race([authReady, new Promise(r => setTimeout(r, ms))]);

  const keysRef = () => FB.doc(db, "users", user.uid, "meta", "keys");
  const histRef = rev => FB.doc(db, "users", user.uid, "keyHistory", String(rev));
  const cvRef = id => FB.doc(db, "users", user.uid, "cvs", id);
  async function fetchKeys() {
    // Vừa đăng nhập xong: auth.currentUser có ngay, còn `user` chờ onAuthStateChanged.
    const s = await FB.getDocFromServer(FB.doc(db, "users", (auth.currentUser || user).uid, "meta", "keys"));
    return s.exists() ? s.data() : null;
  }
  // Công việc của cùng một CV chạy lần lượt (ảnh chụp từ máy chủ có thể tới dồn dập).
  function serial(key, job) {
    const p = (chains.get(key) || Promise.resolve()).then(job).catch(e => console.warn("Đồng bộ", key, e));
    chains.set(key, p);
    return p;
  }

  /* ---------- Trạng thái (hiện ở thanh trên cùng) ---------- */
  function notify() {
    Vault.allRecords?.().then(rs => { dirtyCount = rs.filter(r => r.dirty !== false).length; }).catch(() => {})
      .finally(() => watchers.forEach(f => { try { f(status()); } catch (e) { console.warn(e); } }));
  }
  function status() {
    if (!auth) return { available: false };
    const u = auth.currentUser;
    if (!u) return { available: true, signedIn: false };
    return {
      available: true, signedIn: true, email: u.email || u.displayName || "tài khoản", joined: joined && u.uid === user?.uid,
      online: navigator.onLine, busy: inflight.size + (keysBusy ? 1 : 0), waiting: joined ? dirtyCount : 0,
      failed: [...failed.values()], problem, lastSync
    };
  }

  /* ---------- Bắt đầu / dừng đồng bộ ---------- */
  async function start() {
    if (!user || !store || started) return;
    started = true; joined = false; problem = "";
    clearTimeout(retryTimer);
    try {
      // Máy đang giữ CV đã đồng bộ với tài khoản khác.
      if (Vault.owner && Vault.owner !== user.uid) {
        const c = await choose("Máy này đang giữ CV của tài khoản khác", [
          `CV trên máy này đang được đồng bộ với một tài khoản khác, không phải ${status().email}.`,
          "Gộp: các CV đó được đưa lên tài khoản này. Huỷ: đăng xuất, CV trên máy giữ nguyên."
        ], [["cancel", "Huỷ (đăng xuất)"], ["merge", "Gộp vào tài khoản này", true]]);
        if (c !== "merge") { started = false; await FB.signOut(auth); return; }
        await Vault.resetSync();
        await Vault.setOwner(null);
      }
      await reconcileKeys(await fetchKeys(), true);
      if (!joined) { started = false; return; }
      subscribe();
    } catch (e) {
      started = false;
      problem = explain(e);
      console.warn("Chưa đồng bộ được:", e);
      retryTimer = setTimeout(start, 20000);   // mất mạng / máy chủ chưa trả lời: thử lại sau
    }
    notify();
  }
  function stop() {
    unsub.forEach(f => f()); unsub = [];
    started = false; joined = false; firstSnap = true;
    inflight.clear(); lastRemote.clear(); failed.clear();
    clearTimeout(retryTimer);
  }
  function subscribe() {
    firstSnap = true;
    unsub.push(FB.onSnapshot(keysRef(), s => {
      if (s.metadata.hasPendingWrites || !s.exists()) return;
      serial("keys", () => reconcileKeys(s.data(), false));
    }, onError));
    unsub.push(FB.onSnapshot(FB.collection(db, "users", user.uid, "cvs"), onDocs, onError));
  }
  function onError(e) {
    console.warn("Firestore:", e);
    problem = explain(e);
    stop();
    retryTimer = setTimeout(start, 20000);
    notify();
  }
  function explain(e) {
    if (e?.code === "permission-denied") return "Máy chủ từ chối: kiểm tra quy tắc Firestore đã được dán (Publish) chưa.";
    if (e?.code === "unavailable" || !navigator.onLine) return "";
    return e?.message || String(e);
  }

  /* ---------- Khoá ---------- */
  async function reconcileKeys(R, initial) {
    if (!R) {   // tài khoản chưa có dữ liệu: khoá của máy này thành khoá của tài khoản
      if (!initial) return;
      await pushKeys(true);
      await Vault.setOwner(user.uid);
      joined = true;
      return;
    }
    if (R.current !== Vault.kid) {
      if (!initial) return;   // không đổi khoá dữ liệu khi đang chạy (không có tính năng thu hồi máy)
      joined = await joinAccount(R);
      if (!joined) { await FB.signOut(auth); return; }
      if (Vault.keysDirty) await pushKeys(true);
      return;
    }
    if (Vault.owner !== user.uid) await Vault.setOwner(user.uid);
    joined = true;
    if (R.rev > Vault.keysRev) {
      if (Vault.keysDirty) flash("Mật khẩu hoặc khoá khôi phục vừa được đổi ở máy khác, nên thay đổi tương ứng trên máy này không được dùng. Hãy dùng mật khẩu mới.");
      await Vault.adoptKeys(R);
    } else if (Vault.keysDirty) await pushKeys();
  }
  // Ghi khoá lên tài khoản kèm bản sao trong keyHistory (bắt buộc theo quy tắc Firestore).
  async function pushKeys(force) {
    if (!user || (!joined && !force) || keysBusy) return;
    keysBusy = true; notify();
    const k = Vault.cloudKeys(), sent = JSON.stringify(k), rev = Vault.keysRev + 1;
    try {
      const data = { ...k, rev, at: FB.serverTimestamp() };
      const b = FB.writeBatch(db);
      b.set(keysRef(), data);
      b.set(histRef(rev), data);
      await b.commit();
      await Vault.keysPushed(rev, sent);
    } catch (e) {
      if (e.code !== "permission-denied") throw e;
      const R = await fetchKeys();   // máy khác vừa ghi khoá trước
      if (R && R.rev >= rev) { keysBusy = false; await reconcileKeys(R, false); }
      else throw e;
    } finally { keysBusy = false; notify(); }
  }
  // Gộp CV của máy này vào tài khoản đã có khoá khác: hỏi mật khẩu mã hoá của tài khoản (lock.js),
  // dùng khoá của tài khoản, mã hoá lại các CV trên máy bằng khoá đó rồi gửi lên.
  async function joinAccount(R) {
    const keep = store.docs.filter(d => !isPristine(d));
    const res = await askAccountKey(R, status().email, keep.length);
    if (!res) return false;
    const wasRemembered = await Vault.useAccountKeys(R, res.dek, user.uid);
    if (res.newPass) await Vault.setAccountPass(res.dekExtractable, res.newPass);
    if (wasRemembered) await Vault.remember(true);
    for (const d of keep) await Vault.putDoc(d);
    store.docs = keep;
    if (keep.length) flash(`Đã gộp ${keep.length} CV trên máy này vào tài khoản.`);
    return true;
  }

  /* ---------- CV ---------- */
  async function onDocs(snap) {
    const initial = firstSnap;
    firstSnap = false;
    const jobs = [];
    for (const ch of snap.docChanges()) {
      if (ch.doc.metadata.hasPendingWrites) continue;   // chính máy này vừa ghi, chưa được máy chủ xác nhận
      const R = ch.doc.data();
      jobs.push(serial(ch.doc.id, () => ch.type === "removed" ? remoteRemoved(ch.doc.id) : remote(R)));
    }
    if (initial) {   // CV chỉ có trên máy (chưa gửi, hoặc đã bị xoá hẳn trên mạng)
      const there = new Set(snap.docs.map(d => d.id));
      for (const r of await Vault.allRecords()) if (!there.has(r.id)) jobs.push(serial(r.id, () => localOnly(r, snap.size)));
    }
    await Promise.allSettled(jobs);
    if (initial) await afterFirstSync();
    lastSync = Date.now(); problem = "";
    refreshHome();
    notify();
  }
  async function remote(R) {
    lastRemote.set(R.id, R);
    if (inflight.has(R.id)) return;   // đang gửi CV này: xử lý sau khi gửi xong
    const L = await Vault.getRecord(R.id);
    if (!L) return apply(R);
    if (R.rev === L.rev) { if (L.dirty !== false) push(R.id); return; }
    if (R.rev < L.rev) return;   // ảnh chụp cũ
    if (L.dirty === false) return apply(R);
    return conflict(L, R);
  }
  async function apply(R) {
    await Vault.putRemote(R);
    if (R.deleted) return remoteDeleted(R.id);
    try {
      const d = await Vault.openRecord(R);
      remoteUpdated({ id: R.id, created: R.created, updated: R.updated, name: d.name, data: d.data });
    } catch (e) { console.warn("Không giải mã được CV từ tài khoản", R.id, e); }
  }
  // Cả máy này lẫn máy khác đều đã lưu CV này kể từ lần đồng bộ trước.
  async function conflict(L, R) {
    const mine = L.deleted ? null : await Vault.openRecord(L).catch(() => null);
    const theirs = R.deleted ? null : await Vault.openRecord(R).catch(() => null);
    if (!mine) return apply(R);   // máy này đã xoá, máy khác vừa sửa: giữ bản đã sửa
    if (!theirs) { await Vault.setRev(L.id, R.rev); push(L.id); return; }   // máy khác đã xoá, máy này vừa sửa: giữ lại
    if (JSON.stringify(mine) === JSON.stringify(theirs)) { await Vault.putRemote(R); return; }
    if (R.updated >= L.updated) {   // bản của máy khác mới hơn: nó giữ CV gốc, bản trên máy này thành CV riêng
      await addConflictCopy(mine, "bản trên máy này");
      await apply(R);
    } else {
      await addConflictCopy(theirs, "bản từ máy khác");
      await Vault.setRev(L.id, R.rev);
      push(L.id);
    }
    flash("Có CV được sửa ở hai nơi cùng lúc: app đã giữ cả hai bản.");
  }
  async function remoteRemoved(id) {   // bị xoá hẳn trên máy chủ (sau 30 ngày đánh dấu xoá)
    const L = await Vault.getRecord(id);
    if (!L) return;
    if (L.dirty !== false && !L.deleted) { await Vault.setRev(id, 0); push(id); return; }
    await Vault.dropRecord(id);
    remoteDeleted(id);
  }
  async function localOnly(r, remoteCount) {
    if (!r.rev) {
      if (r.deleted) return Vault.dropRecord(r.id);   // xoá khi chưa từng gửi: khỏi gửi
      // CV trống "CV chính" app tự tạo khi máy mới mở lần đầu: tài khoản đã có CV thì bỏ đi.
      if (remoteCount && isPristine(await Vault.openRecord(r).catch(() => ({})))) { await Vault.dropRecord(r.id); dropLocal(r.id); return; }
      return push(r.id);
    }
    // Từng có trên mạng mà nay không còn: đã bị xoá hẳn. Có sửa trên máy thì gửi lại như CV mới.
    if (r.dirty !== false && !r.deleted) { await Vault.setRev(r.id, 0); push(r.id); return; }
    await Vault.dropRecord(r.id);
    remoteDeleted(r.id);
  }
  async function push(id) {
    if (!user || !joined || inflight.has(id) || failed.has(id)) return;
    const rec = await Vault.getRecord(id);
    if (!rec || rec.dirty === false) return;
    if (rec.enc.ct.length > 900000) { failed.set(id, "Có CV quá lớn để đồng bộ (thử dùng ảnh khác)."); notify(); return; }
    inflight.add(id); notify();
    const rev = (rec.rev || 0) + 1;
    let again = false;
    try {
      await FB.setDoc(cvRef(id), { id, created: rec.created, updated: rec.updated, deleted: !!rec.deleted, at: FB.serverTimestamp(), rev, enc: rec.enc });
      await Vault.markPushed(id, rev, rec.enc.iv);
    } catch (e) {
      if (e.code !== "permission-denied") { console.warn("Chưa gửi được CV", id, e); inflight.delete(id); notify(); return; }
      const s = await FB.getDocFromServer(cvRef(id)).catch(() => null);
      if (s && !s.exists() && rec.rev) { await Vault.setRev(id, 0); again = true; }   // đã bị xoá hẳn trên máy chủ: tạo lại
      else if (s?.exists() && s.data().rev !== rec.rev) lastRemote.set(id, s.data());   // máy khác vừa gửi trước: xung đột
      else failed.set(id, "Máy chủ từ chối một CV (kiểm tra quy tắc Firestore).");
    }
    inflight.delete(id); notify();
    const R = lastRemote.get(id), L = await Vault.getRecord(id);
    if (R && L && R.rev > (L.rev || 0)) { serial(id, () => remote(R)); return; }
    if (again || L?.dirty !== false) push(id);   // CV lại được lưu trong lúc gửi
  }
  async function pushAll() {
    if (!joined) return start();
    for (const r of await Vault.allRecords()) if (r.dirty !== false) push(r.id);
    if (Vault.keysDirty) pushKeys().catch(e => console.warn(e));
  }

  Vault.events.addEventListener("doc", e => push(e.detail));
  Vault.events.addEventListener("keys", () => pushKeys().catch(e => console.warn(e)));
  addEventListener("online", () => { failed.clear(); pushAll(); notify(); });
  addEventListener("offline", notify);

  init();
  return {
    get available() { return !!auth; }, get user() { return auth?.currentUser || null; }, ready, start, status, fetchKeys,
    watch: f => { watchers.add(f); f(status()); }, syncNow: () => { failed.clear(); return pushAll(); },
    signInGoogle: () => FB.signInWithPopup(auth, new FB.GoogleAuthProvider()),
    signInEmail: (email, pass) => FB.signInWithEmailAndPassword(auth, email, pass),
    signUpEmail: (email, pass) => FB.createUserWithEmailAndPassword(auth, email, pass),
    resetLoginPass: email => FB.sendPasswordResetEmail(auth, email),
    signOut: async () => { stop(); await FB.signOut(auth); notify(); }
  };
})();
