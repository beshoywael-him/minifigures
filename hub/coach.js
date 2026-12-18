/* Mini Figures Hub — Coach Room, Admin Room and Mentor Room.
   Coaches see only their own teams; the admin sees everything; mentors see the teams they follow (read-only, plus
   answering questions, build progress, their own tasks, check-ins and notes about kids). */
(function (G) {
  const { $, $$, esc, h, ago, toast, modal, confirmBox, teamTitle, progressPct, tower, nowNext, libraryGrid, openItem, addItemModal } = G.UI;
  const API = G.API, FIG = G.FIG;
  const router = G.UI.router;
  const root = $("#app");
  let ME = null, C = null, libTab = "idea", ADMIN = false, MENTOR = false;

  const tempPw = () => ["tiger", "panda", "toucan", "gecko", "otter", "comet", "robot", "brick"][Math.floor(Math.random() * 8)] + "-" + (100 + Math.floor(Math.random() * 900));
  const today = () => new Date().toISOString().slice(0, 10);
  const isLate = (t) => t.status !== "done" && t.due_on && t.due_on < today();
  const dueText = (t) => {
    if (t.status === "done") return "Done " + (t.done_at ? ago(t.done_at) : "");
    if (!t.due_on) return t.status === "doing" ? "Started" : "No due date";
    const d = new Date(t.due_on + "T12:00:00"), lbl = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    return (isLate(t) ? "Overdue · was due " : (t.status === "doing" ? "Started · due " : "Due ")) + lbl;
  };

  // Mentors' waiting room: until the first mentors' meeting (Thu 18 Dec 2026, 10 pm Cairo) mentors see the rangers
  // waiting, with a countdown on their board; then the Mentor Room opens by itself. The database keeps their teams
  // closed until the same moment, so nothing can be changed early.
  const MENTORS_OPEN_AT = Date.parse("2026-12-18T20:30:00Z");
  const WAIT_LINES = ["The rangers are charging their bricks 🔋", "Shhh… someone is napping on the stone ranger 😴", "No touching the hub before the meeting 😂",
    "Sand is falling. Patience is a skill too ⏳", "The mushroom says: almost there 🍄", "Polishing the chrome ranger… ✨", "Counting every grain of sand, one by one…"];
  function waitRoom(me, open) {
    root.innerHTML = `<div class="mwait" role="main"><div class="mstage"><picture><source media="(orientation: portrait)" srcset="${G.HUB_BASE}app/mentor-wait-phone.jpg"><img src="${G.HUB_BASE}app/mentor-wait.jpg" alt="The mentor rangers waiting around an hourglass"></picture>
      <div class="mboard" aria-live="polite"><span class="mb1">The Mentor Room opens in</span><b class="mbt" id="mbt">--:--:--</b><span class="mb2" id="mbl"></span><span class="mb3">10:30 PM · see you at the meeting, ${esc(me.display_name.split(" ")[0])}!</span></div></div>
      <div class="mwhi">Hi ${esc(me.display_name.split(" ")[0])} 👋 you're in!</div><button class="mwso" id="so">Sign out</button></div>`;
    $("#so").onclick = async () => { G.HUB.forgetSnap(); await API.signOut(); location.reload(); };
    let li = 0;
    const line = () => { const el = $("#mbl"); if (el) el.textContent = WAIT_LINES[li++ % WAIT_LINES.length]; };
    line();
    $(".mstage").onclick = () => toast(["Nice try 😏 It opens at 10 pm.", "The rangers said no 🙅", "Patience, ranger! ⏳"][Math.floor(Math.random() * 3)]);
    const pad = (n) => String(n).padStart(2, "0");
    let tick = 0;
    const iv = setInterval(() => {
      const left = MENTORS_OPEN_AT - Date.now(), el = $("#mbt");
      if (!el) return clearInterval(iv);
      if (left <= 0) {
        clearInterval(iv); el.textContent = "🎉 It's time!"; $(".mwait").classList.add("open");
        return setTimeout(open, 1600);
      }
      const t = Math.floor(left / 1000);
      el.textContent = `${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`;
      if (++tick % 6 === 0) line();
    }, 1000);
    G.HUB.firstPaint(Promise.resolve());
  }

  async function start(me, mode) {
    ME = me; ADMIN = mode === "admin" || mode === true; MENTOR = mode === "mentor";
    if (MENTOR && (!API.demo || /[?&]wait=1/.test(location.search)) && Date.now() < MENTORS_OPEN_AT) return waitRoom(me, () => start(me, mode));
    const roomName = ADMIN ? "Admin Room" : MENTOR ? "Mentor Room" : "Coach Room";
    root.innerHTML = `${API.demo ? '<div class="demo-banner">DEMO MODE — sample data <button type="button" id="demoReset">reset</button></div>' : ""}
      <div class="shell" style="--side:0px"><header class="topbar stafftop"><img class="logo" src="${G.HUB_BASE}logo.png" alt="Bottactix" style="display:block"><b style="font-family:var(--display);font-size:20px">${roomName}</b>
      <span class="grow"></span><span class="muted">${esc(me.display_name)}</span>${G.EGGS.sticker("firefly", "", 38)}<button class="btn sm w" id="so">Sign out</button></header>
      <main class="main" id="view"></main><p class="foot"><a href="#" data-credits>Photos: Wikimedia Commons contributors</a></p></div>`;
    const dr = $("#demoReset"); if (dr) dr.onclick = () => { API.reset(); location.reload(); };
    $("#so").onclick = async () => { G.HUB.forgetSnap(); await API.signOut(); location.reload(); };
    G.UI.bell($(".topbar"), $("#so"));
    router.on((path) => show(path));
    const first = router.current();
    router.replace(first && parse(first) ? first : "teams");
    G.HUB.firstPaint(show(router.current()));
    G.UI.onReturn(async () => {
      const r = parse(router.current());
      if (r && r.name === "team") return teamPage(r.id, { quiet: true });
      if (r && r.name === "teams") return dashboard({ quiet: true });
      throw new Error("no quiet refresh here");   // Layer art and Staff & teams have their own inputs
    });
  }

  // Screen addresses: #teams, #team/5, and for admins #staff (Staff & teams) and #art (Layer art).
  function parse(path) {
    const m = /^team\/(\d+)$/.exec(path || "");
    if (m) return { name: "team", id: +m[1] };
    if (path === "teams") return { name: "teams" };
    if (ADMIN && (path === "staff" || path === "art")) return { name: path };
    return null;
  }
  let backFrom = null;                     // the team we are leaving with the "◀" button (it morphs back into its card)
  const toTeams = (fromTeam) => { backFrom = fromTeam || null; router.back("teams", () => show("teams")); };
  function show(path) {
    const r = parse(path) || { name: "teams" };
    const from = backFrom; backFrom = null;
    if (r.name === "team") return teamPage(r.id, { fromRoute: true });
    if (r.name === "staff") return assignView({ fromRoute: true });
    if (r.name === "art") return openArt({ fromRoute: true });
    if (from && C) return morphBack(from);
    return dashboard({ fromRoute: true });
  }
  function openArt(o = {}) {
    if (!o.fromRoute) router.push("art");
    G.STUDIO.open($("#view"), () => toTeams());
  }

  // ================= MORPH (team card <-> team page) =================
  // The browser's own page transition: it snapshots the old and new screen and morphs the named boxes between them
  // (yellow figures box <-> team header, mentor stub <-> Mentors card). Nothing extra to download, it runs on the
  // graphics chip, and older browsers or Reduce Motion simply switch screens.
  const canMorph = () => !!document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clearNames = () => $$("[data-vt]").forEach((el) => { el.style.viewTransitionName = ""; el.removeAttribute("data-vt"); });
  const nameEl = (el, n) => { if (el && canMorph()) { el.style.viewTransitionName = n; el.setAttribute("data-vt", ""); } };
  function nameCard(card) { clearNames(); if (card) { nameEl($(".figs", card), "mf-hero"); nameEl($(".tstub", card), "mf-mentors"); } }
  function namePage() { nameEl($("#thero"), "mf-hero"); nameEl($("#mentors"), "mf-mentors"); }
  async function morph(update) {
    if (!canMorph()) return update();
    nameEl($(".topbar"), "mf-top");
    const t = document.startViewTransition(update);
    t.finished.finally(clearNames).catch(() => {});
    return t.updateCallbackDone.catch(() => {});
  }
  // tap on a card: the team's data starts loading on touch, and the morph starts once it is there
  const cache = new Map();
  function prefetch(id) {
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < 15000) return hit.p;
    const p = loadTeam(id); cache.set(id, { p, at: Date.now() }); p.catch(() => cache.delete(id));
    return p;
  }
  let dashY = 0;
  async function openTeam(id, card) {
    card.classList.add("pressing");
    let data; try { data = await prefetch(id); } catch (e) { card.classList.remove("pressing"); return toast(e.message); }
    cache.delete(id);
    dashY = scrollY;
    nameCard(card);
    await morph(async () => { await teamPage(id, { data }); scrollTo(0, 0); namePage(); });
  }
  function morphBack(id) {
    namePage();                            // the old snapshot (team page) needs its two named boxes
    return morph(async () => {
      clearNames();
      draw(C, {});
      scrollTo(0, dashY);
      nameCard($(`.tbox[data-team="${id}"]`));
    }).then(() => dashboard({ quiet: true }));
  }

  // ================= DASHBOARD =================
  async function dashboard(o = {}) {
    if (!o.fromRoute && !o.quiet) router.push("teams");
    const v = $("#view"); if (!o.quiet) v.innerHTML = '<div class="spinner"></div>';
    const teams = await API.teams();
    const ids = teams.map((t) => t.id);
    const none = Promise.resolve([]);
    const [figs, tasks, msgs, mentors, mtasks, staff] = await Promise.all([API.figs(null), ids.length ? API.tasks(ids) : none, ids.length ? API.messages(ids) : none,
      ids.length ? API.teamMentors(ids) : none, ids.length ? API.mentorTasks(ids) : none, MENTOR ? API.staff().catch(() => []) : none]);
    C = { teams, figs, tasks, msgs, mentors, mtasks, staff };
    if (!$("#view") || (o.quiet && parse(router.current()) && parse(router.current()).name !== "teams")) return;
    draw(C, o);
  }

  function stub(t, D) {
    const ms = D.mentors.filter((m) => m.team_id === t.id);
    if (!ms.length) return `<div class="tstub empty"><b>No mentor yet</b><span>${ADMIN ? "Add one in Staff &amp; teams" : "An admin can add one"}</span></div>`;
    const shown = ms.slice(0, ms.length > 3 ? 2 : 3);
    return `<div class="tstub"><span class="tlab">MENTORS</span>${shown.map((m) => {
      const late = D.mtasks.filter((x) => x.team_id === t.id && x.mentor_id === m.mentor_id && isLate(x)).length;
      return `<div class="tm"><span class="tmpic">${FIG.mentor(m.look, { size: shown.length > 2 ? 56 : 78, full: true, name: m.display_name })}${late ? `<span class="late">${late} late</span>` : ""}</span><b>${esc(m.display_name.split(" ")[0])}</b></div>`;
    }).join("")}${ms.length > shown.length ? `<span class="more">+${ms.length - shown.length} more</span>` : ""}</div>`;
  }

  function draw(D, o) {
    const v = $("#view");
    const { teams, figs, tasks, msgs } = D;
    const head = MENTOR ? mentorHome(D) : `<div class="pagehead"><h2 style="flex:1">${ADMIN ? "All teams" : "My teams"} (${teams.length})</h2>
      ${ADMIN ? '<button class="btn sm" id="studio">Layer art</button><button class="btn sm w" id="annAll">Message everyone</button><button class="btn sm w" id="assign">Staff &amp; teams</button>' : ""}</div>`;
    v.innerHTML = `${head}${teams.length ? "" : `<div class="card empty">${MENTOR ? "You don't follow any team yet. Ask the admin." : "No teams are assigned to you yet. Ask the admin."}</div>`}<div class="cgrid tickets" id="boxes"></div>`;
    const boxes = $("#boxes");
    teams.forEach((t) => {
      const tf = figs.filter((f) => f.team_id === t.id), tt = tasks.filter((x) => x.team_id === t.id);
      const { now, next } = nowNext(tt); const unread = msgs.filter((m) => m.team_id === t.id && !m.reply).length;
      const b = h(`<button class="tbox ticket" data-team="${t.id}"><div class="tmain"><div class="th"><span class="num">${t.id}</span><div style="flex:1;min-width:0"><div style="font-family:var(--display);font-size:20px;line-height:1.1">${esc(teamTitle(t))}</div><div class="muted">${esc(t.slot)}</div></div>${unread ? `<span class="badge-n">${unread} new</span>` : ""}</div>
        <div class="figs lay" data-layer="emergent" ${G.UI.layerBg("emergent")}>${tf.length ? tf.map((f) => FIG.render(f.look, { size: 74, seed: f.username, label: f.display_name })).join("") : '<span class="muted" style="align-self:center;padding-bottom:20px;color:#cde">No Mini Figure yet</span>'}</div>
        <div class="muted" style="font-size:13px">${tf.map((f) => esc(f.display_name)).join(" · ")}</div>
        <div class="pbar"><i style="width:${progressPct(t)}%"></i></div>
        <div class="line"><b>Now</b>${now ? esc(now.title) + (now.status === "doing" ? " (working on it)" : "") : "—"}</div><div class="line"><b>Next</b>${next ? esc(next.title) : "—"}</div></div>
        ${stub(t, D)}<i class="notch t" aria-hidden="true"></i><i class="notch b" aria-hidden="true"></i></button>`);
      b.onpointerdown = () => prefetch(t.id);
      b.onclick = () => openTeam(t.id, b);
      boxes.append(b);
    });
    if (MENTOR) wireMentorHome(D);
    if (ADMIN) {
      $("#studio").onclick = () => openArt();
      $("#annAll").onclick = () => {
        const f = h('<div><label class="field"><span>Message to every Mini Figure</span><textarea class="input" name="b" maxlength="1000"></textarea></label></div>');
        modal("Announcement for everyone", f, [{ t: "Cancel", cls: "w" }, { t: "Post", cls: "g", fn: async () => { const b = $("[name=b]", f).value.trim(); if (!b) throw new Error("Write something first"); await API.postAnnouncement(null, b); toast("Posted to everyone"); } }]);
      };
      $("#assign").onclick = () => assignView();
    }
  }

  // ================= MENTOR HOME =================
  function mentorHome(D) {
    const mine = D.mtasks.filter((x) => x.mentor_id === ME.id);
    const open = mine.filter((x) => x.status !== "done");
    const week = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    const late = open.filter(isLate).length, due = open.filter((x) => x.due_on && !isLate(x) && x.due_on <= week).length;
    const waiting = D.msgs.filter((m) => m.kind === "question" && !m.reply).length;
    const list = open.slice().sort((a, b) => (isLate(b) - isLate(a)) || String(a.due_on || "9").localeCompare(String(b.due_on || "9")));
    return `<section class="mhome"><div class="mhi"><span class="mepic">${FIG.mentor(ME.look, { size: 96, full: true, name: ME.display_name })}</span><div><h2>Hi, ${esc(ME.display_name.split(" ")[0])}</h2>
        <span class="mtag">Mentor · ${D.teams.length} team${D.teams.length === 1 ? "" : "s"}</span></div></div>
      <div class="mcounts"><div><b>${due}</b><span>due this week</span></div><div class="${late ? "bad" : ""}"><b>${late}</b><span>overdue</span></div><div class="q"><b>${waiting}</b><span>question${waiting === 1 ? "" : "s"} waiting</span></div></div></section>
      <h2 class="mh2">My tasks from coaches</h2><div class="mtlist" id="mtasks">${list.length ? list.map((x) => mtaskCard(x, D, true)).join("") : '<div class="card empty">No tasks right now. Your coach will add them here.</div>'}</div>
      <h2 class="mh2">My teams</h2>`;
  }
  function personName(id, D) {
    if (id === ME.id) return "you";
    const m = (D.mentors || []).find((x) => x.mentor_id === id); if (m) return m.display_name;
    const s = (D.staff || []).find((x) => x.id === id); return s ? s.display_name : "a coach";
  }
  function mtaskCard(x, D, showTeam) {
    const t = D.teams ? D.teams.find((y) => y.id === x.team_id) : null;
    const own = x.mentor_id === ME.id;
    return `<article class="mtask ${isLate(x) ? "late" : ""} ${x.status}" data-mt="${x.id}"><div class="mtop"><span class="due">${esc(dueText(x))}</span>${showTeam && t ? `<span class="muted">${esc(teamTitle(t))}</span>` : ""}</div>
      <b class="tt">${esc(x.title)}</b>${x.details ? `<span class="td">${esc(x.details)}</span>` : ""}
      <span class="muted mfrom">${MENTOR ? "From " + esc(personName(x.created_by, D)) : esc(personName(x.mentor_id, D))}${x.note ? ` · note: “${esc(x.note)}”` : ""}</span>
      ${own && MENTOR ? `<div class="acts">${x.status === "todo" ? '<button class="btn sm w" data-s="doing">Start ▶</button>' : ""}${x.status !== "done" ? '<button class="btn sm g" data-s="done">Done ✓</button>' : '<button class="btn sm w" data-s="todo">Not done</button>'}<button class="btn sm w" data-n="1">${x.note ? "Edit note" : "Add a note"}</button></div>` : ""}
      ${!MENTOR ? '<div class="acts"><button class="btn sm w" data-e="1">Edit</button></div>' : ""}</article>`;
  }
  function wireMentorTasks(box, D, redraw) {
    $$("[data-mt]", box).forEach((el) => {
      const x = D.mtasks.find((y) => y.id === +el.dataset.mt); if (!x) return;
      $$("[data-s]", el).forEach((b) => (b.onclick = async (e) => { e.stopPropagation(); b.disabled = true; try { await API.setMentorTask(x.id, b.dataset.s); toast(b.dataset.s === "done" ? "Done! Your coach will see it." : "Saved"); await redraw(); } catch (er) { toast(er.message); b.disabled = false; } }));
      const nb = $("[data-n]", el); if (nb) nb.onclick = (e) => {
        e.stopPropagation();
        const f = h(`<div><label class="field"><span>A short note for your coach</span><textarea class="input" name="n" maxlength="500">${esc(x.note || "")}</textarea></label></div>`);
        modal("Note", f, [{ t: "Cancel", cls: "w" }, { t: "Save", cls: "g", fn: async () => { await API.setMentorTask(x.id, x.status, $("[name=n]", f).value.trim()); toast("Saved"); await redraw(); } }]);
      };
      const eb = $("[data-e]", el); if (eb) eb.onclick = (e) => { e.stopPropagation(); mentorTaskForm(x.team_id, D, x, redraw); };
    });
  }
  function wireMentorHome(D) { wireMentorTasks($("#mtasks"), D, () => dashboard({ quiet: true })); }

  // coach/admin: give a mentor a task, or edit one
  function mentorTaskForm(teamId, D, x, redraw) {
    const ms = D.mentors.filter((m) => m.team_id === teamId);
    if (!ms.length) return toast("This team has no mentor yet");
    const f = h(`<div><label class="field"><span>Mentor</span><select class="input" name="m">${ms.map((m) => `<option value="${m.mentor_id}" ${x && x.mentor_id === m.mentor_id ? "selected" : ""}>${esc(m.display_name)}</option>`).join("")}</select></label>
      <label class="field"><span>Task</span><input class="input" name="t" maxlength="140" value="${esc(x ? x.title : "")}" placeholder="Check the lifting platform is finished"></label>
      <label class="field"><span>Details (optional)</span><textarea class="input" name="d" maxlength="1000">${esc(x ? x.details : "")}</textarea></label>
      <label class="field"><span>Due (optional)</span><input class="input" name="due" type="date" value="${esc(x && x.due_on ? x.due_on : "")}"></label>
      <p class="muted" style="margin:0">Only the mentor, coaches and admins see this. Kids never do.</p></div>`);
    const read = () => { const title = $("[name=t]", f).value.trim(); if (!title) throw new Error("Write the task"); return { mentor_id: $("[name=m]", f).value, title, details: $("[name=d]", f).value.trim(), due_on: $("[name=due]", f).value || null }; };
    const btns = [{ t: "Cancel", cls: "w" }];
    if (x) btns.push({ t: "Delete", cls: "r", fn: async () => { if (await confirmBox("Delete this task?", esc(x.title), "Delete", "r")) { await API.deleteMentorTask(x.id); toast("Deleted"); await redraw(); } } });
    btns.push({ t: x ? "Save" : "Give task", cls: "g", fn: async () => { const d = read(); if (x) await API.updateMentorTask(x.id, d); else await API.addMentorTask(Object.assign({ team_id: teamId }, d)); toast(x ? "Saved" : "Task sent to the mentor"); await redraw(); } });
    modal(x ? "Edit mentor task" : "Give a mentor a task", f, btns);
  }

  // ================= ADMIN: staff & teams =================
  async function assignView(o = {}) {
    if (!o.fromRoute) router.push("staff");
    const v = $("#view"); v.innerHTML = '<div class="spinner"></div>';
    const [staff, tc, figs, teams, tm] = await Promise.all([API.staff(), API.teamCoaches(), API.figs(null), API.teams(), API.mentorLinks()]);
    const coaches = staff.filter((s) => s.role === "coach" || s.role === "admin");
    const mentors = staff.filter((s) => s.role === "mentor");
    const grid = (people, links, key, what) => `<table class="plain"><thead><tr><th>Team</th>${people.map((c) => `<th>${esc(c.display_name)}</th>`).join("")}</tr></thead><tbody>
      ${teams.map((t) => `<tr><td><b>${t.id}</b> ${esc(t.name || "")}</td>${people.map((c) => `<td><input type="checkbox" aria-label="${esc(c.display_name)} ${what} team ${t.id}" data-t="${t.id}" data-${key}="${c.id}" ${links.some((x) => x.team_id === t.id && x[key === "c" ? "coach_id" : "mentor_id"] === c.id) ? "checked" : ""}></td>`).join("")}</tr>`).join("")}</tbody></table>`;
    v.innerHTML = `<button class="btn sm w back" id="bk">◀ All teams</button><h2 style="margin-bottom:12px">Staff &amp; teams</h2>
      <div class="card" style="overflow:auto;margin-bottom:16px"><h3>Who coaches which team</h3><p class="muted">Tick a box to give a coach a team. Coaches only see the teams ticked for them.</p>${grid(coaches, tc, "c", "coaches")}</div>
      <div class="card mentorgrid" style="overflow:auto;margin-bottom:16px"><h3>Who mentors which team</h3><p class="muted">Mentors follow the teams ticked for them. A team can have several mentors, and a mentor can follow several teams.</p>
        ${mentors.length ? grid(mentors, tm, "m", "mentors") : '<p class="muted">No mentor accounts yet.</p>'}</div>
      ${mentors.length ? `<div class="card" style="margin-bottom:16px"><h3>Mentor pictures</h3><p class="muted">Each mentor gets their own ranger. Pictures already taken are marked.</p><div class="rpick">
        ${mentors.map((m) => `<div class="rrow">${FIG.mentor(m.look, { size: 56, name: m.display_name })}<b>${esc(m.display_name)}</b><select class="input" data-r="${m.id}" aria-label="Picture for ${esc(m.display_name)}"><option value="">No picture yet</option>${FIG.RANGERS.map(([k, n]) => `<option value="${k}" ${m.look && m.look.ranger === k ? "selected" : ""}>${n}${mentors.some((o) => o.id !== m.id && o.look && o.look.ranger === k) ? " (taken)" : ""}</option>`).join("")}</select></div>`).join("")}</div></div>` : ""}
      <div class="card"><h3>Mini Figures' teams</h3><table class="plain"><thead><tr><th>Mini Figure</th><th>Username</th><th>Team</th></tr></thead><tbody>
      ${figs.map((f) => `<tr><td>${esc(f.display_name)}</td><td>${esc(f.username)}</td><td><select class="input" style="min-height:40px;padding:6px" data-f="${f.id}">${teams.map((t) => `<option value="${t.id}" ${t.id === f.team_id ? "selected" : ""}>Team ${t.id}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table></div>`;
    $("#bk").onclick = () => toTeams();
    $$("input[data-c]", v).forEach((cb) => (cb.onchange = async () => { try { await API.setCoach(+cb.dataset.t, cb.dataset.c, cb.checked); toast("Saved"); } catch (e) { cb.checked = !cb.checked; toast(e.message); } }));
    $$("input[data-m]", v).forEach((cb) => (cb.onchange = async () => { try { await API.setMentor(+cb.dataset.t, cb.dataset.m, cb.checked); toast("Saved"); } catch (e) { cb.checked = !cb.checked; toast(e.message); } }));
    $$("select[data-r]", v).forEach((s) => (s.onchange = async () => { try { await API.setRanger(s.dataset.r, s.value); toast("Picture saved"); assignView({ fromRoute: true }); } catch (e) { toast(e.message); } }));
    $$("select[data-f]", v).forEach((s) => (s.onchange = async () => { try { await API.moveFig(s.dataset.f, +s.value); toast("Moved to Team " + s.value); } catch (e) { toast(e.message); } }));
  }

  // ================= TEAM PAGE =================
  async function loadTeam(id) {
    const none = Promise.resolve([]);
    const [team, figs, tasks, kids, ann, msgs, lib, mentors, mtasks, checkins, notes, staff] = await Promise.all([API.team(id), API.figs(id), API.tasks(id), API.kids(id), API.announcements(id), API.messages(id), API.library(id),
      API.teamMentors([id]), API.mentorTasks([id]), API.checkins(id), API.kidNotes(id), API.staff().catch(() => [])]);
    return { team, figs, tasks, kids, ann, msgs, lib, mentors, mtasks, checkins, notes, staff };
  }

  async function teamPage(id, o = {}) {
    if (!o.fromRoute && !o.quiet) router.push("team/" + id);
    const v = $("#view"); if (!o.quiet && !o.data) v.innerHTML = '<div class="spinner"></div>';
    function heroInner() {
      return `<div class="row"><span class="num">${id}</span>
        ${team.logo_url ? `<img class="tlogo" src="${esc(team.logo_url)}" alt="">` : ""}<span class="tname">${esc(teamTitle(team))}</span><span class="slot">📅 ${esc(team.slot)}</span></div>${G.UI.layerTag("emergent", true)}`;
    }
    const D = o.data || await loadTeam(id);
    let { team, figs, tasks, kids, ann, msgs, lib } = D;
    D.teams = [team].filter(Boolean);
    if (!team) { v.innerHTML = '<div class="err">You can\'t open this team.</div>'; return; }
    if (o.quiet && parse(router.current()) && parse(router.current()).id !== id) return;
    ann = ann.filter((a) => a.team_id === id);
    const coachMode = !MENTOR;
    v.innerHTML = `<button class="btn sm w back" id="bk">◀ ${MENTOR ? "My teams" : "All teams"}</button>
      <section class="teamhero lay card" id="thero" data-layer="emergent" ${G.UI.layerBg("emergent")} style="padding:16px;margin-bottom:16px">${heroInner()}</section>
      <section class="card mcard" id="mentors"></section>
      <div class="grid" style="gap:16px">
        <div class="card"><h3>Mini Figures</h3><div class="figrow" id="figs"></div></div>
        <div class="card"><h3 style="flex-wrap:wrap"><span style="flex:1">${coachMode ? "Task queue" : "Kids' task tower"}</span>${coachMode ? '<button class="btn sm g" id="addT">+ Add task</button>' : '<span class="pill">view only</span>'}</h3>
          <p class="muted" style="margin-top:-4px">${coachMode ? "Level 1 is done first. Tasks on the same level can be done at the same time. Use ▲▼ to move a task between levels." : "The kids and their coach move these tasks. You can follow along here."}</p><div id="tw"></div></div>
        <div class="grid g2">
          <div class="card"><h3>Progress</h3><div id="prog"></div></div>
          ${coachMode ? '<div class="card"><h3>Team name & logo</h3><div id="ident"></div></div>' : ""}
          <div class="card"><h3>Announcements</h3><div id="ann"></div></div>
          <div class="card"><h3>Questions & feedback</h3><div id="msgs"></div></div>
        </div>
        <div class="card"><h3 style="flex-wrap:wrap"><span style="flex:1">Ideas library</span>${coachMode || MENTOR ? '<button class="btn sm g" id="addIdea">+ Idea for the team</button>' : ""}</h3><div id="lib"></div></div>
        <div class="card"><h3 style="flex-wrap:wrap"><span style="flex:1">Team photos</span>${coachMode || MENTOR ? '<button class="btn sm g" id="addPhoto">+ Add a photo</button>' : ""}</h3><div id="photos"></div></div>
        <div class="card"><h3 id="kidh">Team members (${kids.length})</h3><div id="kids"></div></div>
      </div>`;
    $("#bk").onclick = () => toTeams(id);

    // --- mentors: who they are, their tasks, check-ins ---
    const mc = $("#mentors");
    const drawMentors = async (reload) => {
      if (reload) [D.mentors, D.mtasks, D.checkins] = await Promise.all([API.teamMentors([id]), API.mentorTasks([id]), API.checkins(id)]);
      if (!mc.isConnected) return;
      const ms = D.mentors;
      const tiles = ms.length ? `<div class="mtiles">${ms.map((m) => {
        const mine = D.mtasks.filter((x) => x.mentor_id === m.mentor_id), late = mine.filter(isLate).length, open = mine.filter((x) => x.status !== "done").length;
        return `<div class="mtile">${FIG.mentor(m.look, { size: 52, name: m.display_name })}<div><b>${esc(m.display_name)}${m.mentor_id === ME.id ? " (you)" : ""}</b><span class="${late ? "mbad" : "mok"}">${late ? late + " overdue" : open ? open + " open" : "all done"}</span></div></div>`;
      }).join("")}</div>` : `<p class="mnone">No mentor follows this team yet.${ADMIN ? ' <button class="link" id="addMentor">Add one in Staff &amp; teams</button>' : " An admin can add one."}</p>`;
      const shownTasks = MENTOR ? D.mtasks.filter((x) => x.mentor_id === ME.id) : D.mtasks;
      const tasksBox = `<div class="minner"><div class="mhead"><b>${MENTOR ? "My tasks for this team" : "Mentor tasks"}</b>${coachMode && ms.length ? '<button class="btn sm g" id="giveT">Give a task</button>' : ""}</div>
        <div class="mtlist">${shownTasks.length ? shownTasks.slice().sort((a, b) => (a.status === "done") - (b.status === "done") || (isLate(b) - isLate(a))).map((x) => mtaskCard(x, D, false)).join("") : `<p class="muted" style="margin:0">${MENTOR ? "No tasks from your coach for this team." : ms.length ? "No mentor tasks yet." : ""}</p>`}</div>
        <span class="muted kidsnever">Kids never see these.</span></div>`;
      const ciBox = `<div class="minner" id="checkins"><div class="mhead"><b>Check-ins</b><button class="btn sm d" id="addCi">Add a check-in</button></div>
        ${D.checkins.length ? D.checkins.map((c) => `<div class="ci"><span class="muted">${ago(c.created_at)} · ${esc(personName(c.author_id, D))}</span><span>${esc(c.body)}</span>${c.author_id === ME.id || coachMode ? `<button class="link" data-dci="${c.id}">delete</button>` : ""}</div>`).join("") : '<p class="muted" style="margin:0">After a session, write a few lines: what the team did, what is blocking them, how they felt.</p>'}</div>`;
      mc.innerHTML = `<h3>Mentors</h3>${tiles}${ms.length || coachMode ? tasksBox : ""}${ciBox}`;
      const am = $("#addMentor", mc); if (am) am.onclick = () => assignView();
      const gt = $("#giveT", mc); if (gt) gt.onclick = () => mentorTaskForm(id, D, null, () => drawMentors(true));
      wireMentorTasks(mc, D, () => drawMentors(true));
      $("#addCi", mc).onclick = () => {
        const f = h('<div><label class="field"><span>Check-in</span><textarea class="input" name="b" maxlength="1000" placeholder="Platform frame done, stuck on the motor. The team led well."></textarea></label><p class="muted" style="margin:0">Coaches and this team\'s mentors see check-ins. Kids don\'t.</p></div>');
        modal("Add a check-in", f, [{ t: "Cancel", cls: "w" }, { t: "Save", cls: "g", fn: async () => { const b = $("[name=b]", f).value.trim(); if (!b) throw new Error("Write something first"); await API.addCheckin(id, b); toast("Check-in saved"); await drawMentors(true); } }]);
      };
      $$("[data-dci]", mc).forEach((b) => (b.onclick = async () => { if (await confirmBox("Delete this check-in?", "", "Delete", "r")) { await API.deleteCheckin(+b.dataset.dci); drawMentors(true); } }));
    };
    drawMentors(false);

    // --- internal notes about a kid (Mini Figure or team member); kids never see them ---
    const noteCount = (key, val) => D.notes.filter((n) => n[key] === val).length;
    function openNotes(target, name) {
      const key = target.minifig_id ? "minifig_id" : "kid_id", val = target.minifig_id || target.kid_id;
      const box = h(`<div class="notes"><p class="lockline">🔒 Internal: only this team's coaches, mentors and admins see these. ${esc(name)} never does.</p>
        <label class="field"><span>New note</span><textarea class="input" name="b" maxlength="600" placeholder="Built the gearbox on their own and explained it to the team."></textarea></label><div class="nl"></div></div>`);
      const list = () => {
        const mine = D.notes.filter((n) => n[key] === val);
        $(".nl", box).innerHTML = mine.length ? mine.map((n) => `<div class="note"><span>${esc(n.body)}</span><div class="nm"><span class="muted">${esc(personName(n.author_id, D))}${D.mentors.some((m) => m.mentor_id === n.author_id) ? " (mentor)" : ""} · ${ago(n.created_at)}</span>${n.author_id === ME.id || coachMode ? `<button class="btn sm w rm" data-rn="${n.id}">Remove</button>` : ""}</div></div>`).join("") : '<p class="muted">No notes yet.</p>';
        $$("[data-rn]", box).forEach((b) => (b.onclick = async () => { try { await API.deleteKidNote(+b.dataset.rn); D.notes = D.notes.filter((n) => n.id !== +b.dataset.rn); list(); refreshCounts(); toast("Removed"); } catch (e) { toast(e.message); } }));
      };
      list();
      modal("Notes about " + name, box, [{ t: "Close", cls: "w" }, { t: "Save note", cls: "d", keep: true, fn: async () => {
        const ta = $("[name=b]", box), b = ta.value.trim(); if (!b) throw new Error("Write the note first");
        const row = await API.addKidNote(Object.assign({ team_id: id }, target), b); D.notes.unshift(row); ta.value = ""; list(); refreshCounts(); toast("Note saved");
        return false;
      } }], { wide: true });
    }
    function refreshCounts() {
      $$("[data-notes-f]").forEach((b) => (b.textContent = "Notes (" + noteCount("minifig_id", b.dataset.notesF) + ")"));
      $$("[data-notes-k]").forEach((b) => { const n = noteCount("kid_id", +b.dataset.notesK); b.textContent = n ? "📝 " + n : "📝"; });
    }

    // --- mini figures ---
    const fr = $("#figs");
    const drawFigs = async (reload) => {
    if (reload) figs = await API.figs(id);
    fr.innerHTML = "";
    if (!figs.length) fr.innerHTML = '<p class="muted">No Mini Figure on this team yet.</p>';
    figs.forEach((f) => {
      const c = h(`<div class="figcard"><div class="night figbox">${FIG.render(f.look, { size: 80, seed: f.username, label: f.display_name })}</div><div style="flex:1;min-width:0"><div style="font-family:var(--display);font-size:19px">${esc(f.display_name)}</div>
        <div class="muted">@${esc(f.username)} ${f.must_change_pw && coachMode ? '· <span style="color:#B3242A">hasn\'t set a password yet</span>' : ""}</div>
        <div class="acts" style="margin-top:6px">${coachMode ? '<button class="btn sm w" data-a="pw">New password</button>' : ""}<button class="btn sm w" data-notes-f="${f.id}">Notes (${noteCount("minifig_id", f.id)})</button></div></div></div>`);
      $("[data-notes-f]", c).onclick = () => openNotes({ minifig_id: f.id }, f.display_name);
      if (coachMode) $("[data-a=pw]", c).onclick = () => {
        const p = tempPw();
        const fm = h(`<div><p>Give <b>${esc(f.display_name)}</b> a new temporary password. They will have to change it when they sign in.</p><label class="field"><span>Temporary password</span><input class="input" name="p" value="${p}"></label></div>`);
        modal("New password", fm, [{ t: "Cancel", cls: "w" }, { t: "Set password", cls: "r", fn: async () => {
          const pw = $("[name=p]", fm).value.trim(); await API.resetPassword(f.id, pw);
          modal("Done", `<p>Tell ${esc(f.display_name)}:</p><p style="font-size:20px">Username: <b>${esc(f.username)}</b><br>Password: <b>${esc(pw)}</b></p>`, [{ t: "OK", cls: "g" }], { noFocus: true }); drawFigs(true);
        } }]);
      };
      fr.append(c);
    });
    };
    drawFigs(false);

    // --- tasks ---
    const taskForm = (t) => {
      const lbl = t && !API.LABELS.includes(t.label) ? "other" : t ? t.label : "model";
      const fm = h(`<div><label class="field"><span>Task</span><input class="input" name="t" maxlength="140" value="${esc(t ? t.title : "")}"></label>
        <label class="field"><span>Details</span><textarea class="input" name="d" maxlength="1000">${esc(t ? t.details : "")}</textarea></label>
        <div class="grid g2" style="gap:10px"><label class="field"><span>Label</span><select class="input" name="l">${API.LABELS.map((l) => `<option ${l === lbl ? "selected" : ""}>${l}</option>`).join("")}<option value="other" ${lbl === "other" ? "selected" : ""}>other…</option></select></label>
        <label class="field"><span>Level (1 = first)</span><input class="input" name="p" type="number" min="1" max="20" value="${t ? t.priority : Math.max(1, ...tasks.filter((x) => x.status !== "done").map((x) => x.priority))}"></label></div>
        <label class="field ol ${lbl === "other" ? "" : "hidden"}"><span>Other label</span><input class="input" name="o" maxlength="30" value="${esc(t && lbl === "other" ? t.label : "")}"></label></div>`);
      $("[name=l]", fm).onchange = (e) => $(".ol", fm).classList.toggle("hidden", e.target.value !== "other");
      const read = () => {
        const title = $("[name=t]", fm).value.trim(); if (!title) throw new Error("Write the task");
        let label = $("[name=l]", fm).value; if (label === "other") { label = $("[name=o]", fm).value.trim().toLowerCase(); if (!label) throw new Error("Type the label"); }
        const priority = Math.min(20, Math.max(1, parseInt($("[name=p]", fm).value, 10) || 1));
        return { title, details: $("[name=d]", fm).value.trim(), label, priority };
      };
      const btns = [{ t: "Cancel", cls: "w" }];
      if (t) btns.push({ t: "Delete", cls: "r", fn: async () => { if (await confirmBox("Delete task?", esc(t.title), "Delete", "r")) { await API.deleteTask(t.id); drawTasks(true); } } });
      btns.push({ t: t ? "Save" : "Add task", cls: "g", fn: async () => { const d = read(); if (t) await API.updateTask(t.id, d); else await API.addTask(Object.assign({ team_id: id }, d)); toast("Saved"); drawTasks(true); } });
      modal(t ? "Edit task" : "New task", fm, btns);
    };
    if (coachMode) $("#addT").onclick = () => taskForm(null);
    const tw = $("#tw");
    const drawTasks = async (reload) => {
      if (reload) tasks = await API.tasks(id);
      tw.innerHTML = "";
      tw.append(tower(tasks, coachMode ? {
        coach: true,
        onMove: async (t, d) => { try { await API.updateTask(t.id, { priority: Math.min(20, Math.max(1, t.priority + d)) }); drawTasks(true); } catch (e) { toast(e.message); } },
        onEdit: taskForm,
        onStatus: async (t, s) => { try { await API.updateTask(t.id, { status: s }); drawTasks(true); } catch (e) { toast(e.message, 3500); } }
      } : {}));
    };
    drawTasks(false);

    // --- progress (coaches and the team's mentors) ---
    const prog = JSON.parse(JSON.stringify(team.progress || []));
    const pr = $("#prog");
    const drawProg = () => {
      pr.innerHTML = prog.map((p, i) => `<div class="chk"><input type="checkbox" data-i="${i}" ${p.done ? "checked" : ""} id="pg${i}"><label for="pg${i}" style="flex:1">${esc(p.k)}</label><button class="btn sm w" data-x="${i}" aria-label="Remove ${esc(p.k)}">✕</button></div>`).join("") +
        `<div style="display:flex;gap:8px;margin-top:8px"><input class="input" id="newStep" placeholder="Add a step (e.g. Team poster)" maxlength="40"><button class="btn sm" id="addStep">Add</button></div><button class="btn g" id="saveProg" style="margin-top:12px">Save progress</button>`;
      $$("[data-i]", pr).forEach((cb) => (cb.onchange = () => (prog[cb.dataset.i].done = cb.checked)));
      $$("[data-x]", pr).forEach((b) => (b.onclick = () => { prog.splice(+b.dataset.x, 1); drawProg(); }));
      $("#addStep").onclick = () => { const k = $("#newStep").value.trim(); if (k) { prog.push({ k, done: false }); drawProg(); } };
      $("#saveProg").onclick = async () => { try { if (MENTOR) await API.setProgress(id, prog); else await API.updateTeam(id, { progress: prog }); toast("Progress saved"); } catch (e) { toast(e.message); } };
    };
    drawProg();

    // --- identity (coaches only) ---
    const idt = $("#ident");
    const drawIdent = () => {
    idt.innerHTML = `<label class="field"><span>Team name</span><input class="input" id="tn" maxlength="40" value="${esc(team.name || "")}" placeholder="Still Team ${id}"></label>
      <label class="chk"><input type="checkbox" id="tnp" ${team.name_public ? "checked" : ""}> Show the name to everyone (when it's final)</label>
      <div style="display:flex;align-items:center;gap:12px;margin:8px 0">${team.logo_url ? `<img src="${esc(team.logo_url)}" alt="Team logo" style="width:72px;height:72px;border-radius:16px;border:3px solid var(--ink);object-fit:cover">` : '<span class="muted">No logo yet</span>'}
      <label class="btn sm w" style="cursor:pointer">Upload logo<input type="file" id="lf" accept="image/*" hidden></label></div>
      <label class="chk"><input type="checkbox" id="tlp" ${team.logo_public ? "checked" : ""}> Show the logo to everyone</label>
      <button class="btn g" id="saveId" style="margin-top:8px">Save</button>`;
    let newLogo = null;
    $("#lf").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { toast("Uploading…"); newLogo = await API.uploadLogo(id, f); toast("Logo uploaded. Press Save."); } catch (x) { toast(x.message); } };
    $("#saveId").onclick = async () => {
      const patch = { name: $("#tn").value.trim() || null, name_public: $("#tnp").checked, logo_public: $("#tlp").checked };
      if (newLogo) patch.logo_url = newLogo;
      try { await API.updateTeam(id, patch); toast("Saved"); team = (await API.team(id)) || team; $("#thero").innerHTML = heroInner(); drawIdent(); } catch (e) { toast(e.message); }
    };
    };
    if (coachMode) drawIdent();

    // --- announcements (mentors read them) ---
    const an = $("#ann");
    const drawAnn = async (reload) => {
    if (reload) ann = (await API.announcements(id)).filter((a) => a.team_id === id);
    an.innerHTML = (coachMode ? `<label class="field"><span>New announcement for this team</span><textarea class="input" id="anb" maxlength="1000" placeholder="Bring 2 model ideas next session."></textarea></label><button class="btn sm y" id="anp">Post 📣</button>` : "") + `<div style="margin-top:12px">
      ${ann.length ? ann.map((a) => `<div class="ann"><div class="meta">${ago(a.created_at)}${coachMode ? ` <button class="link" data-del="${a.id}">delete</button>` : ""}</div>${esc(a.body)}</div>`).join("") : '<p class="muted">No announcements yet.</p>'}</div>`;
    if (!coachMode) return;
    $("#anp").onclick = async () => { const b = $("#anb").value.trim(); if (!b) return; try { await API.postAnnouncement(id, b); toast("Posted"); drawAnn(true); } catch (e) { toast(e.message); } };
    $$("[data-del]", an).forEach((b) => (b.onclick = async () => { await API.deleteAnnouncement(+b.dataset.del); drawAnn(true); }));
    };
    drawAnn(false);

    // --- messages (coaches and mentors answer) ---
    const ms = $("#msgs");
    const drawMsgs = async (reload) => {
    if (reload) msgs = await API.messages(id);
    ms.innerHTML = msgs.length ? "" : '<p class="muted">No questions yet.</p>';
    msgs.forEach((m) => {
      const who = figs.find((f) => f.id === m.author_id);
      const by = m.reply && m.replied_by ? personName(m.replied_by, D) : "";
      const d = h(`<div class="msg"><span class="pill">${m.kind === "question" ? "❓ Question" : "💭 Feedback"}</span> <b>${esc(who ? who.display_name : "")}</b> <span class="muted">${ago(m.created_at)}</span>
        <div style="font-weight:700;margin-top:6px;white-space:pre-wrap">${esc(m.body)}</div>${m.reply ? `<div class="reply">${esc(m.reply)}${by ? `<span class="muted by"> · ${esc(by)}</span>` : ""}</div>` : ""}
        <div style="display:flex;gap:8px;margin-top:8px"><input class="input" placeholder="${m.reply ? "Change reply" : "Reply…"}" maxlength="1000" style="min-height:42px"><button class="btn sm">Send</button></div></div>`);
      $("button", d).onclick = async () => { const r = $("input", d).value.trim(); if (!r) return; try { await API.reply(m.id, r); toast("Replied"); drawMsgs(true); } catch (e) { toast(e.message); } };
      ms.append(d);
    });
    };
    drawMsgs(false);

    // --- library ---
    const lb = $("#lib");
    const drawLib = async (reload) => {
      if (reload) lib = await API.library(id);
      const tabs = [["idea", "💡 Model ideas"], ["coach_idea", "🎓 Coach ideas"]];
      if (!tabs.some(([k]) => k === libTab)) libTab = "idea";
      lb.innerHTML = `<div class="tabs">${tabs.map(([k, t]) => `<button class="tab ${libTab === k ? "on" : ""}" data-l="${k}">${t} (${lib.filter((i) => i.section === k).length})</button>`).join("")}</div>`;
      $$("[data-l]", lb).forEach((b) => (b.onclick = () => { libTab = b.dataset.l; drawLib(); }));
      lb.append(await libraryGrid(lib.filter((i) => i.section === libTab), (it, url) => openItem(it, url, coachMode || (MENTOR && it.added_by === ME.id), async (x) => { await API.deleteLibrary(x); toast("Deleted"); drawLib(true); }, () => drawLib(true))));
    };
    drawLib();
    if (coachMode || MENTOR) $("#addIdea").onclick = () => addItemModal(id, "coach_idea", () => drawLib(true));

    // --- team photos (separate library) ---
    const pb = $("#photos");
    const drawPhotos = async (items) => {
      if (!pb.isConnected) return;
      items = items || (await API.library(id)).filter((i) => i.section === "photo");
      const g = await libraryGrid(items, (it, url) => openItem(it, url, coachMode || (MENTOR && it.added_by === ME.id), async (x) => { await API.deleteLibrary(x); toast("Deleted"); drawPhotos(); }));
      pb.innerHTML = ""; pb.append(g);
    };
    const photosDone = drawPhotos(lib.filter((i) => i.section === "photo"));
    if (coachMode || MENTOR) $("#addPhoto").onclick = () => addItemModal(id, "photo", () => drawPhotos());

    // --- kids ---
    const kd = $("#kids");
    const drawKids = async (reload) => {
    if (reload) kids = await API.kids(id);
    $("#kidh").textContent = `Team members (${kids.length})`;
    kd.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${kids.map((k) => `<span class="pill">${esc(k.name)} <button class="link kn" data-notes-k="${k.id}" aria-label="Notes about ${esc(k.name)}">${noteCount("kid_id", k.id) ? "📝 " + noteCount("kid_id", k.id) : "📝"}</button>${coachMode ? ` <button class="link" style="padding:0 2px;text-decoration:none" data-k="${k.id}" aria-label="Remove ${esc(k.name)}">✕</button>` : ""}</span>`).join("")}</div>
      ${coachMode ? '<div style="display:flex;gap:8px"><input class="input" id="nk" placeholder="Add a kid\'s name" maxlength="80"><button class="btn sm" id="ak">Add</button></div>' : ""}`;
    $$("[data-notes-k]", kd).forEach((b) => (b.onclick = () => { const k = kids.find((x) => x.id === +b.dataset.notesK); if (k) openNotes({ kid_id: k.id }, k.name); }));
    if (!coachMode) return;
    $$("[data-k]", kd).forEach((b) => (b.onclick = async () => { if (await confirmBox("Remove from team?", "", "Remove", "r")) { await API.removeKid(+b.dataset.k); drawKids(true); } }));
    $("#ak").onclick = async () => { const n = $("#nk").value.trim(); if (!n) return; await API.addKid(id, n); drawKids(true); };
    };
    drawKids(false);
    if (!o.data) await photosDone;       // during a morph the photos fill in on their own
  }

  // the Mentor Room is still closed (waiting room): no saved copy of an older screen may flash on reload
  G.COACH = { start, waiting: () => G.HUB_MODE === "mentor" && Date.now() < MENTORS_OPEN_AT };
})(window);
