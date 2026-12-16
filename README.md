# CV Builder

Ứng dụng web tạo CV: soạn theo từng bước, xem trước trang A4 ngay khi gõ, xuất PDF và Word.

- Chạy hoàn toàn trên trình duyệt, không bắt buộc tài khoản. Dữ liệu CV được **mã hoá bằng mật khẩu** của người dùng ngay trên máy.
- **Đăng nhập (tuỳ chọn)** bằng Google hoặc email để mở CV ở mọi máy: CV được đồng bộ qua Firebase ở dạng đã mã hoá.
- Chạy được khi mất mạng sau lần mở đầu tiên.
- Cài lên máy tính hoặc điện thoại như một ứng dụng (PWA).
- Quản lý nhiều CV ở trang **CV của bạn**: ảnh thu nhỏ, ngày tạo, lần cập nhật cuối, tìm kiếm, sắp xếp.
- Dùng được trên điện thoại: chuyển giữa **Soạn** và **Xem trước** bằng hai nút trên cùng.

## Chạy trên máy

Cần [Node.js](https://nodejs.org) (bản 16 trở lên). Không phải cài thêm thư viện nào.

- **Windows:** bấm đúp `start.bat`. Trình duyệt sẽ tự mở http://localhost:5173.
- **Dòng lệnh:** `npm start` hoặc `node server.js`. Muốn đổi cổng: `PORT=3000 node server.js`.

Nên mở qua `http://localhost` hoặc `https://`. Mở thẳng file `index.html` thì Chrome/Edge vẫn chạy (kể cả mã hoá) nhưng không chạy offline và không cài được; trình duyệt nào không cho mã hoá ở đó thì app báo và hướng dẫn mở qua `localhost`. CV lưu khi mở thẳng file nằm ở kho riêng, không dùng chung với `localhost` hay trang trên mạng.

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
- CV đã lưu nằm trong bộ nhớ của trình duyệt (IndexedDB), **đã mã hoá**. Mỗi trình duyệt và mỗi địa chỉ (vd. `localhost:5173` khác với trang trên mạng) có kho dữ liệu riêng.
- Muốn sao lưu hoặc chuyển sang máy khác: bấm **Sao lưu** trên CV, chọn bản mã hoá (`.cvenc`) hoặc bản thường (`.json`); sang máy kia bấm **Mở file sao lưu** ở trang danh sách.
- Xoá dữ liệu duyệt web của trang là mất CV trên máy đó, nên hãy **Sao lưu** định kỳ, hoặc đăng nhập để CV có bản trong tài khoản.

## Đăng nhập và đồng bộ

- Bấm **☁ Đăng nhập để đồng bộ** trên thanh trên cùng (Google hoặc email). CV đang có trên máy được đưa lên tài khoản. Chỉ báo trên thanh cho biết **Đã đồng bộ**, **N CV chờ gửi**, **Ngoại tuyến** hay **Lỗi đồng bộ**; bấm vào để xem chi tiết, **Đồng bộ ngay** hoặc **Đăng xuất**.
- **Máy mới:** ở màn hình đặt mật khẩu, bấm **☁ Đã dùng CV Builder ở máy khác? Đăng nhập để lấy CV về**, đăng nhập rồi nhập **mật khẩu mã hoá** (không phải mật khẩu đăng nhập). Quên mật khẩu mã hoá thì dùng khoá khôi phục của tài khoản.
- **Máy đã có CV riêng** (mật khẩu riêng) đăng nhập vào tài khoản đã có CV: app hỏi mật khẩu mã hoá của tài khoản, mã hoá lại CV của máy bằng khoá của tài khoản rồi gộp vào. Từ đó máy này dùng mật khẩu của tài khoản.
- Có hai mật khẩu khác nhau: **mật khẩu đăng nhập** (Firebase giữ, quên thì đặt lại qua email) và **mật khẩu mã hoá** (không bao giờ rời máy, quên thì chỉ cứu được bằng khoá khôi phục). Đổi mật khẩu mã hoá hoặc tạo khoá khôi phục mới ở một máy thì các máy khác cũng dùng mật khẩu/khoá mới.
- **Sửa cùng một CV ở hai nơi:** nếu cả hai đã lưu, app giữ cả hai bản (bản còn lại thành CV riêng, tên có thêm "(bản từ máy khác)" hoặc "(bản trên máy này)"). Nếu bạn đang sửa dở mà máy khác vừa lưu CV đó, app hỏi: lấy bản mới, giữ bản của bạn, hay giữ cả hai.
- Không có mạng: CV vẫn lưu trên máy và tự gửi khi có mạng lại.
- **Đăng xuất:** chọn giữ CV trên máy (vẫn mở bằng mật khẩu mã hoá) hoặc xoá CV khỏi máy (nên chọn ở máy dùng chung).
- Máy chủ chỉ giữ bản mã của CV, mã CV, ngày tạo/sửa, số phiên bản và khoá dữ liệu đã bọc bằng mật khẩu/khoá khôi phục. Firebase và người quản trị dự án không đọc được nội dung CV.

## Mã hoá và mật khẩu

- Lần đầu mở app, bạn đặt **mật khẩu mã hoá**: 8–4096 ký tự, có chữ hoa, chữ thường, chữ số và ký tự đặc biệt (giống chính sách mật khẩu trong Firebase) và nhận **khoá khôi phục** 24 ký tự. Hãy cất khoá khôi phục nơi an toàn: quên mật khẩu thì chỉ mở lại được bằng khoá này. **Mất cả hai thì không ai lấy lại được CV.**
- **Ghi nhớ trên máy này:** không phải nhập mật khẩu trong 30 ngày kể từ lần nhập gần nhất. Đừng tích ô này trên máy dùng chung.
- Nút **🔐 Bảo mật** ở trang danh sách: **Khoá ngay** (khoá cả các tab đang mở), **Đổi mật khẩu**, **Tạo khoá khôi phục mới**, **Thôi ghi nhớ máy này**.
- Bản sao lưu `.cvenc` mở được ở bất cứ đâu bằng mật khẩu lúc tải file (đổi mật khẩu sau đó cũng không ảnh hưởng). Bản `.json` thì ai có file cũng đọc được.
- CV của bản cũ (lưu trong localStorage, chưa mã hoá) được tự mã hoá ngay sau khi đặt mật khẩu, rồi bản chưa mã hoá bị xoá.
- Cách mã hoá: PBKDF2-SHA256 600.000 vòng từ mật khẩu, AES-256-GCM cho dữ liệu, dùng Web Crypto có sẵn trong trình duyệt (`crypto.js`, `vault.js`).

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
| `crypto.js` | Mã hoá: tạo và bọc khoá, mã hoá/giải mã, khoá khôi phục |
| `vault.js` | Kho CV đã mã hoá trong IndexedDB, ghi nhớ máy, file `.cvenc` |
| `app.js` | Các bước soạn, lưu trữ, hoàn tác, chuyển dữ liệu bản cũ |
| `home.js` | Trang "CV của bạn": danh sách CV, ngày tạo, lần cập nhật cuối, tạo/mở/đổi tên/nhân bản/sao lưu/xoá |
| `lock.js` | Khởi động app, màn hình khoá (đặt mật khẩu, mở khoá, quên mật khẩu), hộp Bảo mật |
| `config.js` | Cấu hình Firebase (công khai được: quyền do quy tắc Firestore quyết định) |
| `cloud.js` | Đăng nhập Firebase và đồng bộ CV đã mã hoá với Firestore, xử lý xung đột |
| `account.js` | Màn hình đăng nhập, hộp Tài khoản, chỉ báo đồng bộ, gộp máy vào tài khoản |
| `vendor/firebase.js` | Thư viện Firebase (đóng gói sẵn, xem mục Firebase) |
| `pwa.js` | Bật chạy offline, nút cài ứng dụng, chuyển Soạn/Xem trước trên điện thoại |
| `sw.js` | Service worker: lưu sẵn file và font để chạy offline |
| `manifest.webmanifest`, `icons/` | Tên, màu và icon khi cài ứng dụng |
| `server.js`, `start.bat`, `package.json` | Chạy thử trên máy |

Khi sửa code, chỉ cần tải lại trang: service worker luôn lấy file mới nếu có mạng. Nếu thêm file mới cần chạy offline, hãy thêm tên file đó vào danh sách `SHELL` trong `sw.js` và danh sách `FILES` trong `lock.js`.

**Phiên bản:** mỗi file `.js` mở đầu bằng `(self.BUILT ||= {})["tên.js"] = 3;` và `index.html` gọi file kèm `?v=3`. Khi app mở, `lock.js` kiểm tra mọi file cùng một phiên bản (mạng chập chờn lúc cập nhật có thể lẫn file cũ) và tự tải lại nếu lệch. Khi ra phiên bản mới, đổi số này ở cả bốn chỗ: dòng `BUILT` đầu mỗi file `.js`, `?v=` trong `index.html`, `V` trong `sw.js`, `BUILD` trong `lock.js`.

## Firebase

Dự án Firebase: `cv-builder-1b25a` (Authentication: Google + Email/Password; Firestore ở `asia-southeast1`).

- **Quy tắc Firestore** nằm ở `../firebase/firestore.rules` (ngoài thư mục app). Mỗi lần sửa: Firebase Console → Firestore Database → **Rules** → dán nội dung file → **Publish**. Quy tắc chỉ cho mỗi người đọc/ghi dữ liệu của chính mình, chỉ nhận dữ liệu đã mã hoá đúng định dạng, bắt số phiên bản (rev) tăng dần, và lịch sử khoá (`keyHistory`) chỉ thêm được, không sửa/xoá.
- **Chính sách mật khẩu đăng nhập** (Authentication → Settings → Password policy): 8–4096 ký tự, chữ hoa, chữ thường, chữ số, ký tự đặc biệt; nên để **Require enforcement**. App kiểm tra cùng các yêu cầu này cho cả mật khẩu mã hoá.
- **Authorized domains** phải có `nguyenkhoa-dev.github.io` (và `localhost` khi chạy thử).
- `index.html` có Content-Security-Policy chỉ cho phép script của app và `apis.google.com`, kết nối tới Firebase/Google Fonts, khung đăng nhập của `cv-builder-1b25a.firebaseapp.com`. Đổi dự án Firebase thì sửa cả `config.js` lẫn dòng CSP này.
- **Tạo lại `vendor/firebase.js`** (khi muốn nâng phiên bản Firebase): trong một thư mục trống, `npm i firebase@13.5.1 esbuild`, tạo `entry.js` xuất các hàm `cloud.js` dùng (`initializeApp`; từ `firebase/auth`: `initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, connectAuthEmulator`; từ `firebase/firestore`: `initializeFirestore, memoryLocalCache, doc, collection, getDoc, getDocFromServer, setDoc, onSnapshot, writeBatch, serverTimestamp, connectFirestoreEmulator`), rồi `npx esbuild entry.js --bundle --format=iife --global-name=FB --minify --outfile=firebase.js`.
- **Chạy thử với Firebase Emulator** (không đụng dữ liệu thật): chạy emulator Auth cổng 9099 và Firestore cổng 8085 với quy tắc trên, đổi `projectId` trong `config.js` thành một dự án thử (vd. `demo-cvbuilder`, chỉ sửa ở bản chạy thử, không đưa lên), rồi mở `http://localhost:<cổng>/?emulator=1`. Tham số này chỉ có tác dụng trên `localhost`.

**Không quay về bản cũ** (bản lưu CV trong localStorage) sau khi đã đưa bản mã hoá lên: bản cũ không đọc được kho mã hoá và sẽ tưởng là chưa có CV nào. Có lỗi thì sửa tiếp trên bản mới.
