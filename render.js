(self.BUILT ||= {})["render.js"] = 3;
// Vẽ CV thành các trang A4 và xuất Word.
// Escape trước rồi mới đổi [chữ](link), **đậm** và *nghiêng*.
const rich = t => String(t ?? "")
  .replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))
  .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, '<a href="$2">$1</a>')
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
  .replace(/\*(?!\s)([^*]+?)\*/g, "<i>$1</i>");
const lines = t => String(t ?? "").split("\n").map(x => x.trim()).filter(Boolean);

// Nội dung viết kiểu Markdown:
//   # tiêu đề con   - ý gạch đầu dòng (thụt 2 dấu cách = ý con)   1. ý đánh số
//   dòng thường = đoạn văn; các dòng liền nhau chung một đoạn.
//   dòng trống: tách đoạn, và hiện thành một dòng trống trên CV như trong ô soạn
//   (bỏ qua dòng trống ở đầu và cuối, để lỡ Enter thừa thì CV không bị hở).
// Trả về các khối nhỏ để ngắt trang; tiêu đề con luôn đi cùng khối ngay sau nó.
const MD_LEAD = /^(#+\s*|[-*+•]\s+|\d+[.)]\s+)/;
// Dấu ⇢ trong một dòng (nút ⇢| trên thanh công cụ): phần chữ phía sau nằm sát lề phải,
// vd. "Project name: **ABC** ⇢ Developer | 2023 – 2024".
const RIGHT = "⇢";
const richLine = x => {
  const i = x.indexOf(RIGHT);
  if (i < 0) return rich(x);
  const left = x.slice(0, i).trim(), right = x.slice(i + 1).replaceAll(RIGHT, "").trim();
  return `<span class="rline"><span>${rich(left)}</span><span class="r">${rich(right)}</span></span>`;
};
function mdBlocks(text) {
  const out = [];
  let para = false, glue = false, blank = 0;
  const push = html => { glue ? out[out.length - 1] += html : out.push(html); glue = false; };
  for (const raw of String(text ?? "").split("\n")) {
    const x = raw.trim(), deep = /^(\s{2,}|\t)/.test(raw) ? ' class="l2"' : "";
    let m;
    if (!x) { para = false; if (out.length) blank++; continue; }
    if (blank) {   // các dòng trống ở giữa nội dung; vẫn dính với tiêu đề con đứng trước nếu có
      const gap = '<p class="blank">&nbsp;</p>'.repeat(blank);
      glue ? out[out.length - 1] += gap : out.push(gap);
      blank = 0;
    }
    if (/^#/.test(x)) { para = false; push(`<div class="sub">${richLine(x.replace(/^#+\s*/, ""))}</div>`); glue = true; }
    else if ((m = x.match(/^[-*+•]\s+/))) { para = false; push(`<ul${deep}><li>${richLine(x.slice(m[0].length))}</li></ul>`); }
    else if ((m = x.match(/^(\d+)[.)]\s+/))) { para = false; push(`<ol start="${m[1]}"${deep}><li>${richLine(x.slice(m[0].length))}</li></ol>`); }
    else if (para) out[out.length - 1] = out[out.length - 1].replace(/<\/p>$/, `<br>${richLine(x)}</p>`);
    else { para = true; push(`<p>${richLine(x)}</p>`); }
  }
  return out;
}
const svg = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const ICONS = {
  email: svg("M3 6h18v12H3zM3 6l9 7 9-7"),
  phone: svg("M7 2h10v20H7zM10 18h4"),
  address: svg("M12 22s-7-7.5-7-13a7 7 0 0 1 14 0c0 5.5-7 13-7 13zM12 7v4M10 9h4"),
  linkedin: svg("M4 9h3v11H4zM5.5 4v1M11 20V9M11 13c2-5 9-5 9 1v6"),
  github: svg("M8 6l-6 6 6 6M16 6l6 6-6 6"),
  website: svg("M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20"),
  birth: svg("M4 6h16v15H4zM4 11h16M8 3v5M16 3v5")
};
const CONTACT_KEYS = Object.keys(ICONS);
const dates = it => [it.start, it.present ? "Present" : it.end].filter(Boolean).join(" — ");
const isPhoto = p => typeof p === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p);

