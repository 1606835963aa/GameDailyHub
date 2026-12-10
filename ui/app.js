/* 次元总控 (Dimension Daily Hub) — v0.2 Clean 2-Level Navigation & 3-Skin Controller */

const PAGE_LABELS = {
  overview: "总览索引",
  delta: "三角洲行动",
  petit: "星布谷地",
  zzz: "绝区零",
  automation: "定时接管与日志",
  settings: "外观与偏好设置",
};

const SKIN_NAMES = {
  modern: "现代星海",
  apple: "液态苹果",
  cecilia: "塞西莉亚纸韵",
};

const POST_LABELS = {
  none: "保持桌面",
  screen_off: "自动息屏",
  sleep: "自动睡眠",
};

const state = {
  currentPage: "overview",
  skin: "modern",
  dashboard: null,
  petitData: null,
  zzzData: null,
  selectedZzzId: null,
  settings: null,
  scheduleSnap: null,
  nasFrameUrl: "",
  lastSyncMs: Date.now(),
  baseDeltaWakeSec: 0,
  basePetitMarketSec: 0,
  basePetitResetSec: 0,
};

const $ = (sel) => document.querySelector(sel);

/* ==================== SKIN ENGINE ==================== */
function applySkin(skin, silent = false) {
  const valid = SKIN_NAMES[skin] ? skin : "modern";
  state.skin = valid;
  document.documentElement.setAttribute("data-skin", valid);
  try {
    localStorage.setItem("dimension_hub_skin", valid);
  } catch {}
  const lbl = $("#sb-skin-label");
  if (lbl) lbl.textContent = SKIN_NAMES[valid];
  document.querySelectorAll("[data-set-skin]").forEach((el) => {
    el.classList.toggle("active", el.dataset.setSkin === valid);
  });
  if (!silent) showToast(`已切换至「${SKIN_NAMES[valid]}」皮肤`);
}

function initSkin() {
  let saved = "modern";
  try {
    saved = localStorage.getItem("dimension_hub_skin") || "modern";
  } catch {}
  const q = new URLSearchParams(window.location.search).get("skin");
  applySkin(q && SKIN_NAMES[q] ? q : saved, true);
}

/* ==================== UTILITIES ==================== */
function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove("show"), 2500);
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function fmtHM(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function updateHeaderDateAndGreeting() {
  const now = new Date();
  const h = now.getHours();
  const prefix = h < 6 ? "夜深了" : h < 12 ? "早安" : h < 18 ? "中午好" : "晚上好";
  const greetEl = $("#hero-greet-text");
  if (greetEl) greetEl.innerHTML = `${prefix}，今天想<span class="accent-word">统筹</span>哪一款？`;

  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dateEl = $("#crumb-date");
  if (dateEl) dateEl.textContent = `${days[now.getDay()]}, ${months[now.getMonth()]} ${now.getDate()}`;
}

async function api(path, options = {}) {
  const resp = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.detail || data.error || `请求失败 (${resp.status})`);
  return data;
}

function setBadge(el, cls, text, pulse = false) {
  if (!el) return;
  el.className = `badge ${cls}`;
  el.innerHTML = `<span class="dot-live ${pulse ? "pulse" : ""}"></span>${text}`;
}

/* ==================== LEVEL-1 & LEVEL-2 NAVIGATION ==================== */
function switchPage(pageId) {
  state.currentPage = pageId;
  document.querySelectorAll(".nav-item[data-page]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.page === pageId);
  });
  document.querySelectorAll(".page").forEach((p) => {
    p.classList.toggle("active", p.id === `page-${pageId}`);
  });
  $("#crumb-page").textContent = PAGE_LABELS[pageId] || pageId;

  if (pageId === "delta") syncDeltaFrame();
  if (pageId === "petit") loadPetit();
  if (pageId === "zzz") loadZzz();
  if (pageId === "automation" || pageId === "settings") loadScheduleAndSettings();
}

function switchSubtab(group, subtabId) {
  const bar = document.querySelector(`.subtabs[data-subtab-group="${group}"]`);
  if (!bar) return;
  bar.querySelectorAll(".subtab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.subtab === subtabId);
  });
  const page = bar.closest(".page");
  if (!page) return;
  page.querySelectorAll(".subpanel").forEach((p) => {
    p.classList.toggle("active", p.id === `sub-${subtabId}`);
  });
  if (subtabId === "delta-console") syncDeltaFrame();
  if (group === "settings") {
    const saveBtn = $("#cfg-save-btn");
    if (saveBtn) saveBtn.style.display = subtabId === "set-paths" ? "inline-flex" : "none";
  }
}

/* ==================== LIVE 1s COUNTDOWN ==================== */
function tickClock() {
  const clockEl = $("#sb-clock");
  if (clockEl) clockEl.textContent = new Date().toTimeString().slice(0, 8);
  const elapsed = Math.floor((Date.now() - state.lastSyncMs) / 1000);
  if (state.baseDeltaWakeSec > 0) {
    const el = $("#ov-delta-wake");
    if (el) el.textContent = fmtDuration(Math.max(0, state.baseDeltaWakeSec - elapsed));
  }
  if (state.basePetitMarketSec > 0) {
    const el = $("#ov-petit-market");
    if (el) el.textContent = fmtDuration(Math.max(0, state.basePetitMarketSec - elapsed));
  }
}

