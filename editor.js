(self.BUILT ||= {})["editor.js"] = 3;
// Ô soạn "thấy sao in vậy" cho các ô nội dung (Giới thiệu, Mô tả kinh nghiệm/học vấn/dự án, danh sách).
// Dữ liệu vẫn lưu dạng Markdown như trước (render.js đọc nó để vẽ CV và xuất Word);
// ô soạn chỉ hiện Markdown thành chữ đậm, gạch đầu dòng… để dễ nhìn, dễ sửa.
//
// Mỗi dòng Markdown là một dòng trong ô soạn: <div class="ln" data-k="…" data-l="1">
//   data-k: p = đoạn văn, ul = gạch đầu dòng, ol = đánh số, h = tiêu đề con
//   data-l="1": ý con (thụt vào), chỉ dùng cho ul/ol.

const MARK = "";     // đánh dấu chỗ con trỏ khi đổi qua lại Markdown ↔ ô soạn
const ZWSP = /​/g;    // ký tự rỗng đặt sau chữ vừa tự in đậm, để gõ tiếp không bị đậm theo
const isList = k => k === "ul" || k === "ol";
const bare = t => t.replace(ZWSP, "");

/* ---------- Markdown → ô soạn ---------- */
const lineHtml = (k, l, inner) =>
  `<div class="ln" data-k="${k}"${l && isList(k) ? ' data-l="1"' : ""}>${inner || "<br>"}</div>`;

function mdToEditor(md) {
  return String(md ?? "").split("\n").map(raw => {
    const x = raw.trim(), l = /^(\s{2,}|\t)/.test(raw) ? 1 : 0;
    let m;
    if (/^#/.test(x)) return lineHtml("h", 0, rich(x.replace(/^#+\s*/, "")));
    if ((m = x.match(/^[-*+•](\s+|$)/))) return lineHtml("ul", l, rich(x.slice(m[0].length)));
    if ((m = x.match(/^\d+[.)](\s+|$)/))) return lineHtml("ol", l, rich(x.slice(m[0].length)));
    return lineHtml("p", 0, rich(x));
  }).join("") || lineHtml("p", 0, "");
}

/* ---------- Ô soạn → Markdown ---------- */
// Đặt dấu ** hoặc * sát chữ: "**chữ** " chứ không "**chữ **" (Markdown cần vậy mới nhận).
function wrapMark(s, m) {
  const t = s.trim();
  if (!bare(t).replace(MARK, "")) return s;
  return s.match(/^\s*/)[0] + m + t + m + s.match(/\s*$/)[0];
}
function inlineMd(node, inBold = false, inItal = false) {
  let out = "";
  for (const c of node.childNodes) {
    if (c.nodeType === 3) { out += bare(c.data).replace(/ /g, " "); continue; }
    if (c.nodeType !== 1 || c.tagName === "BR") continue;
    const tag = c.tagName, st = c.style || {};
    const bold = !inBold && (tag === "B" || tag === "STRONG" || /^(bold|[6-9]00)$/.test(st.fontWeight));
    const ital = !inItal && (tag === "I" || tag === "EM" || st.fontStyle === "italic");
    let inner = inlineMd(c, inBold || bold, inItal || ital);
    const href = tag === "A" ? c.getAttribute("href") || "" : "";
    if (/^(https?:\/\/|mailto:)/i.test(href) && inner.trim()) inner = `[${inner.trim()}](${href})`;
    if (ital) inner = wrapMark(inner, "*");
    if (bold) inner = wrapMark(inner, "**");
    out += inner;
  }
  return out;
}
function editorToMd(ed) {
  let n = [0, 0];   // số thứ tự đang đếm của danh sách đánh số (ý chính, ý con)
  return [...ed.children].map(line => {
    const k = line.dataset.k || "p", l = isList(k) && line.dataset.l === "1" ? 1 : 0;
    if (k === "ol") { n[l]++; if (!l) n[1] = 0; } else n = [0, 0];
    const body = inlineMd(line).replace(/\s+/g, " ").trim();
    if (!body) return "";
    const pad = l ? "  " : "";
    return k === "h" ? "# " + body : k === "ul" ? pad + "- " + body : k === "ol" ? pad + n[l] + ". " + body : body;
  }).join("\n");
}