// Mỗi mục thành nhiều khối nhỏ để ngắt trang; tiêu đề luôn đi cùng khối đầu tiên.
function sectionBlocks(s) {
  if (s.hidden) return [];
  const type = SECTION_KINDS[s.kind].type;
  let parts = [];
  if (type === "text" || type === "list") parts = mdBlocks(s.text);
  if (type === "levels" && s.mode === "text") parts = mdBlocks(s.text);
  else if (type === "levels") parts = s.items.filter(it => it.name.trim()).map(it =>
    `<ul><li>${rich(it.name)}${it.level && s.showLevels ? `<div class="bar">${[1, 2, 3, 4, 5].map(n => `<i class="${n > it.level ? "off" : ""}"></i>`).join("")}</div>` : ""}</li></ul>`);
  if (type === "entries") s.items.forEach(it => {
    const where = [it.org, it.location].filter(Boolean).join(", ");
    const date = dates(it) ? `<div class="date">${rich(dates(it))}</div>` : "";
    // s.inline: chức danh · công ty, địa điểm và thời gian nằm chung một dòng.
    const left = s.inline && (it.title ? `<span class="etitle">${rich(it.title)}</span>` : "") +
      (where ? `<span class="org">${it.title ? " · " : ""}${rich(where)}</span>` : "");
    const head = s.inline ? (left || date ? `<div class="eline"><div class="ehl">${left}</div>${date}</div>` : "")
      : date + (it.title ? `<div class="etitle">${rich(it.title)}</div>` : "") +
        (where ? `<div class="org">${rich(where)}</div>` : "");
    const bl = mdBlocks(it.desc);
    if (!head && !bl.length) return;
    parts.push(`<div class="entry ehead">${head}${bl[0] ?? ""}</div>`, ...bl.slice(1).map(x => `<div class="entry">${x}</div>`));
  });
  if (parts.length) parts[0] = `<h2>${rich(s.title)}</h2>` + parts[0];
  return parts;
}

// Font/cỡ riêng của một mục; cỡ tính theo % cỡ chung nên "vừa 1 trang" vẫn co được.
const secStyle = (s, pt) => [s.font && `font-family:'${s.font}',Arial,sans-serif`,
  s.scale !== 100 && (pt ? `font-size:${(pt * s.scale / 100).toFixed(1)}pt` : `font-size:${s.scale}%`)].filter(Boolean).join(";");
const styledBlocks = s => { const st = secStyle(s); return sectionBlocks(s).map(h => st ? `<div style="${st}">${h}</div>` : h); };

function layout(doc) {
  const t = doc.settings.template, b = doc.basics;
  const photo = doc.settings.photo && isPhoto(b.photo) ? `<img class="photo" src="${b.photo}" alt="">` : "";
  const contacts = `<div class="contacts">${CONTACT_KEYS.filter(k => b[k].trim())
    .map(k => `<div class="contact"><span>${ICONS[k]}</span><span>${rich(b[k])}</span></div>`).join("")}</div>`;
  const who = `<h1>${rich(b.name)}</h1><div class="role">${rich(b.title)}</div>`;
  const header = `<div class="head">${photo}<div>${who}${contacts}</div></div>`;
  const of = col => doc.sections.filter(s => s.column === col).flatMap(styledBlocks);
  if (t === "sidebar") return { header: "", cols: { side: [photo + who + contacts, ...of("side")], main: of("main") } };
  if (t === "right") return { header, cols: { main: of("main"), side: of("side") } };
  if (t === "band") return { header, cols: { side: of("side"), main: of("main") } };
  return { header, cols: { main: doc.sections.flatMap(styledBlocks) } };
}