/* ==================== RENDER OVERVIEW & DELTA ==================== */
function renderDashboard(d) {
  state.lastSyncMs = Date.now();
  const sched = d.scheduler || {};
  const running = sched.phase === "running" || sched.phase === "stopping";

  setBadge(
    $("#topbar-lock-badge"),
    running ? "b-warn" : "b-ok",
    running ? `PC 执行中: ${sched.current_runner_label || "..."}` : "PC 空闲",
    true
  );
  $("#btn-run-now").disabled = running;
  $("#ov-stop-btn").style.display = running ? "inline-flex" : "none";
  $("#dot-schedule").className = `status-dot ${sched.schedule?.enabled ? "ok" : ""}`;

  // Pipeline state
  $("#pipe-zzz")?.classList.toggle("running", sched.current_runner === "zzz_onedragon");
  $("#pipe-petit")?.classList.toggle("running", sched.current_runner === "maa_petit");
  const postLbl = $("#pipe-post-label");
  if (postLbl) postLbl.textContent = POST_LABELS[sched.schedule?.post_action || "none"] || "保持桌面";

  // 1. Delta Force
  const df = d.delta_force || {};
  if (df.reachable) {
    state.baseDeltaWakeSec = Number(df.next_wake_in_sec || 0);
    $("#dot-delta").className = `status-dot ${df.account_online ? "warn" : "ok"}`;
    setBadge(
      $("#ov-delta-badge"),
      df.paused ? "b-warn" : df.account_online ? "b-err" : "b-ok",
      df.paused ? "已暂停防顶号" : df.account_online ? "后端已上号" : "后端未上号",
      !df.paused
    );
    $("#ov-delta-wake").textContent = state.baseDeltaWakeSec > 0 ? fmtDuration(state.baseDeltaWakeSec) : "待命";
    $("#ov-delta-note").textContent = df.status_note || df.account_label || "运行正常";
    $("#ov-delta-pause-btn").textContent = df.paused ? "恢复调度" : "暂停防顶号";
    $("#df-btn-toggle-pause").textContent = df.paused ? "恢复自动调度" : "暂停防顶号";

    setBadge($("#df-account-badge"), df.account_online ? "b-err" : "b-ok", df.account_label || "已连接", true);
    $("#df-status-text").textContent = df.status_note || "绿联 NAS 7×24 运行中";
    $("#df-mem-badge").textContent = `MEM ${df.container_mem_mb ?? "--"} MB`;
    $("#df-url-text").textContent = df.base_url || "-";
    $("#df-last-run").textContent = df.last_run_at || "-";
    $("#df-last-res").textContent = df.last_run_result || "-";
  } else {
    state.baseDeltaWakeSec = 0;
    $("#dot-delta").className = "status-dot err";
    setBadge($("#ov-delta-badge"), "b-err", "未连通");
    $("#ov-delta-wake").textContent = "--:--:--";
    $("#ov-delta-note").textContent = df.error || "NAS 不可达";
    setBadge($("#df-account-badge"), "b-err", "NAS 离线");
    $("#df-status-text").textContent = df.error || "请前往设置检查 NAS 地址";
  }

  const dfGrid = $("#df-benches-grid");
  if (dfGrid) {
    dfGrid.innerHTML = "";
    (df.benches || []).forEach((b) => {
      const tile = document.createElement("div");
      tile.className = "stat-tile";
      tile.innerHTML = `
        <span class="stat-label">${b.label}</span>
        <span class="stat-val">${b.remaining_sec > 0 ? fmtHM(b.remaining_sec) : "--"}</span>
        <span class="stat-sub">${b.note || b.status}</span>
      `;
      dfGrid.appendChild(tile);
    });
  }

  // 2. Petit Planet
  const mp = d.maa_petit || {};
  const pm = d.petit_market_summary || {};
  const timers = mp.timers || {};
  state.basePetitMarketSec = Number(timers.next_market_sec || 0);
  state.basePetitResetSec = Number(timers.next_daily_reset_sec || 0);

  $("#dot-petit").className = `status-dot ${mp.installed ? "ok" : "warn"}`;
  setBadge(
    $("#ov-petit-badge"),
    mp.installed ? (mp.running ? "b-info" : "b-ok") : "b-warn",
    mp.installed ? (mp.running ? "运行中" : `v${mp.version} 就绪`) : "未检测到",
    Boolean(mp.running)
  );
  $("#ov-petit-market").textContent = fmtDuration(state.basePetitMarketSec);
  $("#ov-petit-note").textContent = `下场刷价 ${timers.next_market_at || "--"} (${timers.next_market_slot || ""}) · 进行中活动 ${pm.active_events ?? 0} 项`;

  // 3. ZZZ
  const zzz = d.zzz_onedragon || {};
  const zb = d.zzz_brief || {};
  const pc = zb.primary_character;
  const pct = pc ? Number(pc.overall_progress || 0) : 0;
  $("#dot-zzz").className = `status-dot ${zzz.installed ? "ok" : "warn"}`;
  setBadge(
    $("#ov-zzz-badge"),
    zzz.installed ? (zzz.running ? "b-info" : "b-ok") : "b-warn",
    zzz.installed ? (zzz.running ? "运行中" : "OneDragon 就绪") : "未检测到",
    Boolean(zzz.running)
  );
  $("#ov-zzz-kpi").textContent = pc ? `${pc.name} · ${Math.round(pct)}%` : "尚未设定目标";
  $("#ov-zzz-rec").textContent = zb.recommendation || "";

  // Hero summary line
  const nasSummary = df.reachable
    ? `三角洲 NAS ${df.paused ? "已暂停防顶号" : `约 ${fmtHM(state.baseDeltaWakeSec)} 后自动收菜`}`
    : "三角洲 NAS 未连通";
  $("#hero-summary-line").textContent = `${nasSummary} · 定时接管 ${
    sched.schedule?.enabled ? sched.schedule.daily_time : "待命（随时一键开肝）"
  }`;

  // Manual Todos
  const todos = d.manual_todos || [];
  $("#ov-todo-count").textContent = `${todos.length} 项`;
  const todoWrap = $("#ov-todos");
  todoWrap.innerHTML = "";
  if (!todos.length) {
    todoWrap.innerHTML = `<div class="kv-row"><span class="kv-k">今日暂无紧急人工待办，安心摸鱼！</span></div>`;
  } else {
    todos.forEach((t) => {
      const cls = t.priority === "high" ? "b-err" : t.priority === "medium" ? "b-warn" : "b-info";
      const row = document.createElement("div");
      row.className = "kv-row";
      row.style.justifyContent = "flex-start";
      row.innerHTML = `<span class="badge ${cls}">${t.game}</span><span class="kv-k" style="color:var(--text-1);">${t.text}</span>`;
      todoWrap.appendChild(row);
    });
  }

  // Schedule summary
  $("#ov-sched-next").textContent = sched.next_trigger_at || "未开启";
  $("#ov-sched-last").textContent = sched.last_run_at || "尚未执行";
  $("#ov-sched-result").textContent = sched.last_result || "-";
}

