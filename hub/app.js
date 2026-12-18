/* Mini Figures Hub — kids' app, plus the shared login / password screens for the coach and admin pages. */
(function (G) {
  const { $, $$, esc, h, ago, toast, modal, confirmBox, teamTitle, parade, progressBricks, tower, libraryGrid, openItem, addItemModal, coinHtml } = G.UI;
  const API = G.API, FIG = G.FIG, EGGS = G.EGGS;
  const MODE = G.HUB_MODE || "kid";          // kid | coach | admin | mentor
  const root = $("#app");
  const S = { tab: "home", libTab: "idea" };
  // Every room in one place: who may enter it and the words it uses. A new room (e.g. mentors) = one new line here.
  const ROOMS = {
    kid:   { role: "minifig", screen: "kid",   title: "Mini Figures<br>Hub", signIn: "Sign in, Mini Figure", resetBy: "coach", pwNote: ", not even your teammates", demo: "zeyad / tiger-123a", wrong: "This page is for Mini Figures. Coaches and admins have their own links." },
    coach: { role: "coach",   screen: "staff", title: "Coach Room",          signIn: "Coach sign in",        resetBy: "admin", pwNote: "",                          demo: "tarif / coach1",     wrong: "This page is only for coaches. Admins have their own page." },
    mentor:{ role: "mentor",  screen: "staff", title: "Mentor Room",         signIn: "Mentor sign in",       resetBy: "admin", pwNote: "",                          demo: "sara / mentor1",     wrong: "This page is only for mentors." },
    admin: { role: "admin",   screen: "staff", title: "Admin Room",          signIn: "Admin sign in",        resetBy: "admin", pwNote: "",                          demo: "marwa / admin2",     wrong: "This page is only for admins." },
  };
  const ROOM = ROOMS[MODE];

  function demoBanner() {
    if (!API.demo) return "";
    const who = ROOM.demo;
    return `<div class="demo-banner">DEMO MODE — sample data only. Try <b>${who}</b> <button type="button" id="demoReset">reset</button></div>`;
  }
  function pwToggles(root) {
    $$('input[type=password]', root).forEach((inp) => {
      const wrap = document.createElement("span"); wrap.className = "pwwrap"; inp.replaceWith(wrap); wrap.append(inp);
      const b = document.createElement("button"); b.type = "button"; b.className = "pwt"; b.textContent = "Show"; b.setAttribute("aria-label", "Show password"); b.setAttribute("aria-pressed", "false");
      b.onclick = () => { const on = inp.type === "password"; inp.type = on ? "text" : "password"; b.textContent = on ? "Hide" : "Show"; b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? "Hide password" : "Show password"); inp.focus(); };
      wrap.append(b);
    });
  }

  function wireDemo() { const b = $("#demoReset"); if (b) b.onclick = () => { API.reset(); location.reload(); }; }
  async function loadArt() { try { G.UI.setArt(await API.art()); } catch (e) {} }

  // ================= LOGIN =================
  async function showLogin() {
    root.innerHTML = `${demoBanner()}<div class="login"><div class="hero lay" data-layer="emergent" ${G.UI.layerBg("emergent")}><div class="wrap enter">
      <img class="logo" src="${G.HUB_BASE}logo.png" alt="Bottactix"><h1>${ROOM.title.replace("<br>", " ")}</h1><p class="tag">BIOGLOW season · Bottactix Academy</p>
      <div class="parade" id="lp"></div>${EGGS.sticker("toucan", "corner-l", 46)}</div><span class="heroart" id="ha"></span></div>
      <form class="card" id="lf" autocomplete="on" novalidate><h2 style="margin-bottom:14px">${ROOM.signIn}</h2>
      <div class="err hidden" id="le"></div>
      <label class="field"><span>Username</span><input class="input" name="u" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label class="field"><span>Password</span><input class="input" name="p" type="password" autocomplete="current-password" required></label>
      <button class="btn" style="width:100%" type="submit">Sign in</button>
      <p class="muted" style="text-align:center;margin:14px 0 0">Forgot your password? Ask your ${ROOM.resetBy} for a new one.</p></form>
      <div class="floorband lay" data-layer="floor" ${G.UI.layerBg("floor")}><p class="foot"><a href="#" data-credits>Photos: Wikimedia Commons contributors</a></p></div></div>`;
    wireDemo(); pwToggles(document);
    try {
      await loadArt();
      $("#ha").innerHTML = G.UI.mascot("hero") || G.UI.mascot("emergent");
      // every figure design once, always in the same order
      const sz = innerWidth < 600 ? 50 : innerWidth < 1000 ? 80 : 110;
      $("#lp").innerHTML = FIG.FIGS.map((f) => FIG.render({ fig: f }, { size: sz, label: f })).join("");
    } catch (e) {}
    $("#lf").onsubmit = async (e) => {
      e.preventDefault(); const f = e.target, err = $("#le"); err.classList.add("hidden");
      const b = $("button[type=submit]", f); b.disabled = true;
      try { await API.signIn(f.u.value, f.p.value); boot(); }
      catch (x) { err.textContent = x.message; err.classList.remove("hidden"); }
      finally { b.disabled = false; }
    };
  }

  async function showChangePw(me) {
    root.innerHTML = `${demoBanner()}<div class="login"><div class="hero lay" data-layer="emergent" ${G.UI.layerBg("emergent")} style="min-height:230px"><div class="wrap enter"><img class="logo" src="${G.HUB_BASE}logo.png" alt="Bottactix">
      <div class="parade">${FIG.render(me.look, { size: 110, seed: me.username })}</div></div></div>
      <form class="card" id="pf" novalidate><h2>Welcome, ${esc(me.display_name.split(" ")[0])}</h2>
      <p style="font-weight:700">First, make your <b>own secret password</b>. Don't share it with anyone${ROOM.pwNote}.</p>
      <div class="err hidden" id="pe"></div>
      <label class="field"><span>New password (6 or more letters/numbers)</span><input class="input" name="a" type="password" autocomplete="new-password" minlength="6" required></label>
      <label class="field"><span>Type it again</span><input class="input" name="b" type="password" autocomplete="new-password" required></label>
      <button class="btn g" style="width:100%" type="submit">Save my password</button>
      <button class="link" type="button" id="so" style="display:block;margin:10px auto 0">Sign out</button></form></div>`;
    wireDemo(); pwToggles(document);
    $("#so").onclick = async () => { await API.signOut(); boot(); };
    $("#pf").onsubmit = async (e) => {
      e.preventDefault(); const f = e.target, err = $("#pe"); err.classList.add("hidden");
      try {
        if (f.a.value !== f.b.value) throw new Error("The two passwords are not the same");
        await API.changePassword(f.a.value); toast("Password saved"); boot();
      } catch (x) { err.textContent = x.message; err.classList.remove("hidden"); }
    };
  }

  function wrongPlace() {
    const msg = ROOM.wrong;
    root.innerHTML = `<div class="login"><div class="hero lay" data-layer="emergent" ${G.UI.layerBg("emergent")} style="min-height:200px"><div class="wrap enter"><img class="logo" src="${G.HUB_BASE}logo.png" alt="Bottactix"><h1>Wrong page</h1></div></div>
      <div class="card" style="width:min(440px,calc(100% - 28px));margin:20px auto"><p style="font-weight:800">${msg}</p><button class="btn" id="so">Sign out</button></div></div>`;
    $("#so").onclick = async () => { await API.signOut(); boot(); };
  }

  // ================= KID APP =================
  const TABS = [["home", "🏠", "Home"], ["tasks", "🧱", "Tasks"], ["library", "📚", "Ideas"], ["photos", "📸", "Photos"], ["ask", "💬", "Ask"]];
  let D = {};

  async function loadAll() {
    const me = await API.me(true);
    const t = me.team_id;
    const [team, figs, coaches, kids, tasks, ann, , mentors] = await Promise.all([API.team(t), API.figs(t), API.myCoaches(), API.kids(t), API.tasks(t), API.announcements(t), loadArt(), API.myMentors().catch(() => [])]);
    D = Object.assign(D, { me, team, figs, coaches, kids, tasks, ann, mentors });
  }

  function shell() {
    const me = D.me;
    const nav = () => TABS.map(([k, i, t]) => `<button class="navbtn" data-t="${k}"><span class="ni" aria-hidden="true">${i}</span>${t}</button>`).join("");
    root.innerHTML = `${demoBanner()}<aside class="side"><img class="logo" src="${G.HUB_BASE}logo.png" alt="Bottactix">${nav()}
      <div class="grow"></div><a href="#" class="muted credit" data-credits>Photos: Wikimedia Commons</a><button class="navbtn" id="so2"><span class="ni" aria-hidden="true">🚪</span>Sign out</button></aside>
      <div class="shell"><header class="topbar"><img class="logo" src="${G.HUB_BASE}logo.png" alt="Bottactix"><span class="uname" style="font-weight:900">${esc(me.display_name)}</span><span class="grow"></span>
        <button class="btn sm w" id="so" aria-label="Sign out" title="Sign out">🚪</button></header>
        <nav class="topnav">${nav()}</nav>
        <section class="teamhero lay" id="hero" data-layer="emergent" ${G.UI.layerBg("emergent")}></section><main class="main" id="view"></main></div>
      <nav class="bottomnav">${nav()}</nav>`;
    wireDemo();
    G.UI.bell($(".topbar"), $("#so"));
    $$("[data-t]").forEach((b) => (b.onclick = () => go(b.dataset.t)));
    $("#so").onclick = $("#so2").onclick = async () => { forgetSnap(); await API.signOut(); D = {}; boot(); };
  }
  function hero() {
    const t = D.team;
    $("#hero").innerHTML = `<div class="wrap enter"><div class="row">${t && t.logo_url ? `<img class="tlogo" src="${esc(t.logo_url)}" alt="">` : ""}<span class="tname">${esc(teamTitle(t))}</span>${t ? `<span class="slot">📅 ${esc(t.slot)}</span>` : ""}</div>${G.UI.layerTag("emergent", true)}
      <div class="parade">${parade(D.figs, D.me.id, innerWidth < 600 ? 120 : 170)}</div>${EGGS.sticker("firefly", "corner-r", 44)}</div>${G.UI.mascot("emergent")}`;
  }

  const isTab = (t) => TABS.some(([k]) => k === t);
  // o.fromRoute: drawn because the address changed (Back, swipe, link) -> don't add another history entry.
  // o.quiet: refresh in place (coming back to the hub) -> no spinner, no jump to the top.
  function go(tab, o = {}) {
    S.tab = tab;
    if (!o.fromRoute && !o.quiet) G.UI.router.push(tab);
    $$("[data-t]").forEach((b) => b.classList.toggle("on", b.dataset.t === tab));
    const v = $("#view"); if (!o.quiet) v.innerHTML = '<div class="spinner"></div>';
    const lk = { library: "canopy", photos: "canopy", ask: "floor" }[tab];
    v.className = "main" + (tab === "home" ? " home" : lk ? " lay solo" : "");
    if (lk) v.dataset.layer = lk; else delete v.dataset.layer;
    const done = ({ home, tasks: tasksView, library, photos, ask })[tab]().then(() => { if (lk) v.insertAdjacentHTML("afterbegin", G.UI.mascot(lk, "solo-m")); }).catch((e) => { v.innerHTML = `<div class="err">${esc(e.message)}</div>`; });
    if (!o.quiet) scrollTo({ top: 0, behavior: "smooth" });
    return done;
  }
  const head = (ic, title, extra = "") => `<h3><span style="flex:1">${title}</span>${extra}</h3>`;

  // ---------- HOME: walk down the rainforest ----------
  async function home() {
    const me = D.me, t = D.team, U = G.UI;
    const { now, next } = UI.nowNext(D.tasks);
    const v = $("#view");
    const band = (k, inner) => `<section class="layer lay" id="L-${k}" data-layer="${k}">${U.mascot(k)}${U.layerTag(k)}${inner}</section>`;
    v.innerHTML = band("canopy", `<div class="grid g2">
      <div class="card">${head("", "Me")}<div class="mecard"><div class="big">${FIG.render(me.look, { size: 120, seed: me.username, label: me.display_name })}</div>
        <div class="stats"><div class="who">${esc(me.display_name)}</div>
        <div class="stat"><div><b>${esc(teamTitle(t))}</b><div class="lbl">Mini Figure · team leader</div></div></div></div></div></div>
      <div class="card">${head("", "My team")}
        <p style="margin:0 0 6px"><b>${esc(teamTitle(t))}</b> · ${esc(t ? t.slot : "")}</p>
        <p class="muted" style="margin:0 0 10px">Coach: <b>${esc(D.coaches.join(", ") || "—")}</b></p>
        ${D.mentors.length ? `<div class="kmentors"><span class="lbl">Our mentors</span>${D.mentors.map((m) => `<span class="km">${FIG.mentor(m.look, { size: 44, name: m.display_name })}<b>${esc(m.display_name)}</b></span>`).join("")}</div>` : ""}
        <div style="display:flex;flex-wrap:wrap;gap:6px">${D.kids.map((k) => `<span class="pill">${esc(k.name.split(" ").slice(0, 2).join(" "))}</span>`).join("")}</div></div></div>
      ${EGGS.sticker("toucan", "perch", 56)}`)
    + band("understory", `<div class="grid g2">
      <div class="card">${head("", "Do now")}
        ${now ? `<div class="task ${now.status}" style="margin-bottom:10px">${UI.labelChip(now.label)}<div class="tt">${esc(now.title)}</div></div>` : '<p class="muted">No tasks right now.</p>'}
        ${next ? `<p class="muted" style="margin:6px 0 10px">Next: <b>${esc(next.title)}</b></p>` : ""}<button class="btn sm w" data-go="tasks">Open the task tower</button></div>
      <div class="card">${head("", "Our build")}${progressBricks(t)}</div></div>
      ${EGGS.sticker("frog", "perch", 52)}`)
    + band("floor", `<div class="card">${head("", "Announcements")}
        ${D.ann.length ? D.ann.slice(0, 6).map((a) => `<div class="ann ${a.team_id == null ? "all" : ""}"><div class="meta">${a.team_id == null ? "For all Mini Figures" : "From your coach"} · ${ago(a.created_at)}</div>${esc(a.body)}</div>`).join("") : '<p class="muted">Nothing new.</p>'}</div>
      ${EGGS.sticker("mushroom", "perch", 50)}<p class="foot"><a href="#" data-credits>Photos: Wikimedia Commons contributors</a></p>`)
    + `<nav class="depth" aria-label="Rainforest layers">${["emergent", "canopy", "understory", "floor"].map((k) => `<a href="#${k === "emergent" ? "hero" : "L-" + k}" data-d="${k}">${U.LAYERS[k].name}</a>`).join("")}</nav>`;
    $$("[data-go]", v).forEach((b) => (b.onclick = () => go(b.dataset.go)));
    // depth gauge: highlight the layer you are in
    const links = $$(".depth a", v);
    links.forEach((a) => (a.onclick = (e) => { e.preventDefault(); const el = document.querySelector(a.getAttribute("href")); if (el) el.scrollIntoView({ behavior: "smooth" }); }));
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.dataset.d === (x.target.dataset.layer || "emergent"))); }), { rootMargin: "-45% 0px -50% 0px" });
      [$("#hero"), ...$$(".layer", v)].forEach((el) => el && io.observe(el));
    }
  }

  // ---------- TASKS ----------
  async function tasksView() {
    D.tasks = await API.tasks(D.me.team_id);
    const v = $("#view");
    v.innerHTML = `<div class="pagehead"><h2 style="flex:1">Task tower</h2><button class="btn g" id="addT">+ Add a task</button></div>
      <p class="muted" style="margin:-6px 0 14px">Start at the top. A level opens only when the level above it is all done.</p>`;
    v.append(tower(D.tasks, {
      kid: true, meId: D.me.id,
      onStatus: async (t, s) => {
        try { await API.setTaskStatus(t.id, s); if (s === "done") { toast("Task done. Nice work."); EGGS.toucanFly(); } tasksView(); }
        catch (e) { toast(e.message, 3500); }
      },
      onDelete: async (t) => { if (await confirmBox("Delete this task?", esc(t.title), "Delete", "r")) { await API.deleteTask(t.id); tasksView(); } }
    }));
    $("#addT").onclick = () => {
      const f = h(`<div><label class="field"><span>What needs to be done?</span><input class="input" name="t" maxlength="140" placeholder="e.g. Build the bridge for the monkeys"></label>
        <label class="field"><span>Type</span><select class="input" name="l">${API.LABELS.map((l) => `<option>${l}</option>`).join("")}<option value="other">other</option></select></label>
        <label class="field"><span>Details (optional)</span><textarea class="input" name="d" maxlength="1000"></textarea></label><p class="muted">Your task goes to the bottom level. Your coach can move it up.</p></div>`);
      modal("New task", f, [{ t: "Cancel", cls: "w" }, { t: "Add task", cls: "g", fn: async () => {
        const title = $("[name=t]", f).value.trim(); if (!title) throw new Error("Write the task first");
        await API.addTask({ team_id: D.me.team_id, title, details: $("[name=d]", f).value.trim(), label: $("[name=l]", f).value, priority: 1 });
        toast("Task added"); tasksView();
      } }]);
    };
  }

  // ---------- LIBRARY ----------
  async function library() {
    const items = await API.library(D.me.team_id);
    const v = $("#view");
    const tabs = [["idea", "💡 Model ideas"], ["coach_idea", "🎓 From coach"]];
    if (!tabs.some(([k]) => k === S.libTab)) S.libTab = "idea";
    const list = items.filter((i) => i.section === S.libTab);
    v.innerHTML = `<div class="pagehead"><h2 style="flex:1">Ideas library</h2>${EGGS.sticker("morpho", "", 46)}
      ${S.libTab !== "coach_idea" ? `<button class="btn g" id="addL">+ Add an idea</button>` : ""}</div>
      <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button class="tab ${S.libTab === k ? "on" : ""}" role="tab" aria-selected="${S.libTab === k}" data-l="${k}">${t} (${items.filter((i) => i.section === k).length})</button>`).join("")}</div>`;
    $$("[data-l]", v).forEach((b) => (b.onclick = () => { S.libTab = b.dataset.l; library(); }));
    v.append(await libraryGrid(list, (it, url) => openItem(it, url, it.added_by === D.me.id, async (x) => { await API.deleteLibrary(x); toast("Deleted"); library(); })));
    const add = $("#addL"); if (add) add.onclick = () => addItemModal(D.me.team_id, S.libTab, library);
  }

  // ---------- TEAM PHOTOS (separate library from the ideas) ----------
  async function photos() {
    const items = (await API.library(D.me.team_id)).filter((i) => i.section === "photo");
    const v = $("#view");
    v.innerHTML = `<div class="pagehead"><h2 style="flex:1">Team photos</h2>${EGGS.sticker("morpho", "", 46)}<button class="btn g" id="addP">+ Add a photo</button></div>
      <p class="muted">Photos your team takes while working. Your team, its coaches and admins can see them.</p>`;
    v.append(await libraryGrid(items, (it, url) => openItem(it, url, it.added_by === D.me.id, async (x) => { await API.deleteLibrary(x); toast("Deleted"); photos(); })));
    $("#addP").onclick = () => addItemModal(D.me.team_id, "photo", () => { if (S.tab === "photos") photos(); });
  }

  // ---------- ASK ----------
  const mentorName = (id) => { const m = id && (D.mentors || []).find((x) => x.id === id); return m ? m.display_name : ""; };
  async function ask() {
    const msgs = await API.messages(D.me.team_id);
    const v = $("#view");
    v.innerHTML = `<div class="grid g2"><form class="card acc-blue" id="af">${head("💬", "Ask or tell your coach")}
      <div class="tabs"><label class="tab on"><input type="radio" name="k" value="question" checked hidden> ❓ Question</label><label class="tab"><input type="radio" name="k" value="feedback" hidden> 💭 Feedback</label></div>
      <label class="field"><span>Your message</span><textarea class="input" name="b" maxlength="1000" required placeholder="Type here..."></textarea></label>
      <button class="btn" type="submit">Send to my coach</button></form>
      <div class="card acc-green">${head("📬", "Our messages")}${msgs.length ? msgs.map((m) => `<div class="msg"><span class="pill">${m.kind === "question" ? "❓ Question" : "💭 Feedback"}</span> <span class="muted">${ago(m.created_at)}</span>
        <div style="font-weight:700;margin-top:6px;white-space:pre-wrap">${esc(m.body)}</div>${m.reply ? `<div class="reply">${esc(m.reply)}${mentorName(m.replied_by) ? `<span class="by"> · ${esc(mentorName(m.replied_by))} (mentor)</span>` : ""}</div>` : `<div class="muted" style="margin-top:6px">${D.mentors.length ? "Waiting for an answer…" : "Waiting for the coach…"}</div>`}</div>`).join("") : '<p class="muted">No messages yet.</p>'}</div></div>`;
    $$("#af .tab", v).forEach((l) => (l.onclick = () => { $$("#af .tab", v).forEach((x) => x.classList.remove("on")); l.classList.add("on"); }));
    $("#af").onsubmit = async (e) => {
      e.preventDefault(); const b = e.target.b.value.trim(); if (!b) return;
      try { await API.sendMessage(D.me.team_id, e.target.querySelector("[name=k]:checked").value, b); toast("Sent to your coach"); ask(); } catch (x) { toast(x.message, 3500); }
    };
  }

  // ---------- instant refresh ----------
  // When the page is reloaded (or closed), the screen as it looked is kept for this browser tab only. On a reload
  // it is shown at once, the real page loads underneath with fresh data, and the copy is removed once the screen
  // is ready, at the same scroll position. Nothing can be tapped on the copy. Signing out forgets it.
  const SNAP_KEY = "mf-snap-" + MODE;
  let snapEl = null, snapY = 0;
  try { history.scrollRestoration = "manual"; } catch (e) {}
  const isLive = () => !!document.querySelector("#app .topbar #so") && !!document.querySelector("#app #view");   // signed in, inside a room
  addEventListener("pagehide", () => {
    try {
      if (!isLive()) return;
      sessionStorage.setItem(SNAP_KEY, JSON.stringify({ html: root.innerHTML, y: scrollY, hash: location.hash, glow: document.body.classList.contains("glow") }));
    } catch (e) {}
  });
  function dropSnap() { if (snapEl) { snapEl.remove(); snapEl = null; } }
  function forgetSnap() { try { sessionStorage.removeItem(SNAP_KEY); } catch (e) {} dropSnap(); }
  (function paintSnap() {
    try {
      const s = JSON.parse(sessionStorage.getItem(SNAP_KEY) || "null");
      if (G.COACH && G.COACH.waiting && G.COACH.waiting()) { sessionStorage.removeItem(SNAP_KEY); return; }
      if (!s || !s.html || s.hash !== location.hash) return;
      snapEl = document.createElement("div"); snapEl.id = "snap"; snapEl.setAttribute("aria-hidden", "true"); snapEl.inert = true;
      snapEl.innerHTML = s.html;
      document.body.append(snapEl);
      snapY = s.y || 0; scrollTo(0, snapY);
      setTimeout(dropSnap, 8000);          // never keep the copy if loading takes unusually long
    } catch (e) { dropSnap(); }
  })();
  // called with the promise of the first real screen: when it is drawn, swap the copy out
  async function firstPaint(p) {
    try { await p; } catch (e) {}
    if (!snapEl) return;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    scrollTo(0, snapY); dropSnap();
  }

  // ================= BOOT =================
  async function boot() {
    root.innerHTML = '<div class="spinner"></div>';
    let me = null;
    try { me = await API.me(true); } catch (e) { me = null; }
    if (!me) { forgetSnap(); return showLogin(); }
    if (me.must_change_pw) { forgetSnap(); await loadArt(); return showChangePw(me); }
    if (me.role !== ROOM.role) { forgetSnap(); return wrongPlace(); }
    if (ROOM.screen === "staff") { await loadArt(); return G.COACH.start(me, MODE); }
    try { await loadAll(); } catch (e) { root.innerHTML = `<div class="main"><div class="err">${esc(e.message)}</div><button class="btn" id="retry">Try again</button> <button class="btn w" id="so3">Sign out</button></div>`; $("#retry").onclick = () => location.reload(); $("#so3").onclick = async () => { await API.signOut(); boot(); }; return; }
    shell(); hero();
    const start = isTab(G.UI.router.current()) ? G.UI.router.current() : S.tab;
    G.UI.router.replace(start);
    G.UI.router.on((path) => { if (D.me) go(isTab(path) ? path : "home", { fromRoute: true }); });
    firstPaint(go(start, { fromRoute: true }));
  }
  G.HUB = { boot, showLogin, firstPaint, forgetSnap };
  const UI = G.UI;
  if (ROOM.screen === "kid") G.UI.onReturn(async () => {
    if (!D.me || !$("#view")) throw new Error("not signed in");
    await loadAll(); hero(); await go(S.tab, { quiet: true });
  });
  boot();
})(window);