function paginate(root, doc, size) {
  const st = doc.settings, { header, cols } = layout(doc);
  root.replaceChildren();
  const mm = v => v + "mm";
  const vars = { accent: st.accent, font: `"${st.font}", Arial, sans-serif`, fs: size + "pt", lh: st.spacing,
    mt: mm(st.mTop), mb: mm(st.mBottom), ml: mm(st.mLeft), mr: mm(st.mRight), gx: mm(st.gutter / 2), sw: st.sideWidth ? mm(st.sideWidth) : null,
    ns: st.nameSize / 100, rs: st.roleSize / 100, hs: st.headSize / 100, is: st.itemSize / 100, xs: st.metaSize / 100,
    hw: st.headWeight || null, hc: st.headCase === "none" ? "none" : "uppercase", ta: st.align,
    sg: mm(st.sectionGap), ig: mm(st.itemGap), lg: mm(st.lineGap), bk: st.blankSize / 100, hfont: `"${st.headFont}", Arial, sans-serif` };
  // null = theo mẫu (bỏ biến để CSS dùng giá trị mặc định của mẫu).
  for (const [k, v] of Object.entries(vars)) v === null ? root.style.removeProperty("--" + k) : root.style.setProperty("--" + k, v);
  root.classList.toggle("hf", !!st.headFont);
  const pages = [];
  const div = (cls, html = "") => { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; return d; };
  const page = i => {
    while (pages.length <= i) {
      const p = div("page " + st.template);
      if (header && !pages.length) p.innerHTML = header;
      const body = div("cols");
      body.append(...Object.keys(cols).map(c => div("col " + c)));
      p.append(body);
      root.append(p);
      pages.push(p);
    }
    return pages[i];
  };
  page(0);
  let tooTall = false;
  for (const [name, blocks] of Object.entries(cols)) {
    let n = 0;
    for (const html of blocks) {
      const block = div("block", html);
      let col = page(n).querySelector(".col." + name);
      col.append(block);
      const overflows = () => block.offsetTop + block.offsetHeight > col.clientHeight - parseFloat(getComputedStyle(col).paddingBottom) + 1;
      if (overflows()) {
        if (col.children.length > 1 || (n === 0 && header)) {
          col = page(++n).querySelector(".col." + name);
          col.append(block);
        }
        if (overflows()) tooTall = true;
      }
    }
  }
  return { count: pages.length, tooTall };
}

// Vẽ CV; nếu bật "tự thu nhỏ" thì tìm cỡ chữ lớn nhất (bước 0.1pt, không dưới 7pt) mà vẫn vừa số trang đã chọn.
function renderDoc(root, doc) {
  const want = doc.settings.fitPages, start = doc.settings.size;
  let r = paginate(root, doc, start);
  if (!want || r.count <= want) return { ...r, size: start };
  let lo = 70, hi = Math.round(start * 10) - 1, best = 70;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (paginate(root, doc, mid / 10).count <= want) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  r = paginate(root, doc, best / 10);
  return { ...r, size: best / 10 };
}