function syncDeltaFrame(force = false) {
  const df = state.dashboard?.delta_force;
  const box = $("#df-frame-container");
  if (!box) return;
  if (!df || !df.configured || !df.reachable) {
    box.innerHTML = `
      <div class="empty-box">
        <strong style="color:var(--text-1); font-size:15px;">尚未连接到三角洲 NAS 控制台</strong>
        <span>${df?.error || "请前往「外观与偏好设置 → 运行器与 NAS 连接」填写局域网地址。"}</span>
        <button class="btn btn-secondary btn-sm" onclick="switchPage('settings'); switchSubtab('settings','set-paths');">前往配置 NAS 地址</button>
      </div>`;
    state.nasFrameUrl = "";
    return;
  }
  if (force || state.nasFrameUrl !== df.base_url || !$("#df-iframe")) {
    box.innerHTML = `<iframe class="nas-frame" id="df-iframe" src="${df.base_url}" title="MaaDeltaForce NAS 控制台"></iframe>`;
    state.nasFrameUrl = df.base_url;
  }
}

async function refreshDashboard() {
  try {
    const d = await api("/api/dashboard");
    state.dashboard = d;
    renderDashboard(d);
    if (state.currentPage === "delta") syncDeltaFrame();
  } catch (err) {
    showToast(`刷新失败: ${err.message}`);
  }
}

/* ==================== PETIT PLANET ==================== */
async function loadPetit() {
  try {
    state.petitData = await api("/api/petit/planner");
    renderPetit();
  } catch (err) {
    showToast(`加载星布谷地数据失败: ${err.message}`);
  }
}

