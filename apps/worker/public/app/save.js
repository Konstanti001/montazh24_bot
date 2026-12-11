/**
 * Saving a finished file on the phone, the same on every page (Видео, Текст, Коран, «Мои проекты»).
 * «Скачать»: Telegram's own «Скачать файл» window (Bot API 8.0+), the file under a readable name.
 * Old Telegram apps open the link outside, and it is an "attachment" link, so the browser saves it, not just plays it.
 * «В чат»: the bot sends the file as a message, where «Сохранить видео» puts it into the gallery.
 */
const tg = window.Telegram?.WebApp;

const say = (msg) => { if (tg?.showAlert) tg.showAlert(msg); else alert(msg); };

/** `api` is the page's own helper (it adds the Telegram sign-in). */
export async function saveJobFile(api, jobId) {
  let d;
  try { d = await api(`/jobs/${jobId}/download`); } catch (e) { say(e.message || "Файл уже недоступен"); return; }
  tg?.HapticFeedback?.impactOccurred?.("light");
  if (tg?.downloadFile && tg.isVersionAtLeast?.("8.0")) {
    try {
      tg.downloadFile({ url: d.url, file_name: d.fileName });
      return;
    } catch { /* falls through to the link */ }
  }
  if (tg?.openLink) tg.openLink(d.url); else window.open(d.url, "_blank");
}

export async function sendJobToChat(api, jobId, button) {
  if (button) { button.disabled = true; button.dataset.label ??= button.textContent; button.textContent = "⏳ Отправляю…"; }
  try {
    const r = await api(`/jobs/${jobId}/send`, { method: "POST" });
    tg?.HapticFeedback?.notificationOccurred?.("success");
    say(r.asFile
      ? "Отправил в чат с ботом. Откройте видео там, нажмите ⋯ и «Сохранить видео», и оно появится в галерее."
      : "Файл больше 50 МБ, поэтому в чат пришла ссылка для скачивания.");
  } catch (e) {
    say(e.message === "Что-то пошло не так" ? "Не получилось отправить, попробуйте ещё раз." : e.message);
  } finally {
    if (button) { button.disabled = false; button.textContent = button.dataset.label; }
  }
}

/** The two buttons under a finished result: `#download` and `#sendChat` on the page. */
export function bindSaveButtons(api, getJobId) {
  const dl = document.getElementById("download");
  const send = document.getElementById("sendChat");
  if (dl) dl.onclick = (e) => { e.preventDefault(); const id = getJobId(); if (id) saveJobFile(api, id); };
  if (send) send.onclick = (e) => { e.preventDefault(); const id = getJobId(); if (id) sendJobToChat(api, id, send); };
}