/* ---------- Clipboard: chép / dán giữ định dạng ---------- */
// HTML từ clipboard (Word, Google Docs, trang web, chính ô soạn này) → Markdown.
// Giữ: đậm, nghiêng, link, gạch đầu dòng, đánh số, ý con, tiêu đề con, đoạn văn, dòng trống.
// Bỏ: màu, cỡ chữ, font, ảnh, bảng (chữ trong bảng vẫn giữ).
const PASTE_BLOCK = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|TR|DT|DD|SECTION|ARTICLE|HEADER|FOOTER|ASIDE|MAIN|NAV|FIGURE|FIGCAPTION|ADDRESS|DETAILS|SUMMARY|TABLE|TBODY|THEAD|DL|HR)$/;
const PASTE_SKIP = /^(SCRIPT|STYLE|HEAD|TITLE|META|LINK|NOSCRIPT|TEMPLATE|IMG|SVG|CANVAS|VIDEO|AUDIO|OBJECT|EMBED|IFRAME|BUTTON|INPUT|SELECT|TEXTAREA|OPTION)$/;
const LEAD_CHARS = /^[•·▪◦○■□➢►✓–—]\s+/;

function htmlToMd(html) {
  const body = new DOMParser().parseFromString(html, "text/html").body;   // DOMParser: không chạy script, không tải ảnh
  const lines = [];
  let line = null, pend = null;   // pend: kiểu của dòng sắp mở (đặt khi gặp khối, dùng khi có chữ đầu tiên)
  const open = () => { line = { k: "p", l: 0, ...pend, runs: [] }; lines.push(line); pend = null; };
  const fmt = (c, f) => {
    const tag = c.tagName, fw = c.style?.fontWeight || "", fs = c.style?.fontStyle || "";
    let { b, i, a } = f;
    if (tag === "B" || tag === "STRONG") b = true;
    if (/^(bold|bolder|[6-9]00)$/.test(fw)) b = true; else if (/^(normal|lighter|[1-5]00)$/.test(fw)) b = false;   // Google Docs: <b style="font-weight:normal">
    if (tag === "I" || tag === "EM") i = true;
    if (/^(italic|oblique)/.test(fs)) i = true; else if (fs === "normal") i = false;
    if (tag === "A" && /^(https?:\/\/|mailto:)/i.test(c.getAttribute("href") || "")) a = c.getAttribute("href");
    return { b, i, a };
  };
  // Kiểu dòng của một khối: li → ul/ol, h1–h6 → tiêu đề con, đoạn danh sách của Word, dòng của chính ô soạn.
  const kindOf = (c, lists) => {
    const tag = c.tagName, style = c.getAttribute("style") || "";
    if (tag === "LI") {
      const level = Math.max(lists.length - 1, (+c.getAttribute("aria-level") || 1) - 1);
      return { k: lists.at(-1) === "OL" ? "ol" : "ul", l: level > 0 ? 1 : 0 };
    }
    if (/^H[1-6]$/.test(tag)) return { k: "h", l: 0 };
    if (c.dataset?.k && /^(p|ul|ol|h)$/.test(c.dataset.k)) return { k: c.dataset.k, l: c.dataset.l === "1" ? 1 : 0 };
    const word = style.match(/mso-list:\s*l\d+\s+level(\d+)/i);
    if (word) {
      const mark = [...c.querySelectorAll("span")].find(s => /mso-list:\s*ignore/i.test(s.getAttribute("style") || ""));
      return { k: /^\s*[\da-z]{1,3}[.)]/i.test(mark?.textContent || "") ? "ol" : "ul", l: +word[1] > 1 ? 1 : 0 };
    }
    return { k: "p", l: 0 };
  };
  const walk = (node, f, lists) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) {
        const t = c.data.replace(/[\s ]+/g, " ");
        if (!line && !t.trim()) continue;   // khoảng trắng giữa các khối
        if (!line) open();
        line.runs.push({ t, ...f });
        continue;
      }
      if (c.nodeType !== 1 || PASTE_SKIP.test(c.tagName) || c.hidden || c.style?.display === "none") continue;
      if (/mso-list:\s*ignore/i.test(c.getAttribute("style") || "")) continue;   // Word: dấu • / số giả, đã đọc ở kindOf
      const tag = c.tagName, nf = fmt(c, f);
      if (tag === "BR") { if (!line) open(); line = null; continue; }   // xuống dòng; <br> đứng riêng = dòng trống
      if (tag === "UL" || tag === "OL") { line = null; walk(c, nf, [...lists, tag]); line = null; continue; }
      if (tag === "TD" || tag === "TH") { walk(c, nf, lists); if (line) line.runs.push({ t: " ", ...f }); continue; }
      if (!PASTE_BLOCK.test(tag) && !c.classList?.contains("ln")) { walk(c, nf, lists); continue; }
      // Khối: bắt đầu dòng mới. Đoạn <p> nằm trong <li> (Google Docs) thì giữ kiểu của <li>.
      line = null;
      const k = kindOf(c, lists);
      const mine = !(k.k === "p" && pend);
      if (mine) pend = k;
      const before = lines.length;
      walk(c, nf, lists);
      // <p> trống (Word: <p>&nbsp;</p>) = dòng trống
      if (mine && pend === k && lines.length === before) { if (tag === "P" || c.dataset?.k) { pend = { k: "p", l: 0 }; open(); } }
      if (pend === k) pend = null;
      line = null;
    }
  };
  walk(body, { b: false, i: false, a: "" }, []);

  const lineMd = (runs, heading) => {
    let out = "", g = null;
    const flush = () => {
      if (!g) return;
      let s = g.t;
      if (g.a && s.trim()) s = s.match(/^\s*/)[0] + `[${s.trim()}](${g.a.replace(/\s/g, "%20").replace(/\)/g, "%29")})` + s.match(/\s*$/)[0];
      if (g.i) s = wrapMark(s, "*");
      if (g.b && !heading) s = wrapMark(s, "**");
      out += s;
    };
    for (const r of runs) {
      if (g && g.b === r.b && g.i === r.i && g.a === r.a) g.t += r.t;
      else { flush(); g = { ...r }; }
    }
    flush();
    return out.replace(/\s+/g, " ").trim();
  };
  const md = lines.map(L => {
    let body = lineMd(L.runs, L.k === "h");
    if (!body) return "";
    if (L.k === "p" && LEAD_CHARS.test(body)) return body.replace(LEAD_CHARS, "- ");   // dấu • gõ tay
    const pad = L.l ? "  " : "";
    return L.k === "h" ? "# " + body : L.k === "ul" ? pad + "- " + body : L.k === "ol" ? pad + "1. " + body : body;
  });
  while (md.length && !md[0]) md.shift();
  while (md.length && !md.at(-1)) md.pop();
  return md.join("\n");
}

