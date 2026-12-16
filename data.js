(self.BUILT ||= {})["data.js"] = 3;
// Danh mục mục CV, mẫu giao diện và câu gợi ý.
const SECTION_KINDS = {
  summary:      { type: "text",    title: "Summary",        column: "main" },
  experience:   { type: "entries", title: "Experience",     column: "main", f: ["Chức danh", "Công ty"] },
  education:    { type: "entries", title: "Education",      column: "main", f: ["Bằng cấp / Ngành", "Trường"] },
  skills:       { type: "levels",  title: "Skills",         column: "side", f: ["Kỹ năng"] },
  projects:     { type: "entries", title: "Projects",       column: "main", f: ["Tên dự án", "Vai trò / Công nghệ"] },
  certs:        { type: "list",    title: "Certifications and Licenses", column: "main" },
  languages:    { type: "levels",  title: "Languages",      column: "side", f: ["Ngôn ngữ và trình độ"] },
  awards:       { type: "list",    title: "Awards",         column: "main" },
  volunteering: { type: "entries", title: "Volunteering",   column: "main", f: ["Vai trò", "Tổ chức"] },
  publications: { type: "list",    title: "Publications",   column: "main" },
  references:   { type: "entries", title: "References",     column: "main", f: ["Họ tên", "Chức vụ / Liên hệ"] },
  interests:    { type: "list",    title: "Interests",      column: "side" },
  custom:       { type: "entries", title: "Mục tự đặt",     column: "main", f: ["Tiêu đề", "Dòng phụ"] }
};
const KIND_LABELS = {
  summary: "Giới thiệu", experience: "Kinh nghiệm", education: "Học vấn", skills: "Kỹ năng", projects: "Dự án",
  certs: "Chứng chỉ", languages: "Ngoại ngữ", awards: "Giải thưởng", volunteering: "Hoạt động",
  publications: "Bài viết / Nghiên cứu", references: "Người tham chiếu", interests: "Sở thích", custom: "Mục tự đặt"
};
const TEMPLATES = {
  sidebar:  { name: "Cột trái",       tags: ["Modern", "Professional", "With photo"] },
  right:    { name: "Cột phải",       tags: ["Modern", "With photo"] },
  band:     { name: "Dải màu đầu",    tags: ["Modern", "With photo"] },
  classic:  { name: "Cổ điển",        tags: ["Simple", "One column", "Professional", "ATS"] },
  minimal:  { name: "Tối giản",       tags: ["Simple", "One column", "ATS"] },
  timeline: { name: "Dòng thời gian", tags: ["Modern", "One column"] }
};
const COLORS = ["#335778", "#1f2933", "#0f6e5c", "#7a2e3a", "#5b3f8c", "#a65d12", "#1d4ed8"];
const PHRASES = {
  summary: [
    "Software engineer with … years of experience building web applications with ….",
    "Full-stack developer who enjoys turning business requirements into reliable, maintainable products."
  ],
  experience: [
    "Developed new features for … using …, improving … by …%.",
    "Designed and built RESTful APIs for … serving … users.",
    "Reduced page load time by …% through code splitting and asset optimization.",
    "Fixed critical issues and reviewed code to keep quality high.",
    "Collaborated with a cross-functional Agile team of … people.",
    "Wrote technical documentation and unit tests for …."
  ],
  projects: [
    "Built … with … to solve ….",
    "Responsible for the architecture, database design and deployment.",
    "Used by … people; achieved …."
  ],
  education: ["Graduated with Distinction (GPA: …/4.0).", "Won … Prize at the Student Scientific Research Competition."]
};