// Word: bố cục 1 cột đơn giản (file .doc dạng HTML, Word mở và sửa được).
function wordHtml(doc) {
  const b = doc.basics;
  const contact = CONTACT_KEYS.map(k => b[k].trim()).filter(Boolean).map(rich).join(" | ");
  const st = doc.settings, pt = st.size;
  const body = doc.sections.map(s => {
    const h = sectionBlocks(s).join(""), st = secStyle(s, pt);
    return h && st ? `<div style="${st}">${h}</div>` : h;
  }).join("")
    // Chữ sau dấu ⇢: dùng tab căn phải của Word (đặt ở mép phải vùng chữ, xem tab-stops bên dưới).
    .replace(/<span class="rline"><span>(.*?)<\/span><span class="r">(.*?)<\/span><\/span>/g,
      '$1<span style="mso-tab-count:1">\t</span>$2')
    // Word không hiểu flex: dòng "chức danh · công ty … thời gian" thành bảng 2 ô, thời gian căn phải.
    .replace(/<div class="eline"><div class="ehl">(.*?)<\/div>(?:<div class="date">(.*?)<\/div>)?<\/div>/g,
      (_, l, d = "") => `<table class="eline" width="100%" cellpadding="0" cellspacing="0"><tr><td>${l}</td><td align="right" class="date" style="white-space:nowrap">${d}</td></tr></table>`)
    .replace(/<div class="bar">.*?<\/div>/g, "").replace(/<\/ul>(<\/div><div class="entry">)?<ul>/g, "")
    .replace(/<\/ol>(<\/div><div class="entry">)?<ol start="\d+">/g, "");
  const hf = `'${st.headFont || st.font}',Arial`, hw = st.headWeight || "bold", tt = st.headCase === "none" ? "none" : "uppercase";
  const css = `@page{size:A4;margin:${st.mTop}mm ${st.mRight}mm ${st.mBottom}mm ${st.mLeft}mm}` +
    `body{font-family:'${st.font}',Arial;font-size:${pt}pt;line-height:${st.spacing}}` +
    `h1{font-family:${hf};font-size:${(pt * 2.2 * st.nameSize / 100).toFixed(1)}pt;margin:0;color:${st.accent}}` +
    `h2{font-family:${hf};font-size:${(pt * 1.28 * st.headSize / 100).toFixed(1)}pt;font-weight:${hw};text-transform:${tt};color:${st.accent};border-bottom:1px solid #999;margin:${st.sectionGap}mm 0 3mm}` +
    `.role{font-size:${(pt * 1.28 * st.roleSize / 100).toFixed(1)}pt;font-weight:bold}` +
    `.etitle{font-weight:bold;font-size:${(pt * st.itemSize / 100).toFixed(1)}pt}.sub{font-weight:bold;margin-top:6pt}` +
    `p,li,.sub{tab-stops:right ${((210 - st.mLeft - st.mRight) * 72 / 25.4).toFixed(1)}pt}` +
    `p.blank{font-size:1pt;line-height:${Math.max(1, pt * st.spacing * st.blankSize / 100).toFixed(1)}pt}` +
    `table.eline{border-collapse:collapse;margin:1pt 0 ${st.lineGap}mm}table.eline td{padding:0;vertical-align:bottom}` +
    `.date,.org,.contact{font-size:${(pt * st.metaSize / 100).toFixed(1)}pt}.date{color:#555}.ehead{margin-top:${Math.max(st.itemGap, 1)}mm}` +
    `p,li{margin:0 0 ${st.lineGap}mm;text-align:${st.align}}ul.l2,ol.l2{margin-left:18pt}a{color:inherit}`;
  return `<html><head><meta charset="utf-8"><style>${css}</style></head><body><h1>${rich(b.name)}</h1><p><span class="role">${rich(b.title)}</span><br><span class="contact">${contact}</span></p>${body}</body></html>`;
}

// Dữ liệu ghi ra file .json: mỗi mục chỉ giữ các trường mà loại mục đó dùng (có ô tương ứng trên giao diện).
// Khi mở lại file, normalize() tự bù các trường còn thiếu.
function saveData(d) {
  return { fmt: d.fmt, settings: d.settings, basics: d.basics, sections: d.sections.map(s => {
    // Mục levels giữ cả danh sách lẫn nội dung dạng mô tả, để đổi qua lại cách nhập không mất dữ liệu.
    const { text, items, showLevels, mode, inline, ...rest } = s, type = SECTION_KINDS[s.kind].type;
    return type === "levels" ? { ...rest, mode, showLevels, items, text } : type === "entries" ? { ...rest, inline, items } : { ...rest, text };
  }) };
}

// Danh sách việc nên sửa, hiện ở bước Hoàn tất.
function review(doc) {
  const out = [], b = doc.basics;
  if (!b.name.trim()) out.push("Chưa có họ tên.");
  if (!b.title.trim()) out.push("Chưa có chức danh.");
  if (!/^\S+@\S+\.\S+$/.test(b.email.trim())) out.push("Email trống hoặc sai định dạng.");
  if (!b.phone.trim()) out.push("Chưa có số điện thoại.");
  const has = k => doc.sections.some(s => s.kind === k && !s.hidden && sectionBlocks(s).length);
  for (const k of ["summary", "experience", "education", "skills"]) if (!has(k)) out.push(`Mục "${KIND_LABELS[k]}" đang trống.`);
  doc.sections.filter(s => s.kind === "experience" && !s.hidden).forEach(s => s.items.forEach(it => {
    const name = it.title || "(chưa đặt tên)";
    if (!it.start.trim()) out.push(`Kinh nghiệm "${name}": chưa có thời gian bắt đầu.`);
    const bl = lines(it.desc).filter(x => !/^#/.test(x));
    if (bl.length < 2) out.push(`Kinh nghiệm "${name}": nên có ít nhất 2 ý mô tả.`);
    if (bl.length && !bl.some(x => /\d+\s*(%|\+|users|người|ms\b)/i.test(x))) out.push(`Kinh nghiệm "${name}": nên thêm con số cụ thể (%, số người dùng, thời gian…).`);
  }));
  return out;
}