// Markdown → HTML sạch để chép ra ngoài (Word, Google Docs, email, ô soạn khác).
function mdToHtml(md) {
  return String(md).split("\n").map(raw => {
    const x = raw.trim(), l2 = /^(\s{2,}|\t)/.test(raw);
    let m;
    if (!x) return "<p><br></p>";
    if (/^#/.test(x)) return `<h4>${rich(x.replace(/^#+\s*/, ""))}</h4>`;
    if ((m = x.match(/^[-*+•]\s+/))) { const li = `<ul><li>${rich(x.slice(m[0].length))}</li></ul>`; return l2 ? `<ul>${li}</ul>` : li; }
    if ((m = x.match(/^\d+[.)]\s+/))) { const li = `<ol><li>${rich(x.slice(m[0].length))}</li></ol>`; return l2 ? `<ol>${li}</ol>` : li; }
    return `<p>${rich(x)}</p>`;
  }).join("").replace(/<\/ul><ul>/g, "").replace(/<\/ol><ol>/g, "");
}
// Markdown → chữ thuần dễ đọc (cho Notepad, ô nhập thường): bỏ dấu **, giữ dấu đầu dòng.
function mdToPlain(md) {
  return String(md).split("\n").map(raw => {
    const l2 = /^(\s{2,}|\t)/.test(raw);
    let x = raw.trim().replace(/^#+\s*/, "").replace(/^[-*+•]\s+/, l2 ? "    ◦ " : "• ").replace(/\s*⇢\s*/g, "\t");
    if (l2 && /^\d+[.)]\s/.test(x)) x = "    " + x;
    return x.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)").replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(?!\s)([^*]+?)\*/g, "$1");
  }).join("\n");
}

