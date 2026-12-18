/* Mini Figures Hub — data layer. window.API is either the Supabase backend or an in-browser demo (?demo=1). */
(function (G) {
  const CFG = G.HUB_CONFIG || {};
  const DOMAIN = "hub.minifigures.example";
  const LABELS = ["core values", "poster", "model", "evaluation"];
  const errMsg = (e) => (e && (e.message || e.error_description || e.msg)) || String(e);

  // run fn over items with at most n running at once (keeps order of results)
  async function runLimited(items, n, fn) {
    const out = new Array(items.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
    }));
    return out;
  }

  // ---------------- image helper: shrink before upload ----------------
  async function shrink(file, max = 1600, q = 0.82) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    return await new Promise((res) => c.toBlob(res, "image/jpeg", q));
  }
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  // ================= SUPABASE =================
  function supaApi() {
    const sb = G.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, storageKey: "mf-hub-auth" } });
    const ok = ({ data, error }) => { if (error) throw new Error(errMsg(error)); return data; };
    let me = null;
    const api = {
      demo: false,
      async signIn(username, pw) {
        const u = String(username || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
        if (!u || !pw) throw new Error("Type your username and password");
        const { error } = await sb.auth.signInWithPassword({ email: u + "@" + DOMAIN, password: pw });
        if (error) throw new Error(/invalid/i.test(error.message) ? "Wrong username or password" : errMsg(error));
        return api.me(true);
      },
      async signOut() {
        // this device stops getting this person's phone notifications
        try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sb.rpc("remove_push_device", { p_endpoint: sub.endpoint }); } catch (e) {}
        me = null; try { sb.removeAllChannels(); } catch (e) {} await sb.auth.signOut();
      },
      async savePushDevice(sub) { const j = sub.toJSON(); ok(await sb.rpc("save_push_device", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent })); },
      async removePushDevice(endpoint) { ok(await sb.rpc("remove_push_device", { p_endpoint: endpoint })); },
      async setQuietHours(on) { const v = ok(await sb.rpc("set_quiet_hours", { p_on: !!on })); if (me) me.quiet_hours = v; return v; },
      // ---- notifications (step 3): rows are written by the database; pages only read and mark them ----
      async notifications() { const m = await api.me(); return ok(await sb.from("notifications").select("*").eq("user_id", m.id).order("created_at", { ascending: false }).limit(20)) || []; },
      async unreadCount() { const m = await api.me(); const r = await sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", m.id).is("read_at", null); if (r.error) throw r.error; return r.count || 0; },
      async markRead(ids) { if (ids.length) ok(await sb.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids)); },
      async markAllRead() { const m = await api.me(); ok(await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", m.id).is("read_at", null)); },
      // calls cb(row) the moment a new notification for this person arrives; returns a stop function
      watchNotifications(cb) {
        let ch = null, stopped = false;
        api.me().then((m) => {
          if (!m || stopped) return;
          ch = sb.channel("notif-" + m.id).on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: "user_id=eq." + m.id }, (p) => cb(p.new)).subscribe();
        });
        return () => { stopped = true; if (ch) sb.removeChannel(ch); };
      },
      async me(force) {
        if (me && !force) return me;
        const { data } = await sb.auth.getSession();
        if (!data.session) return (me = null);
        me = ok(await sb.from("profiles").select("*").eq("id", data.session.user.id).maybeSingle());
        return me;
      },
      async changePassword(pw) {
        if (!pw || pw.length < 6) throw new Error("Use at least 6 letters or numbers");
        ok(await sb.auth.updateUser({ password: pw }));
        const done = ok(await sb.rpc("password_changed"));
        if (!done) throw new Error("Pick a different password from the one you were given");
        return api.me(true);
      },
      async parade() { return ok(await sb.rpc("parade")) || []; },
      async publicTeams() { return ok(await sb.rpc("public_teams")) || []; },
      async myCoaches() { return (ok(await sb.rpc("my_coaches")) || []).map((r) => r.display_name); },
      async teams() { return ok(await sb.from("teams").select("*").order("id")); },
      async team(id) { return ok(await sb.from("teams").select("*").eq("id", id).maybeSingle()); },
      async updateTeam(id, patch) { return ok(await sb.from("teams").update(patch).eq("id", id).select().single()); },
      async kids(team) { return ok(await sb.from("team_kids").select("*").eq("team_id", team).order("name")); },
      async addKid(team, name) { return ok(await sb.from("team_kids").insert({ team_id: team, name }).select().single()); },
      async removeKid(id) { ok(await sb.from("team_kids").delete().eq("id", id)); },
      async figs(team) {
        let q = sb.from("profiles").select("*").eq("role", "minifig").order("display_name");
        if (team != null) q = q.eq("team_id", team);
        return ok(await q);
      },
      async staff() { return ok(await sb.from("profiles").select("id,username,display_name,role,look,must_change_pw").in("role", ["coach", "admin", "mentor"]).order("display_name")); },
      async teamCoaches() { return ok(await sb.from("team_coaches").select("*")); },
      async setCoach(team, coach, on) {
        if (on) ok(await sb.from("team_coaches").insert({ team_id: team, coach_id: coach }));
        else ok(await sb.from("team_coaches").delete().eq("team_id", team).eq("coach_id", coach));
      },
      // ---- mentors ----
      async teamMentors(teams) { const ids = Array.isArray(teams) ? teams : [teams]; return ids.length ? ok(await sb.rpc("team_mentor_list", { p_teams: ids })) || [] : []; },
      async myMentors() { return ok(await sb.rpc("my_mentors")) || []; },
      async mentorLinks() { return ok(await sb.from("team_mentors").select("*")); },
      async setMentor(team, mentor, on) {
        if (on) ok(await sb.from("team_mentors").upsert({ team_id: team, mentor_id: mentor }, { ignoreDuplicates: true }));
        else ok(await sb.from("team_mentors").delete().eq("team_id", team).eq("mentor_id", mentor));
      },
      async mentorTasks(teams) { const ids = Array.isArray(teams) ? teams : [teams]; return ids.length ? ok(await sb.from("mentor_tasks").select("*").in("team_id", ids).order("created_at", { ascending: false })) : []; },
      async addMentorTask(t) { const m = await api.me(); return ok(await sb.from("mentor_tasks").insert(Object.assign({}, t, { created_by: m.id })).select().single()); },
      async updateMentorTask(id, patch) { return ok(await sb.from("mentor_tasks").update(patch).eq("id", id).select().single()); },
      async deleteMentorTask(id) { ok(await sb.from("mentor_tasks").delete().eq("id", id)); },
      async setMentorTask(id, status, note) { ok(await sb.rpc("mentor_task_status", { p_id: id, p_status: status, p_note: note == null ? null : note })); },
      async checkins(team) { return ok(await sb.from("team_checkins").select("*").eq("team_id", team).order("created_at", { ascending: false }).limit(30)); },
      async addCheckin(team, body) { const m = await api.me(); return ok(await sb.from("team_checkins").insert({ team_id: team, author_id: m.id, body }).select().single()); },
      async deleteCheckin(id) { ok(await sb.from("team_checkins").delete().eq("id", id)); },
      async kidNotes(team) { return ok(await sb.from("kid_notes").select("*").eq("team_id", team).order("created_at", { ascending: false })); },
      async addKidNote(target, body) { const m = await api.me(); return ok(await sb.from("kid_notes").insert(Object.assign({ team_id: target.team_id, author_id: m.id, body }, target.minifig_id ? { minifig_id: target.minifig_id } : { kid_id: target.kid_id })).select().single()); },
      async deleteKidNote(id) { ok(await sb.from("kid_notes").delete().eq("id", id)); },
      async setProgress(team, progress) { ok(await sb.rpc("set_team_progress", { p_team: team, p_progress: progress })); },
      async setRanger(user, ranger) { ok(await sb.rpc("admin_set_ranger", { p_user: user, p_ranger: ranger || null })); },
      async moveFig(user, team) { ok(await sb.rpc("admin_set_team", { p_user: user, p_team: team })); },
      async resetPassword(user, pw) { ok(await sb.rpc("reset_password", { p_user: user, p_pw: pw })); },
      // tasks
      async tasks(team) {
        let q = sb.from("tasks").select("*").order("priority").order("created_at");
        if (Array.isArray(team)) q = q.in("team_id", team); else q = q.eq("team_id", team);
        return ok(await q);
      },
      async addTask(t) { const m = await api.me(); return ok(await sb.from("tasks").insert(Object.assign({}, t, { created_by: m.id })).select().single()); },
      async updateTask(id, patch) { return ok(await sb.from("tasks").update(patch).eq("id", id).select().single()); },
      async setTaskStatus(id, status) { ok(await sb.rpc("set_task_status", { p_task: id, p_status: status })); },
      async deleteTask(id) { ok(await sb.from("tasks").delete().eq("id", id)); },
      // library
      async library(team) { return ok(await sb.from("library").select("*").eq("team_id", team).order("created_at", { ascending: false })); },
      async addLibrary(item, file) {
        const m = await api.me();
        const row = Object.assign({ added_by: m.id }, item);
        if (file) {
          const blob = await shrink(file);
          const path = `${item.team_id}/${rid()}.jpg`;
          ok(await sb.storage.from("library").upload(path, blob, { contentType: "image/jpeg", upsert: false }));
          row.storage_path = path;
        }
        return ok(await sb.from("library").insert(row).select().single());
      },
      // one upload = one row, created the moment photos are picked; each photo is added as soon as it lands,
      // so whatever finished uploading is kept even if the app is closed mid-way
      async startPhotoBatch(team, count, title) {
        const m = await api.me();
        const row = { team_id: team, section: "photo", kind: "photo", title: title || "Photos", body: "", photos: [], photo_count: count, added_by: m.id, added_by_name: m.display_name };
        return ok(await sb.from("library").insert(row).select().single());
      },
      async uploadBatchPhoto(row, blob) {
        const path = `${row.team_id}/${rid()}.jpg`;
        ok(await sb.storage.from("library").upload(path, blob, { contentType: "image/jpeg", upsert: false }));
        const n = ok(await sb.rpc("photo_batch_add", { p_id: row.id, p_path: path }));
        return { n, path };
      },
      async setBatchTitle(id, title) { ok(await sb.rpc("photo_batch_title", { p_id: id, p_title: title || "" })); },
      async editLibrary(id, title, body, url) { return ok(await sb.rpc("edit_library", { p_id: id, p_title: title, p_body: body, p_url: url })); },
      async deleteLibrary(item) {
        const paths = [item.storage_path, ...(item.photos || [])].filter(Boolean);
        if (paths.length) await sb.storage.from("library").remove(paths);
        ok(await sb.from("library").delete().eq("id", item.id));
      },
      async photoUrls(paths) {
        if (!paths.length) return {};
        const data = ok(await sb.storage.from("library").createSignedUrls(paths, 3600));
        const out = {}; data.forEach((d) => { if (d.signedUrl) out[d.path] = d.signedUrl; }); return out;
      },
      async uploadLogo(team, file) {
        const blob = await shrink(file, 800, 0.9);
        const path = `${team}/${rid()}.jpg`;
        ok(await sb.storage.from("logos").upload(path, blob, { contentType: "image/jpeg" }));
        return sb.storage.from("logos").getPublicUrl(path).data.publicUrl;
      },
      // announcements & messages
      async announcements(team) {
        let q = sb.from("announcements").select("*").order("created_at", { ascending: false }).limit(30);
        if (team === "all") q = q.is("team_id", null); else if (team != null) q = q.or(`team_id.is.null,team_id.eq.${Number(team)}`);
        return ok(await q);
      },
      async postAnnouncement(team, body) { const m = await api.me(); return ok(await sb.from("announcements").insert({ team_id: team, body, created_by: m.id }).select().single()); },
      async deleteAnnouncement(id) { ok(await sb.from("announcements").delete().eq("id", id)); },
      async messages(team) {
        let q = sb.from("messages").select("*").order("created_at", { ascending: false }).limit(60);
        if (Array.isArray(team)) q = q.in("team_id", team); else q = q.eq("team_id", team);
        return ok(await q);
      },
      async sendMessage(team, kind, body) { const m = await api.me(); return ok(await sb.from("messages").insert({ team_id: team, author_id: m.id, kind, body }).select().single()); },
      async reply(id, text) { ok(await sb.rpc("reply_message", { p_id: id, p_text: text })); },
      async art() { const r = ok(await sb.from("site_art").select("key,url")) || []; const o = {}; r.forEach((x) => (o[x.key] = x.url)); return o; },
      async setArt(key, blob) {
        const path = `art/${key}-${rid()}.png`;
        ok(await sb.storage.from("parts").upload(path, blob, { contentType: "image/png" }));
        const url = sb.storage.from("parts").getPublicUrl(path).data.publicUrl;
        ok(await sb.from("site_art").upsert({ key, url, updated_at: new Date().toISOString() }));
        return url;
      },
      async clearArt(key) { ok(await sb.from("site_art").delete().eq("key", key)); },
    };
    return api;
  }

  // ================= DEMO (in-browser, for previews & tests) =================
  function demoApi() {
    const KEY = "mf-hub-demo";
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const mentorSeed = () => ({
      team_mentors: [{ team_id: 1, mentor_id: "m1" }, { team_id: 1, mentor_id: "m2" }, { team_id: 3, mentor_id: "m1" }],
      mentor_tasks: [{ id: 51, team_id: 1, mentor_id: "m1", title: "Check the lifting platform is finished", details: "", due_on: day(-2), status: "todo", note: "", created_by: "c1", created_at: new Date(Date.now() - 4 * 864e5).toISOString(), done_at: null },
        { id: 52, team_id: 3, mentor_id: "m1", title: "Help them pick two model ideas from the library", details: "", due_on: day(2), status: "doing", note: "", created_by: "c1", created_at: new Date(Date.now() - 864e5).toISOString(), done_at: null },
        { id: 53, team_id: 1, mentor_id: "m2", title: "Upload photos of the research device", details: "", due_on: null, status: "done", note: "8 photos in the team library", created_by: "c1", created_at: new Date(Date.now() - 6 * 864e5).toISOString(), done_at: new Date(Date.now() - 5 * 864e5).toISOString() }],
      checkins: [{ id: 61, team_id: 1, author_id: "m2", body: "Finished the research device. Ready for the platform next week.", created_at: new Date(Date.now() - 7 * 864e5).toISOString() }],
      kid_notes: [] });
    const look = () => ({});
    const seed = () => {
      const teams = [1, 2, 3].map((id) => ({ id, slot: ["Sat 5:30", "Sat 5:30", "Sat 7:30"][id - 1], name: id === 3 ? "Glow Toucans" : null, name_public: id === 3, logo_url: null, logo_public: false,
        progress: [{ k: "Tree house", done: true }, { k: "3 animals", done: true }, { k: "Research device", done: true }, { k: "Lifting platform", done: false }, { k: "Team name", done: id === 3 }, { k: "Team logo", done: false }, { k: "Team model", done: false }, { k: "Team poster", done: false }] }));
      const P = (id, username, display_name, role, team_id, g, s, extra) => Object.assign({ id, username, display_name, role, team_id, must_change_pw: true, look: look(g, s) }, extra || {});
      const profiles = [P("u1", "zeyad", "Zeyad Tarek", "minifig", 1, 0, 3), P("a1", "marwa", "Mrs Marwa", "admin", null, 0, 4), P("u2", "yousef", "Yousef Sayed", "minifig", 1, 0, 8, { must_change_pw: false }),
        P("u3", "moussa", "Moussa George", "minifig", 2, 0, 11), P("u4", "marla", "Marla Remon", "minifig", 3, 1, 5), P("u5", "selena", "Selena Fady", "minifig", 3, 1, 9),
        P("c1", "tarif", "Tarif", "coach", null, 0, 1), P("c2", "beshoy", "Beshoy", "admin", null, 0, 2),
        P("m1", "sara", "Sara", "mentor", null, 0, 6, { look: { ranger: "glass" } }), P("m2", "omar", "Omar", "mentor", null, 0, 7, { must_change_pw: false, look: { ranger: "stone" } })];
      const T = (id, team_id, title, label, priority, status, details) => ({ id, team_id, title, label, priority, status: status || "todo", details: details || "", created_at: new Date(Date.now() - id * 6e4).toISOString() });
      return { teams, profiles, pw: { u1: "tiger-123a", u2: "x", u3: "x", u4: "x", u5: "x", c1: "coach1", c2: "admin1", a1: "admin2", m1: "mentor1", m2: "x" },
        team_coaches: [{ team_id: 1, coach_id: "c1" }, { team_id: 3, coach_id: "c1" }],
        kids: [[1, "Zeyad Tarek"], [1, "Ayman Mostafa"], [1, "Hana Basil"], [1, "Yamen Karim"], [1, "Yousef Sayed"], [2, "Moussa George"], [2, "Roshan Mahmoud"], [3, "Marla Remon"], [3, "Selena Fady"], [3, "Evan Beshoy"]].map(([t, n], i) => ({ id: i + 1, team_id: t, name: n })),
        tasks: [T(1, 1, "Find team model ideas", "model", 1, "doing", "Add ideas to the Library: photo, Rebrickable link, YouTube or text."), T(2, 1, "Build the lifting platform", "model", 1), T(3, 1, "Practice our Core Values share", "core values", 2), T(4, 1, "Sketch the poster", "poster", 3),
          T(5, 2, "Find team model ideas", "model", 1), T(6, 3, "Find team model ideas", "model", 1)],
        library: [{ id: 1, team_id: 1, section: "idea", kind: "text", title: "Rope bridge", body: "A bridge between two trees that the animals can cross", url: null, created_at: new Date().toISOString(), added_by: "u2" },
          { id: 2, team_id: 1, section: "idea", kind: "video", title: "Moving parts idea", body: "", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", created_at: new Date().toISOString(), added_by: "u1" },
          { id: 3, team_id: 1, section: "coach_idea", kind: "link", title: "Treehouse MOC", body: "Look at how they used hinges", url: "https://rebrickable.com/mocs/", created_at: new Date().toISOString(), added_by: "c1" }],
        announcements: [{ id: 1, team_id: null, body: "Welcome to the Mini Figures Hub! Change your password, then check your team's tasks. First mission: find model ideas for your team.", created_at: new Date().toISOString() },
          { id: 2, team_id: 1, body: "Great work on the research device! Bring 2 model ideas next session.", created_at: new Date().toISOString(), created_by: "c1" }],
        messages: [{ id: 1, team_id: 1, author_id: "u1", kind: "question", body: "Can we use Technic gears in our model?", reply: "Yes! Any LEGO Education parts are fine.", created_at: new Date().toISOString() }],
        ...mentorSeed(),
        session: null, n: 100 };
    };
    let db; try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db || !db.teams) db = seed();
    if (!db.team_mentors) Object.assign(db, mentorSeed());     // a demo saved before mentors existed
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
    const wait = (v) => new Promise((r) => setTimeout(() => r(JSON.parse(JSON.stringify(v === undefined ? null : v))), 60));
    const meRow = () => db.profiles.find((p) => p.id === db.session);
    const role = () => { const m = meRow(); return m && !m.must_change_pw ? m.role : null; };
    const coaches = (t) => role() === "admin" || (role() === "coach" && db.team_coaches.some((c) => c.team_id === t && c.coach_id === db.session));
    const see = (t) => coaches(t) || (role() === "minifig" && meRow().team_id === t);
    const mentors = (t) => role() === "mentor" && db.team_mentors.some((x) => x.team_id === t && x.mentor_id === db.session);
    const sees = (t) => see(t) || mentors(t);                   // read-only view (mentors)
    const mentorsOf = (t) => db.team_mentors.filter((x) => x.team_id === t).map((x) => x.mentor_id);
    const coachesOf = (t) => db.team_coaches.filter((x) => x.team_id === t).map((x) => x.coach_id);
    const need = (c, msg) => { if (!c) throw new Error(msg || "Not allowed"); };
    // same rules as the database triggers (step 3)
    const notifWatchers = [];
    const teamLabel = (t) => { const x = db.teams.find((y) => y.id === t); return x && x.name ? x.name : "Team " + t; };
    const kidsOf = (t) => db.profiles.filter((p) => p.role === "minifig" && p.team_id === t).map((p) => p.id);
    const notify = (targets, kind, title, body, team, link, ref) => {
      db.notifications = db.notifications || [];
      [...new Set(targets)].filter((u) => u && u !== db.session).forEach((u) => {
        const n = { id: ++db.n, user_id: u, kind, title: title.slice(0, 140), body: (body || "").slice(0, 280), team_id: team, link, ref, created_at: new Date().toISOString(), read_at: null };
        db.notifications.push(n);
      });
    };
    const unnotify = (ref) => { db.notifications = (db.notifications || []).filter((n) => n.ref !== ref); };
    const myNotifs = () => (db.notifications || []).filter((n) => n.user_id === db.session);
    const api = {
      demo: true,
      reset() { localStorage.removeItem(KEY); db = seed(); },
      async signIn(u, pw) {
        const p = db.profiles.find((x) => x.username === String(u).trim().toLowerCase());
        if (!p || db.pw[p.id] !== pw) throw new Error("Wrong username or password");
        db.session = p.id; save(); return wait(p);
      },
      async signOut() { db.session = null; save(); },
      async savePushDevice() {}, async removePushDevice() {},
      async setQuietHours(on) { const p = meRow(); if (p) { p.quiet_hours = !!on; save(); } return !!on; },
      async notifications() { return wait(myNotifs().slice().sort((a, b) => b.id - a.id).slice(0, 20)); },
      async unreadCount() { return wait(myNotifs().filter((n) => !n.read_at).length); },
      async markRead(ids) { myNotifs().forEach((n) => { if (ids.includes(n.id)) n.read_at = new Date().toISOString(); }); save(); },
      async markAllRead() { myNotifs().forEach((n) => { if (!n.read_at) n.read_at = new Date().toISOString(); }); save(); },
      watchNotifications(cb) { notifWatchers.push(cb); return () => { const i = notifWatchers.indexOf(cb); if (i >= 0) notifWatchers.splice(i, 1); }; },
      // demo only: deliver a notification as if someone else had caused it (used by tests and the reset button)
      _deliver(n) { const row = Object.assign({ id: ++db.n, user_id: db.session, kind: "announcement", title: "", body: "", team_id: null, link: "home", ref: null, created_at: new Date().toISOString(), read_at: null }, n); (db.notifications = db.notifications || []).push(row); save(); notifWatchers.forEach((f) => f(JSON.parse(JSON.stringify(row)))); },
      async me() { return wait(meRow() || null); },
      async changePassword(pw) {
        if (!pw || pw.length < 6) throw new Error("Use at least 6 letters or numbers");
        if (pw === db.pw[db.session]) throw new Error("Pick a different password from the one you were given");
        db.pw[db.session] = pw; meRow().must_change_pw = false; save(); return wait(meRow());
      },
      async parade() { return wait(db.profiles.filter((p) => p.role === "minifig").map((p) => p.look)); },
      async publicTeams() { return wait(db.teams.map((t) => ({ id: t.id, name: t.name_public ? t.name : null, logo_url: t.logo_public ? t.logo_url : null }))); },
      async myCoaches() { const t = meRow().team_id; return wait(db.team_coaches.filter((c) => c.team_id === t).map((c) => db.profiles.find((p) => p.id === c.coach_id).display_name)); },
      async teams() { return wait(db.teams.filter((t) => sees(t.id))); },
      async team(id) { return wait(sees(id) ? db.teams.find((t) => t.id === id) : null); },
      async updateTeam(id, patch) { need(coaches(id)); Object.assign(db.teams.find((t) => t.id === id), patch); save(); return wait(db.teams.find((t) => t.id === id)); },
      async kids(team) { return wait(sees(team) ? db.kids.filter((k) => k.team_id === team) : []); },
      async addKid(team, name) { need(coaches(team)); const k = { id: ++db.n, team_id: team, name }; db.kids.push(k); save(); return wait(k); },
      async removeKid(id) { const k = db.kids.find((x) => x.id === id); need(k && coaches(k.team_id)); db.kids = db.kids.filter((x) => x.id !== id); save(); },
      async figs(team) { return wait(db.profiles.filter((p) => p.role === "minifig" && sees(p.team_id) && (team == null || p.team_id === team))); },
      async staff() { return wait(db.profiles.filter((p) => p.role !== "minifig")); },
      async teamCoaches() { return wait(db.team_coaches.filter((c) => sees(c.team_id))); },
      async teamMentors(teams) { const ids = Array.isArray(teams) ? teams : [teams]; return wait(db.team_mentors.filter((x) => ids.includes(x.team_id) && sees(x.team_id)).map((x) => { const p = db.profiles.find((y) => y.id === x.mentor_id); return { team_id: x.team_id, mentor_id: p.id, display_name: p.display_name, username: p.username, look: p.look }; })); },
      async myMentors() { const t = meRow().team_id; return wait(mentorsOf(t).map((id) => db.profiles.find((p) => p.id === id)).map((p) => ({ id: p.id, display_name: p.display_name, look: p.look }))); },
      async mentorLinks() { return wait(role() === "admin" ? db.team_mentors : db.team_mentors.filter((x) => sees(x.team_id))); },
      async setMentor(team, mentor, on) { need(role() === "admin"); db.team_mentors = db.team_mentors.filter((x) => !(x.team_id === team && x.mentor_id === mentor)); if (on) db.team_mentors.push({ team_id: team, mentor_id: mentor }); save(); },
      async mentorTasks(teams) { const ids = Array.isArray(teams) ? teams : [teams]; return wait(db.mentor_tasks.filter((x) => ids.includes(x.team_id) && (coaches(x.team_id) || mentors(x.team_id))).sort((a, b) => b.created_at.localeCompare(a.created_at))); },
      async addMentorTask(t) { need(coaches(t.team_id) && mentorsOf(t.team_id).includes(t.mentor_id)); const row = Object.assign({ id: ++db.n, details: "", due_on: null, status: "todo", note: "", created_by: db.session, created_at: new Date().toISOString(), done_at: null }, t); db.mentor_tasks.push(row);
        notify([row.mentor_id], "mentor_task", "🧭 New task from " + meRow().display_name + ": " + row.title, row.details, row.team_id, "team/" + row.team_id, "mtask:" + row.id); save(); return wait(row); },
      async updateMentorTask(id, patch) { const r = db.mentor_tasks.find((x) => x.id === id); need(r && coaches(r.team_id)); Object.assign(r, patch); save(); return wait(r); },
      async deleteMentorTask(id) { const r = db.mentor_tasks.find((x) => x.id === id); need(r && coaches(r.team_id)); db.mentor_tasks = db.mentor_tasks.filter((x) => x.id !== id); unnotify("mtask:" + id); save(); },
      async setMentorTask(id, status, note) { const r = db.mentor_tasks.find((x) => x.id === id); need(r && ((r.mentor_id === db.session && mentors(r.team_id)) || coaches(r.team_id)), "Not your task");
        const was = r.status; r.status = status; if (note != null) r.note = note; r.done_at = status === "done" ? r.done_at || new Date().toISOString() : null;
        if (status === "done" && was !== "done") notify([...coachesOf(r.team_id), r.created_by], "mentor_done", "✅ " + meRow().display_name + " finished: " + r.title, r.note, r.team_id, "team/" + r.team_id, "mtask:" + r.id); save(); },
      async checkins(team) { if (!(coaches(team) || mentors(team))) return wait([]); return wait(db.checkins.filter((x) => x.team_id === team).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30)); },
      async addCheckin(team, body) { need(coaches(team) || mentors(team)); const row = { id: ++db.n, team_id: team, author_id: db.session, body, created_at: new Date().toISOString() }; db.checkins.push(row);
        notify([...coachesOf(team), ...mentorsOf(team)], "checkin", "📝 Check-in from " + meRow().display_name + " · " + teamLabel(team), body, team, "team/" + team, "ci:" + row.id); save(); return wait(row); },
      async deleteCheckin(id) { const r = db.checkins.find((x) => x.id === id); need(r && (r.author_id === db.session || coaches(r.team_id))); db.checkins = db.checkins.filter((x) => x.id !== id); unnotify("ci:" + id); save(); },
      async kidNotes(team) { if (!(coaches(team) || mentors(team))) return wait([]); return wait(db.kid_notes.filter((x) => x.team_id === team).sort((a, b) => b.id - a.id)); },
      async addKidNote(target, body) {
        const team = target.minifig_id ? (db.profiles.find((p) => p.id === target.minifig_id) || {}).team_id : (db.kids.find((k) => k.id === target.kid_id) || {}).team_id;
        need(team != null && (coaches(team) || mentors(team)));
        const row = { id: ++db.n, team_id: team, minifig_id: target.minifig_id || null, kid_id: target.kid_id || null, author_id: db.session, body, created_at: new Date().toISOString() }; db.kid_notes.push(row); save(); return wait(row); },
      async deleteKidNote(id) { const r = db.kid_notes.find((x) => x.id === id); need(r && (r.author_id === db.session || coaches(r.team_id))); db.kid_notes = db.kid_notes.filter((x) => x.id !== id); save(); },
      async setProgress(team, progress) { need(coaches(team) || mentors(team)); db.teams.find((t) => t.id === team).progress = progress; save(); },
      async setRanger(user, ranger) { need(role() === "admin", "Admin only"); const p = db.profiles.find((x) => x.id === user && x.role === "mentor"); if (p) { p.look = Object.assign({}, p.look); if (ranger) p.look.ranger = ranger; else delete p.look.ranger; save(); } },
      async setCoach(team, coach, on) { need(role() === "admin"); db.team_coaches = db.team_coaches.filter((c) => !(c.team_id === team && c.coach_id === coach)); if (on) db.team_coaches.push({ team_id: team, coach_id: coach }); save(); },
      async moveFig(user, team) { need(role() === "admin"); db.profiles.find((p) => p.id === user).team_id = team; save(); },
      async resetPassword(user, pw) { const p = db.profiles.find((x) => x.id === user); need(p && (role() === "admin" || coaches(p.team_id))); db.pw[user] = pw; p.must_change_pw = true; save(); },
      async tasks(team) { const ts = Array.isArray(team) ? team : [team]; return wait(db.tasks.filter((t) => ts.includes(t.team_id) && sees(t.team_id)).sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at))); },
      async addTask(t) {
        need(see(t.team_id));
        const row = Object.assign({ id: ++db.n, status: "todo", details: "", created_at: new Date().toISOString(), created_by: db.session }, t);
        if (role() === "minifig") { const open = db.tasks.filter((x) => x.team_id === t.team_id && x.status !== "done"); row.priority = open.length ? Math.max(...open.map((x) => x.priority)) : 1; }
        db.tasks.push(row);
        if (role() !== "minifig") notify(kidsOf(row.team_id), "task", "🧱 New task: " + row.title, row.details, row.team_id, "tasks", "task:" + row.id);
        save(); return wait(row);
      },
      async updateTask(id, patch) { const t = db.tasks.find((x) => x.id === id); need(t && coaches(t.team_id)); if (patch.status) api._guard(t, patch.status); Object.assign(t, patch); save(); return wait(t); },
      _guard(t, status) { if (status === "done" && db.tasks.some((x) => x.team_id === t.team_id && x.status !== "done" && x.priority < t.priority && x.id !== t.id)) throw new Error("Finish the more important tasks first!"); },
      async setTaskStatus(id, status) { const t = db.tasks.find((x) => x.id === id); need(t && see(t.team_id), "Not your task"); api._guard(t, status); t.status = status; save(); },
      async deleteTask(id) { const t = db.tasks.find((x) => x.id === id); need(t && (coaches(t.team_id) || (t.created_by === db.session && t.status !== "done"))); db.tasks = db.tasks.filter((x) => x.id !== id); unnotify("task:" + id); save(); },
      async library(team) { return wait(sees(team) ? db.library.filter((l) => l.team_id === team).sort((a, b) => b.id - a.id) : []); },
      async addLibrary(item, file) {
        need((see(item.team_id) && (item.section !== "coach_idea" || coaches(item.team_id))) || (mentors(item.team_id) && item.section !== "photo"));
        if (item.url && !/^https:\/\//.test(item.url)) throw new Error("Links must start with https://");
        const row = Object.assign({ id: ++db.n, created_at: new Date().toISOString(), added_by: db.session, title: "", body: "" }, item);
        if (file) { const b = await shrink(file, 500, 0.7); row.storage_path = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); }
        db.library.push(row); save(); return wait(row);
      },
      async startPhotoBatch(team, count, title) {
        need(see(team));
        const row = { id: ++db.n, team_id: team, section: "photo", kind: "photo", title: title || "Photos", body: "", url: null, photos: [], photo_count: count, created_at: new Date().toISOString(), added_by: db.session, added_by_name: meRow().display_name };
        db.library.push(row); save(); return wait(Object.assign({}, row));
      },
      async uploadBatchPhoto(row, blob) {
        const b = await shrink(blob, 500, 0.7);
        const path = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
        const r = db.library.find((x) => x.id === row.id); need(r && r.added_by === db.session);
        r.photos.push(path); save(); return wait({ n: r.photos.length, path });
      },
      async setBatchTitle(id, title) { const r = db.library.find((x) => x.id === id); if (r && r.added_by === db.session) { r.title = title || "Photos"; save(); } },
      async editLibrary(id, title, body, url) { const r = db.library.find((x) => x.id === id); need(r && r.section !== "photo" && (coaches(r.team_id) || mentors(r.team_id)), "You can't edit this idea"); r.title = title; r.body = body; if (r.kind === "link" || r.kind === "video") r.url = url; save(); return wait(r); },
      async deleteLibrary(item) { need(coaches(item.team_id) || item.added_by === db.session); db.library = db.library.filter((x) => x.id !== item.id); save(); },
      async photoUrls(paths) { const o = {}; paths.forEach((p) => (o[p] = p)); return o; },
      async uploadLogo(team, file) { const b = await shrink(file, 400, 0.85); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); },
      async announcements(team) { return wait(db.announcements.filter((a) => (team === "all" ? a.team_id == null : a.team_id == null || a.team_id === team)).sort((a, b) => b.id - a.id)); },
      async postAnnouncement(team, body) { need(team == null ? role() === "admin" : coaches(team)); const a = { id: ++db.n, team_id: team, body, created_by: db.session, created_at: new Date().toISOString() }; db.announcements.push(a);
        if (team == null) notify(db.profiles.map((p) => p.id), "announcement", "📣 News for everyone", body, null, "home", "ann:" + a.id);
        else { notify(kidsOf(team), "announcement", "📣 New announcement", body, team, "home", "ann:" + a.id); notify(mentorsOf(team), "announcement", "📣 Announcement for " + teamLabel(team), body, team, "team/" + team, "ann:" + a.id); }
        save(); return wait(a); },
      async deleteAnnouncement(id) { db.announcements = db.announcements.filter((a) => a.id !== id); unnotify("ann:" + id); save(); },
      async messages(team) { const ts = Array.isArray(team) ? team : [team]; return wait(db.messages.filter((m) => ts.includes(m.team_id) && sees(m.team_id)).sort((a, b) => b.id - a.id)); },
      async sendMessage(team, kind, body) { need(role() === "minifig" && meRow().team_id === team); const m = { id: ++db.n, team_id: team, author_id: db.session, kind, body, reply: null, created_at: new Date().toISOString() }; db.messages.push(m);
        notify([...coachesOf(team), ...mentorsOf(team)], kind === "feedback" ? "feedback" : "question", (kind === "feedback" ? "💭 Feedback from " : "❓ Question from ") + meRow().display_name + " · " + teamLabel(team), body, team, "team/" + team, "msg:" + m.id);
        save(); return wait(m); },
      async reply(id, text) { const m = db.messages.find((x) => x.id === id); need(m && (coaches(m.team_id) || mentors(m.team_id))); const changed = m.reply !== text; m.reply = text; m.replied_by = db.session; m.replied_at = new Date().toISOString();
        if (changed) notify(kidsOf(m.team_id), "reply", "💬 " + meRow().display_name + " answered", text, m.team_id, "ask", "msg:" + m.id);
        save(); return wait(m); },
      async art() { return wait(Object.assign({}, db.art || {})); },
      async setArt(key, blob) {
        need(role() === "admin", "Admins only");
        const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
        (db.art = db.art || {})[key] = url; save(); return url;
      },
      async clearArt(key) { need(role() === "admin", "Admins only"); if (db.art) delete db.art[key]; save(); },
    };
    return api;
  }

  const demo = (/[?&]demo=1/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) || !CFG.url;
  // used by the upload form: shrink each photo as soon as it is picked
  G.shrinkPhoto = (file) => shrink(file, 1280, 0.78);
  G.runLimited = runLimited;
  G.API = demo ? demoApi() : supaApi();
  G.API.LABELS = LABELS;
  G.API.ytId = (u) => { const m = String(u || "").match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/); return m ? m[1] : null; };
})(window);
