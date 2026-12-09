/* Демо карточки заказ-наряда на вшитых данных. Без сервера и без БД. */
(function () {
  "use strict";

  var STAGES = [
    { key: "acceptance", label: "Приёмка", hint: "чек-лист и фото" },
    { key: "approval", label: "Согласование", hint: "решение клиента" },
    { key: "works", label: "Работы", hint: "выполнение" },
    { key: "quality", label: "Контроль", hint: "чек-лист качества" },
    { key: "payment", label: "Оплата", hint: "суммы" },
    { key: "close", label: "Закрытие", hint: "акт и печать" }
  ];

  var data = null;
  var state = { stage: "acceptance", items: [], quality: [], paid: 0, closed: false, docs: [] };
  var toastTimer = null;

  var money = function (n) {
    return new Intl.NumberFormat("ru-RU").format(Math.round(n)) + " ₽";
  };

  /* ---------- Расчёты ---------- */
  function approvedItems() {
    return state.items.filter(function (i) { return i.approval === "approved"; });
  }
  function declinedItems() {
    return state.items.filter(function (i) { return i.approval === "declined"; });
  }
  function pendingItems() {
    return state.items.filter(function (i) { return i.approval === "pending"; });
  }
  function sum(list) {
    return list.reduce(function (acc, i) { return acc + i.qty * i.price; }, 0);
  }
  function total() { return sum(approvedItems()); }
  function due() { return Math.max(0, total() - state.paid); }
  function doneWorks() { return state.items.filter(function (i) { return i.done; }).length; }
  function qualityDone() { return state.quality.filter(function (q) { return q.done; }).length; }

  function stageDone(key) {
    switch (key) {
      case "acceptance": return Boolean(data.acceptance.at);
      case "approval": return state.items.length > 0 && pendingItems().length === 0;
      case "works": return state.items.length > 0 && doneWorks() === state.items.length;
      case "quality": return qualityDone() === state.quality.length;
      case "payment": return due() <= 0;
      case "close": return state.closed;
      default: return false;
    }
  }

  function stageHint(key) {
    switch (key) {
      case "acceptance":
        return "заполнено " + Object.values(data.acceptance.items).filter(Boolean).length + " из 6";
      case "approval":
        return pendingItems().length ? "без решения: " + pendingItems().length : "все решены";
      case "works":
        return doneWorks() + " из " + state.items.length;
      case "quality":
        return qualityDone() + " из " + state.quality.length;
      case "payment":
        return due() > 0 ? "долг " + money(due()) : "оплачено";
      case "close":
        return state.closed ? "наряд закрыт" : "акт и печать";
      default:
        return "";
    }
  }

  /* ---------- Разметка ---------- */
  var CAR_SVG =
    '<svg viewBox="0 0 200 380" role="img" aria-label="Схема автомобиля сверху с отметками повреждений">' +
    '<rect x="38" y="14" width="124" height="352" rx="46" fill="#f5f5f7" stroke="#e8e8ec" stroke-width="2"/>' +
    '<path d="M62 118 Q100 100 138 118 L146 168 L54 168 Z" fill="#ffffff" stroke="#e8e8ec" stroke-width="1.5"/>' +
    '<rect x="58" y="176" width="84" height="92" rx="14" fill="#ffffff" stroke="#e8e8ec" stroke-width="1.5"/>' +
    '<path d="M56 276 Q100 292 144 276 L138 330 Q100 344 62 330 Z" fill="#ffffff" stroke="#e8e8ec" stroke-width="1.5"/>' +
    '<rect x="52" y="52" width="18" height="26" rx="6" fill="#f1f1f5"/>' +
    '<rect x="130" y="52" width="18" height="26" rx="6" fill="#f1f1f5"/>' +
    '<rect x="52" y="310" width="18" height="26" rx="6" fill="#f1f1f5"/>' +
    '<rect x="130" y="310" width="18" height="26" rx="6" fill="#f1f1f5"/>' +
    '<text x="100" y="8" text-anchor="middle" fill="#8b8e9c" font-size="9">перед</text>' +
    '<text x="100" y="376" text-anchor="middle" fill="#8b8e9c" font-size="9">зад</text>' +
    "</svg>";

  function stepperHtml() {
    return STAGES.map(function (s, i) {
      var done = stageDone(s.key);
      return (
        '<button type="button" class="stage-btn' + (done ? " done" : "") + '" data-stage="' + s.key + '"' +
        (state.stage === s.key ? ' aria-current="step"' : "") +
        ' aria-label="' + s.label + ': ' + stageHint(s.key) + '">' +
        '<span class="dot">' + (done ? "✓" : i + 1) + "</span>" +
        "<span><span class=\"lbl\">" + s.label + "</span>" +
        '<span class="hint">' + stageHint(s.key) + "</span></span></button>"
      );
    }).join("");
  }

  function intakeHtml() {
    var steps = [
      { label: "Чек-лист", hint: data.acceptance.at ? "принято" : "не заполнен", done: Boolean(data.acceptance.at) },
      { label: "Повреждения", hint: "отмечено " + data.damages.length, done: data.damages.length > 0 },
      { label: "Фото «до»", hint: "снимите машину", done: false },
      { label: "Дефектовка", hint: "3 из 3", done: pendingItems().length === 0 },
      {
        label: "Диагностика",
        hint: data.diagnostics.checked > 0 ? "узлов: " + data.diagnostics.checked : "лист не заполнен",
        done: data.diagnostics.checked > 0
      }
    ];
    var done = steps.filter(function (s) { return s.done; }).length;
    var next = steps.filter(function (s) { return !s.done; })[0];
    return (
      '<p class="small muted">Заполнено ' + done + " из " + steps.length +
      (next ? ' · Дальше: <b class="muted">' + next.label + "</b> — " + next.hint : " · Приёмка оформлена полностью") +
      "</p>" +
      '<div class="intake" style="margin-top:10px">' +
      steps.map(function (s, i) {
        return (
          '<span class="intake-chip' + (s.done ? " done" : "") + (s === next ? " next" : "") + '">' +
          '<span class="mark">' + (s.done ? "✓" : i + 1) + "</span>" + s.label +
          ' <span class="muted">' + s.hint + "</span></span>"
        );
      }).join("") +
      "</div>"
    );
  }

  function acceptanceStage() {
    var checks = Object.keys(data.acceptance.items).map(function (name) {
      var on = data.acceptance.items[name];
      return (
        '<label class="check"><input type="checkbox"' + (on ? " checked" : "") +
        ' disabled><span>' + name + "</span></label>"
      );
    }).join("");

    var damages = data.damages.map(function (d) {
      return (
        '<div class="damage-item"><span class="dot" style="background:' + d.color + '"></span>' +
        "<span><b>" + d.kind + "</b> — <span class=\"muted\">" + d.note + "</span></span></div>"
      );
    }).join("");

    var pins = data.damages.map(function (d) {
      return '<span class="damage-pin" style="left:' + d.x + "%;top:" + d.y + "%;background:" + d.color + '"></span>';
    }).join("");

    return (
      '<section class="panel">' +
      '<div class="panel-head"><h2>Приёмка автомобиля</h2><span class="aside">От сдачи машины клиентом до дефектовки</span></div>' +
      '<div class="panel-body">' + intakeHtml() + "</div>" +
      '<div class="panel-sec"><h3>Чек-лист приёмки</h3>' + checks +
      '<p class="note" style="margin-top:10px">Комментарий: ' + data.acceptance.comment + "</p></div>" +
      '<div class="panel-sec"><h3>Повреждения на кузове</h3>' +
      '<div class="damage-wrap"><div class="damage-car">' + CAR_SVG + pins + "</div>" +
      '<div class="damage-list">' + damages + "</div></div></div>" +
      '<div class="panel-sec"><h3>Фото «до» и «после»</h3>' +
      '<p class="small muted">В демо фото не загружаются. В приложении мастер снимает машину с телефона.</p></div>' +
      '<div class="panel-sec"><h3>Дефектовка</h3>' +
      '<p class="small muted">Позиции наряда и решение клиента по ним — на этапе «Согласование».</p>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-stage="approval">Перейти к согласованию</button></div>' +
      '<div class="panel-sec"><h3>Диагностика ходовой</h3>' +
      '<p class="small muted">Лист не заполнен. В приложении мастер отмечает узлы: норма, внимание, замена.</p></div>' +
      "</section>"
    );
  }

  function approvalStage() {
    var rows = state.items.map(function (i) {
      return (
        '<div class="approve-row">' +
        '<span class="approve-name"><small>' + i.kind + "</small>" + i.name + "</span>" +
        '<span class="approve-sum">' + money(i.qty * i.price) + "</span>" +
        '<span class="approve-actions">' +
        '<button type="button" class="toggle ok" data-approve="' + i.id + ':approved" aria-pressed="' +
        (i.approval === "approved") + '">✓ Согласовано</button>' +
        '<button type="button" class="toggle no" data-approve="' + i.id + ':declined" aria-pressed="' +
        (i.approval === "declined") + '">✕ Отказ</button></span>' +
        "</div>"
      );
    }).join("");

    return (
      '<section class="panel">' +
      '<div class="panel-head"><h2>Доп. работы — решение клиента</h2><span class="aside">' +
      (pendingItems().length ? "без решения: " + pendingItems().length : "все позиции решены") + "</span></div>" +
      '<div class="panel-body">' +
      '<p class="small muted">Нажмите «Согласовано» или «Отказ». Итог, оплата и остаток в правой колонке меняются сразу.</p>' +
      '<div style="margin-top:10px">' + rows + "</div>" +
      '<div class="totals">' +
      '<div class="line"><span class="muted">Согласовано</span><b style="color:var(--success)">' +
      approvedItems().length + " на " + money(sum(approvedItems())) + "</b></div>" +
      '<div class="line"><span class="muted">Отказ клиента</span><b style="color:var(--danger)">' +
      declinedItems().length + " на " + money(sum(declinedItems())) + "</b></div>" +
      '<div class="line"><span class="muted">Без решения</span><b>' + pendingItems().length + "</b></div>" +
      "</div></div>" +
      '<div class="panel-sec"><button type="button" class="btn btn-secondary btn-sm" data-toast="В демо сообщение клиенту не отправляется">Документ клиенту в MAX</button></div>' +
      "</section>"
    );
  }

  function worksStage() {
    var rows = state.items.map(function (i) {
      return (
        '<div class="work-row">' +
        '<button type="button" class="work-check" data-work="' + i.id + '" aria-pressed="' + Boolean(i.done) +
        '" aria-label="Отметить выполнение: ' + i.name + '">✓</button>' +
        '<span class="work-name' + (i.done ? " done" : "") + '"><small class="muted">' + i.kind + "</small> " +
        i.name + "</span>" +
        '<span class="work-price">' + money(i.qty * i.price) + "</span></div>"
      );
    }).join("");

    return (
      '<section class="panel">' +
      '<div class="panel-head"><h2>Работы и запчасти</h2><span class="aside">Выполнено ' +
      doneWorks() + " из " + state.items.length + "</span></div>" +
      '<div class="panel-body">' + rows +
      '<div class="totals"><div class="line"><span class="muted">Сумма согласованных позиций</span><b>' +
      money(total()) + "</b></div></div></div>" +
      "</section>"
    );
  }

  function qualityStage() {
    var rows = state.quality.map(function (q, idx) {
      return (
        '<label class="check"><input type="checkbox" data-quality="' + idx + '"' + (q.done ? " checked" : "") +
        '><span>' + q.label + "</span></label>"
      );
    }).join("");

    return (
      '<section class="panel">' +
      '<div class="panel-head"><h2>Контроль качества перед выдачей</h2><span class="aside">Без чек-листа наряд не закрыть</span></div>' +
      '<div class="panel-body"><p class="small muted">Отмечено ' + qualityDone() + " из " + state.quality.length +
      ". Отметьте пункты галочками.</p>" +
      '<div class="check-grid" style="margin-top:12px">' + rows + "</div></div>" +
      "</section>"
    );
  }

  function moneyLines() {
    return (
      '<div class="totals">' +
      '<div class="line"><span class="muted">Итого</span><b>' + money(total()) + "</b></div>" +
      '<div class="line"><span class="muted">Оплачено</span><b>' + money(state.paid) + "</b></div>" +
      '<div class="line" style="border-top:1px solid var(--line);padding-top:6px">' +
      '<span class="muted">Осталось</span><b style="color:' + (due() > 0 ? "var(--danger)" : "var(--success)") + '">' +
      (due() > 0 ? money(due()) : "оплачено") + "</b></div></div>"
    );
  }

  function paymentStage() {
    return (
      '<section class="panel">' +
      '<div class="panel-head"><h2>Оплата</h2><span class="aside">Наличные или СБП по ссылке</span></div>' +
      '<div class="panel-body">' + moneyLines() +
      (due() > 0
        ? '<div style="margin-top:14px"><button type="button" class="btn btn-primary-wide" data-pay>Принять оплату ' + money(due()) + "</button>" +
          '<p class="small muted" style="margin-top:8px">В приложении здесь же ссылка на оплату по СБП и QR для клиента.</p></div>'
        : '<p class="paid-note">Наряд оплачен полностью</p>') +
      "</div></section>"
    );
  }

  function closeStage() {
    var rows = [
      { label: "Приёмка", value: "заполнено 5 из 6", ok: Boolean(data.acceptance.at), stage: "acceptance" },
      { label: "Решения по позициям", value: pendingItems().length ? "без решения: " + pendingItems().length : "все решены", ok: pendingItems().length === 0, stage: "approval" },
      { label: "Выполнение работ", value: doneWorks() + " из " + state.items.length, ok: doneWorks() === state.items.length, stage: "works" },
      { label: "Контроль качества", value: qualityDone() + " из " + state.quality.length, ok: qualityDone() === state.quality.length, stage: "quality" },
      { label: "Оплата", value: due() > 0 ? "долг " + money(due()) : "оплачено полностью", ok: due() <= 0, stage: "payment" }
    ].map(function (r) {
      return (
        '<button type="button" class="ready-row' + (r.ok ? "" : " todo") + '" data-stage="' + r.stage +
        '" style="background:none;border:0;border-bottom:1px solid var(--line);width:100%;font:inherit;text-align:left;cursor:pointer">' +
        '<span class="mark">' + (r.ok ? "✓" : "•") + "</span>" +
        "<span>" + r.label + '</span><span class="val">' + r.value + "</span></button>"
      );
    }).join("");

    var docs = state.docs.length
      ? state.docs.map(function (d) {
          return '<div class="damage-item"><span>' + d + '</span><span class="muted" style="margin-left:auto">PDF</span></div>';
        }).join("")
      : '<p class="small muted">Пока нет. Создать акт и счёт — кнопками выше.</p>';

    return (
      '<section class="panel">' +
      '<div class="panel-head"><h2>Закрытие наряда</h2><span class="aside">' +
      (state.closed ? "Наряд закрыт" : "Проверьте готовность и создайте акт") + "</span></div>" +
      '<div style="border-top:1px solid var(--line)">' + rows + "</div>" +
      '<div class="panel-sec"><h3>Документы</h3>' +
      '<div class="doc-grid">' +
      '<button type="button" class="btn btn-secondary btn-sm" data-doc="Акт выполненных работ">Акт</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-doc="Счёт на оплату">Счёт</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-doc="Договор-заказ">Договор</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-doc="Дефектная ведомость">Ведомость</button>' +
      "</div>" +
      '<div class="stack-6" style="margin-top:10px">' + docs + "</div></div>" +
      "</section>"
    );
  }

  function sideHtml() {
    var o = data.order;
    return (
      '<section class="panel side-card">' +
      '<div class="panel-head"><h2>Клиент и автомобиль</h2><span class="aside">Демо</span></div>' +
      '<div class="panel-body stack">' +
      '<div class="side-row"><span class="side-ico">👤</span><div><div>' + o.client.name + '</div><div class="small muted">' + o.client.phone + " · визитов: " + o.client.visits + "</div></div></div>" +
      '<div class="side-row"><span class="side-ico blue">🚗</span><div><div class="plate">' + o.vehicle.plate + '</div><div class="small muted">' + o.vehicle.make + " " + o.vehicle.model + ", " + o.vehicle.year + " · " + new Intl.NumberFormat("ru-RU").format(o.mileage) + " км</div></div></div>" +
      (o.complaint ? '<div class="note">Жалоба: ' + o.complaint + "</div>" : "") +
      (o.note ? '<div class="note-warn">' + o.note + "</div>" : "") +
      '<div class="note">' +
      '<div class="row-between"><span>Гарантия</span><span class="badge badge-slate">' +
      (o.warranty.active ? "гарантийный случай" : "нет") + "</span></div>" +
      (o.warranty.active ? '<div class="small muted" style="margin-top:4px">Исходный наряд № ' + o.warranty.of + "</div>" : "") +
      "</div>" +
      "</div></section>" +
      '<section class="panel side-card" id="money-card">' +
      '<div class="panel-head"><h2>Деньги</h2><span class="aside">Наряд ' + o.number + "</span></div>" +
      '<div class="panel-body">' + moneyLines() + "</div></section>" +
      '<section class="panel side-card">' +
      '<div class="panel-head"><h2>Документы</h2><span class="aside">' + state.docs.length + "</span></div>" +
      '<div class="panel-body">' +
      (state.docs.length
        ? '<div class="stack-6">' + state.docs.map(function (d) { return '<div class="damage-item"><span>' + d + "</span></div>"; }).join("") + "</div>"
        : '<p class="small muted">Пока нет. Создать акт — на этапе «Закрытие».</p>') +
      "</div></section>" +
      '<section class="panel side-card">' +
      '<div class="panel-head"><h2>Исполнитель</h2></div>' +
      '<div class="panel-body stack-6">' +
      '<div class="side-row"><span class="side-ico">' + o.master.name.slice(0, 1) + "</span><div><div>" + o.master.name + '</div><div class="small muted">' + o.master.role + "</div></div></div>" +
      '<div class="side-line"><span class="muted">Создан</span><span>' + o.created_at + "</span></div>" +
      '<div class="side-line"><span class="muted">Начат</span><span>' + o.master.started + "</span></div>" +
      "</div></section>"
    );
  }

  function actionBarHtml() {
    var idx = STAGES.findIndex(function (s) { return s.key === state.stage; });
    var stage = STAGES[idx];
    var prev = idx > 0 ? STAGES[idx - 1] : null;
    var next = idx < STAGES.length - 1 ? STAGES[idx + 1] : null;
    var primary = "";
    var hint = "";

    if (state.stage === "close") {
      var canClose = qualityDone() === state.quality.length;
      primary =
        '<button type="button" class="btn" data-close' + "'" + (state.closed || canClose ? "" : " disabled") + ">" +
        (state.closed ? "Напечатать акт" : "Закрыть наряд и напечатать акт") + "</button>";
      hint = state.closed
        ? "Наряд закрыт. Кнопка отправит акт на печать ещё раз."
        : canClose
          ? "Акт создастся и уйдёт в очередь печати на компьютере."
          : "Сначала отметьте контроль качества — " + qualityDone() + " из " + state.quality.length + ".";
    } else if (state.stage === "payment" && due() > 0) {
      primary = '<button type="button" class="btn" data-pay>Принять оплату</button>';
      hint = "Осталось принять " + money(due()) + ".";
    } else if (next) {
      primary = '<button type="button" class="btn" data-stage="' + next.key + '">К этапу «' + next.label + "» →</button>";
    }

    return (
      '<div class="action-bar"><div class="action-inner">' +
      '<span class="action-label">Этап ' + (idx + 1) + " из " + STAGES.length + " · " + stage.label + "</span>" +
      '<div class="action-buttons">' +
      (prev ? '<button type="button" class="btn btn-secondary btn-sm" data-stage="' + prev.key + '">← Назад</button>' : "") +
      primary +
      "</div></div>" + (hint ? '<p class="action-hint">' + hint + "</p>" : "") + "</div>"
    );
  }

  function render() {
    document.getElementById("stepper").innerHTML = stepperHtml();
    document.getElementById("stage").innerHTML = stageHtml();
    document.getElementById("side").innerHTML = sideHtml();
    document.getElementById("action-bar").innerHTML = actionBarHtml();

    var el = document.querySelector('[aria-current="step"]');
    if (el && el.scrollIntoView) {
      el.scrollIntoView({ inline: "center", block: "nearest" });
    }
  }

  function stageHtml() {
    switch (state.stage) {
      case "acceptance": return acceptanceStage();
      case "approval": return approvalStage();
      case "works": return worksStage();
      case "quality": return qualityStage();
      case "payment": return paymentStage();
      case "close": return closeStage();
      default: return "";
    }
  }

  function toast(text) {
    var box = document.getElementById("toast");
    box.textContent = text;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.hidden = true; }, 2600);
  }

  /* ---------- Действия ---------- */
  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-stage],[data-approve],[data-work],[data-pay],[data-close],[data-doc],[data-toast]");
    if (!el) return;

    if (el.dataset.stage) {
      state.stage = el.dataset.stage;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (el.dataset.approve) {
      var parts = el.dataset.approve.split(":");
      var id = Number(parts[0]);
      var value = parts[1];
      state.items = state.items.map(function (i) {
        if (i.id !== id) return i;
        return Object.assign({}, i, { approval: i.approval === value ? "pending" : value });
      });
      render();
      return;
    }

    if (el.dataset.work) {
      var wid = Number(el.dataset.work);
      state.items = state.items.map(function (i) {
        return i.id === wid ? Object.assign({}, i, { done: !i.done }) : i;
      });
      render();
      return;
    }

    if (el.dataset.pay !== undefined) {
      state.paid = total();
      render();
      toast("Оплата принята: " + money(total()) + " (демо)");
      return;
    }

    if (el.dataset.close !== undefined) {
      if (!state.closed && qualityDone() !== state.quality.length) return;
      var was = state.closed;
      state.closed = true;
      if (state.docs.indexOf("Акт выполненных работ") === -1) state.docs.push("Акт выполненных работ");
      render();
      toast(was ? "Акт отправлен на печать ещё раз (демо)" : "Наряд закрыт, акт в очереди печати (демо)");
      return;
    }

    if (el.dataset.doc) {
      if (state.docs.indexOf(el.dataset.doc) === -1) state.docs.push(el.dataset.doc);
      render();
      toast("Документ «" + el.dataset.doc + "» создан (демо)");
      return;
    }

    if (el.dataset.toast) {
      toast(el.dataset.toast);
    }
  });

  document.addEventListener("change", function (e) {
    var box = e.target.closest("[data-quality]");
    if (!box) return;
    var idx = Number(box.dataset.quality);
    state.quality = state.quality.map(function (q, i) {
      return i === idx ? Object.assign({}, q, { done: box.checked }) : q;
    });
    render();
  });

  /* ---------- Старт ---------- */
  fetch("assets/demo-data.json")
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(function (json) {
      data = json;
      state.items = json.items.map(function (i) { return Object.assign({}, i); });
      state.quality = json.quality.map(function (q) { return Object.assign({}, q); });
      state.paid = json.money.paid || 0;
      state.docs = (json.documents || []).slice();
      state.stage = STAGES.filter(function (s) { return !stageDone(s.key); })[0]
        ? STAGES.filter(function (s) { return !stageDone(s.key); })[0].key
        : "close";
      document.getElementById("order-title").textContent = "Наряд " + json.order.number;
      document.getElementById("order-sub").textContent =
        json.order.client.name + " · " + json.order.vehicle.plate + " · " + json.order.created_at;
      render();
    })
    .catch(function () {
      document.getElementById("stage").innerHTML =
        '<div class="panel"><div class="panel-body">Не удалось загрузить данные демо. ' +
        "Откройте страницу по ссылке с GitHub Pages или через локальный сервер: <code>npx serve docs</code>.</div></div>";
    });
})();