const entry = (o = {}) => ({ title: "", org: "", location: "", start: "", end: "", present: false, desc: "", ...o });
const section = (kind, o = {}) => {
  const k = SECTION_KINDS[kind];
  // mode (chỉ mục dạng levels: Kỹ năng, Ngoại ngữ): "items" = thêm từng dòng có mức độ, "text" = nhập như ô mô tả.
  // inline (chỉ mục dạng entries): chức danh, công ty và thời gian nằm chung một dòng trên CV.
  return { kind, title: k.title, column: k.column, hidden: false, showLevels: true, mode: "items", inline: false, font: "", scale: 100, text: "", items: [], ...o };
};
const BASE_SETTINGS = { template: "sidebar", accent: "#335778", font: "Montserrat", photo: true, fitPages: 0,
  // Chữ: cỡ chữ nội dung (pt), giãn dòng; cỡ từng phần tính theo % cỡ chữ nội dung.
  size: 9.4, spacing: 1.5, headFont: "", nameSize: 100, roleSize: 100, headSize: 100, itemSize: 100, metaSize: 100,
  headWeight: 0, headCase: "upper", align: "left",
  // Khoảng cách (mm): giữa các mục, giữa các mục con, giữa các dòng/ý.
  sectionGap: 5, itemGap: 1, lineGap: 1.2,
  // Độ cao của dòng để trống trong nội dung, tính theo % một dòng chữ.
  blankSize: 100,
  // Trang (mm): 4 lề, khoảng cách giữa 2 cột, độ rộng cột bên (0 = theo mẫu).
  mTop: 9, mBottom: 9, mLeft: 5.5, mRight: 5.5, marginLink: false, gutter: 11, sideWidth: 0 };
// Giới hạn và bước nhảy của các thiết lập dạng số: [nhỏ nhất, lớn nhất, bước].
const RANGES = { size: [7, 14, 0.1], spacing: [1, 2.2, 0.05],
  nameSize: [50, 200, 5], roleSize: [50, 200, 5], headSize: [50, 200, 5], itemSize: [50, 200, 5], metaSize: [50, 200, 5],
  sectionGap: [0, 15, 0.5], itemGap: [0, 10, 0.5], lineGap: [0, 5, 0.1], blankSize: [0, 150, 5],
  mTop: [0, 40, 0.5], mBottom: [0, 40, 0.5], mLeft: [0, 40, 0.5], mRight: [0, 40, 0.5], gutter: [0, 30, 0.5], sideWidth: [0, 110, 5] };
const snap = (key, v) => {
  const [a, b, s] = RANGES[key];
  v = Number(v);
  if (!Number.isFinite(v)) v = BASE_SETTINGS[key];
  return +Math.min(b, Math.max(a, Math.round(v / s) * s)).toFixed(2);
};
const TWO_COL = ["sidebar", "right", "band"];
// Mật độ nhanh: đặt cùng lúc cỡ chữ, giãn dòng và các khoảng cách.
const DENSITY = [
  ["Gọn", { size: 8.8, spacing: 1.35, sectionGap: 3.5, itemGap: 0.5, lineGap: 0.6 }],
  ["Vừa", { size: 9.4, spacing: 1.5, sectionGap: 5, itemGap: 1, lineGap: 1.2 }],
  ["Thoáng", { size: 10.2, spacing: 1.65, sectionGap: 7, itemGap: 2.5, lineGap: 1.8 }]
];
const MARGIN_PRESETS = [["Hẹp", 6], ["Vừa", 10], ["Rộng", 15], ["Rất rộng", 20]];
// Font có hỗ trợ tiếng Việt; font lạ trong file nhập vào sẽ bị bỏ.
const FONTS = ["Montserrat", "Be Vietnam Pro", "Roboto", "Open Sans", "Inter", "Lora", "Merriweather", "Noto Serif", "Playfair Display", "Arial", "Georgia", "Times New Roman"];
const BASICS = { name: "", title: "", email: "", phone: "", address: "", linkedin: "", github: "", website: "", birth: "", photo: "" };

// Phiên bản định dạng dữ liệu (nội dung viết kiểu Markdown), ghi kèm trong file .json.
const MD_FMT = 2;

const BLANK = () => ({
  fmt: MD_FMT, settings: { ...BASE_SETTINGS }, basics: { ...BASICS },
  sections: ["summary", "experience", "education", "skills"].map(k => section(k, SECTION_KINDS[k].type === "entries" ? { items: [entry()] } : {}))
});