function renderPetit() {
  const data = state.petitData;
  if (!data) return;
  const st = data.store;
  const mp = data.market_plan;
  const runner = data.runner || {};
  const timers = runner.timers || {};

  // Subtab 1: Overview strip + instances
  $("#petit-kpi-strip").innerHTML = `
    <div class="stat-tile"><span class="stat-label">距离 06:00 日切</span><span class="stat-val">${fmtHM(timers.next_daily_reset_sec)}</span><span class="stat-sub">${timers.next_daily_reset_at || ""}</span></div>
    <div class="stat-tile"><span class="stat-label">距离 ${timers.next_market_slot || "菜市刷价"}</span><span class="stat-val">${fmtHM(timers.next_market_sec)}</span><span class="stat-sub">${timers.next_market_at || ""}</span></div>
    <div class="stat-tile"><span class="stat-label">进行中活动规划</span><span class="stat-val">${st.events.filter((e) => !e.completed).length} 项</span><span class="stat-sub">共记录 ${st.events.length} 项</span></div>
  `;
  $("#petit-runner-ver").textContent = runner.installed ? `MaaPetit v${runner.version}` : "未检测到运行器";
  const instList = $("#petit-instances-list");
  instList.innerHTML = "";
  (runner.instances || []).forEach((ins) => {
    const row = document.createElement("div");
    row.className = "kv-row";
    row.innerHTML = `<span class="kv-v">${ins.name}</span><span class="kv-k">已勾选 ${ins.enabled_tasks} / ${ins.total_tasks} 项任务</span>`;
    instList.appendChild(row);
  });
  if (!(runner.instances || []).length) {
    instList.innerHTML = `<div class="kv-row"><span class="kv-k">未读取到本地页签，请检查 MaaPetit 路径。</span></div>`;
  }

  // Subtab 2: Calendar
  const evBody = $("#petit-events-tbody");
  evBody.innerHTML = "";
  st.events.forEach((ev, idx) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input type="checkbox" ${ev.completed ? "checked" : ""} data-ev-done="${idx}" /></td>
      <td><input class="input" value="${ev.title.replace(/"/g, "&quot;")}" data-ev-title="${idx}" /></td>
      <td><input class="input mono" type="date" value="${ev.end_date || ""}" data-ev-end="${idx}" /></td>
      <td><button class="btn btn-ghost btn-sm" data-ev-del="${idx}">删</button></td>
    `;
    evBody.appendChild(tr);
  });

  // Subtab 3: Market
  $("#petit-rem-quota").textContent = mp.remaining_quota;
  $("#petit-total-rev").textContent = mp.total_best_revenue;
  $("#petit-extra-rev").textContent = `+${mp.extra_gain_vs_home}`;
  $("#petit-sold-today").value = st.sold_today;
  $("#petit-sell-limit").value = st.daily_sell_limit;

  const planById = Object.fromEntries((mp.items || []).map((i) => [i.id, i]));
  const cBody = $("#petit-crops-tbody");
  cBody.innerHTML = "";
  st.crops.forEach((c, idx) => {
    const calc = planById[c.id] || {};
    const badge =
      calc.best_channel === "friend"
        ? `<span class="badge b-ok">好友串门卖 ${calc.recommended_qty ?? 0}</span>`
        : `<span class="badge b-info">本星直接卖 ${calc.recommended_qty ?? 0}</span>`;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input class="input" style="min-width:130px;" value="${c.crop_name.replace(/"/g, "&quot;")}" data-crop-name="${idx}" /></td>
      <td><input class="input input-num" type="number" step="1" value="${c.base_price}" data-crop-base="${idx}" /></td>
      <td><input class="input input-num" type="number" step="1" value="${c.stock}" data-crop-stock="${idx}" /></td>
      <td><input class="input input-num" type="number" step="0.1" value="${c.home_multiplier}" data-crop-home="${idx}" /></td>
      <td><input class="input input-num" type="number" step="0.1" value="${c.friend_multiplier}" data-crop-friend="${idx}" /></td>
      <td><input type="checkbox" ${c.in_season ? "checked" : ""} data-crop-season="${idx}" /></td>
      <td>${badge}</td>
      <td class="mono" style="color:var(--text-1); font-weight:600;">${calc.estimated_revenue ?? 0}</td>
      <td><button class="btn btn-ghost btn-sm" data-crop-del="${idx}">删</button></td>
    `;
    cBody.appendChild(tr);
  });
}

function collectPetitFromDom() {
  const st = state.petitData.store;
  st.sold_today = Number($("#petit-sold-today").value || 0);
  st.daily_sell_limit = Math.max(1, Number($("#petit-sell-limit").value || 200));
  st.events.forEach((ev, idx) => {
    const d = document.querySelector(`[data-ev-done="${idx}"]`);
    const t = document.querySelector(`[data-ev-title="${idx}"]`);
    const e = document.querySelector(`[data-ev-end="${idx}"]`);
    if (d) ev.completed = d.checked;
    if (t) ev.title = t.value.trim() || "未命名活动";
    if (e) ev.end_date = e.value;
  });
  st.crops.forEach((c, idx) => {
    const n = document.querySelector(`[data-crop-name="${idx}"]`);
    const b = document.querySelector(`[data-crop-base="${idx}"]`);
    const s = document.querySelector(`[data-crop-stock="${idx}"]`);
    const h = document.querySelector(`[data-crop-home="${idx}"]`);
    const f = document.querySelector(`[data-crop-friend="${idx}"]`);
    const se = document.querySelector(`[data-crop-season="${idx}"]`);
    if (n) c.crop_name = n.value.trim() || "作物";
    if (b) c.base_price = Math.max(1, Number(b.value || 100));
    if (s) c.stock = Math.max(0, Number(s.value || 0));
    if (h) c.home_multiplier = Math.max(0.1, Number(h.value || 1));
    if (f) c.friend_multiplier = Math.max(0.1, Number(f.value || 1));
    if (se) c.in_season = se.checked;
  });
  return st;
}

