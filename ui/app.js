/* Game Daily Hub — Desktop UI Controller */

const VIEW_META = {
  overview: {
    title: "总览仪表盘",
    desc: "三款游戏实时状态聚合 · 定时或一键将电脑交给总控按顺序清日常",
  },
  delta: {
    title: "三角洲行动 · 绿联 NAS 控制台",
    desc: "7×24 云端特勤处收菜状态、防顶号暂停与原生控制台内嵌",
  },
  petit: {
    title: "星布谷地 · 活动日历与格连菜市",
    desc: "每日 06:00 日切与 12:00 / 20:00 刷价倒计时、最优串门出货测算",
  },
  zzz: {
    title: "绝区零 · 角色养成与驱动盘看板",
    desc: "追踪升级材料与 1–6 号位驱动盘进度，自动规划每日 240 体力去向",
  },
  schedule: {
    title: "定时接管与本机连接设置",
    desc: "配置固定接管时间、串行执行顺序、完事睡眠与本地私有运行器路径",
  },
};

const state = {
  currentView: "overview",
  dashboard: null,
  petitData: null,
  zzzData: null,
  selectedZzzId: null,
  settings: null,
  scheduleSnap: null,
  nasFrameUrl: "",
};

const $ = (sel) => document.querySelector(sel);

function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove("show"), 2600);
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

async function api(path, options = {}) {
  const resp = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.detail || data.error || `请求失败 (${resp.status})`);
  }
  return data;
}

function switchView(view) {
  state.currentView = view;
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
  });
  document.querySelectorAll(".view-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `view-${view}`);
  });
  const meta = VIEW_META[view] || VIEW_META.overview;
  $("#topbar-title").textContent = meta.title;
  $("#topbar-desc").textContent = meta.desc;

  if (view === "petit") loadPetit();
  if (view === "zzz") loadZzz();
  if (view === "schedule") loadScheduleAndSettings();
  if (view === "delta") syncDeltaFrame();
}

function setBadge(el, cls, text) {
  el.className = `badge ${cls}`;
  el.textContent = text;
}