/* ---------- Ô soạn ---------- */
// onChange(markdown) được gọi mỗi khi nội dung đổi.
// opts: rows (chiều cao tối thiểu), placeholder, label, onHistory(redo) cho Ctrl+Z / Ctrl+Y,
//       onState({bold, italic, k}) để tô sáng nút trên thanh công cụ.
function richEditor(value, onChange, { rows = 5, placeholder = "", label = "", onHistory, onState } = {}) {
  const ed = document.createElement("div");
  ed.className = "rte";
  ed.contentEditable = "true";
  ed.setAttribute("role", "textbox");
  ed.setAttribute("aria-multiline", "true");
  ed.setAttribute("aria-label", label);
  ed.dataset.ph = placeholder;
  ed.style.minHeight = `calc(${rows} * 1.55em + 16px)`;
  ed.innerHTML = mdToEditor(value);
  let md = editorToMd(ed), lastPos = null, busy = false;

  const sel = () => getSelection();
  const inside = () => sel().rangeCount > 0 && ed.contains(sel().anchorNode);
  const lineOf = (node, off = 0) => {
    if (node === ed) return ed.children[Math.min(off, ed.children.length - 1)] || null;
    while (node && node.parentNode !== ed) node = node.parentNode;
    return node && node.nodeType === 1 ? node : null;
  };
  const curLine = () => { const r = sel().getRangeAt(0); return lineOf(r.startContainer, r.startOffset); };
  const textBetween = (a, ao, b, bo) => { const r = document.createRange(); r.setStart(a, ao); r.setEnd(b, bo); return bare(r.toString()); };
  const caret = (node, off) => {
    const r = document.createRange(); r.setStart(node, off); r.collapse(true);
    sel().removeAllRanges(); sel().addRange(r);
  };
  // Đặt con trỏ trước/sau phần tử con thứ i của dòng, ưu tiên nằm trong một đoạn chữ.
  const caretAt = (line, i) => {
    const before = line.childNodes[i - 1], after = line.childNodes[i];
    if (before?.nodeType === 3) caret(before, before.length);
    else if (after?.nodeType === 3) caret(after, 0);
    else caret(line, Math.min(i, line.childNodes.length));
  };
  const caretEnd = line => {
    const last = line.lastChild;
    caretAt(line, last?.nodeName === "BR" ? line.childNodes.length - 1 : line.childNodes.length);
  };
  const setKind = (line, k, l) => {
    line.dataset.k = k;
    if (l && isList(k)) line.dataset.l = "1"; else delete line.dataset.l;
  };
  const newLineEl = (k, l) => { const d = document.createElement("div"); d.className = "ln"; setKind(d, k, l); return d; };
  const fill = line => {
    if (!bare(line.textContent)) line.replaceChildren(document.createElement("br"));
    else line.querySelectorAll("br").forEach(b => b.remove());
  };

  // Vị trí con trỏ tính theo (dòng thứ mấy, ký tự thứ mấy): vẫn đúng sau khi ô soạn được vẽ lại.
  function getPos() {
    if (!inside()) return null;
    const r = sel().getRangeAt(0), line = lineOf(r.startContainer, r.startOffset);
    if (!line) return null;
    const pre = document.createRange(); pre.setStart(line, 0); pre.setEnd(r.startContainer, r.startOffset);
    return { line: [...ed.children].indexOf(line), off: pre.toString().length };
  }
  function setPos(p) {
    const line = ed.children[Math.min(p.line, ed.children.length - 1)];
    const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let off = p.off, t;
    while ((t = w.nextNode())) { if (off <= t.length) return caret(t, off); off -= t.length; }
    caretEnd(line);
  }
  const ensureCaret = () => {
    if (inside()) return;
    ed.focus();
    if (lastPos) setPos(lastPos); else caretEnd(ed.lastElementChild);
  };

  // Báo nội dung mới cho app (chỉ khi Markdown thật sự đổi).
  const markEmpty = () =>
    ed.classList.toggle("blank", ed.children.length === 1 && !bare(ed.textContent) && ed.firstElementChild.dataset.k === "p");
  function emit() {
    markEmpty();
    const next = editorToMd(ed);
    if (next !== md) { md = next; onChange(md); }
    lastPos = getPos() || lastPos;
    reveal();
  }
  // Ô soạn có chiều cao giới hạn và cuộn bên trong: sau khi dán, chèn câu gợi ý… kéo dòng đang gõ vào tầm nhìn.
  function reveal() {
    const s = sel();
    if (ed.scrollHeight <= ed.clientHeight || !s?.rangeCount || !ed.contains(s.focusNode)) return;
    let r = s.getRangeAt(0).getBoundingClientRect();
    if (!r.height) { const n = s.focusNode.nodeType === 1 ? s.focusNode : s.focusNode.parentElement; r = n.getBoundingClientRect(); }
    const b = ed.getBoundingClientRect();
    if (r.bottom > b.bottom - 6) ed.scrollTop += r.bottom - b.bottom + 12;
    else if (r.top < b.top + 6) ed.scrollTop -= b.top - r.top + 12;
  }

  // Trình duyệt đôi khi để chữ trần hoặc thẻ lạ ở ngoài cùng (xoá cả khối, gõ vào ô trống…): gom lại thành dòng.
  function tidy() {
    let loose = null;
    for (const n of [...ed.childNodes]) {
      if (n.nodeType === 1 && (n.tagName === "DIV" || n.tagName === "P")) {
        loose = null;
        if (n.tagName === "P" || !n.classList.contains("ln")) {
          const d = newLineEl(n.dataset?.k || "p", n.dataset?.l === "1");
          d.append(...n.childNodes); n.replaceWith(d);
        }
      } else if (n.nodeType === 3 && !n.data.trim() && !loose) n.remove();
      else { if (!loose) { loose = newLineEl("p", 0); n.before(loose); } loose.append(n); }
    }
    if (!ed.children.length) ed.append(newLineEl("p", 0));
    for (const line of ed.children) if (!line.childNodes.length) line.append(document.createElement("br"));
    if (inside() && sel().anchorNode === ed) caretEnd(ed.children[Math.min(sel().anchorOffset, ed.children.length - 1)]);
  }

  // Các dòng nằm trong vùng đang chọn (hoặc dòng có con trỏ).
  function selectedLines() {
    if (!inside()) return [ed.lastElementChild];
    const r = sel().getRangeAt(0), kids = [...ed.children];
    const a = kids.indexOf(lineOf(r.startContainer, r.startOffset));
    let b = kids.indexOf(lineOf(r.endContainer, r.endOffset));
    if (b > a && !textBetween(kids[b], 0, r.endContainer, r.endOffset)) b--;   // chọn tới đầu dòng sau: không tính dòng đó
    return a < 0 ? [ed.lastElementChild] : kids.slice(a, Math.max(a, b) + 1);
  }

  // Enter: tách dòng, dòng mới giữ kiểu gạch đầu dòng/đánh số. Enter ở ý trống: thụt ra rồi thoát danh sách (như Word).
  function splitLine() {
    if (!sel().isCollapsed) document.execCommand("delete");
    const r = sel().getRangeAt(0), line = lineOf(r.startContainer, r.startOffset);
    if (!line) return;
    const k = line.dataset.k, l = line.dataset.l === "1";
    if (isList(k) && !bare(line.textContent).trim()) { setKind(line, l ? k : "p", 0); return emit(); }
    const tail = document.createRange();
    tail.setStart(r.startContainer, r.startOffset); tail.setEnd(line, line.childNodes.length);
    const nl = newLineEl(k === "h" ? "p" : k, l);
    nl.append(tail.extractContents());
    fill(line); fill(nl);
    line.after(nl);
    caretAt(nl, 0);
    nl.scrollIntoView({ block: "nearest" });
    emit();
  }

  // Nối dòng b vào cuối dòng a, con trỏ đặt ở chỗ nối.
  function join(a, b) {
    if (!bare(a.textContent) && bare(b.textContent)) { a.remove(); caretAt(b, 0); return; }
    a.querySelectorAll("br").forEach(x => x.remove());
    const at = a.childNodes.length;
    if (bare(b.textContent)) a.append(...b.childNodes);
    b.remove(); fill(a);
    caretAt(a, at);
  }

  // Backspace ở đầu dòng: ý con → ý chính → đoạn văn → nối lên dòng trên.
  function backAtStart(line) {
    const k = line.dataset.k;
    if (k !== "p") setKind(line, line.dataset.l === "1" ? k : "p", 0);
    else if (line.previousElementSibling) join(line.previousElementSibling, line);
  }

  // Đổi kiểu các dòng đang chọn; bấm lại lần nữa thì về đoạn văn thường.
  function toggleKind(k) {
    const lines = selectedLines(), off = lines.every(l => l.dataset.k === k);
    lines.forEach(l => setKind(l, off ? "p" : k, k !== "h" && l.dataset.l === "1"));
    emit();
  }
  function indent(deeper) {
    const lines = selectedLines().filter(l => isList(l.dataset.k));
    lines.forEach(l => setKind(l, l.dataset.k, deeper));
    if (lines.length) emit();
    return lines.length > 0;
  }

  // Thay chỗ con trỏ bằng đoạn Markdown (dán, chèn câu gợi ý), rồi vẽ lại ô soạn.
  // Đưa chỗ chèn ra ngoài chữ đậm / nghiêng / link, để nội dung dán vào không lọt giữa cặp ** … **
  // (vd. dán ở đầu ý "**Developed** …"). Con trỏ ở giữa chữ đậm thì tách chữ đậm làm hai.
  function outOfInline(r) {
    let n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    for (; n && n !== ed && !n.classList.contains("ln"); n = n.parentElement) {
      if (!/^(B|STRONG|I|EM|A|U|SPAN|FONT)$/.test(n.tagName)) continue;
      const head = document.createRange(), tail = document.createRange();
      head.setStart(n, 0); head.setEnd(r.startContainer, r.startOffset);
      tail.setStart(r.startContainer, r.startOffset); tail.setEnd(n, n.childNodes.length);
      if (!bare(head.toString())) r.setStartBefore(n);
      else if (!bare(tail.toString())) r.setStartAfter(n);
      else { const half = n.cloneNode(false); half.append(tail.extractContents()); n.after(half); r.setStartAfter(n); }
      r.collapse(true);
    }
  }
  function insertMd(text) {
    ensureCaret();
    if (!sel().isCollapsed) document.execCommand("delete");
    const r = sel().getRangeAt(0), line = lineOf(r.startContainer, r.startOffset);
    const k = line?.dataset.k || "p", pad = line?.dataset.l === "1" ? "  " : "";
    let ls = text.split("\n");
    // Dán vào một ý đang có sẵn dấu đầu dòng: bỏ dấu ở dòng đầu cho khỏi bị "- - …";
    // các dòng sau chưa có dấu thì thêm, để mỗi dòng dán vào thành một ý.
    if (k !== "p" && line && !textBetween(line, 0, r.startContainer, r.startOffset).trim())
      ls[0] = ls[0].replace(/^\s*(#+\s*|[-*+•]\s+|\d+[.)]\s+)/, "");
    if (isList(k)) ls = ls.map((x, i) => i && x.trim() && !MD_LEAD.test(x.trim()) ? pad + (k === "ul" ? "- " : "1. ") + x.trim() : x);
    outOfInline(r);
    r.insertNode(document.createTextNode(MARK));
    // Hai đoạn đậm liền nhau sau khi dán (vd. dán chữ đậm vào giữa chữ đậm): gộp lại, khỏi ra "****".
    const out = editorToMd(ed).replace(MARK, () => ls.join("\n") + MARK).replace(/(?<=\S)\*\*(\uE000?)\*\*(?=\S)/g, "$1");
    ed.innerHTML = mdToEditor(out);
    const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = w.nextNode())) {
      const i = t.data.indexOf(MARK);
      if (i >= 0) { t.data = t.data.slice(0, i) + t.data.slice(i + 1); caret(t, i); break; }
    }
    if (!t) caretEnd(ed.lastElementChild);
    emit();
  }

  // Câu gợi ý: Giới thiệu thì chèn vào chỗ con trỏ; mục khác thì thành một ý mới ngay dưới dòng đang đứng.
  function insertIdea(text, inline) {
    ensureCaret();
    if (inline) {
      const r = sel().getRangeAt(0), before = textBetween(curLine(), 0, r.startContainer, r.startOffset);
      return insertMd((before && !/\s$/.test(before) ? " " : "") + text);
    }
    let line = curLine();
    const k = isList(line.dataset.k) ? line.dataset.k : "ul", l = isList(line.dataset.k) && line.dataset.l === "1";
    if (bare(line.textContent).trim()) { const nl = newLineEl(k, l); line.after(nl); line = nl; }
    else setKind(line, k, l);
    line.replaceChildren(document.createTextNode(text));
    caretEnd(line);
    emit();
  }

  function link() {
    ensureCaret();
    const s = sel(), r = s.getRangeAt(0);
    const start = r.startContainer.nodeType === 3 ? r.startContainer.parentNode : r.startContainer;
    const a = start.closest?.("a");
    const ask = f => { busy = true; try { return f(); } finally { busy = false; } };
    if (r.collapsed) {
      if (a && ed.contains(a)) {   // con trỏ đang trong một link: bỏ link
        const all = document.createRange(); all.selectNodeContents(a);
        s.removeAllRanges(); s.addRange(all);
        return document.execCommand("unlink");
      }
      return ask(() => alert("Bôi đen chữ cần gắn link trước (ví dụ tên dự án), rồi bấm 🔗."));
    }
    const keep = r.cloneRange();
    let url = ask(() => prompt("Địa chỉ link:", a?.getAttribute("href") || "https://"));
    ed.focus(); s.removeAllRanges(); s.addRange(keep);
    url = (url || "").trim();
    if (!url || url === "https://") return;
    if (!/^(https?:\/\/|mailto:)/i.test(url)) url = (/^[^\s/]+@[^\s/]+$/.test(url) ? "mailto:" : "https://") + url;
    document.execCommand("createLink", false, url.replace(/\s/g, "%20").replace(/\)/g, "%29"));
  }

  function cmd(c) {
    ensureCaret();
    if (c === "bold" || c === "italic") document.execCommand(c);
    else if (c === "ul" || c === "ol" || c === "h") toggleKind(c);
    else if (c === "indent" || c === "outdent") indent(c === "indent");
    else if (c === "link") link();
    else if (c === "right") {   // dấu ⇢: phần chữ phía sau nằm sát lề phải trên CV (xem richLine trong render.js)
      if (!sel().isCollapsed) sel().collapseToStart();
      insertMd(" " + RIGHT + " ");
    }
    state();
  }

  // Gõ tắt kiểu Markdown: "- ", "1. ", "# " ở đầu dòng; **chữ** và *chữ* ngay khi gõ dấu * cuối.
  function shortcuts(ch) {
    if (!sel().isCollapsed) return;
    const r = sel().getRangeAt(0), line = lineOf(r.startContainer, r.startOffset);
    if (!line) return;
    if (/\s/.test(ch)) {
      const m = textBetween(line, 0, r.startContainer, r.startOffset).match(/^(\s*)([-*+•]|\d{1,2}[.)]|#+)\s$/);
      if (m) {
        const del = document.createRange();
        del.setStart(line, 0); del.setEnd(r.startContainer, r.startOffset); del.deleteContents();
        setKind(line, /\d/.test(m[2]) ? "ol" : m[2][0] === "#" ? "h" : "ul", m[1].length >= 2 || line.dataset.l === "1");
        fill(line); caretAt(line, 0);
      }
      return;
    }
    const node = r.startContainer;
    if (ch !== "*" || node.nodeType !== 3) return;
    const t = node.data.slice(0, r.startOffset), word = "([^*\\s](?:[^*]*[^*\\s])?)";
    let m = t.match(new RegExp(`\\*\\*${word}\\*\\*$`)), tag = "b";
    if (!m) { m = t.match(new RegExp(`(?:^|[^*])\\*${word}\\*$`)); tag = "i"; }
    if (!m) return;
    const span = document.createRange();
    span.setStart(node, r.startOffset - m[1].length - (tag === "b" ? 4 : 2)); span.setEnd(node, r.startOffset);
    span.deleteContents();
    const fmt = document.createElement(tag), gap = document.createTextNode("​");
    fmt.textContent = m[1];
    span.insertNode(gap); span.insertNode(fmt);
    caret(gap, 1);
  }

  function state() {
    if (!inside()) return;
    lastPos = getPos() || lastPos;
    onState?.({ bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic"), k: curLine()?.dataset.k });
  }
  ed._sel = state;
  ed._setPos = setPos;

  ed.addEventListener("beforeinput", e => {
    const t = e.inputType;
    if (t === "insertParagraph" || t === "insertLineBreak") { e.preventDefault(); splitLine(); }
    else if (t === "historyUndo" || t === "historyRedo") { e.preventDefault(); onHistory?.(t === "historyRedo"); }
    else if (t === "insertFromDrop") e.preventDefault();
  });
  ed.addEventListener("input", e => {
    if (e.isComposing) return;   // đang gõ bằng bộ gõ (IME): đợi gõ xong mới xử lý
    tidy();
    if (e.inputType === "insertText" && e.data) shortcuts(e.data.slice(-1));
    emit();
  });
  ed.addEventListener("compositionend", () => { tidy(); emit(); });
  ed.addEventListener("keydown", e => {
    if (e.isComposing || e.keyCode === 229) return;
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey, key = e.key.toLowerCase();
    if (mod && (key === "z" || key === "y")) { e.preventDefault(); return onHistory?.(key === "y" || e.shiftKey); }
    if (mod && (key === "b" || key === "i" || key === "k")) { e.preventDefault(); return cmd({ b: "bold", i: "italic", k: "link" }[key]); }
    if (e.key === "Tab") { if (indent(!e.shiftKey)) e.preventDefault(); return; }
    if ((e.key === "Backspace" || e.key === "Delete") && inside() && sel().isCollapsed) {
      const r = sel().getRangeAt(0), line = lineOf(r.startContainer, r.startOffset);
      if (!line) return;
      if (e.key === "Backspace" && !textBetween(line, 0, r.startContainer, r.startOffset)) {
        e.preventDefault(); backAtStart(line); emit();
      } else if (e.key === "Delete" && line.nextElementSibling && !textBetween(r.startContainer, r.startOffset, line, line.childNodes.length)) {
        e.preventDefault(); join(line, line.nextElementSibling); emit();
      }
    }
  });
  // Dán: ưu tiên bản có định dạng (HTML) để giữ đậm, nghiêng, gạch đầu dòng…; không có thì dùng chữ thuần.
  ed.addEventListener("paste", e => {
    e.preventDefault();
    const dt = e.clipboardData;
    if (!dt) return;
    const html = dt.getData("text/html");
    let text = html ? htmlToMd(html) : "";
    if (!text.trim()) {
      text = dt.getData("text/plain").replace(/\r\n?/g, "\n")
        // Dấu đầu dòng khi chép chữ thuần từ Word, Google Docs, trang web → "- ".
        .replace(/^([ \t]*)(?:[•·▪◦○■□➢►✓–—][ \t]+|[o§Ø]\t+)/gm, (_, sp) => (sp.length >= 2 ? "  " : "") + "- ");
    }
    if (text) insertMd(text);
  });
  // Chép / cắt: đưa ra clipboard cả bản có định dạng (HTML) lẫn chữ thuần.
  function selectionMd() {
    const tmp = document.createElement("div");
    tmp.append(sel().getRangeAt(0).cloneContents());
    if (![...tmp.children].some(c => c.classList.contains("ln"))) return inlineMd(tmp).replace(/\s+/g, " ").trim();   // chọn trong một dòng
    return editorToMd(tmp).replace(/^\n+|\n+$/g, "");
  }
  const copyOut = cut => e => {
    if (!inside() || sel().isCollapsed) return;
    const text = selectionMd();
    if (!text) return;
    e.preventDefault();
    e.clipboardData.setData("text/html", mdToHtml(text));
    e.clipboardData.setData("text/plain", mdToPlain(text));
    if (cut) document.execCommand("delete");
  };
  ed.addEventListener("copy", copyOut(false));
  ed.addEventListener("cut", copyOut(true));
  ed.addEventListener("drop", e => e.preventDefault());
  // Rời ô soạn: vẽ lại từ Markdown để thấy đúng như sẽ in (bỏ định dạng lạ do trình duyệt tự thêm).
  ed.addEventListener("blur", () => {
    if (busy || !document.hasFocus()) return;
    const html = mdToEditor(md);
    if (ed.innerHTML !== html) { ed.innerHTML = html; emit(); }
  });
  markEmpty();

  return { box: ed, cmd, insertIdea, getPos, setPos };
}

// Cập nhật nút đang bật (B, I, •…) khi con trỏ di chuyển trong ô soạn.
document.addEventListener("selectionchange", () => document.activeElement?._sel?.());
document.execCommand("styleWithCSS", false, false);