async function savePetit() {
  try {
    state.petitData = await api("/api/petit/planner", {
      method: "PUT",
      body: JSON.stringify(collectPetitFromDom()),
    });
    renderPetit();
    refreshDashboard();
    showToast("已保存星布谷地日历与菜市测算");
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
}

/* ==================== ZZZ PLANNER (Split into 3 Clean Subtabs) ==================== */
async function loadZzz() {
  try {
    state.zzzData = await api("/api/zzz/plans");
    if (!state.selectedZzzId && state.zzzData.characters.length) {
      state.selectedZzzId = state.zzzData.characters[0].id;
    }
    renderZzz();
  } catch (err) {
    showToast(`加载绝区零数据失败: ${err.message}`);
  }
}

function renderZzz() {
  const data = state.zzzData;
  if (!data) return;
  $("#zzz-rec-title").textContent = data.brief?.recommendation || "绝区零 · 养成规划";
  const zr = state.dashboard?.zzz_onedragon;
  $("#zzz-runner-hint").textContent = zr?.installed
    ? zr.initialized
      ? "OneDragon 已初始化"
      : "OneDragon 已就位（首次启动请绑定绝区零目录）"
    : "未检测到 OneDragon";

  const tabs = $("#zzz-char-tabs");
  tabs.innerHTML = "";
  data.characters.forEach((c) => {
    const btn = document.createElement("button");
    btn.className = `btn btn-sm ${c.id === state.selectedZzzId ? "btn-pill-active" : "btn-secondary"}`;
    btn.textContent = `#${c.priority} ${c.name} · ${c.overall_progress}%`;
    btn.onclick = () => {
      syncCurrentZzzFromDom();
      state.selectedZzzId = c.id;
      renderZzz();
    };
    tabs.appendChild(btn);
  });

  const ovBox = $("#sub-zzz-overview");
  const matBox = $("#sub-zzz-materials");
  const discBox = $("#sub-zzz-discs");

  const cur = data.characters.find((c) => c.id === state.selectedZzzId);
  if (!cur) {
    const emptyHtml = `
      <article class="panel">
        <div class="empty-box">
          <strong style="color:var(--text-1); font-size:15px;">尚未添加绝区零养成角色</strong>
          <span>添加你要培养的目标角色后，这里将自动追踪升级材料、1–6 号位驱动盘与每日 240 体力去向。</span>
          <button class="btn btn-primary btn-sm" onclick="document.getElementById('zzz-add-char').click()">+ 新增第一位养成角色</button>
        </div>
      </article>`;
    ovBox.innerHTML = emptyHtml;
    matBox.innerHTML = emptyHtml;
    discBox.innerHTML = emptyHtml;
    return;
  }

  const circ = 2 * Math.PI * 38;
  const offset = circ * (1 - Number(cur.overall_progress || 0) / 100);

  // Subtab 1: Overview & Goals
  ovBox.innerHTML = `
    <div class="split-2">
      <article class="panel">
        <div class="panel-head">
          <h3 class="panel-title">综合养成进度</h3>
          <button class="btn btn-danger btn-sm" id="zzz-del-char">删除角色</button>
        </div>
        <div style="display:flex; align-items:center; gap:20px;">
          <div class="donut-box">
            <svg viewBox="0 0 92 92">
              <circle class="donut-track" cx="46" cy="46" r="38" />
              <circle class="donut-fill" cx="46" cy="46" r="38" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" />
            </svg>
            <div class="donut-val">${Math.round(cur.overall_progress)}%</div>
          </div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            <div style="font-size:18px; font-weight:700; color:var(--text-1); font-family:var(--font-display);">${cur.name}</div>
            <div class="panel-note">目标 Lv.${cur.current_level} → Lv.${cur.target_level} · 核心技 ${cur.core_skill_current} → ${cur.core_skill_target}</div>
            <div style="font-size:13px; color:var(--text-2);">推荐驱动盘：${cur.recommended_sets || "待填写"}</div>
          </div>
        </div>
      </article>

      <article class="panel">
        <div class="panel-head"><h3 class="panel-title">基础目标设定</h3></div>
        <div class="grid-2">
          <div class="field"><label>角色名称</label><input class="input" id="zc-name" value="${cur.name.replace(/"/g, "&quot;")}" /></div>
          <div class="field"><label>养成优先级</label><input class="input mono" type="number" min="1" max="99" id="zc-prio" value="${cur.priority}" /></div>
          <div class="field"><label>当前 / 目标等级</label>
            <div style="display:flex; gap:8px;">
              <input class="input mono" type="number" min="1" max="60" id="zc-lv-cur" value="${cur.current_level}" />
              <input class="input mono" type="number" min="1" max="60" id="zc-lv-tgt" value="${cur.target_level}" />
            </div>
          </div>
          <div class="field"><label>核心技（当前 / 目标）</label>
            <div style="display:flex; gap:8px;">
              <input class="input mono" id="zc-core-cur" value="${cur.core_skill_current}" />
              <input class="input mono" id="zc-core-tgt" value="${cur.core_skill_target}" />
            </div>
          </div>
        </div>
        <div class="field"><label>推荐驱动盘套装（4+2）</label><input class="input" id="zc-sets" value="${(cur.recommended_sets || "").replace(/"/g, "&quot;")}" /></div>
        <div class="field"><label>体力刷取备注</label><input class="input" id="zc-focus" value="${(cur.stamina_focus || "").replace(/"/g, "&quot;")}" /></div>
      </article>
    </div>
  `;

  // Subtab 2: Materials
  matBox.innerHTML = `
    <article class="panel">
      <div class="panel-head">
        <h3 class="panel-title">${cur.name} · 突破与技能材料进度</h3>
        <button class="btn btn-secondary btn-sm" id="zzz-add-mat">+ 新增材料项</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>材料名称</th>
              <th>刷取副本 / 来源</th>
              <th>已有</th>
              <th>需求</th>
              <th style="width:180px;">进度</th>
              <th style="width:48px;"></th>
            </tr>
          </thead>
          <tbody>
            ${cur.materials
              .map(
                (m, i) => `
              <tr>
                <td><input class="input" value="${m.name.replace(/"/g, "&quot;")}" data-mat-name="${i}" /></td>
                <td><input class="input" value="${(m.farm_stage || "").replace(/"/g, "&quot;")}" data-mat-stage="${i}" /></td>
                <td><input class="input input-num" type="number" min="0" value="${m.owned}" data-mat-owned="${i}" /></td>
                <td><input class="input input-num" type="number" min="1" value="${m.required}" data-mat-req="${i}" /></td>
                <td>
                  <div class="prog-track"><div class="prog-fill" style="width:${m.progress_pct}%"></div></div>
                  <div class="mono" style="font-size:11.5px; color:var(--text-3); margin-top:4px;">${m.owned} / ${m.required} (${m.progress_pct}%)</div>
                </td>
                <td><button class="btn btn-ghost btn-sm" data-mat-del="${i}">删</button></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </article>
  `;

  // Subtab 3: Drive Discs 1-6
  discBox.innerHTML = `
    <div class="disc-grid">
      ${cur.discs
        .map(
          (d, i) => `
        <div class="disc-card">
          <div class="disc-head">
            <strong style="color:var(--text-1); font-size:14px;">${d.slot} 号位驱动盘</strong>
            <select class="select" style="width:106px; padding:4px 8px;" data-disc-status="${i}">
              <option value="empty" ${d.status === "empty" ? "selected" : ""}>待刷取</option>
              <option value="transition" ${d.status === "transition" ? "selected" : ""}>过渡可用</option>
              <option value="graduated" ${d.status === "graduated" ? "selected" : ""}>已毕业</option>
            </select>
          </div>
          <input class="input" placeholder="套装名称" value="${(d.set_name || "").replace(/"/g, "&quot;")}" data-disc-set="${i}" />
          <div style="display:flex; gap:8px; align-items:center;">
            <input class="input" placeholder="主词条" value="${(d.main_stat || "").replace(/"/g, "&quot;")}" data-disc-main="${i}" />
            <div class="substat-pill" title="有效副词条数">
              <span>有效词条</span>
              <input class="input input-num" type="number" min="0" max="10" value="${d.effective_substats}" data-disc-sub="${i}" />
            </div>
          </div>
        </div>`
        )
        .join("")}
    </div>
  `;

  $("#zzz-del-char").onclick = () => {
    state.zzzData.characters = state.zzzData.characters.filter((x) => x.id !== cur.id);
    state.selectedZzzId = state.zzzData.characters[0]?.id || null;
    renderZzz();
  };
  $("#zzz-add-mat").onclick = () => {
    syncCurrentZzzFromDom();
    cur.materials.push({
      id: `mat-${Date.now()}`,
      name: "新养成材料",
      category: "ascension",
      owned: 0,
      required: 20,
      farm_stage: "实战模拟室",
      progress_pct: 0,
    });
    renderZzz();
  };
  matBox.querySelectorAll("[data-mat-del]").forEach((btn) => {
    btn.onclick = () => {
      syncCurrentZzzFromDom();
      cur.materials.splice(Number(btn.dataset.matDel), 1);
      renderZzz();
    };
  });
}

function syncCurrentZzzFromDom() {
  if (!state.zzzData || !state.selectedZzzId) return;
  const cur = state.zzzData.characters.find((c) => c.id === state.selectedZzzId);
  if (!cur || !$("#zc-name")) return;
  cur.name = $("#zc-name").value.trim() || "未命名角色";
  cur.priority = Math.max(1, Number($("#zc-prio").value || 1));
  cur.recommended_sets = $("#zc-sets").value.trim();
  cur.current_level = Math.min(60, Math.max(1, Number($("#zc-lv-cur").value || 1)));
  cur.target_level = Math.min(60, Math.max(1, Number($("#zc-lv-tgt").value || 60)));
  cur.core_skill_current = $("#zc-core-cur").value.trim() || "A";
  cur.core_skill_target = $("#zc-core-tgt").value.trim() || "F";
  cur.stamina_focus = $("#zc-focus").value.trim();

  cur.materials.forEach((m, i) => {
    const n = document.querySelector(`[data-mat-name="${i}"]`);
    const s = document.querySelector(`[data-mat-stage="${i}"]`);
    const o = document.querySelector(`[data-mat-owned="${i}"]`);
    const r = document.querySelector(`[data-mat-req="${i}"]`);
    if (n) m.name = n.value.trim() || "材料";
    if (s) m.farm_stage = s.value.trim();
    if (o) m.owned = Math.max(0, Number(o.value || 0));
    if (r) m.required = Math.max(1, Number(r.value || 1));
  });

  cur.discs.forEach((d, i) => {
    const st = document.querySelector(`[data-disc-status="${i}"]`);
    const setEl = document.querySelector(`[data-disc-set="${i}"]`);
    const mainEl = document.querySelector(`[data-disc-main="${i}"]`);
    const subEl = document.querySelector(`[data-disc-sub="${i}"]`);
    if (st) d.status = st.value;
    if (setEl) d.set_name = setEl.value.trim();
    if (mainEl) d.main_stat = mainEl.value.trim();
    if (subEl) d.effective_substats = Math.max(0, Number(subEl.value || 0));
  });
}

async function saveZzz() {
  try {
    syncCurrentZzzFromDom();
    const payload = {
      daily_stamina_budget: state.zzzData.daily_stamina_budget || 240,
      characters: state.zzzData.characters.map(({ overall_progress, ...rest }) => ({
        ...rest,
        materials: rest.materials.map(({ progress_pct, ...m }) => m),
      })),
    };
    state.zzzData = await api("/api/zzz/plans", { method: "PUT", body: JSON.stringify(payload) });
    renderZzz();
    refreshDashboard();
    showToast("已保存绝区零养成计划与驱动盘进度");
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
}

/* ==================== AUTOMATION & SETTINGS ==================== */
async function loadScheduleAndSettings() {
  try {
    const [schedSnap, cfg] = await Promise.all([api("/api/scheduler"), api("/api/settings")]);
    state.scheduleSnap = schedSnap;
    state.settings = cfg;
    const sc = schedSnap.schedule;
    $("#sched-enabled").value = String(Boolean(sc.enabled));
    $("#sched-time").value = sc.daily_time || "07:30";
    $("#sched-cooldown").value = sc.cooldown_seconds ?? 15;
    $("#sched-post-action").value = sc.post_action || "none";
    $("#q-zzz").checked = (sc.queue || []).includes("zzz_onedragon");
    $("#q-petit").checked = (sc.queue || []).includes("maa_petit");

    $("#cfg-nas-url").value = cfg.runners.delta_force_nas.base_url || "";
    $("#cfg-petit-exe").value = cfg.runners.maa_petit.exe_path || "";
    $("#cfg-zzz-exe").value = cfg.runners.zzz_onedragon.launcher_path || "";

    const logBox = $("#sched-logs");
    logBox.innerHTML = "";
    const logs = schedSnap.logs || [];
    if (!logs.length) {
      logBox.innerHTML = `<div class="log-line">暂无调度日志。回到总览页点击「一键顺序开肝 PC 日常」即可运行。</div>`;
    } else {
      logs.slice().reverse().forEach((l) => {
        const div = document.createElement("div");
        div.className = `log-line ${l.level}`;
        div.textContent = `[${l.time}] [${l.level.toUpperCase()}] ${l.message}`;
        logBox.appendChild(div);
      });
    }
  } catch (err) {
    showToast(`加载配置失败: ${err.message}`);
  }
}

async function saveScheduleOnly() {
  try {
    const queue = [];
    if ($("#q-zzz").checked) queue.push("zzz_onedragon");
    if ($("#q-petit").checked) queue.push("maa_petit");

    const newTime = $("#sched-time").value || "07:30";
    const prev = state.scheduleSnap?.schedule || {};
    const keepLastDate = prev.daily_time === newTime ? (prev.last_triggered_date || "") : "";

    await api("/api/scheduler/config", {
      method: "PUT",
      body: JSON.stringify({
        enabled: $("#sched-enabled").value === "true",
        daily_time: newTime,
        weekdays: prev.weekdays?.length ? prev.weekdays : [1, 2, 3, 4, 5, 6, 7],
        queue,
        cooldown_seconds: Math.max(0, Number($("#sched-cooldown").value || 15)),
        post_action: $("#sched-post-action").value,
        last_triggered_date: keepLastDate,
      }),
    });
    await refreshDashboard();
    await loadScheduleAndSettings();
    showToast("定时接管计划已保存");
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
}

async function savePathsOnly() {
  try {
    if (!state.settings) await loadScheduleAndSettings();
    const parentOf = (p) => p.replace(/[\\/][^\\/]+$/, "") || p;
    const petitExe = $("#cfg-petit-exe").value.trim();
    const zzzExe = $("#cfg-zzz-exe").value.trim();
    state.settings.runners.delta_force_nas.base_url = $("#cfg-nas-url").value.trim();
    state.settings.runners.maa_petit.exe_path = petitExe;
    if (petitExe) state.settings.runners.maa_petit.root_dir = parentOf(petitExe);
    state.settings.runners.zzz_onedragon.launcher_path = zzzExe;
    if (zzzExe) state.settings.runners.zzz_onedragon.root_dir = parentOf(zzzExe);

    await api("/api/settings", { method: "PUT", body: JSON.stringify(state.settings) });
    await refreshDashboard();
    showToast("本机连接与运行器路径已保存");
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
}

/* ==================== BINDINGS ==================== */
function bindEvents() {
  // Custom frameless window controls (via pywebview js_api)
  $("#win-min")?.addEventListener("click", () => window.pywebview?.api?.minimize?.());
  $("#win-max")?.addEventListener("click", () => window.pywebview?.api?.toggle_maximize?.());
  $("#win-close")?.addEventListener("click", () => window.pywebview?.api?.close?.());
  $("#titlebar-drag-zone")?.addEventListener("dblclick", () => window.pywebview?.api?.toggle_maximize?.());

  document.querySelectorAll(".nav-item[data-page]").forEach((btn) => {
    btn.onclick = () => switchPage(btn.dataset.page);
  });

  document.querySelectorAll(".subtabs").forEach((bar) => {
    const group = bar.dataset.subtabGroup;
    bar.querySelectorAll(".subtab-btn").forEach((btn) => {
      btn.onclick = () => switchSubtab(group, btn.dataset.subtab);
    });
  });

  document.querySelectorAll("[data-jump]").forEach((el) => {
    el.onclick = (e) => {
      if (e.target.closest("button") && e.target.closest("button") !== el) return;
      switchPage(el.dataset.jump);
    };
  });

  document.querySelectorAll("[data-set-skin]").forEach((el) => {
    el.onclick = () => applySkin(el.dataset.setSkin);
  });

  $("#btn-refresh-all").onclick = () => {
    refreshDashboard();
    showToast("已刷新全部状态");
  };

  $("#btn-run-now").onclick = async () => {
    try {
      const res = await api("/api/scheduler/trigger", {
        method: "POST",
        body: JSON.stringify({ source: "桌面端一键接管" }),
      });
      showToast(res.message || "已启动串行队列");
      refreshDashboard();
    } catch (err) {
      showToast(err.message);
    }
  };

  $("#ov-stop-btn").onclick = async () => {
    const res = await api("/api/scheduler/stop", { method: "POST" });
    showToast(res.message || "已中止");
    refreshDashboard();
  };

  const toggleDeltaPause = async (e) => {
    e?.stopPropagation();
    const paused = Boolean(state.dashboard?.delta_force?.paused);
    try {
      const res = await api("/api/delta/action", {
        method: "POST",
        body: JSON.stringify({ action: paused ? "resume" : "pause" }),
      });
      showToast(res.message || "操作成功");
      refreshDashboard();
    } catch (err) {
      showToast(err.message);
    }
  };
  $("#ov-delta-pause-btn").onclick = toggleDeltaPause;
  $("#df-btn-toggle-pause").onclick = toggleDeltaPause;

  $("#df-btn-run-once").onclick = async () => {
    try {
      const res = await api("/api/delta/action", {
        method: "POST",
        body: JSON.stringify({ action: "run_once" }),
      });
      showToast(res.message || "已触发立即收菜");
      refreshDashboard();
    } catch (err) {
      showToast(err.message);
    }
  };
  $("#df-btn-reload-frame").onclick = () => syncDeltaFrame(true);

  const launchSingle = async (runner, e) => {
    e?.stopPropagation();
    try {
      const res = await api("/api/runners/launch", {
        method: "POST",
        body: JSON.stringify({ runner }),
      });
      showToast(res.message || "已拉起运行器");
      refreshDashboard();
    } catch (err) {
      showToast(err.message);
    }
  };
  $("#ov-launch-petit").onclick = (e) => launchSingle("maa_petit", e);
  $("#petit-launch-btn").onclick = (e) => launchSingle("maa_petit", e);
  $("#ov-launch-zzz").onclick = (e) => launchSingle("zzz_onedragon", e);
  $("#zzz-launch-btn").onclick = (e) => launchSingle("zzz_onedragon", e);

  $("#petit-add-evt").onclick = () => {
    collectPetitFromDom();
    state.petitData.store.events.push({
      id: `evt-${Date.now()}`,
      title: "新活动 / 规划",
      category: "event",
      start_date: "",
      end_date: "",
      completed: false,
      notes: "",
    });
    renderPetit();
  };
  $("#petit-add-crop").onclick = () => {
    collectPetitFromDom();
    state.petitData.store.crops.push({
      id: `crop-${Date.now()}`,
      crop_name: "新作物",
      base_price: 100,
      stock: 50,
      home_multiplier: 1.0,
      friend_multiplier: 1.5,
      in_season: true,
    });
    renderPetit();
  };
  $("#petit-save-btn").onclick = savePetit;
  $("#petit-events-tbody").onclick = (e) => {
    const idx = e.target.dataset?.evDel;
    if (idx !== undefined) {
      collectPetitFromDom();
      state.petitData.store.events.splice(Number(idx), 1);
      renderPetit();
    }
  };
  $("#petit-crops-tbody").onclick = (e) => {
    const idx = e.target.dataset?.cropDel;
    if (idx !== undefined) {
      collectPetitFromDom();
      state.petitData.store.crops.splice(Number(idx), 1);
      renderPetit();
    }
  };

  $("#zzz-add-char").onclick = () => {
    syncCurrentZzzFromDom();
    const id = `char-${Date.now()}`;
    state.zzzData.characters.push({
      id,
      name: "新养成角色",
      element: "",
      role: "",
      priority: state.zzzData.characters.length + 1,
      current_level: 1,
      target_level: 60,
      core_skill_current: "A",
      core_skill_target: "F",
      recommended_sets: "",
      stamina_focus: "先补齐突破与技能材料，再刷驱动盘",
      notes: "",
      overall_progress: 0,
      materials: [
        {
          id: `mat-${Date.now()}`,
          name: "进阶认证章",
          category: "ascension",
          owned: 0,
          required: 30,
          farm_stage: "实战模拟室",
          progress_pct: 0,
        },
      ],
      discs: [1, 2, 3, 4, 5, 6].map((slot) => ({
        slot,
        set_name: "",
        main_stat: "",
        effective_substats: 0,
        status: "empty",
      })),
    });
    state.selectedZzzId = id;
    renderZzz();
  };
  $("#zzz-save-btn").onclick = saveZzz;

  $("#sched-save-btn").onclick = saveScheduleOnly;
  $("#cfg-save-btn").onclick = savePathsOnly;
  $("#sched-refresh-logs").onclick = loadScheduleAndSettings;
}

window.addEventListener("DOMContentLoaded", () => {
  initSkin();
  updateHeaderDateAndGreeting();
  bindEvents();
  refreshDashboard();
  setInterval(tickClock, 1000);
  setInterval(refreshDashboard, 10000);
});
