(function () {
  const STORAGE_KEY = "m4_neuro_mastered_v1";
  const ABBR_MODE_KEY = "m4_neuro_abbr_inline_v1";
  const ABBR_PAT = /\b(?:t-PA|US POINTER|TIF1-gamma|[a-z]{1,2}[A-Z]{2,}[A-Za-z0-9\-\*]*|[A-Z]{2,}[A-Za-z0-9\-\*]*)\b/g;

  let state = {
    view: "home",
    lectureId: null,
    mode: "slides", // slides | guide | quiz | glossary
    slideIdx: 0,
    search: "",
    glossarySearch: "",
    dictSearch: "",
    cramAll: false,
    inlineAbbr: localStorage.getItem(ABBR_MODE_KEY) === "1",
    quizAnswers: {},
    mastered: JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
  };

  function saveMastered() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.mastered));
    updateProgressBadge();
  }

  function updateProgressBadge() {
    const count = Object.values(state.mastered).filter(Boolean).length;
    const total = (window.NEURO_CATALOG || []).length || 21;
    const el = document.getElementById("global-progress");
    if (el) el.textContent = `已學會 ${count} / ${total} 堂`;
  }

  function updateAbbrBtn() {
    const btn = document.getElementById("btn-toggle-abbr");
    if (!btn) return;
    btn.textContent = state.inlineAbbr ? "🔤 內文展開縮寫：開" : "🔤 內文展開縮寫：關";
    btn.classList.toggle("abbr-on", state.inlineAbbr);
  }

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function resolveAbbr(tok, lid) {
    const db = window.NEURO_ABBR || { global: {}, overrides: {} };
    if (lid && db.overrides && db.overrides[lid] && db.overrides[lid][tok]) {
      return { ...db.overrides[lid][tok], isOverride: true };
    }
    if (db.global && db.global[tok]) {
      return { ...db.global[tok], isOverride: false };
    }
    return null;
  }

  function annotateText(rawStr, lid, seenSet) {
    if (rawStr === null || rawStr === undefined) return "";
    const str = String(rawStr);
    const seen = seenSet || new Set();
    let out = "";
    let last = 0;
    ABBR_PAT.lastIndex = 0;
    let m;
    while ((m = ABBR_PAT.exec(str)) !== null) {
      const tok = m[0];
      const info = resolveAbbr(tok, lid);
      if (!info) continue;
      out += esc(str.slice(last, m.index));
      const tip = `${tok}: ${info.en}（${info.zh}）`;
      out += `<span class="abbr-term" data-tok="${esc(tok)}" data-lec="${esc(lid || "")}" title="${esc(tip)}">${esc(tok)}</span>`;
      if (state.inlineAbbr && !seen.has(tok)) {
        seen.add(tok);
        out += `<span class="abbr-inline-exp">${esc(info.en)}｜${esc(info.zh)}</span>`;
      }
      last = m.index + tok.length;
    }
    out += esc(str.slice(last));
    return out;
  }

  function collectLectureAbbrs(lec) {
    if (!lec || !lec.meta) return [];
    const lid = lec.meta.id;
    const found = [];
    const seen = new Set();
    function walk(obj) {
      if (typeof obj === "string") {
        ABBR_PAT.lastIndex = 0;
        let m;
        while ((m = ABBR_PAT.exec(obj)) !== null) {
          const tok = m[0];
          if (seen.has(tok)) continue;
          const info = resolveAbbr(tok, lid);
          if (info) {
            seen.add(tok);
            found.push({ tok, ...info });
          }
        }
      } else if (Array.isArray(obj)) {
        obj.forEach(walk);
      } else if (obj && typeof obj === "object") {
        for (const [k, v] of Object.entries(obj)) {
          if (!["layout", "image", "kind", "id", "code", "label"].includes(k)) walk(v);
        }
      }
    }
    walk(lec.slides || []);
    walk(lec.quizzes || []);
    found.sort((a, b) => (b.tier || 2) - (a.tier || 2) || a.tok.localeCompare(b.tok));
    return found;
  }

  function starsHtml(n) {
    const k = Math.max(1, Math.min(5, Number(n) || 3));
    return "★".repeat(k) + "☆".repeat(5 - k);
  }

  window.openLightbox = function (src, caption) {
    const lb = document.getElementById("lightbox");
    document.getElementById("lightbox-img").src = src;
    document.getElementById("lightbox-caption").innerHTML = annotateText(caption || "原圖檢視", state.lectureId);
    lb.classList.remove("hidden");
  };

  window.closeLightbox = function () {
    document.getElementById("lightbox").classList.add("hidden");
  };

  // Floating Popover Logic (Desktop Hover + Touch Click)
  const popoverEl = document.getElementById("abbr-popover");
  let activePopTarget = null;

  function showPopoverFor(el) {
    const tok = el.getAttribute("data-tok");
    const lid = el.getAttribute("data-lec") || state.lectureId || "";
    const info = resolveAbbr(tok, lid);
    if (!info) return;
    const ctxLabel = info.isOverride ? `第 ${lid} 堂專屬語境` : (lid ? `第 ${lid} 堂語境` : "全區段醫學縮寫");
    popoverEl.innerHTML = `
      <div class="abbr-popover-head">
        <span class="abbr-popover-tok">${esc(tok)}</span>
        <span class="abbr-popover-ctx">${esc(ctxLabel)}</span>
      </div>
      <div class="abbr-popover-en">${esc(info.en)}</div>
      <div class="abbr-popover-zh">${esc(info.zh)}</div>
    `;
    popoverEl.classList.remove("hidden");
    const r = el.getBoundingClientRect();
    const pw = Math.min(380, window.innerWidth - 24);
    const left = Math.max(12, Math.min(r.left, window.innerWidth - pw - 12));
    const ph = popoverEl.offsetHeight || 110;
    const top = (r.bottom + 8 + ph > window.innerHeight) ? Math.max(12, r.top - ph - 8) : (r.bottom + 8);
    popoverEl.style.left = left + "px";
    popoverEl.style.top = top + "px";
    activePopTarget = el;
  }

  function hidePopover() {
    popoverEl.classList.add("hidden");
    activePopTarget = null;
  }

  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest(".abbr-term");
    if (t) showPopoverFor(t);
  });
  document.addEventListener("mouseout", (e) => {
    const t = e.target.closest(".abbr-term");
    if (t && t === activePopTarget) {
      const rel = e.relatedTarget;
      if (!rel || (!rel.closest(".abbr-term") && !rel.closest("#abbr-popover"))) {
        hidePopover();
      }
    }
  });
  document.addEventListener("click", (e) => {
    const t = e.target.closest(".abbr-term");
    if (t) {
      e.stopPropagation();
      showPopoverFor(t);
      return;
    }
    if (!e.target.closest("#abbr-popover")) {
      hidePopover();
    }
  });

  // Global Dictionary Modal
  function renderDictModal() {
    const db = window.NEURO_ABBR || { global: {}, overrides: {} };
    const q = state.dictSearch.trim().toLowerCase();
    const rows = [];
    for (const [tok, info] of Object.entries(db.global || {})) {
      const ovEntries = [];
      for (const [lid, map] of Object.entries(db.overrides || {})) {
        if (map[tok]) ovEntries.push({ lid, ...map[tok] });
      }
      const hay = [tok, info.en, info.zh, ...ovEntries.map(x => `${x.en} ${x.zh}`)].join(" ").toLowerCase();
      if (!q || hay.includes(q)) {
        rows.push({ tok, info, ovEntries });
      }
    }
    rows.sort((a, b) => (b.info.tier || 2) - (a.info.tier || 2) || a.tok.localeCompare(b.tok));
    const body = document.getElementById("dict-modal-body");
    if (!rows.length) {
      body.innerHTML = `<div style="padding:20px;color:var(--muted);">查無符合「${esc(state.dictSearch)}」的縮寫。</div>`;
      return;
    }
    body.innerHTML = `<table class="med-table" style="margin:0;">
      <thead><tr><th style="width:140px;">縮寫</th><th style="width:42%;">英文原文（Full Name）</th><th>繁體中文解釋與跨堂語境</th></tr></thead>
      <tbody>` + rows.slice(0, 260).map(r => {
        const ovHtml = r.ovEntries.length
          ? `<div style="margin-top:4px;font-size:12.5px;color:#92400e;">` +
            r.ovEntries.map(o => `<span class="ctx-badge">#${esc(o.lid)}</span> ${esc(o.en)}｜${esc(o.zh)}`).join("<br>") +
            `</div>`
          : "";
        return `<tr>
          <td style="font-weight:800;color:var(--cat1);">${esc(r.tok)}</td>
          <td>${esc(r.info.en)}</td>
          <td>${esc(r.info.zh)}${ovHtml}</td>
        </tr>`;
      }).join("") + `</tbody></table>` + (rows.length > 260 ? `<div style="padding:10px 14px;font-size:13px;color:var(--muted);">顯示前 260 筆（共 ${rows.length} 筆），請輸入關鍵字進一步篩選。</div>` : "");
  }

  window.openDictModal = function () {
    document.getElementById("dict-modal").classList.remove("hidden");
    renderDictModal();
    setTimeout(() => {
      const inp = document.getElementById("dict-search-input");
      if (inp) inp.focus();
    }, 30);
  };
  window.closeDictModal = function () {
    document.getElementById("dict-modal").classList.add("hidden");
  };

  function formatBullets(items, lid) {
    if (!items || !items.length) return "";
    const seen = new Set();
    return `<ul class="slide-bullets">` + items.map(it => {
      if (typeof it === "string") return `<li>${annotateText(it, lid, seen)}</li>`;
      const cls = it.exam ? ' class="exam-pt"' : "";
      const prefix = it.exam ? "★ " : "";
      const head = it.head ? `<strong>${prefix}${annotateText(it.head, lid, seen)}${it.body ? "：" : ""}</strong>` : "";
      return `<li${cls}>${head}${annotateText(it.body || "", lid, seen)}</li>`;
    }).join("") + `</ul>`;
  }

  function renderCallout(c, lid) {
    if (!c) return "";
    const kind = c.kind || "basic";
    const icons = { exam: "★ ", basic: "◆ ", mnemonic: "▶ ", answer: "✓ " };
    const seen = new Set();
    const linesHtml = String(c.body || "").split("\n").map(ln => annotateText(ln, lid, seen)).join("<br>");
    return `<div class="callout-box ${esc(kind)}">
      <h4>${icons[kind] || ""}${annotateText(c.title || "重點補充", lid, seen)}</h4>
      <div>${linesHtml}</div>
    </div>`;
  }

  function renderFigure(imgRel, caption, lid) {
    if (!imgRel) return "";
    const src = `assets/img/${imgRel}`;
    return `<div class="fig-card">
      <img src="${esc(src)}" alt="${esc(caption)}" onclick="openLightbox('${esc(src)}', '${esc(caption).replace(/'/g, "\\'")}')" />
      ${caption ? `<div class="fig-caption"><strong>圖說：</strong>${annotateText(caption, lid)}</div>` : ""}
    </div>`;
  }

  function renderHome() {
    document.getElementById("btn-back-home").style.display = "none";
    const cat = window.NEURO_CATALOG || [];
    const q = state.search.trim().toLowerCase();
    const filtered = cat.filter(item => {
      if (!q) return true;
      const lec = (window.NEURO_LECTURES || {})[item.id];
      const hay = [
        item.id, item.title, item.short_title, item.teacher, item.exam_trend, item.recommended_years,
        lec ? JSON.stringify(lec.slides).slice(0, 6000) : ""
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });

    const cats = [
      { id: 1, title: "類別一｜相對不考古（務必最先理解觀念）", desc: "出新題比例高 / 今年簡報大改 / 選項對錯常反轉。順序由難到易：01 → 09" },
      { id: 2, title: "類別二｜相對考古（抓牢固定考點＋換圖應變）", desc: "考點高度固定但題幹可能換圖、中英切換或混 1 題新題。順序由難到易：10 → 18" },
      { id: 3, title: "類別三｜完全考古／魔法題目（考前直接精準背誦速通）", desc: "連年完全重複原題或老師直接口述魔法題！直接精準背誦選項知識即學會：19 → 21" },
    ];

    let html = `
      <div class="hero-panel">
        <div class="hero-top">
          <div>
            <h2 style="margin:0;font-size:21px;">📖 區段 6 神經學最佳閱讀順序與考情總覽</h2>
            <div style="color:var(--muted);font-size:14px;">提示：任意畫藍色虛線的「英文縮寫」皆可懸停或點擊看英文原文＋中文（亦可於右上角切換內文全展開！）</div>
          </div>
          <div class="search-box">
            <input id="search-input" type="text" placeholder="🔍 搜尋課名、老師、疾病關鍵字 (如 McDonald, ATNVIS, GCS, OPLL)..." value="${esc(state.search)}" />
          </div>
        </div>
        <div class="overlap-strip">
          <div class="overlap-chip"><strong>跨堂必搶：GCS 昏迷指數</strong>同時出現於 16(Coma)、18(TBI 題組)、20(神外急症)</div>
          <div class="overlap-chip"><strong>跨堂必搶：ICH / SAH / 動脈瘤</strong>橫跨 03/15(Stroke)、08(腦血管)、18(TBI)、20(神外急症)</div>
          <div class="overlap-chip"><strong>跨堂必搶：肌肉與抗體</strong>橫跨 12(李宜中 Myopathy/ALS) 與 13(蕭丞宗 GBS/MG/IIM)</div>
          <div class="overlap-chip"><strong>今年勘誤重點提示</strong>118 修正：cSDH 追蹤期是 3 週(非 3 個月)；MS 看 2024 McDonald；PNS 看 114-116 考古</div>
        </div>
      </div>
    `;

    for (const c of cats) {
      const list = filtered.filter(x => Number(x.category) === c.id);
      html += `
        <section class="cat-section">
          <div class="cat-divider cat-${c.id}">
            <div>
              <h2>${c.title}</h2>
              <p>${c.desc}</p>
            </div>
            <div class="cat-count-badge">本類 ${list.length} 堂課</div>
          </div>
          <div class="card-grid">
      `;
      if (!list.length) {
        html += `<div style="color:var(--muted);padding:12px;">此分類無符合「${esc(state.search)}」的課程。</div>`;
      } else {
        for (const item of list) {
          const isDone = !!state.mastered[item.id];
          html += `
            <div class="lec-card cat-${c.id} ${isDone ? "mastered" : ""}" onclick="openLecture('${item.id}')">
              <div>
                <div class="card-meta-row">
                  <span class="order-num">閱讀順序 #${esc(item.id)}</span>
                  <span class="diff-stars" title="難易度 ${item.difficulty}/5">難度 ${starsHtml(item.difficulty)}</span>
                </div>
                <div class="card-title">${esc(item.title)}</div>
                <div class="card-teacher">👩‍⚕️ 今年老師：${esc(item.teacher)} ｜ 推薦考古：${esc(item.recommended_years || "近年")}</div>
                <div class="card-trend">${annotateText(item.exam_trend, item.id)}</div>
              </div>
              <div class="card-footer">
                <span class="status-chip ${isDone ? "done" : "todo"}">${isDone ? "✔ 已學會" : "待學習"}</span>
                <span style="color:var(--cat${c.id})">開始上課 →</span>
              </div>
            </div>
          `;
        }
      }
      html += `</div></section>`;
    }

    document.getElementById("app-root").innerHTML = html;
    const sInput = document.getElementById("search-input");
    if (sInput) {
      sInput.addEventListener("input", (e) => {
        const pos = e.target.selectionStart;
        state.search = e.target.value;
        renderHome();
        const ni = document.getElementById("search-input");
        if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
      });
    }
  }

  function renderSlideBody(sp, meta) {
    const lid = meta.id;
    const layout = sp.layout || "concept_split";
    if (layout === "cover") {
      return `
        <div style="padding:10px 0;">
          <div style="font-size:15px;font-weight:800;color:var(--cat${meta.category});margin-bottom:6px;">${esc(meta.cat_label)} ｜ 閱讀順序 #${esc(meta.id)} ｜ 難度 ${starsHtml(meta.difficulty)}</div>
          <h2 style="font-size:28px;margin:0 0 8px;">${annotateText(meta.title, lid)}</h2>
          <div style="color:var(--muted);font-weight:700;margin-bottom:18px;">今年老師：${esc(meta.teacher)} 醫師　｜　建議對照年份：${esc(meta.recommended_years)}</div>
          <div class="cols-2">
            ${renderCallout({ kind: "basic", title: "零基礎學習目標與架構", body: meta.overview_intro || sp.left_text || "" }, lid)}
            ${renderCallout({ kind: Number(meta.category) === 3 ? "answer" : "exam", title: "今年考情風向與應試策略", body: meta.exam_trend || sp.right_text || "" }, lid)}
          </div>
        </div>`;
    }
    if (layout === "strategy") {
      return `
        <div class="cols-2">
          ${renderCallout({ kind: "exam", title: "高頻必考熱區（一定要會）", body: sp.must_know || "" }, lid)}
          ${renderCallout({ kind: "answer", title: "老師明講「不考／可快速帶過」範圍", body: sp.skip_scope || "" }, lid)}
        </div>
        ${renderCallout({ kind: "mnemonic", title: "本堂課學習路線與考古策略", body: sp.study_route || "" }, lid)}
      `;
    }
    if (layout === "concept_split") {
      const left = formatBullets(sp.bullets, lid) + renderCallout(sp.callout, lid);
      if (sp.image) {
        return `<div class="slide-split"><div>${left}</div><div>${renderFigure(sp.image, sp.caption, lid)}</div></div>`;
      }
      return left;
    }
    if (layout === "figure_focus") {
      return `<div class="slide-split" style="grid-template-columns:1.25fr 0.75fr;">
        <div>${renderFigure(sp.image, sp.caption, lid)}</div>
        <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:12px;padding:16px;">
          <h4 style="margin:0 0 10px;color:var(--cat${meta.category});">${annotateText(sp.panel_title || "看圖判讀重點", lid)}</h4>
          ${formatBullets(sp.bullets, lid)}
        </div>
      </div>`;
    }
    if (layout === "two_col_cards") {
      const cols = (sp.columns || []).slice(0, 2);
      return `<div class="cols-2">` + cols.map(c => `
        <div class="col-card">
          <div class="col-card-head">${annotateText(c.title, lid)}</div>
          <div class="col-card-body">${formatBullets(c.bullets, lid)}</div>
        </div>`).join("") + `</div>` + renderCallout(sp.footer, lid);
    }
    if (layout === "three_col_cards") {
      const cols = (sp.columns || []).slice(0, 3);
      return `<div class="cols-3">` + cols.map(c => `
        <div class="col-card">
          <div class="col-card-head">${annotateText(c.title, lid)}</div>
          <div class="col-card-body">${formatBullets(c.bullets, lid)}</div>
        </div>`).join("") + `</div>` + renderCallout(sp.footer, lid);
    }
    if (layout === "table") {
      const ths = (sp.headers || []).map(h => `<th>${annotateText(h, lid)}</th>`).join("");
      const trs = (sp.rows || []).map(r => `<tr>` + r.map((cell, ci) => `<td${ci===0?' style="font-weight:700;"':""}>${annotateText(cell, lid)}</td>`).join("") + `</tr>`).join("");
      return `<div style="overflow-x:auto;"><table class="med-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>` + renderCallout(sp.footer, lid);
    }
    if (layout === "exam_drill") {
      const seenStem = new Set();
      const optsHtml = (sp.options || []).map(o => {
        const cls = o.correct ? "correct" : "";
        const mark = o.correct ? "✓ 正解｜" : "✕ 詳解｜";
        const seenO = new Set();
        return `<div class="quiz-opt ${cls}" style="cursor:default;">
          <strong>${esc(o.label)} ${mark}${annotateText(o.text, lid, seenO)}</strong>
          <div class="quiz-opt-explain">${annotateText(o.explain, lid, seenO)}</div>
        </div>`;
      }).join("");
      return `
        <div class="callout-box" style="margin-top:0;margin-bottom:14px;">
          <strong>【${esc(sp.year || "考古")}】</strong> ${annotateText(sp.stem || "", lid, seenStem)}
        </div>
        ${optsHtml}
        ${sp.takeaway ? renderCallout({ kind: "mnemonic", title: "秒殺口訣 / 必背知識", body: sp.takeaway }, lid) : ""}
      `;
    }
    if (layout === "summary") {
      return `<div class="cols-2">
        <div class="col-card"><div class="col-card-head">考前 1 分鐘 Take-Home Messages</div><div class="col-card-body">${formatBullets(sp.take_homes, lid)}</div></div>
        <div>${renderCallout({ kind: Number(meta.category) === 3 ? "answer" : "mnemonic", title: "精準背誦／快速檢核清單", body: sp.mnemonics || "" }, lid)}</div>
      </div>`;
    }
    return "";
  }

  function renderLecture() {
    document.getElementById("btn-back-home").style.display = "inline-block";
    const lec = (window.NEURO_LECTURES || {})[state.lectureId];
    if (!lec) {
      document.getElementById("app-root").innerHTML = `<div class="hero-panel">找不到課程 ${esc(state.lectureId)}</div>`;
      return;
    }
    const meta = lec.meta;
    const lid = meta.id;
    const slides = lec.slides || [];
    const quizzes = lec.quizzes || [];
    const lecAbbrs = collectLectureAbbrs(lec);
    const isDone = !!state.mastered[lid];
    const cat = Number(meta.category);
    const prevId = Number(lid) > 1 ? String(Number(lid) - 1).padStart(2, "0") : null;
    const nextId = Number(lid) < 21 ? String(Number(lid) + 1).padStart(2, "0") : null;

    let bodyHtml = "";
    if (state.mode === "slides") {
      const idx = Math.max(0, Math.min(slides.length - 1, state.slideIdx));
      const sp = slides[idx] || {};
      const sidebar = slides.map((s, i) => `
        <button class="slide-nav-item ${i === idx ? "active" : ""}" onclick="goSlide(${i})">
          <span>${i + 1}.</span>
          <span>${s.exam_star ? "★ " : ""}${esc(s.title || "封面")}</span>
        </button>`).join("");
      bodyHtml = `
        <div class="slide-stage-wrap cat-${cat}-theme">
          <aside class="slide-sidebar">${sidebar}</aside>
          <div class="slide-canvas">
            <div>
              ${sp.layout !== "cover" ? `<div class="slide-head">
                <h2>${sp.exam_star ? "★ " : ""}${annotateText(sp.title, lid)}</h2>
                ${sp.subtitle ? `<div class="slide-subtitle">${annotateText(sp.subtitle, lid)}</div>` : ""}
              </div>` : ""}
              ${renderSlideBody(sp, meta)}
            </div>
            <div class="slide-controls">
              <button class="btn-ghost" onclick="goSlide(${idx - 1})" ${idx === 0 ? "disabled" : ""}>← 上一頁</button>
              <span style="font-weight:700;color:var(--muted);">第 ${idx + 1} / ${slides.length} 頁（鍵盤 ←/→ 切換｜懸停或點擊虛線縮寫看原文與中文）</span>
              <button class="btn-ghost" onclick="goSlide(${idx + 1})" ${idx >= slides.length - 1 ? "disabled" : ""}>下一頁 →</button>
            </div>
          </div>
        </div>`;
    } else if (state.mode === "guide") {
      bodyHtml = slides.map((s, i) => `
        <section class="guide-section">
          <h3>${i + 1}. ${s.exam_star ? "★ " : ""}${annotateText(s.title || meta.title, lid)}</h3>
          ${s.subtitle ? `<div style="color:var(--muted);margin-bottom:10px;">${annotateText(s.subtitle, lid)}</div>` : ""}
          ${renderSlideBody(s, meta)}
        </section>`).join("");
    } else if (state.mode === "quiz") {
      bodyHtml = `
        <div class="quiz-toolbar">
          <div>
            <strong>🎯 ${cat === 3 ? "完全考古 / 魔法題精準背誦區" : "考古與核心概念互動測驗"}</strong>
            <span style="color:var(--muted);font-size:13.5px;margin-left:8px;">共 ${quizzes.length} 題｜點擊選項即可看逐項詳解</span>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="tab-btn ${state.cramAll ? "active" : ""}" onclick="toggleCramAll()">
              ${state.cramAll ? "✔ 已開啟「精準速背模式」（顯示全部詳解）" : "⚡ 切換「一鍵精準速背模式」"}
            </button>
            <button class="btn-ghost" onclick="resetQuiz()">重置作答</button>
          </div>
        </div>
      ` + quizzes.map((q, qi) => {
        const picked = state.quizAnswers[`${lid}_${qi}`];
        const showExp = state.cramAll || picked !== undefined;
        const opts = (q.options || []).map((o, oi) => {
          let cls = "";
          if (showExp) {
            if (o.correct) cls = "correct";
            else if (picked === oi) cls = "wrong";
          }
          return `<div class="quiz-opt ${cls}" onclick="pickOption('${lid}', ${qi}, ${oi})">
            <div><strong>${esc(o.label)} ${annotateText(o.text, lid)}</strong> ${showExp && o.correct ? '<span style="color:#047857;font-weight:800;"> ✔ 正解</span>' : ""}</div>
            ${showExp ? `<div class="quiz-opt-explain">${o.correct ? "✅ " : "❌ "}${annotateText(o.explain, lid)}</div>` : ""}
          </div>`;
        }).join("");
        return `<div class="quiz-card">
          <div class="quiz-year">${esc(q.year || "考古題")}</div>
          <div class="quiz-stem">${qi + 1}. ${annotateText(q.stem, lid)}</div>
          ${opts}
          ${showExp && q.takeaway ? `<div class="quiz-takeaway"><strong>▶ 秒殺重點：</strong>${annotateText(q.takeaway, lid)}</div>` : ""}
        </div>`;
      }).join("");
    } else if (state.mode === "glossary") {
      const gq = state.glossarySearch.trim().toLowerCase();
      const filteredAbbr = lecAbbrs.filter(a => !gq || `${a.tok} ${a.en} ${a.zh}`.toLowerCase().includes(gq));
      bodyHtml = `
        <div class="guide-section">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;">
            <div>
              <h3 style="margin:0;border:none;padding:0;">🔤 本堂英文縮寫原文與中文對照總表</h3>
              <div style="color:var(--muted);font-size:13.5px;">共收錄本堂課出現之 ${lecAbbrs.length} 個醫學縮寫（已依本堂語境自動消歧義）</div>
            </div>
            <input id="lec-glossary-search" type="text" class="dict-search" style="max-width:340px;" placeholder="🔍 篩選本堂縮寫、原文或中文..." value="${esc(state.glossarySearch)}" />
          </div>
          <table class="med-table">
            <thead><tr><th style="width:150px;">英文縮寫</th><th style="width:42%;">英文原文（Full Name）</th><th>繁體中文名稱與重點</th></tr></thead>
            <tbody>` + filteredAbbr.map(a => `
              <tr>
                <td style="font-weight:800;color:var(--cat${cat});">${esc(a.tok)}${a.isOverride ? '<span class="ctx-badge">本堂專義</span>' : ""}</td>
                <td>${esc(a.en)}</td>
                <td>${esc(a.zh)}</td>
              </tr>`).join("") + `
            </tbody>
          </table>
        </div>`;
    }

    const html = `
      <div class="lec-header-card">
        <div class="lec-header-top">
          <div>
            <span class="order-num" style="background:var(--cat${cat}-soft);color:var(--cat${cat});">#${esc(lid)} ｜ ${esc(meta.cat_label)}</span>
            <h1>${esc(meta.title)}</h1>
            <div class="lec-sub">今年授課老師：${esc(meta.teacher)} 醫師 ｜ 難度：${starsHtml(meta.difficulty)} ｜ 推薦考古：${esc(meta.recommended_years || "近年")}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${prevId ? `<button class="btn-ghost" onclick="openLecture('${prevId}')">← 上一堂 (#${prevId})</button>` : ""}
            ${nextId ? `<button class="btn-ghost" onclick="openLecture('${nextId}')">下一堂 (#${nextId}) →</button>` : ""}
          </div>
        </div>
      </div>

      <div class="mode-tabs">
        <div class="tab-group">
          <button class="tab-btn ${state.mode === "slides" ? "active" : ""}" onclick="setMode('slides')">📊 教學簡報 (${slides.length}頁)</button>
          <button class="tab-btn ${state.mode === "guide" ? "active" : ""}" onclick="setMode('guide')">📖 完整講義筆記</button>
          <button class="tab-btn ${state.mode === "quiz" ? "active" : ""}" onclick="setMode('quiz')">🎯 考古／魔法題測驗 (${quizzes.length}題)</button>
          <button class="tab-btn ${state.mode === "glossary" ? "active" : ""}" onclick="setMode('glossary')">🔤 本堂縮寫總表 (${lecAbbrs.length}個)</button>
        </div>
        <button class="tab-btn master-btn ${isDone ? "is-done" : ""}" onclick="toggleMastered('${lid}')">
          ${isDone ? "✔ 已標記學會（點擊取消）" : "☐ 標記這堂課已學會"}
        </button>
      </div>

      ${bodyHtml}
    `;
    document.getElementById("app-root").innerHTML = html;
    const gs = document.getElementById("lec-glossary-search");
    if (gs) {
      gs.addEventListener("input", (e) => {
        const pos = e.target.selectionStart;
        state.glossarySearch = e.target.value;
        renderLecture();
        const ni = document.getElementById("lec-glossary-search");
        if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
      });
    }
  }

  window.openLecture = function (id) {
    state.view = "lecture";
    state.lectureId = id;
    state.slideIdx = 0;
    state.glossarySearch = "";
    const cat = Number(((window.NEURO_LECTURES || {})[id] || { meta: {} }).meta.category);
    state.cramAll = (cat === 3);
    renderLecture();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  window.setMode = function (m) {
    state.mode = m;
    renderLecture();
  };

  window.goSlide = function (i) {
    const lec = (window.NEURO_LECTURES || {})[state.lectureId];
    if (!lec) return;
    state.slideIdx = Math.max(0, Math.min(lec.slides.length - 1, i));
    renderLecture();
  };

  window.toggleMastered = function (id) {
    state.mastered[id] = !state.mastered[id];
    saveMastered();
    renderLecture();
  };

  window.pickOption = function (lid, qi, oi) {
    state.quizAnswers[`${lid}_${qi}`] = oi;
    renderLecture();
  };

  window.toggleCramAll = function () {
    state.cramAll = !state.cramAll;
    renderLecture();
  };

  window.resetQuiz = function () {
    state.quizAnswers = {};
    state.cramAll = false;
    renderLecture();
  };

  document.getElementById("btn-home").addEventListener("click", () => {
    state.view = "home";
    renderHome();
  });
  document.getElementById("btn-back-home").addEventListener("click", () => {
    state.view = "home";
    renderHome();
  });
  document.getElementById("btn-toggle-abbr").addEventListener("click", () => {
    state.inlineAbbr = !state.inlineAbbr;
    localStorage.setItem(ABBR_MODE_KEY, state.inlineAbbr ? "1" : "0");
    updateAbbrBtn();
    if (state.view === "lecture") renderLecture();
    else renderHome();
  });
  document.getElementById("btn-open-dict").addEventListener("click", () => {
    window.openDictModal();
  });
  document.getElementById("dict-search-input").addEventListener("input", (e) => {
    state.dictSearch = e.target.value;
    renderDictModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      window.closeLightbox();
      window.closeDictModal();
      hidePopover();
      return;
    }
    if (state.view === "lecture" && state.mode === "slides" && document.activeElement.tagName !== "INPUT") {
      if (e.key === "ArrowRight") window.goSlide(state.slideIdx + 1);
      else if (e.key === "ArrowLeft") window.goSlide(state.slideIdx - 1);
    }
  });

  updateProgressBadge();
  updateAbbrBtn();
  renderHome();
})();