function renderOverview(d) {
  $("#sb-clock").textContent = (d.server_time || "").slice(11) || "--:--:--";
  const sched = d.scheduler || {};
  const running = sched.phase === "running" || sched.phase === "stopping";
  $("#sb-lock").textContent = running ? `占用: ${sched.current_runner_label || "运行中"}` : "空闲";
  $("#sb-next-sched").textContent = sched.next_trigger_at || "未开启";
  setBadge(
    $("#topbar-lock-badge"),
    running ? "badge-warn" : "badge-ok",
    running ? `● PC 执行中: ${sched.current_runner_label || "..."}` : "● PC 空闲"
  );
  $("#btn-run-now").disabled = running;
  $("#ov-stop-btn").style.display = running ? "inline-flex" : "none";

  // 1. Delta Force
  const df = d.delta_force || {};
  const dfDot = $("#dot-delta");
  if (df.reachable) {
    dfDot.className = `nav-dot ${df.account_online ? "warn" : "ok"}`;
    setBadge(
      $("#ov-delta-badge"),
      df.paused ? "badge-warn" : df.account_online ? "badge-err" : "badge-ok",
      df.paused ? "● 已暂停防顶号" : df.account_online ? "● 后端已上号" : "● 后端未上号"
    );
    $("#ov-delta-wake").textContent = df.next_wake_in_sec > 0 ? fmtDuration(df.next_wake_in_sec) : "待命";
    $("#ov-delta-note").textContent = df.status_note || df.account_label || "运行正常";
    $("#ov-delta-pause-btn").textContent = df.paused ? "恢复自动调度" : "暂停防顶号";
    $("#df-btn-toggle-pause").textContent = df.paused ? "恢复自动调度" : "暂停防顶号";
    setBadge(
      $("#df-account-badge"),
      df.account_online ? "badge-err" : "badge-ok",
      `● ${df.account_label || "已连接"}`
    );
    $("#df-status-text").textContent = `${df.status_note || ""} ${df.last_run_at ? `| 上次: ${df.last_run_at}` : ""}`;
    $("#df-mem-badge").textContent = `MEM ${df.container_mem_mb ?? "--"} MB`;
  } else {
    dfDot.className = "nav-dot err";
    setBadge($("#ov-delta-badge"), "badge-err", "● 未连通");
    $("#ov-delta-wake").textContent = "--:--:--";
    $("#ov-delta-note").textContent = df.error || "NAS 不可达";
    setBadge($("#df-account-badge"), "badge-err", "● NAS 离线或未配置");
    $("#df-status-text").textContent = df.error || "";
  }

  const benchWrap = $("#ov-delta-benches");
  benchWrap.innerHTML = "";
  (df.benches || []).forEach((b) => {
    const div = document.createElement("div");
    div.className = "bench-item";
    div.innerHTML = `<span class="bench-name">${b.label}</span><span class="bench-time">${
      b.remaining_sec > 0 ? fmtHM(b.remaining_sec) : b.note || b.status
    }</span>`;
    benchWrap.appendChild(div);
  });

  // 2. Petit Planet
  const mp = d.maa_petit || {};
  const pm = d.petit_market_summary || {};
  $("#dot-petit").className = `nav-dot ${mp.installed ? "ok" : "warn"}`;
  setBadge(
    $("#ov-petit-badge"),
    mp.installed ? (mp.running ? "badge-info" : "badge-ok") : "badge-warn",
    mp.installed ? (mp.running ? "● 运行中" : `● v${mp.version} 就绪`) : "● 未检测到"
  );
  const timers = mp.timers || {};
  $("#ov-petit-market").textContent = fmtHM(timers.next_market_sec);
  $("#ov-petit-note").textContent = `下场刷价：${timers.next_market_at || "--"} (${timers.next_market_slot || ""})`;
  $("#ov-petit-reset").textContent = fmtHM(timers.next_daily_reset_sec);
  $("#ov-petit-events").textContent = `${pm.active_events ?? 0} 项`;
  $("#ov-petit-rev").textContent = `${pm.total_best_revenue ?? 0}`;
  $("#ov-petit-extra").textContent = `+${pm.extra_gain_vs_home ?? 0}`;

  // 3. ZZZ
  const zzz = d.zzz_onedragon || {};
  const zb = d.zzz_brief || {};
  $("#dot-zzz").className = `nav-dot ${zzz.installed ? "ok" : "warn"}`;
  setBadge(
    $("#ov-zzz-badge"),
    zzz.installed ? (zzz.running ? "badge-info" : "badge-ok") : "badge-warn",
    zzz.installed ? (zzz.running ? "● 运行中" : "● OneDragon 就绪") : "● 未检测到"
  );
  const pc = zb.primary_character;
  const pct = pc ? pc.overall_progress : 0;
  $("#ov-zzz-progress").textContent = `${pct}%`;
  $("#ov-zzz-char").textContent = pc ? `优先养成：${pc.name}` : "暂无养成计划";
  $("#ov-zzz-bar").style.width = `${pct}%`;
  $("#ov-zzz-rec").textContent = zb.recommendation || "";

  // 4. Manual Todos
  const todoBox = $("#ov-todos");
  todoBox.innerHTML = "";
  const todos = d.manual_todos || [];
  if (!todos.length) {
    todoBox.innerHTML = `<div class="todo-item">今日暂无紧急人工待办，安心摸鱼！</div>`;
  } else {
    todos.forEach((t) => {
      const badgeCls = t.priority === "high" ? "badge-err" : t.priority === "medium" ? "badge-warn" : "badge-info";
      const el = document.createElement("div");
      el.className = "todo-item";
      el.innerHTML = `<span class="badge ${badgeCls}">${t.game}</span><span>${t.text}</span>`;
      todoBox.appendChild(el);
    });
  }

  // 5. Scheduler summary
  $("#dot-schedule").className = `nav-dot ${sched.schedule?.enabled ? "ok" : ""}`;
  $("#ov-sched-last").textContent = sched.last_run_at
    ? `${sched.last_run_at} (${sched.last_trigger_source})`
    : "尚未执行";
  $("#ov-sched-result").textContent = sched.last_result || "-";
  $("#ov-sched-next").textContent = sched.next_trigger_at || "未开启";
}

