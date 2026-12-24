// Проверка встроенного браузера (2026-12-17, Mi: в Telegram Desktop на Windows открывалась «старая» главная и не работала).
// Telegram Desktop на Windows открывает Mini App в WebView2 (движок Chrome). Если WebView2 на компьютере нет
// (нет Microsoft Edge и его компонента), Telegram берёт старый движок EdgeHTML из Windows 10. Он не понимает
// современный JavaScript (?., ??), код приложения не запускается и на экране остаётся неживая заготовка страницы.
// Здесь вместо неё показываем понятную просьбу поставить бесплатный WebView2.
// Файл намеренно написан на старом JavaScript (ES5): он должен работать именно в старом движке.
(function () {
  // Слабый телефон: Telegram на Android сам пишет класс скорости в конце User-Agent («…; SDK 35; LOW)») и советует на
  // таких убирать тяжёлые эффекты (core.telegram.org/bots/webapps). Класс html.lite ставится до первой отрисовки, что он
  // выключает — styles.css и screen.css (правила: .claude/rules/speed.md).
  if (/Telegram-Android\/[^(]*\([^)]*;\s*LOW\)/.test(navigator.userAgent)) document.documentElement.className += " lite";

  // На iPhone нажатый вид кнопок (:active) работает, только когда страница слушает касания. Подсветка нажатия самого телефона
  // снята (styles.css), поэтому без этого кнопка на iPhone не отвечала бы на палец.
  document.addEventListener("touchstart", function () {}, { passive: true });

  var ok = true;
  try {
    // Возможности, без которых не запускается код приложения: ?. ?? ??= и разделители в числах.
    new Function("var a = {}; a.b ??= 1_000; return a?.c ?? a.b;");
  } catch (e) {
    ok = false;
  }
  if (ok) return;

  var WEBVIEW2 = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
  var tg = window.Telegram && window.Telegram.WebApp;
  try { if (tg && tg.ready) tg.ready(); } catch (e) { /* старый Telegram */ }

  function open() {
    try {
      if (tg && tg.openLink) { tg.openLink(WEBVIEW2); return; }
    } catch (e) { /* откроем обычной ссылкой */ }
    window.open(WEBVIEW2, "_blank");
  }

  function show() {
    var style = document.createElement("style");
    style.textContent =
      "html,body{margin:0;background:#0d0d0f;color:#f2f2f2;font:17px/1.45 -apple-system,system-ui,'Segoe UI',Roboto,sans-serif}" +
      ".ev{max-width:420px;margin:0 auto;padding:40px 22px}" +
      ".ev h1{font-size:22px;line-height:1.3;margin:0 0 12px;font-weight:600}" +
      ".ev p{margin:0 0 12px;color:#c9c9cf}" +
      ".ev ol{margin:0 0 20px;padding-left:20px;color:#c9c9cf}.ev li{margin:0 0 6px}" +
      ".ev a.btn{display:block;text-align:center;padding:13px 16px;border-radius:12px;background:#d8b25a;color:#1a1408;" +
      "font-weight:600;text-decoration:none}" +
      ".ev small{display:block;margin-top:16px;color:#8d8d95;font-size:13px}";
    document.head.appendChild(style);
    document.body.innerHTML =
      '<div class="ev">' +
      "<h1>Нужно обновить встроенный браузер Windows</h1>" +
      "<p>Telegram на этом компьютере открывает приложение в устаревшем движке Windows, и оно в нём не работает.</p>" +
      "<ol>" +
      "<li>Скачайте и установите Microsoft Edge WebView2. Это бесплатный компонент Windows, сам браузер Edge ставить не нужно.</li>" +
      "<li>Полностью закройте Telegram (в трее у часов: правой кнопкой → «Выход») и откройте снова.</li>" +
      "</ol>" +
      '<a class="btn" id="evGet" href="' + WEBVIEW2 + '" target="_blank" rel="noopener">Скачать WebView2</a>' +
      "<small>На телефоне приложение работает без этого.</small>" +
      "</div>";
    var btn = document.getElementById("evGet");
    btn.onclick = function (e) { if (e && e.preventDefault) e.preventDefault(); open(); };
  }

  // Код приложения (type="module") в этом движке не запустится, поэтому страницу заменяем сразу, как она загрузится.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show);
  else show();
})();
