(self.BUILT ||= {})["crypto.js"] = 3;
// Mã hoá đầu-cuối bằng Web Crypto có sẵn trong trình duyệt (không dùng thư viện ngoài).
//  - Mật khẩu → PBKDF2-SHA256 (600.000 vòng, salt 16 byte) → khoá mở (KEK).
//  - Khoá khôi phục 24 ký tự (120 bit ngẫu nhiên) → HKDF-SHA256 → khoá mở dự phòng.
//  - Khoá dữ liệu (DEK): AES-256-GCM ngẫu nhiên, được bọc (wrap) bằng các khoá mở ở trên.
//    Đổi mật khẩu chỉ cần bọc lại DEK, không phải mã hoá lại CV.
//  - Mỗi bản mã có IV 12 byte mới và dữ liệu xác thực kèm theo gắn với mã CV:
//    sửa một byte hay tráo bản mã giữa hai CV thì giải mã báo lỗi, không ra dữ liệu sai.
// Dữ liệu nhị phân ghi ra ngoài dùng base64url không có dấu "=" (12 byte → 16 ký tự, 16 → 22, 48 → 64).
const Crypt = (() => {
  const subtle = crypto.subtle, te = new TextEncoder(), td = new TextDecoder();
  const GCM = "AES-GCM", ITER = 600000, FMT = 1;
  const ABC = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";   // Crockford base32: không có I, L, O, U cho khỏi đọc nhầm

  function b64(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let s = "";
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64(s) {
    if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("Dữ liệu mã hoá bị hỏng");
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const rand = n => crypto.getRandomValues(new Uint8Array(n));
  const aad = id => te.encode("cv-builder/v1/" + id);

  // Mật khẩu gõ trên máy khác nhau có thể khác cách ghép dấu tiếng Việt (NFC/NFD): chuẩn hoá trước.
  async function passKek(pass, salt, iter = ITER) {
    const base = await subtle.importKey("raw", te.encode(String(pass).normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: iter },
      base, { name: GCM, length: 256 }, false, ["wrapKey", "unwrapKey"]);
  }
  async function recoveryKek(code, salt) {
    const base = await subtle.importKey("raw", te.encode(code), "HKDF", false, ["deriveKey"]);
    return subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: unb64(salt), info: te.encode("cv-builder/recovery/v1") },
      base, { name: GCM, length: 256 }, false, ["wrapKey", "unwrapKey"]);
  }
  // DEK mới tạo xuất được (để bọc). Bản dùng hằng ngày luôn là bản không xuất được (lockedCopy / unwrap).
  const newDek = () => subtle.generateKey({ name: GCM, length: 256 }, true, ["encrypt", "decrypt"]);
  const lockedCopy = async dek => subtle.importKey("raw", await subtle.exportKey("raw", dek), { name: GCM }, false, ["encrypt", "decrypt"]);

  async function wrap(dek, kek) {
    const iv = rand(12);
    return { iv: b64(iv), ct: b64(await subtle.wrapKey("raw", dek, kek, { name: GCM, iv })) };
  }
  // Sai mật khẩu hoặc sai khoá khôi phục: AES-GCM báo lỗi xác thực, trả về null.
  async function unwrap(w, kek, extractable = false) {
    try {
      return await subtle.unwrapKey("raw", unb64(w.ct), kek, { name: GCM, iv: unb64(w.iv) }, { name: GCM }, extractable, ["encrypt", "decrypt"]);
    } catch (e) { return null; }
  }

  async function encrypt(text, dek, kid, id) {
    const iv = rand(12);
    const ct = await subtle.encrypt({ name: GCM, iv, additionalData: aad(id) }, dek, te.encode(text));
    return { v: FMT, kid, iv: b64(iv), ct: b64(ct) };
  }
  async function decrypt(enc, dek, id) {
    if (!enc || enc.v !== FMT) throw new Error("Định dạng mã hoá không hỗ trợ");
    return td.decode(await subtle.decrypt({ name: GCM, iv: unb64(enc.iv), additionalData: aad(id) }, dek, unb64(enc.ct)));
  }

  // Khoá khôi phục: 24 ký tự, mỗi ký tự 5 bit (256 chia hết cho 32 nên phân bố đều).
  function newRecoveryCode() {
    const r = rand(24);
    let s = "";
    for (let i = 0; i < 24; i++) s += ABC[r[i] & 31];
    return s;
  }
  const showCode = c => c.match(/.{4}/g).join("-");
  // Gõ lại khoá khôi phục: bỏ dấu cách và gạch nối, chữ thường thành hoa, O → 0, I/L → 1.
  function cleanCode(s) {
    const c = String(s).toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    return c.length === 24 && [...c].every(ch => ABC.includes(ch)) ? c : null;
  }

  return {
    ITER, b64, unb64, passKek, recoveryKek, newDek, lockedCopy, wrap, unwrap, encrypt, decrypt,
    newRecoveryCode, showCode, cleanCode, newKid: () => b64(rand(8)), newSalt: () => b64(rand(16))
  };
})();