function syncDeltaFrame(force = false) {
  const df = state.dashboard?.delta_force;
  const wrap = $("#df-frame-container");
  if (!df || !df.configured || !df.reachable) {
    wrap.innerHTML = `
      <div class="empty-state">
        <div style="font-size:16px; font-weight:700; color:var(--text-primary);">尚未连接到三角洲 NAS 控制台</div>
        <div>${df?.error || "请先前往「定时接管与设置」确认绿联 NAS 局域网地址并保持容器运行。"}</div>
        <button class="btn btn-secondary btn-sm" onclick="switchView('schedule')">前往设置 NAS 地址</button>
      </div>`;
    state.nasFrameUrl = "";
    return;
  }
  if (force || state.nasFrameUrl !== df.base_url || !$("#df-iframe")) {
    wrap.innerHTML = `<iframe class="nas-frame" id="df-iframe" src="${df.base_url}" title="MaaDeltaForce NAS 控制台"></iframe>`;
    state.nasFrameUrl = df.base_url;
  }
}

async function refreshDashboard() {
  try {
    const d = await api("/api/dashboard");
    state.dashboard = d;
    renderOverview(d);
    if (state.currentView === "delta") syncDeltaFrame();
  } catch (err) {
    showToast(`刷新状态失败: ${err.message}`);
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

  // Timers & Instances
  const timers = runner.timers || {};
  $("#petit-timers-box").innerHTML = `
    <div class="bench-item"><span class="bench-name">06:00 日切</span><span class="bench-time">${fmtHM(timers.next_daily_reset_sec)}</span></div>
    <div class="bench-item"><span class="bench-name">${timers.next_market_slot || "菜市刷新"}</span><span class="bench-time">${fmtHM(timers.next_market_sec)}</span></div>
  `;
  const instWrap = $("#petit-instances-list");
  instWrap.innerHTML = "";
  (runner.instances || []).forEach((ins) => {
    const div = document.createElement("div");
    div.className = "todo-item";
    div.innerHTML = `<strong>${ins.name}</strong><span style="margin-left:auto;">已勾选 ${ins.enabled_tasks} / ${ins.total_tasks} 项任务</span>`;
    instWrap.appendChild(div);
  });
  if (!(runner.instances || []).length) {
    instWrap.innerHTML = `<div class="todo-item">未读取到 MaaPetit 页签，请检查安装路径。</div>`;
  }

  // Events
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

  // Market calculator
  $("#petit-sold-today").value = st.sold_today;
  $("#petit-sell-limit").value = st.daily_sell_limit;
  $("#petit-total-rev").textContent = mp.total_best_revenue;
  $("#petit-extra-rev").textContent = `+${mp.extra_gain_vs_home}`;

  const planById = Object.fromEntries((mp.items || []).map((i) => [i.id, i]));
  const cBody = $("#petit-crops-tbody");
  cBody.innerHTML = "";
  st.crops.forEach((c, idx) => {
    const calc = planById[c.id] || {};
    const chanBadge =
      calc.best_channel === "friend"
        ? `<span class="badge badge-ok">好友串门卖 ${calc.recommended_qty ?? 0}</span>`
        : `<span class="badge badge-info">本星直接卖 ${calc.recommended_qty ?? 0}</span>`;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input class="input" style="min-width:130px;" value="${c.crop_name.replace(/"/g, "&quot;")}" data-crop-name="${idx}" /></td>
      <td><input class="input input-inline" type="number" step="1" value="${c.base_price}" data-crop-base="${idx}" /></td>
      <td><input class="input input-inline" type="number" step="1" value="${c.stock}" data-crop-stock="${idx}" /></td>
      <td><input class="input input-inline" type="number" step="0.1" value="${c.home_multiplier}" data-crop-home="${idx}" /></td>
      <td><input class="input input-inline" type="number" step="0.1" value="${c.friend_multiplier}" data-crop-friend="${idx}" /></td>
      <td><input type="checkbox" ${c.in_season ? "checked" : ""} data-crop-season="${idx}" /></td>
      <td>${chanBadge}</td>
      <td class="mono" style="color:var(--text-primary); font-weight:600;">${calc.estimated_revenue ?? 0}</td>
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
    const doneEl = document.querySelector(`[data-ev-done="${idx}"]`);
    const titleEl = document.querySelector(`[data-ev-title="${idx}"]`);
    const endEl = document.querySelector(`[data-ev-end="${idx}"]`);
    if (doneEl) ev.completed = doneEl.checked;
    if (titleEl) ev.title = titleEl.value.trim() || "未命名活动";
    if (endEl) ev.end_date = endEl.value;
  });

  st.crops.forEach((c, idx) => {
    const nameEl = document.querySelector(`[data-crop-name="${idx}"]`);
    const baseEl = document.querySelector(`[data-crop-base="${idx}"]`);
    const stockEl = document.querySelector(`[data-crop-stock="${idx}"]`);
    const homeEl = document.querySelector(`[data-crop-home="${idx}"]`);
    const friendEl = document.querySelector(`[data-crop-friend="${idx}"]`);
    const seasonEl = document.querySelector(`[data-crop-season="${idx}"]`);
    if (nameEl) c.crop_name = nameEl.value.trim() || "未命名作物";
    if (baseEl) c.base_price = Math.max(1, Number(baseEl.value || 100));
    if (stockEl) c.stock = Math.max(0, Number(stockEl.value || 0));
    if (homeEl) c.home_multiplier = Math.max(0.1, Number(homeEl.value || 1.0));
    if (friendEl) c.friend_multiplier = Math.max(0.1, Number(friendEl.value || 1.0));
    if (seasonEl) c.in_season = seasonEl.checked;
  });
  return st;
}

