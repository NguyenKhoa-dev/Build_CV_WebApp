(self.BUILT ||= {})["pwa.js"] = 3;
// Phần "ứng dụng": chạy offline, nút cài đặt, chuyển Soạn/Xem trước trên màn hình hẹp.

// Service worker chỉ chạy khi mở qua http(s) (vd. localhost hoặc khi đã đưa lên mạng), không chạy khi mở file trực tiếp.
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("Không bật được chế độ offline:", e)));
}

// Xin trình duyệt giữ dữ liệu lâu dài, để CV đã lưu không bị xoá khi máy thiếu dung lượng.
navigator.storage?.persist?.().catch(() => {});

// Nút "Cài ứng dụng": chỉ hiện khi trình duyệt cho phép cài (Chrome, Edge…).
let installEvent = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvent = e; $("#install").hidden = false; });
addEventListener("appinstalled", () => { installEvent = null; $("#install").hidden = true; });
$("#install").onclick = async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice;
  installEvent = null;
  $("#install").hidden = true;
};

// Màn hình hẹp: chỉ hiện một bên, chuyển bằng 2 nút Soạn / Xem trước.
function showPane(preview) {
  $("#app").classList.toggle("pv", preview);
  $("#m-edit").classList.toggle("on", !preview);
  $("#m-view").classList.toggle("on", preview);
  if (preview) { $("#preview").scrollTop = 0; zoom(); }
}
$("#m-edit").onclick = () => showPane(false);
$("#m-view").onclick = () => showPane(true);
