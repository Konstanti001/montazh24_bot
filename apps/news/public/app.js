/* Страница проверки постов. Обычный JS без сборки; без «?.» и «??»: их не понимает старый движок Telegram на Windows. */
(function () {
  "use strict";
  var tg = window.Telegram && window.Telegram.WebApp;
  var root = document.getElementById("app"), toastBox = document.getElementById("toast");
  var S = null, editing = null, gone = {}, busy = {}, words = "", channelOpen = false, channelRef = "", toastTimer = 0;

  if (tg) { tg.ready(); tg.expand(); }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag), k;
    for (k in attrs || {}) {
      if (k === "on") n.addEventListener("click", attrs.on);
      else if (k === "html") n.innerHTML = attrs.html;
      else if (attrs[k] === true) n.setAttribute(k, "");
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    }
    [].concat(kids == null ? [] : kids).forEach(function (c) { if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function toast(text) {
    toastBox.textContent = text; toastBox.className = "on";
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastBox.className = ""; }, 4000);
  }
  function api(method, path, body) {
    return fetch("api/" + path, {
      method: method, headers: { "X-Init-Data": tg ? tg.initData : "", "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Нет связи. Попробуйте ещё раз."); return j; });
    }, function () { throw new Error("Нет связи. Попробуйте ещё раз."); });
  }
  function confirmed(text) {
    return new Promise(function (ok) {
      if (tg && tg.isVersionAtLeast && tg.isVersionAtLeast("6.2")) tg.showConfirm(text, ok); else ok(window.confirm(text));
    });
  }
  function haptic(kind) { if (tg && tg.HapticFeedback && tg.isVersionAtLeast("6.1")) tg.HapticFeedback.notificationOccurred(kind); }
  /** Одно действие за раз на кнопку: повторное нажатие ничего не делает. */
  function act(key, run) {
    if (busy[key]) return;
    busy[key] = true; draw();
    run().catch(function (e) { haptic("error"); toast(e.message); }).then(function () { delete busy[key]; draw(); });
  }
  function reload() { return api("GET", "state").then(function (s) { S = s; }); }
  var MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  function when(ms) { var d = new Date(ms); return d.getDate() + " " + MONTHS[d.getMonth()] + ", " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function grow(t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight + 2, Math.round(window.innerHeight * 0.6)) + "px"; }
  function field(value, attrs, onInput) {
    var t = el("textarea", attrs); t.value = value;
    t.addEventListener("input", function () { onInput(t.value); grow(t); });
    setTimeout(function () { grow(t); }, 0);
    return t;
  }
  function btn(text, cls, key, on) { return el("button", { type: "button", class: "btn " + cls, disabled: !!busy[key], on: on }, busy[key] ? "Подождите…" : text); }

  // ---------- канал ----------
  function channelCard() {
    if (S.channel && !channelOpen) {
      return el("div", { class: "card" }, el("div", { class: "line" }, [
        el("div", {}, [el("div", {}, S.channel.title), el("div", { class: "small" }, S.channel.handle || "закрытый канал")]),
        el("button", { type: "button", class: "btn", on: function () { channelOpen = true; channelRef = S.channel.handle || ""; draw(); } }, "Сменить"),
      ]));
    }
    var input = el("input", { type: "text", id: "ch", placeholder: "@адрес_канала", autocapitalize: "off", autocorrect: "off", spellcheck: "false" });
    input.value = channelRef;
    input.addEventListener("input", function () { channelRef = input.value; });
    return el("div", { class: "card" }, [
      el("ol", { class: "steps" }, [
        el("li", {}, "В канале откройте «Управление», «Администраторы»."),
        el("li", {}, "Добавьте этого бота с правом публиковать сообщения."),
        el("li", {}, "Впишите сюда адрес канала."),
      ]),
      el("label", { for: "ch" }, "Адрес канала"), input,
      btn("Подключить канал", "main", "channel", function () {
        act("channel", function () { return api("POST", "channel", { ref: channelRef }).then(function (c) { S.channel = c; channelOpen = false; haptic("success"); toast("Канал подключён"); }); });
      }),
    ]);
  }

  // ---------- пост на проверке ----------
  function postCard(p) {
    var key = "p" + p.id;
    if (gone[p.id]) {
      return el("div", { class: "card line" }, [el("div", { class: "muted" }, "Пост убран"), el("button", { type: "button", class: "btn", disabled: !!busy[key], on: function () {
        act(key, function () { return api("POST", "posts/" + p.id + "/restore").then(function () { delete gone[p.id]; }); });
      } }, "Вернуть")]);
    }
    var head = el("div", { class: "meta" }, [el("span", {}, p.rubric), el("span", {}, when(p.at))]);
    if (p.status !== "draft") {
      return el("article", { class: "card" }, [head, el("div", { class: "post", html: p.html }),
        el("div", { class: "warn" }, [el("b", {}, "Telegram не ответил"), "Посмотрите в канале: вышел ли этот пост?"]),
        el("div", { class: "row" }, [
          btn("Да, вышел", "", key, function () { act(key, function () { return api("POST", "posts/" + p.id + "/settle", { out: true }).then(reload); }); }),
          btn("Нет", "", key, function () { act(key, function () { return api("POST", "posts/" + p.id + "/settle", { out: false }).then(reload); }); }),
        ])]);
    }
    if (editing && editing.id === p.id) {
      return el("article", { class: "card" }, [head,
        el("label", { for: "t" + p.id }, "Заголовок"), field(editing.title, { id: "t" + p.id, rows: 2, style: "min-height:0", maxlength: 120 }, function (v) { editing.title = v; }),
        el("label", { for: "b" + p.id }, "Текст"), field(editing.body, { id: "b" + p.id, maxlength: 3000 }, function (v) { editing.body = v; }),
        el("label", { for: "o" + p.id }, "Экспертное мнение"), field(editing.opinion, { id: "o" + p.id, maxlength: 1200 }, function (v) { editing.opinion = v; }),
        el("div", { class: "row" }, [
          btn("Сохранить", "main", key, function () {
            act(key, function () { return api("POST", "posts/" + p.id + "/save", { title: editing.title, body: editing.body, opinion: editing.opinion }).then(function (n) { swap(n); editing = null; toast("Сохранено. Новая версия и в чате с ботом"); }); });
          }),
          el("button", { type: "button", class: "btn", on: function () { editing = null; draw(); } }, "Отмена"),
        ])]);
    }
    return el("article", { class: "card" }, [head, el("div", { class: "post", html: p.html }),
      p.warning ? el("div", { class: "warn" }, [el("b", {}, "Проверьте перед выходом"), p.warning]) : null,
      el("div", { class: "actions" }, [
        btn("Опубликовать", "main", key, function () {
          if (!S.channel) { toast("Сначала подключите канал"); window.scrollTo(0, 0); return; }
          confirmed("Опубликовать в канале «" + S.channel.title + "»?").then(function (yes) {
            if (yes) act(key, function () { return api("POST", "posts/" + p.id + "/publish").then(function () { haptic("success"); toast("Пост в канале"); }).then(reload, function (e) { return reload().then(function () { throw e; }); }); });
          });
        }),
        el("div", { class: "row" }, [
          el("button", { type: "button", class: "btn", disabled: !!busy[key], on: function () { editing = { id: p.id, title: p.title, body: p.body, opinion: p.opinion }; draw(); } }, "Поправить"),
          el("button", { type: "button", class: "btn quiet", disabled: !!busy[key], on: function () { act(key, function () { return api("POST", "posts/" + p.id + "/reject").then(function () { gone[p.id] = true; }); }); } }, "Не надо"),
        ]),
      ])]);
  }
  function swap(n) { S.drafts = S.drafts.map(function (p) { return p.id === n.id ? n : p; }); }

  // ---------- страница ----------
  function searchButton() {
    if (S.searching) return el("p", { class: "empty" }, "Ищу новости. Пост придёт сообщением в бот, обычно за 10–15 минут.");
    return btn("Найти новость сейчас", "", "find", function () { act("find", function () { return api("POST", "collect").then(function () { S.searching = true; }); }); });
  }
  function draw() {
    var y = window.scrollY, active = document.activeElement, id = active && active.id, a = active && active.selectionStart, out = document.createDocumentFragment();
    function add(n) { if (n) out.appendChild(n); }
    if (!S.channel || channelOpen) { add(el("h2", {}, "Канал")); add(channelCard()); }

    add(el("h2", {}, "На проверке"));
    if (!S.drafts.length) add(el("p", { class: "empty" }, "Всё проверено. Новости собираются каждый день в 10:00 по Москве."));
    S.drafts.forEach(function (p) { add(postCard(p)); });
    add(searchButton());

    add(el("h2", {}, "Рассказать своё"));
    add(el("div", { class: "card" }, [
      field(words, { id: "story", placeholder: "Что было, что сделали, что получилось", "aria-label": "Ваш рассказ", maxlength: 8000 }, function (v) { words = v; }),
      el("p", { class: "small" }, "Можно наговорить: нажмите микрофон на клавиатуре. Из рассказа получится пост, он появится выше."),
      btn("Сделать пост", "", "story", function () {
        act("story", function () { return api("POST", "story", { text: words }).then(function (p) { words = ""; S.drafts.unshift(p); toast("Пост готов, он на проверке"); window.scrollTo(0, 0); }); });
      }),
    ]));

    if (S.done.length) {
      add(el("h2", {}, "Уже в канале"));
      add(el("div", { class: "card" }, S.done.map(function (p) {
        var inner = [el("div", {}, p.title), el("div", { class: "small" }, when(p.at))];
        return el("div", { class: "line" }, p.url ? el("a", { class: "out", href: p.url, on: function (e) { if (tg && tg.openTelegramLink) { e.preventDefault(); tg.openTelegramLink(p.url); } } }, inner) : el("div", {}, inner));
      })));
    }

    add(el("h2", {}, "Настройки"));
    if (S.channel && !channelOpen) add(channelCard());
    add(el("div", { class: "card" }, [
      el("div", { class: "line" }, [
        el("div", { id: "autol" }, [el("div", {}, "Выпускать без проверки"), el("div", { class: "small" }, "Один пост в день в 12:00 по Москве, без мнения: его подтверждаете только вы. Посты с замечанием всё равно ждут вас.")]),
        el("button", { type: "button", class: "switch", role: "switch", "aria-checked": S.auto ? "true" : "false", "aria-labelledby": "autol", disabled: !!busy.auto, on: function () {
          var on = !S.auto;
          (on ? confirmed("Посты будут выходить сами, без вашего «да». Включить?") : Promise.resolve(true)).then(function (yes) {
            if (yes) act("auto", function () { return api("POST", "auto", { on: on }).then(function (r) { S.auto = r.auto; }); });
          });
        } }),
      ]),
      el("div", { class: "line" }, [el("div", {}, "Нейросеть в этом месяце"), el("div", { class: "muted" }, S.usd.toFixed(2).replace(".", ",") + " $")]),
      S.run ? el("div", { class: "line" }, el("div", {}, [el("div", {}, "Последний сбор: " + when(S.run.started_at)), el("div", { class: "small" }, "Новых новостей: " + S.run.found + ", постов: " + S.run.made + (S.run.note ? ". " + S.run.note : ""))])) : null,
    ]));

    root.textContent = ""; root.appendChild(out); root.removeAttribute("aria-busy");
    window.scrollTo(0, y);
    var back = id && document.getElementById(id);
    if (back && /TEXTAREA|INPUT/.test(back.tagName)) { back.focus({ preventScroll: true }); if (a != null) back.setSelectionRange(a, a); }
  }

  if (!tg || !tg.initData) { root.textContent = ""; root.appendChild(el("p", { class: "empty" }, "Эта страница открывается из бота в Telegram, кнопкой «Посты».")); return; }
  reload().then(draw, function (e) { root.textContent = ""; root.appendChild(el("p", { class: "empty" }, e.message)); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && S && !editing && !words && !channelRef) reload().then(draw, function () {}); });
})();