async function savePetit() {
  try {
    const payload = collectPetitFromDom();
    state.petitData = await api("/api/petit/planner", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    renderPetit();
    refreshDashboard();
    showToast("已保存星布谷地活动日历与格连菜市行情");
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
}

/* ==================== ZZZ PLANNER ==================== */
async function loadZzz() {
  try {
    state.zzzData = await api("/api/zzz/plans");
    if (!state.selectedZzzId && state.zzzData.characters.length) {
      state.selectedZzzId = state.zzzData.characters[0].id;
    }
    renderZzz();
  } catch (err) {
    showToast(`加载绝区零计划失败: ${err.message}`);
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
      : "OneDragon 已就位（首次运行请先绑定绝区零目录）"
    : "未检测到 OneDragon";

  const tabs = $("#zzz-char-tabs");
  tabs.innerHTML = "";
  data.characters.forEach((c) => {
    const btn = document.createElement("button");
    btn.className = `btn btn-sm ${c.id === state.selectedZzzId ? "btn-tab-active" : "btn-secondary"}`;
    btn.textContent = `#${c.priority} ${c.name} (${c.overall_progress}%)`;
    btn.onclick = () => {
      syncCurrentZzzFromDom();
      state.selectedZzzId = c.id;
      renderZzz();
    };
    tabs.appendChild(btn);
  });

  const body = $("#zzz-editor-body");
  const cur = data.characters.find((c) => c.id === state.selectedZzzId);
  if (!cur) {
    body.innerHTML = `<article class="card"><div class="empty-state">暂无养成角色，点击右上角「+ 新增角色计划」开始追踪！</div></article>`;
    return;
  }

  body.innerHTML = `
    <article class="card">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">角色基础目标</div>
          <h3 class="card-title">${cur.name} · 综合进度 ${cur.overall_progress}%</h3>
        </div>
        <button class="btn btn-danger-soft btn-sm" id="zzz-del-char">删除该角色</button>
      </div>
      <div class="grid-3">
        <div class="field"><label>角色名称</label><input class="input" id="zc-name" value="${cur.name.replace(/"/g, "&quot;")}" /></div>
        <div class="field"><label>养成优先级（数字越小越优先）</label><input class="input mono" type="number" min="1" max="99" id="zc-prio" value="${cur.priority}" /></div>
        <div class="field"><label>推荐驱动盘套装（4+2）</label><input class="input" id="zc-sets" value="${(cur.recommended_sets || "").replace(/"/g, "&quot;")}" /></div>
        <div class="field"><label>当前等级 / 目标等级</label>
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
        <div class="field"><label>体力规划备注</label><input class="input" id="zc-focus" value="${(cur.stamina_focus || "").replace(/"/g, "&quot;")}" /></div>
      </div>
    </article>

    <article class="card">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">突破 / 技能 / 核心技材料追踪</div>
          <h3 class="card-title">升级材料进度</h3>
        </div>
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
              <th style="width:160px;">完成度</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="zzz-mat-tbody">
            ${cur.materials
              .map(
                (m, i) => `
              <tr>
                <td><input class="input" value="${m.name.replace(/"/g, "&quot;")}" data-mat-name="${i}" /></td>
                <td><input class="input" value="${(m.farm_stage || "").replace(/"/g, "&quot;")}" data-mat-stage="${i}" /></td>
                <td><input class="input input-inline" type="number" min="0" value="${m.owned}" data-mat-owned="${i}" /></td>
                <td><input class="input input-inline" type="number" min="1" value="${m.required}" data-mat-req="${i}" /></td>
                <td>
                  <div class="progress-track"><div class="progress-fill" style="width:${m.progress_pct}%"></div></div>
                  <div class="mono" style="font-size:11px; color:var(--text-muted); margin-top:4px;">${m.owned} / ${m.required} (${m.progress_pct}%)</div>
                </td>
                <td><button class="btn btn-ghost btn-sm" data-mat-del="${i}">删</button></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </article>

    <article class="card">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Drive Discs 1–6 号位</div>
          <h3 class="card-title">驱动盘养成情况</h3>
        </div>
      </div>
      <div class="disc-grid">
        ${cur.discs
          .map(
            (d, i) => `
          <div class="disc-card">
            <div class="disc-top">
              <span class="disc-slot">${d.slot} 号位</span>
              <select class="select" style="width:104px; padding:4px 8px;" data-disc-status="${i}">
                <option value="empty" ${d.status === "empty" ? "selected" : ""}>待刷取</option>
                <option value="transition" ${d.status === "transition" ? "selected" : ""}>过渡可用</option>
                <option value="graduated" ${d.status === "graduated" ? "selected" : ""}>已毕业</option>
              </select>
            </div>
            <input class="input" placeholder="套装名称" value="${(d.set_name || "").replace(/"/g, "&quot;")}" data-disc-set="${i}" />
            <div style="display:flex; gap:8px; align-items:center;">
              <input class="input" placeholder="主词条" value="${(d.main_stat || "").replace(/"/g, "&quot;")}" data-disc-main="${i}" />
              <div class="substat-group" title="有效副词条数">
                <span class="substat-label">有效词条</span>
                <input class="input input-inline" type="number" min="0" max="10" value="${d.effective_substats}" data-disc-sub="${i}" />
              </div>
            </div>
          </div>`
          )
          .join("")}
      </div>
    </article>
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
  body.querySelectorAll("[data-mat-del]").forEach((btn) => {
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
    state.zzzData = await api("/api/zzz/plans", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    renderZzz();
    refreshDashboard();
    showToast("已保存绝区零养成计划与驱动盘进度");
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
}

/* ==================== SCHEDULE & SETTINGS ==================== */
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
      logBox.innerHTML = `<div class="log-line">暂无本机调度日志。点击右上角「一键顺序开肝 PC 日常」即可测试。</div>`;
    } else {
      logs.slice().reverse().forEach((l) => {
        const div = document.createElement("div");
        div.className = `log-line ${l.level}`;
        div.textContent = `[${l.time}] [${l.level.toUpperCase()}] ${l.message}`;
        logBox.appendChild(div);
      });
    }
  } catch (err) {
    showToast(`加载设置失败: ${err.message}`);
  }
}

