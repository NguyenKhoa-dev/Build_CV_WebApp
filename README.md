# CV Builder

Ứng dụng web tạo CV: soạn theo từng bước, xem trước trang A4 ngay khi gõ, xuất PDF và Word.

- Chạy hoàn toàn trên trình duyệt, không cần server riêng hay tài khoản. Dữ liệu CV nằm trên máy người dùng.
- Chạy được khi mất mạng sau lần mở đầu tiên.
- Cài lên máy tính hoặc điện thoại như một ứng dụng (PWA).
- Quản lý nhiều CV ở trang **CV của bạn**: ảnh thu nhỏ, ngày tạo, lần cập nhật cuối, tìm kiếm, sắp xếp.
- Dùng được trên điện thoại: chuyển giữa **Soạn** và **Xem trước** bằng hai nút trên cùng.

## Chạy trên máy

Cần [Node.js](https://nodejs.org) (bản 16 trở lên). Không phải cài thêm thư viện nào.

- **Windows:** bấm đúp `start.bat`. Trình duyệt sẽ tự mở http://localhost:5173.
- **Dòng lệnh:** `npm start` hoặc `node server.js`. Muốn đổi cổng: `PORT=3000 node server.js`.

Mở thẳng file `index.html` (không qua server) thì app vẫn chạy, nhưng không chạy offline và không cài được: trình duyệt chỉ cho làm hai việc này với trang mở qua `http://localhost` hoặc `https://`.

## Cài như ứng dụng

- **Chrome / Edge trên máy tính:** bấm nút **⬇ Cài ứng dụng** trên thanh công cụ, hoặc biểu tượng cài đặt ở thanh địa chỉ.
- **Android (Chrome):** menu ⋮ → *Thêm vào màn hình chính* / *Cài đặt ứng dụng*.
- **iPhone / iPad (Safari):** nút Chia sẻ → *Thêm vào MH chính*.

## Đưa lên mạng

Đây là web tĩnh, chỉ cần tải cả thư mục lên một dịch vụ host tĩnh (có `https`):

- **Netlify:** vào https://app.netlify.com/drop rồi kéo thả cả thư mục `app`.
- **GitHub Pages:** đưa thư mục lên một repository, vào *Settings → Pages*, chọn nhánh và thư mục chứa `index.html`.
- **Cloudflare Pages, Vercel…:** chọn dự án tĩnh, không có bước build, thư mục xuất là thư mục này.

Các file `server.js`, `start.bat`, `package.json` chỉ dùng để chạy trên máy, không ảnh hưởng gì khi đưa lên mạng.

## Dữ liệu được lưu ở đâu

- Khi sửa một CV, thay đổi chỉ được ghi khi bấm **💾 Lưu** (hoặc Ctrl+S). Thanh trên cùng hiện "● Chưa lưu" khi còn thay đổi chưa ghi. Quay về danh sách CV lúc đó, app sẽ hỏi: **Lưu**, **Không lưu** (CV giữ nguyên như lần lưu trước) hoặc **Ở lại sửa tiếp**. Đóng tab hay tải lại trang thì trình duyệt cũng hỏi lại.
- CV đã lưu nằm trong bộ nhớ của trình duyệt (localStorage). Mỗi trình duyệt và mỗi địa chỉ (vd. `localhost:5173` khác với trang trên mạng) có kho dữ liệu riêng.
- Muốn sao lưu hoặc chuyển sang máy khác: bấm **Tải JSON** để tải file `.json`, sang máy kia bấm **Mở file .json** ở trang danh sách.
- Xoá dữ liệu duyệt web của trang là mất CV, nên hãy **Tải JSON** định kỳ để có bản sao lưu.

## Chữ, khoảng cách và lề trang

Ở bước **1. Mẫu & thiết kế**:

- **Mật độ nhanh** (Gọn / Vừa / Thoáng): đặt cùng lúc cỡ chữ, giãn dòng và các khoảng cách.
- **Cỡ chữ nội dung** từ 7 đến 14 pt. Mọi thanh trượt đều có ô số bên cạnh để gõ giá trị chính xác.
- **Cỡ chữ từng phần**, tính theo % cỡ chữ nội dung (50–200%): họ tên, chức danh dưới tên, tiêu đề mục, tên công việc/trường, và ngày tháng/nơi làm/liên hệ.
- **Kiểu chữ tiêu đề mục:** độ đậm, VIẾT HOA hoặc giữ như đã nhập. Đoạn văn có thể căn trái hoặc căn đều hai bên.
- **Khoảng cách** (mm): giữa các mục, giữa các mục con, giữa các dòng và các ý.
- **Lề trang:** chỉnh riêng từng lề trên, dưới, trái, phải, hoặc bấm nút khoá ở giữa để 4 lề luôn bằng nhau. Có sẵn các mức Hẹp, Vừa, Rộng, Rất rộng.
- **Mẫu 2 cột:** chỉnh khoảng cách giữa 2 cột và độ rộng cột bên.
- **Tự thu nhỏ chữ** cho vừa 1 hoặc 2 trang. Bên dưới hiện số trang và cỡ chữ đang dùng.
- Nút **Đưa chữ, khoảng cách và lề về mặc định** để làm lại từ đầu. Bấm **Hoàn tác** nếu muốn quay lại.

CV tạo trước đây được tự chuyển sang cách tính lề mới, bố cục gần như không đổi.

## Cách viết nội dung

Phần Giới thiệu, mô tả kinh nghiệm/học vấn/dự án và các mục danh sách được soạn như trong Word: chữ đậm hiện đậm, gạch đầu dòng hiện thành dấu •, ý con thụt vào, giống với trên CV.

- **Thanh công cụ trên ô soạn:** **B** đậm, *I* nghiêng, 🔗 gắn link · **•** gạch đầu dòng, **1.** đánh số, **H** tiêu đề con · ⇤ ⇥ thụt ra/vào · 💡 chèn câu gợi ý.
- **Enter** sang ý mới (giữ kiểu gạch đầu dòng hoặc đánh số). Enter ở một ý trống thì thôi gạch đầu dòng.
- **Tab / Shift+Tab** thụt vào thành ý con / thụt ra. **Backspace** ở đầu một ý thì bỏ dấu đầu dòng.
- **Ctrl+B**, **Ctrl+I**, **Ctrl+K**: đậm, nghiêng, gắn link. **Ctrl+Z / Ctrl+Y**: hoàn tác / làm lại.
- Gõ tắt: `- ` (hoặc `* `) ở đầu dòng ra gạch đầu dòng, `1. ` ra đánh số, `# ` ra tiêu đề con; gõ `**chữ**` thành chữ đậm, `*chữ*` thành chữ nghiêng.
- Ở cột trái, ô soạn cao tối đa khoảng 320px. Nội dung dài hơn thì cuộn bên trong ô.
- **⤢ Phóng to** (bên phải tên ô): soạn trong cửa sổ lớn. Cửa sổ có nút **💾 Lưu** và dòng trạng thái riêng, nên lưu được ngay (cả Ctrl+S) mà không cần thu nhỏ. Bấm **⤡ Thu nhỏ**, phím **Esc** hoặc bấm ra vùng tối bên ngoài để quay lại.
- **Dòng trống** ở giữa nội dung hiện thành dòng trống trên CV và file Word. Dòng trống ở đầu hoặc cuối ô được bỏ qua.
- **Chép / dán giữ định dạng:** dán từ Word, Google Docs, trang web hay từ ô soạn khác đều giữ chữ đậm, nghiêng, link, gạch đầu dòng, đánh số, ý con, tiêu đề con và dòng trống (màu, cỡ chữ, font, ảnh thì bỏ). Chép từ ô soạn sang Word hay Google Docs cũng giữ định dạng.

Bên trong, nội dung vẫn được lưu dạng Markdown (`- ý`, `  - ý con`, `1. ý`, `# tiêu đề`, `**đậm**`, `*nghiêng*`, `[chữ](https://…)`), nên file `.json` cũ vẫn mở được như trước.

## Xuất file

- **Xuất PDF:** mở hộp thoại in của trình duyệt. Chọn *Lưu dưới dạng PDF*, khổ A4, lề *Không có*, bật *Đồ hoạ nền* để giữ màu.
- **Tải Word:** tải file `.doc` với bố cục một cột, mở và sửa được bằng Word.

## Cấu trúc thư mục

| File | Vai trò |
|---|---|
| `index.html` | Trang chính |
| `style.css` | Giao diện app và các mẫu CV |
| `data.js` | Loại mục, mẫu CV, màu, font, câu gợi ý, CV trống ban đầu |
| `render.js` | Đọc nội dung Markdown, dàn trang A4, xuất Word, kiểm tra CV |
| `editor.js` | Ô soạn nội dung kiểu Word: đổi qua lại giữa Markdown và chữ đậm, gạch đầu dòng… |
| `app.js` | Các bước soạn, lưu trữ, hoàn tác |
| `home.js` | Trang "CV của bạn": danh sách CV, ngày tạo, lần cập nhật cuối, tạo/mở/đổi tên/nhân bản/xoá |
| `pwa.js` | Bật chạy offline, nút cài ứng dụng, chuyển Soạn/Xem trước trên điện thoại |
| `sw.js` | Service worker: lưu sẵn file và font để chạy offline |
| `manifest.webmanifest`, `icons/` | Tên, màu và icon khi cài ứng dụng |
| `server.js`, `start.bat`, `package.json` | Chạy thử trên máy |

Khi sửa code, chỉ cần tải lại trang: service worker luôn lấy file mới nếu có mạng. Nếu thêm file mới cần chạy offline, hãy thêm tên file đó vào danh sách `SHELL` trong `sw.js`.
