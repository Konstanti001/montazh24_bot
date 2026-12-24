# «Reels Коран» и другие страницы на движке iPhone (WebKitGTK): открытие, лента, проигрывание, клавиатура.
# Нормы — `.claude/rules/speed.md`. Процессор здесь не замедлен: iPhone быстрее слабого Android, а смотрим мы то, чего
# Chromium не покажет: другую отрисовку, другой набор возможностей, свои ошибки.
#   apt-get install gir1.2-webkit2-4.1 python3-gi-cairo xvfb
#   node tests/stand/speed.mjs --serve --photos=<папка> &     (подождать «готово»)
#   xvfb-run -a -s "-screen 0 1280x1400x24" /usr/bin/python3.12 tests/stand/webkit.py <папка для снимков>
import json, os, sys
import gi
gi.require_version("Gtk", "3.0"); gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2

OUT = sys.argv[1] if len(sys.argv) > 1 else ""
W, H, KEYB = 390, 763, 430  # окно Mini App на iPhone 15: целиком и с открытой клавиатурой
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"
WATCH = """
window.__e = []; addEventListener("error", (e) => __e.push(String(e.message || e.target.src || e.target.href)), true);
addEventListener("unhandledrejection", (e) => __e.push("promise " + (e.reason && e.reason.message || e.reason)));
window.__gaps = []; let last = performance.now();
requestAnimationFrame(function f() { const n = performance.now(); __gaps.push(n - last); last = n; requestAnimationFrame(f); });
window.frames0 = () => { __gaps.length = 0; };
window.framesR = () => { const g = __gaps.slice(1); return { frames: g.length, longest: Math.round(Math.max(0, ...g)), slow: g.filter((x) => x > 34).length }; };
"""
READY = {
    "/app/": "(() => { const t = document.querySelector('#tileQuran'); return !!t && !t.classList.contains('soon'); })()",
    "/app/quran/": "(() => { const c = document.querySelector('#deck .ph.on'); return !!(c && c.querySelector('.txt') && c.querySelector('.txt').children.length && c.querySelector('.shot.on canvas') && c.querySelector('.shot.on canvas')._key && document.querySelector('#sum').textContent); })()",
    "/app/factory/": "!!document.querySelector('main button, main a') && !document.querySelector('main .load, main .spinner')",
    "/app/library/": "document.querySelectorAll('main button, main article').length > 3",
}

ctx = WebKit2.WebContext.new_with_website_data_manager(WebKit2.WebsiteDataManager(is_ephemeral=True))
dm = ctx.get_website_data_manager()
dm.set_tls_errors_policy(WebKit2.TLSErrorsPolicy.IGNORE)
dm.set_network_proxy_settings(WebKit2.NetworkProxyMode.CUSTOM, WebKit2.NetworkProxySettings.new("http://127.0.0.1:18444", None))
ucm = WebKit2.UserContentManager()
ucm.add_script(WebKit2.UserScript.new(WATCH, WebKit2.UserContentInjectedFrames.TOP_FRAME, WebKit2.UserScriptInjectionTime.START, None, None))
view = WebKit2.WebView(web_context=ctx, user_content_manager=ucm)
st = view.get_settings(); st.set_user_agent(UA); st.set_enable_write_console_messages_to_stdout("DBG" in os.environ)
win = Gtk.Window(type=Gtk.WindowType.POPUP); win.set_default_size(W, H); win.add(view); win.show_all()
loop = GLib.MainLoop()

def sleep(ms):
    GLib.timeout_add(ms, lambda: loop.quit()); loop.run()

def js(code):
    box = {}
    def done(v, res):
        try: box["v"] = v.evaluate_javascript_finish(res).to_json(0)
        except GLib.Error as e: box["v"] = json.dumps("ошибка: " + e.message)
        loop.quit()
    view.evaluate_javascript(code, -1, None, None, None, done); loop.run()
    return json.loads(box["v"]) if box["v"] else None

def shot(name):
    if not OUT: return
    def done(v, res): v.get_snapshot_finish(res).write_to_png(os.path.join(OUT, name + ".png")); loop.quit()
    view.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, done); loop.run()

def go(url):
    js("window.__old = 1")  # прежняя страница живёт, пока новая не пришла: её часы считать нельзя
    view.load_uri("https://app.test" + url)
    for _ in range(1500):
        sleep(20)
        if js("!window.__old && location.pathname === %s && (%s)" % (json.dumps(url), READY[url])): return round(js("performance.now()"))
    return "не открылась: " + str(js("JSON.stringify(window.__e || [])"))

def say(name, v): print(f"{name:12}", json.dumps(v, ensure_ascii=False), flush=True)

for url in READY:
    first = go(url); sleep(1200); again = go(url); sleep(800)
    say(url, {"первый раз": first, "повторно": again, "ошибки": js("__e")}); shot("wk-" + (url.strip("/").split("/")[-1]))

go("/app/quran/"); sleep(1500)
SWIPE = "(() => { const a = [...document.querySelectorAll('#deck .ph')], i = a.findIndex((x) => x.classList.contains('on')) + (%d), p = a[i], k = p.parentElement.closest('.pins, #pins') || p.parentElement; p.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); return p.dataset.id; })()"
js("frames0()")
seen = []
for i in range(8): seen.append(js(SWIPE % 1)); sleep(900)
say("лента", {**js("framesR()"), "виды": seen, "far": js("document.querySelectorAll('#deck .scr.far').length")}); shot("wk-swipe")
js("frames0(); document.querySelector('#deck .ph.on').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); 1"); sleep(5000)
say("проигрывание", js("framesR()")); shot("wk-play")
js("document.querySelector('#deck .ph.on').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); 1"); sleep(400)
js("frames0()"); win.resize(W, KEYB); sleep(700); shot("wk-keyboard"); win.resize(W, H); sleep(900)
say("клавиатура", {**js("framesR()"), "телефон": js("Math.round(document.querySelector('#deck .ph.on').getBoundingClientRect().height)")}); shot("wk-after")
say("ошибки", js("__e"))