async function saveScheduleAndSettings() {
  try {
    const queue = [];
    if ($("#q-zzz").checked) queue.push("zzz_onedragon");
    if ($("#q-petit").checked) queue.push("maa_petit");

    const newTime = $("#sched-time").value || "07:30";
    const prevSched = state.scheduleSnap?.schedule || {};
    const keepLastDate = prevSched.daily_time === newTime ? (prevSched.last_triggered_date || "") : "";

    const schedPayload = {
      enabled: $("#sched-enabled").value === "true",
      daily_time: newTime,
      weekdays: prevSched.weekdays?.length ? prevSched.weekdays : [1, 2, 3, 4, 5, 6, 7],
      queue,
      cooldown_seconds: Math.max(0, Number($("#sched-cooldown").value || 15)),
      post_action: $("#sched-post-action").value,
      last_triggered_date: keepLastDate,
    };
    await api("/api/scheduler/config", { method: "PUT", body: JSON.stringify(schedPayload) });

    if (state.settings) {
      const parentOf = (p) => p.replace(/[\\/][^\\/]+$/, "") || p;
      const petitExe = $("#cfg-petit-exe").value.trim();
      const zzzExe = $("#cfg-zzz-exe").value.trim();
      state.settings.runners.delta_force_nas.base_url = $("#cfg-nas-url").value.trim();
      state.settings.runners.maa_petit.exe_path = petitExe;
      if (petitExe) state.settings.runners.maa_petit.root_dir = parentOf(petitExe);
      state.settings.runners.zzz_onedragon.launcher_path = zzzExe;
      if (zzzExe) state.settings.runners.zzz_onedragon.root_dir = parentOf(zzzExe);
      await api("/api/settings", { method: "PUT", body: JSON.stringify(state.settings) });
    }
    await refreshDashboard();
    await loadScheduleAndSettings();
    showToast("定时接管窗口与本地配置已保存");
  } catch (err) {
    showToast(`保存失败: ${err.message}`);
  }
}

/* ==================== EVENT BINDINGS ==================== */
function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.onclick = () => switchView(b.dataset.view);
  });
  document.querySelectorAll("[data-jump]").forEach((b) => {
    b.onclick = () => switchView(b.dataset.jump);
  });

  $("#btn-refresh-all").onclick = () => {
    refreshDashboard();
    showToast("已刷新全部游戏状态");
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

  const toggleDeltaPause = async () => {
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

  const launchSingle = async (runner) => {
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
  $("#ov-launch-petit").onclick = () => launchSingle("maa_petit");
  $("#petit-launch-btn").onclick = () => launchSingle("maa_petit");
  $("#ov-launch-zzz").onclick = () => launchSingle("zzz_onedragon");
  $("#zzz-launch-btn").onclick = () => launchSingle("zzz_onedragon");

  // Petit add/delete/save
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

  // ZZZ add/save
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

  // Schedule save
  $("#sched-save-btn").onclick = saveScheduleAndSettings;
  $("#sched-refresh-logs").onclick = loadScheduleAndSettings;
}

window.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  refreshDashboard();
  setInterval(refreshDashboard, 10000);
});
