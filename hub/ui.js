/* Shared UI helpers for the Mini Figures Hub (kids + coach). */
(function (G) {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const ago = (iso) => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago";
    const d = Math.floor(s / 86400); return d === 1 ? "yesterday" : d < 8 ? d + " days ago" : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };
  let toastT;
  function toast(msg, ms = 2600) {
    let t = $("#toast"); if (!t) { t = h('<div id="toast" class="toast" role="status" aria-live="polite"></div>'); document.body.append(t); }
    t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), ms);
  }
  // modal(title, bodyEl|html, buttons:[{t, cls, fn(close) => bool|Promise}], {wide})
  // ---------- screen addresses (step 1: Back & swipe) ----------
  // Every screen sets an address after "#" (for example #team/5) and adds a history entry, so the phone's
  // Back button, a swipe from the edge, a refresh or a saved link all land on the right screen.
  // While a form (modal) is open there is one extra entry, so Back closes the form instead of leaving.
  const router = (() => {
    let onRoute = null, skipPop = 0, pending = null, pendingModal = false;
    const modals = [];                        // open forms, newest last: { close(fromBack) }
    const idx = () => (history.state && history.state.mfIdx) || 0;
    const current = () => decodeURIComponent(location.hash.replace(/^#/, ""));
    function push(path) {
      if (current() === path && !(history.state && history.state.mfModal)) return;
      if (skipPop) { pending = path; return; }   // a form is still closing: add the entry right after
      history.pushState({ mfIdx: idx() + 1 }, "", "#" + path);
    }
    function replace(path) { history.replaceState({ mfIdx: idx() }, "", "#" + path); }
    // Back inside the hub when there is a hub screen behind this one, otherwise go to `fallback`.
    function back(fallback, draw) { if (idx() > 0) history.back(); else { replace(fallback); draw(); } }
    function modalOpened(entry) {
      modals.push(entry);
      if (modals.length !== 1) return;
      if (skipPop) pendingModal = true;         // the previous form's entry is still being removed
      else history.pushState({ mfIdx: idx(), mfModal: true }, "", location.href);
    }
    function modalClosed(entry, fromBack) {
      const i = modals.indexOf(entry); if (i < 0) return;
      modals.splice(i, 1);
      if (modals.length || fromBack) return;
      if (pendingModal) { pendingModal = false; return; }   // its entry was never added
      if (history.state && history.state.mfModal) { skipPop++; history.back(); }
    }
    addEventListener("popstate", () => {
      if (skipPop) {
        skipPop--;
        if (pending) { const p = pending; pending = null; push(p); }
        if (pendingModal) { pendingModal = false; if (modals.length) history.pushState({ mfIdx: idx(), mfModal: true }, "", location.href); }
        return;
      }
      if (modals.length) {                      // Back while a form is open: close the newest form only
        modals[modals.length - 1].close(true);
        if (modals.length) history.pushState({ mfIdx: idx(), mfModal: true }, "", location.href);
        return;
      }
      if (onRoute) onRoute(current());
    });
    function open(path) { push(path); if (onRoute) onRoute(path); }
    return { push, replace, back, open, current, modalOpened, modalClosed, on: (fn) => (onRoute = fn), get formOpen() { return modals.length > 0; } };
  })();

  function modal(title, body, buttons = [], o = {}) {
    const m = h(`<div class="modal show" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="box ${o.wide ? "wide" : ""}"><h2>${esc(title)}</h2><div class="mb"></div><div class="err hidden"></div><div class="foot"></div></div></div>`);
    const mb = $(".mb", m); if (typeof body === "string") mb.innerHTML = body; else if (body) mb.append(body);
    let closed = false;
    const entry = { close: (fromBack) => close(fromBack) };
    const close = (fromBack) => {
      if (closed) return; closed = true;
      m.remove(); document.removeEventListener("keydown", onKey); router.modalClosed(entry, fromBack === true); if (o.onClose) o.onClose();
    };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    const errBox = $(".err", m);
    buttons.forEach((b) => {
      const btn = h(`<button type="button" class="btn ${b.cls || ""}">${b.t}</button>`);
      btn.onclick = async () => {
        if (!b.fn) return close();
        btn.disabled = true; errBox.classList.add("hidden");
        try { const r = await b.fn(close, m); if (r !== false) close(); }
        catch (e) { errBox.textContent = e.message || String(e); errBox.classList.remove("hidden"); }
        finally { btn.disabled = false; }
      };
      $(".foot", m).append(btn);
    });
    document.body.append(m);
    router.modalOpened(entry);
    const f = $("input,textarea,select", m); if (f && !o.noFocus) setTimeout(() => f.focus(), 50);
    return m;
  }
  const confirmBox = (title, html, okText, cls) => new Promise((res) => {
    modal(title, html, [{ t: "Cancel", cls: "w", fn: () => res(false) }, { t: okText || "Yes", cls: cls || "g", fn: () => res(true) }], { onClose: () => res(false) });
  });

  // ---------- labels ----------
  const LABEL_CLS = { "core values": "core", poster: "poster", model: "model", evaluation: "eval" };
  const labelChip = (l) => `<span class="lab ${LABEL_CLS[l] || "other"}">${esc(l)}</span>`;
  const teamTitle = (t) => (t && t.name ? t.name : "Team " + (t ? t.id : "?"));

  // ---------- rainforest layers, top to bottom ----------
  const LAYERS = {
    emergent: { name: "Emergent layer", h: "up to 70 m", fact: "The tallest trees poke out above everything. Eagles nest up here." },
    canopy: { name: "Canopy", h: "about 30 to 45 m", fact: "A roof of leaves. Most rainforest animals live here." },
    understory: { name: "Understory", h: "under 15 m", fact: "Shady and warm. Only a little sunlight gets this far down." },
    floor: { name: "Forest floor", h: "0 m", fact: "Dark and still. Fallen leaves become food for new plants." }
  };
  const LAYER_ORDER = ["emergent", "canopy", "understory", "floor"];
  const layerTag = (k, short) => `<div class="ltag"><b>${LAYERS[k].name}</b><span>${LAYERS[k].h}</span>${short ? "" : `<em>${LAYERS[k].fact}</em>`}</div>`;
  const layerBg = () => "";               // layers are flat colour blocks now (no photo backgrounds)
  // 3D animal art per layer, uploaded by admins (Parts Studio → Layer art)
  let ART = {};
  const setArt = (o) => { ART = o || {}; };
  const mascot = (k, cls = "") => (ART[k] ? `<img class="mascot ${cls}" src="${esc(ART[k])}" alt="" aria-hidden="true">` : "");
  const bigword = (k) => `<span class="bigword" aria-hidden="true">${LAYERS[k].name.replace(" layer", "")}</span>`;

  // ---------- figures ----------
  function parade(figs, meId, size = 120) {
    return figs.map((f) => `<div class="fig ${f.id === meId ? "me" : ""}">${G.FIG.render(f.look, { size, seed: f.username, label: f.display_name })}<span class="nm">${esc(String(f.display_name).split(" ")[0])}</span></div>`).join("");
  }

  // ---------- progress ----------
  function progressPct(team) { const p = (team && team.progress) || []; return p.length ? Math.round(100 * p.filter((x) => x.done).length / p.length) : 0; }
  function progressBricks(team) {
    const p = (team && team.progress) || []; const firstOpen = p.findIndex((x) => !x.done);
    return `<div class="pbar" aria-label="Progress ${progressPct(team)}%"><i style="width:${progressPct(team)}%"></i></div>
      <p class="muted" style="margin:8px 0 10px">${progressPct(team)}% of our build is done</p>
      <div class="bricks">${p.map((x, i) => `<div class="brickrow ${x.done ? "done" : i === firstOpen ? "next" : ""}"><span class="tick">${x.done ? "✓" : i === firstOpen ? "★" : ""}</span>${esc(x.k)}${i === firstOpen ? ' <span class="pill" style="margin-left:auto">Next</span>' : ""}</div>`).join("")}</div>`;
  }

  // ---------- task tower ----------
  // levels: open tasks grouped by priority. First level = NOW, the rest locked. Finished tasks listed at the end.
  function levels(tasks) {
    const open = tasks.filter((t) => t.status !== "done"), done = tasks.filter((t) => t.status === "done");
    const ps = [...new Set(open.map((t) => t.priority))].sort((a, b) => a - b);
    return { groups: ps.map((p) => ({ p, tasks: open.filter((t) => t.priority === p) })), done };
  }
  function nowNext(tasks) {
    const L = levels(tasks); const now = L.groups[0] ? L.groups[0].tasks : [];
    const doing = now.find((t) => t.status === "doing") || now[0] || null;
    const rest = [...now.filter((t) => t !== doing), ...(L.groups[1] ? L.groups[1].tasks : [])];
    return { now: doing, next: rest[0] || null };
  }
  // opts: {kid:true, meId, onStatus(task,status), onDelete(task), coach:true, onMove(task,delta), onEdit(task)}
  function tower(tasks, o) {
    const L = levels(tasks);
    const wrap = h('<div class="tower"></div>');
    if (!L.groups.length) wrap.append(h(`<div class="empty">All tasks are done. ${o.coach ? "Add the next one." : "Ask your coach what's next."}</div>`));
    L.groups.forEach((g, i) => {
      const now = i === 0;
      const lk = LAYER_ORDER[Math.min(i, 3)];
      const lv = h(`<section class="level lay ${now ? "now" : "locked"}" data-layer="${lk}" ${layerBg(lk)}><div class="lh"><span class="lname">${LAYERS[lk].name}</span><span class="badge">${now ? "DO NOW" : "Level " + (i + 1)}</span>
        <span class="muted">${now ? (g.tasks.length > 1 ? "Work on these together. Split them up." : "This is the most important task.") : "🔒 Opens when the level above is done"}</span></div><div class="tasks"></div></section>`);
      g.tasks.forEach((t) => $(".tasks", lv).append(taskCard(t, now, o)));
      wrap.append(lv);
    });
    if (L.done.length) {
      const lv = h(`<section class="level donel"><div class="lh"><span class="badge">DONE ✓</span><span class="muted">${L.done.length} finished</span></div><div class="tasks"></div></section>`);
      L.done.slice(0, o.coach ? 50 : 12).forEach((t) => $(".tasks", lv).append(taskCard(t, false, o)));
      wrap.append(lv);
    }
    return wrap;
  }
  function taskCard(t, unlocked, o) {
    const c = h(`<article class="task ${t.status}"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${labelChip(t.label)}${t.status === "doing" ? '<span class="pill" style="background:#FFE8CC">Working on it</span>' : ""}</div>
      <div class="tt">${esc(t.title)}</div>${t.details ? `<div class="td">${esc(t.details)}</div>` : ""}<div class="acts"></div></article>`);
    const acts = $(".acts", c);
    const B = (txt, cls, fn) => { const b = h(`<button type="button" class="btn sm ${cls}">${txt}</button>`); b.onclick = fn; acts.append(b); };
    if (o.kid) {
      if (t.status !== "done" && unlocked) {
        if (t.status === "todo") B("Start ▶", "o", () => o.onStatus(t, "doing"));
        B("Done ✓", "g", () => o.onStatus(t, "done"));
      } else if (t.status !== "done") acts.append(h('<span class="lock" aria-label="Locked">🔒</span>'));
      if (t.status === "done") B("Not done", "w", () => o.onStatus(t, "todo"));
      if (t.created_by === o.meId && t.status !== "done") B("🗑", "w", () => o.onDelete(t));
    }
    if (o.coach) {
      if (t.status !== "done") { B("▲", "w", () => o.onMove(t, -1)); B("▼", "w", () => o.onMove(t, 1)); }
      B("Edit", "w", () => o.onEdit(t));
      if (t.status !== "done") B("Done ✓", "g", () => o.onStatus(t, "done")); else B("Reopen", "w", () => o.onStatus(t, "todo"));
    }
    return c;
  }

  // ---------- library ----------
  const KIND_ICON = { photo: "📷", link: "🔗", text: "💡", video: "▶" };
  // a batch is still filling if it has fewer photos than were picked
  const STALE_MS = 15 * 60 * 1000;
  const batchState = (it) => {
    const have = (it.photos || []).length, want = it.photo_count || have;
    const job = jobs[it.id];
    if (job && !job.finished) return { live: true, have: Math.max(have, job.done), want: job.count, job };
    if (have >= want) return { done: true, have, want };
    const recent = Date.now() - new Date(it.created_at).getTime() < STALE_MS;
    return { have, want, stopped: !recent, job };
  };

  async function libraryGrid(items, onOpen, opts = {}) {
    // hide empty batches that were abandoned (nothing uploaded and no longer running)
    items = items.filter((it) => !(Array.isArray(it.photos) && it.section === "photo" && !it.photos.length && batchState(it).stopped));
    const paths = items.flatMap((i) => i.photos || (i.storage_path ? [i.storage_path] : []));
    let urls = {}; try { urls = await G.API.photoUrls(paths); } catch (e) {}
    if (!items.length) return h('<div class="empty">Nothing here yet. Add the first one.</div>');
    const grid = h('<div class="libgrid"></div>');
    items.forEach((it) => {
      let th = "";
      const isBatch = Array.isArray(it.photos) && it.kind === "photo";
      const st = isBatch ? batchState(it) : null;
      const first = isBatch ? it.photos[0] : it.storage_path;
      const local = st && st.job && st.job.preview;
      if (it.kind === "photo" && (urls[first] || local)) th = `<div class="th" style="background-image:url('${esc(urls[first] || local)}')"></div>`;
      else if (it.kind === "photo") th = `<div class="th">📷</div>`;
      else if (it.kind === "video") { const id = G.API.ytId(it.url); th = `<div class="th" style="${id ? `background-image:url('https://i.ytimg.com/vi/${id}/hqdefault.jpg')` : ""}"><span class="play">▶</span></div>`; }
      else if (it.kind === "text") th = `<div class="th">${esc((it.body || it.title).slice(0, 90))}</div>`;
      else th = `<div class="th">${KIND_ICON[it.kind] || "🔗"}</div>`;
      const host = it.url ? (() => { try { return new URL(it.url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } })() : "";
      const who = `${esc(it.added_by_name || "")} · ${new Date(it.created_at).toLocaleDateString("en-GB")}`;
      const meta = isBatch ? `📷 ${it.photos.length} photo${it.photos.length === 1 ? "" : "s"} · ${who}` : `${KIND_ICON[it.kind]} ${esc(host || ago(it.created_at))}`;
      const filling = st && !st.done;
      const card = h(`<button type="button" class="lib ${it.kind}${isBatch ? " batch" : ""}${filling ? " pending" : ""}">${th}<div class="tx"><b>${esc(it.title || (it.kind === "photo" ? "Photo" : "Idea"))}</b><span class="pj-meta">${meta}</span>${filling ? '<div class="pj-bar"><i></i></div>' : ""}</div></button>`);
      if (filling) {
        const m = card.querySelector(".pj-meta"), bar = card.querySelector(".pj-bar i");
        const paint = () => {
          const s2 = batchState(it);
          const failed = s2.job && s2.job.failed;
          m.textContent = s2.live ? `Uploading ${s2.have} of ${s2.want}…` : s2.stopped ? `${s2.have} of ${s2.want} uploaded · upload stopped` : failed ? `${s2.have} of ${s2.want} uploaded · ${failed} failed` : `Uploading ${s2.have} of ${s2.want}…`;
          bar.style.width = `${Math.round((100 * s2.have) / Math.max(1, s2.want))}%`;
          bar.classList.toggle("bad", !!(s2.stopped || failed));
        };
        paint();
        if (st.job) st.job.listeners.add(() => { if (card.isConnected) paint(); });
      }
      card.onclick = () => onOpen(it, isBatch ? it.photos.map((p) => urls[p]).filter(Boolean) : urls[it.storage_path]);
      grid.append(card);
    });
    return grid;
  }
  function openItem(it, url, canDelete, onDelete, onEdit) {
    let body = "";
    if (it.kind === "photo") {
      const list = Array.isArray(url) ? url : (url ? [url] : []);
      body = list.length ? list.map((u) => `<img src="${esc(u)}" alt="${esc(it.title || "Team photo")}">`).join("") : "<p>Photo not available.</p>";
    }
    if (it.kind === "video") { const id = G.API.ytId(it.url); body = id ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${esc(it.title || "Video")}" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>` : ""; }
    if (it.kind === "link") body = `<p><a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" class="btn">Open the link ↗</a></p><p class="muted" style="overflow-wrap:anywhere">${esc(it.url)}</p>`;
    const text = it.body ? `<p style="font-weight:700;white-space:pre-wrap">${esc(it.body)}</p>` : "";
    const btns = [{ t: "Close", cls: "w" }];
    if (onEdit && it.section !== "photo") btns.unshift({ t: "Edit", cls: "y", fn: () => { setTimeout(() => editItemModal(it, onEdit), 0); } });
    if (canDelete) btns.unshift({ t: "Delete", cls: "r", fn: async () => { if (await confirmBox("Delete this?", "It will be removed from the library.", "Delete", "r")) await onDelete(it); } });
    modal(it.title || (it.kind === "photo" ? "Team photo" : "Idea"), `<div class="viewer">${body}${text}<p class="muted">Added ${ago(it.created_at)}</p></div>`, btns, { wide: it.kind !== "text", noFocus: true });
  }
  // add form. sections: list of allowed {section, kinds}
  // ---------- photo uploads: start the moment photos are picked ----------
  // Each photo is saved into the batch as soon as it lands, so closing the app keeps everything already sent.
  const jobs = {}; // batch row id -> upload job running in this browser
  const busy = () => Object.values(jobs).some((j) => !j.finished);
  const warnLeave = (e) => { e.preventDefault(); e.returnValue = ""; };
  const guard = () => { if (busy()) window.addEventListener("beforeunload", warnLeave); else window.removeEventListener("beforeunload", warnLeave); };

  function startUpload(teamId, files) {
    const job = { count: files.length, done: 0, failed: 0, paths: [], preview: URL.createObjectURL(files[0]), listeners: new Set(), cancelled: false, committed: false, finished: false, onDone: null };
    job.emit = () => job.listeners.forEach((fn) => { try { fn(); } catch (e) {} });
    job.rowP = G.API.startPhotoBatch(teamId, files.length).then((row) => { job.row = row; jobs[row.id] = job; guard(); return row; });
    job.run = (async () => {
      let row;
      try { row = await job.rowP; } catch (e) { job.error = e.message || "Upload failed"; job.finished = true; job.emit(); return; }
      await G.runLimited(files, 4, async (file) => {
        if (job.cancelled) return;
        try {
          const blob = await G.shrinkPhoto(file);
          if (job.cancelled) return;
          const r = await G.API.uploadBatchPhoto(row, blob);
          job.paths.push(r.path); job.done = Math.max(job.done, r.n || job.paths.length);
        } catch (e) { job.failed++; }
        job.emit();
      });
      job.finished = true; guard(); job.emit();
      if (job.cancelled) { try { await G.API.deleteLibrary(Object.assign({}, row, { photos: job.paths })); } catch (e) {} delete jobs[row.id]; return; }
      if (job.committed) {
        toast(job.failed ? `${job.done} of ${job.count} photos uploaded, ${job.failed} failed` : `All ${job.count} photo${job.count > 1 ? "s" : ""} uploaded`);
        job.onDone && job.onDone();
      }
    })();
    return job;
  }
  const cancelUpload = (job) => { if (job && !job.committed) { job.cancelled = true; job.run.then(() => {}); } };

  // edit an idea: title, notes and (for links and videos) the link
  function editItemModal(it, onDone) {
    const hasUrl = it.kind === "link" || it.kind === "video";
    const f = h(`<div><label class="field"><span>Title</span><input class="input" name="title" maxlength="120"></label>
      ${hasUrl ? `<label class="field"><span>${it.kind === "video" ? "YouTube link" : "Link"}</span><input class="input" name="url" inputmode="url"></label>` : ""}
      <label class="field"><span>Notes</span><textarea class="input" name="body" maxlength="2000"></textarea></label></div>`);
    $("[name=title]", f).value = it.title || ""; $("[name=body]", f).value = it.body || "";
    if (hasUrl) $("[name=url]", f).value = it.url || "";
    modal("Edit idea", f, [{ t: "Cancel", cls: "w" }, { t: "Save", cls: "g", fn: async () => {
      const title = $("[name=title]", f).value.trim(), body = $("[name=body]", f).value.trim(), url = hasUrl ? $("[name=url]", f).value.trim() : null;
      if (hasUrl && !/^https:\/\/\S+\.\S+/.test(url)) throw new Error("Paste a full link that starts with https://");
      if (it.kind === "video" && !G.API.ytId(url)) throw new Error("That doesn't look like a YouTube link");
      if (it.kind === "text" && !title && !body) throw new Error("Write your idea first");
      await G.API.editLibrary(it.id, title, body, url);
      toast("Saved"); onDone && onDone();
    } }]);
  }
  function addItemModal(teamId, section, onDone) {
    const kinds = section === "photo" ? ["photo"] : ["photo", "link", "text", "video"];
    const names = { photo: ["📷", "Photo"], link: ["🔗", "Rebrickable / link"], text: ["💡", "Write an idea"], video: ["▶", "YouTube video"] };
    let kind = kinds[0];
    const f = h(`<div>${kinds.length > 1 ? `<div class="kinds">${kinds.map((k) => `<button type="button" class="kind" data-k="${k}"><span class="e">${names[k][0]}</span>${names[k][1]}</button>`).join("")}</div>` : ""}
      <label class="field"><span>Title</span><input class="input" name="title" maxlength="120" placeholder="Give it a short name"></label>
      <label class="field k-photo"><span>Pick one or more photos</span><input class="input" type="file" name="file" accept="image/*" multiple></label>
      <label class="field k-link"><span>Link (Rebrickable or any website)</span><input class="input" name="url_link" inputmode="url" placeholder="https://rebrickable.com/..."></label>
      <label class="field k-video"><span>YouTube link</span><input class="input" name="url_video" inputmode="url" placeholder="https://youtube.com/watch?v=..."></label>
      <label class="field k-body"><span>Notes</span><textarea class="input" name="body" maxlength="2000" placeholder="What do you like about it? How can we use it?"></textarea></label></div>`);
    const sync = () => {
      $$(".kind", f).forEach((b) => b.classList.toggle("on", b.dataset.k === kind));
      $(".k-photo", f).classList.toggle("hidden", kind !== "photo"); $(".k-link", f).classList.toggle("hidden", kind !== "link"); $(".k-video", f).classList.toggle("hidden", kind !== "video");
    };
    $$(".kind", f).forEach((b) => (b.onclick = () => { kind = b.dataset.k; sync(); }));
    sync();
    // team photos: uploading starts the moment photos are picked
    const batch = section === "photo";
    if (!batch) $("[name=file]", f).removeAttribute("multiple");
    let job = null;
    if (batch) {
      const fileIn = $("[name=file]", f);
      const line = h('<div class="pj-modal muted hidden"><span></span><div class="pj-bar"><i></i></div></div>');
      fileIn.closest("label").after(line);
      const paint = () => { if (!job) return; line.classList.remove("hidden"); $("span", line).textContent = job.error ? `Could not start: ${job.error}` : `Uploading ${job.done} of ${job.count}…${job.finished ? " done" : ""}`; $("i", line).style.width = `${Math.round((100 * job.done) / job.count)}%`; };
      fileIn.addEventListener("change", () => {
        const picked = Array.from(fileIn.files || []);
        if (!picked.length) return;
        if (picked.some((p) => !/^image\//.test(p.type))) { toast("One of those files is not a photo"); fileIn.value = ""; return; }
        cancelUpload(job);
        job = startUpload(teamId, picked);
        job.listeners.add(paint); paint();
      });
    }
    modal(section === "photo" ? "Add a team photo" : section === "coach_idea" ? "Add an idea for the team" : "Add a model idea", f, [{ t: "Cancel", cls: "w" }, { t: "Add it", cls: "g", fn: async () => {
      const title = $("[name=title]", f).value.trim(), body = $("[name=body]", f).value.trim();
      const item = { team_id: teamId, section, kind, title, body };
      let picked = [];
      if (kind === "photo" && !batch) {
        picked = Array.from($("[name=file]", f).files || []);
        if (!picked.length) throw new Error("Pick a photo first");
        if (!/^image\//.test(picked[0].type)) throw new Error("That file is not a photo");
      }
      if (kind === "link") { item.url = $("[name=url_link]", f).value.trim(); if (!/^https:\/\/\S+\.\S+/.test(item.url)) throw new Error("Paste a full link that starts with https://"); }
      if (kind === "video") { item.url = $("[name=url_video]", f).value.trim(); if (!G.API.ytId(item.url)) throw new Error("That doesn't look like a YouTube link"); }
      if (kind === "text" && !title && !body) throw new Error("Write your idea first");
      if (batch) {
        if (!job) throw new Error("Pick a photo first");
        if (job.error) throw new Error(job.error);
        job.committed = true; job.onDone = onDone;
        const row = await job.rowP;
        if (title) { try { await G.API.setBatchTitle(row.id, title); } catch (e) {} }
        if (!job.finished) toast("Uploading… you can keep using the hub");
        else toast(`Added ${job.done} photo${job.done === 1 ? "" : "s"}`);
      } else {
        await G.API.addLibrary(item, picked[0]);
        toast("Added to the library");
      }
      onDone && onDone();
    } }], { onClose: () => cancelUpload(job) });
  }

  const coinHtml = '<span class="coin" aria-hidden="true">🪙</span>';
  const studHtml = '<span class="studi" aria-hidden="true"></span>';
  // ---------- quiet refresh (step 2: fresh data) ----------
  // When someone comes back to the hub (switches back from another app, unlocks the phone), the current
  // screen reloads its data quietly: no spinner, same scroll position. Never while a form is open or
  // while something typed on the page has not been saved yet, and at most once every 30 seconds.
  function onReturn(redraw) {
    let last = Date.now();
    document.addEventListener("visibilitychange", async () => {
      if (document.hidden || Date.now() - last < 30000) return;
      if (router.formOpen) return;
      const typing = [...document.querySelectorAll("#view input, #view textarea")].some((el) => el.type !== "checkbox" && el.type !== "file" && el.value !== el.defaultValue);
      if (typing) return;
      last = Date.now();
      const y = scrollY;
      try { await redraw(); } catch (e) { return; }
      scrollTo(0, y);
    });
  }

  // ---------- phone notifications (step 4) ----------
  // The background helper (sw.js) shows them. This part asks the phone for permission and saves the device.
  const push = (() => {
    const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    const base = new URL(G.HUB_BASE || "./", location.href);                       // /hub/
    let reg = null;
    async function ready() {
      if (!ok) return null;
      if (!reg) reg = await navigator.serviceWorker.register(new URL("sw.js", base).pathname, { scope: base.pathname });
      return reg;
    }
    const keyBytes = (k) => { const b = atob((k + "=".repeat((4 - (k.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
    const OWNER = "mf-push-owner";                                                // who turned it on, on this device
    // what the button should say on this device right now
    async function state(meId) {
      if (G.API.demo) return "demo";
      if (ios && !standalone) return "install";
      if (!ok) return "unsupported";
      if (Notification.permission === "denied") return "blocked";
      const r = await ready(); const sub = r && await r.pushManager.getSubscription();
      return sub && Notification.permission === "granted" && localStorage.getItem(OWNER) === meId ? "on" : "off";
    }
    async function turnOn(meId) {
      const perm = await Notification.requestPermission();                          // must come straight from a tap
      if (perm !== "granted") throw new Error(perm === "denied" ? "Notifications are blocked in this phone's settings." : "Notifications were not allowed.");
      const r = await ready();
      const sub = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(G.HUB_CONFIG.pushKey) });
      await G.API.savePushDevice(sub);
      localStorage.setItem(OWNER, meId);
    }
    async function turnOff() {
      const r = await ready(); const sub = r && await r.pushManager.getSubscription();
      if (sub) { try { await G.API.removePushDevice(sub.endpoint); } catch (e) {} await sub.unsubscribe(); }
      localStorage.removeItem(OWNER);
    }
    // on every visit: keep this device linked if the same person turned it on here (subscriptions can be renewed)
    async function sync(meId) {
      try {
        if (G.API.demo || !ok || Notification.permission !== "granted" || localStorage.getItem(OWNER) !== meId) return;
        const r = await ready(); const sub = r && await r.pushManager.getSubscription();
        if (sub) await G.API.savePushDevice(sub);
      } catch (e) {}
    }
    // a tapped notification while the hub is open: go to that screen
    if (ok) navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && typeof e.data.hubOpen === "string" && e.data.hubOpen) router.open(e.data.hubOpen); });
    if (ok && !G.API.demo) ready().catch(() => {});
    return { state, turnOn, turnOff, sync, ios };
  })();

  // ---------- notification bell (step 3) ----------
  // A ring icon in the top bar with the number of unread notifications. Tapping it opens the newest 20;
  // tapping one opens its screen and marks it read. New ones arrive live (and show a short message).
  const SPOT = { announcement: "#L-floor, #ann", question: "#msgs", feedback: "#msgs", reply: "#L-floor, .msg", task: ".level.now", reminder: "#msgs", mentor_task: "#mentors", mentor_done: "#mentors", checkin: "#checkins" };
  let bellStop = null;
  function bell(bar, before) {
    if (bellStop) bellStop();
    const API = G.API;
    const btn = h('<button type="button" class="btn sm w bell" aria-label="Notifications" title="Notifications" aria-haspopup="dialog" aria-expanded="false"><span aria-hidden="true">🔔</span><b class="bdg hidden" aria-hidden="true"></b></button>');
    bar.insertBefore(btn, before || null);
    const bdg = $(".bdg", btn);
    let count = 0, panel = null, entry = null;
    const paint = () => {
      bdg.textContent = count > 9 ? "9+" : String(count);
      bdg.classList.toggle("hidden", count <= 0);
      btn.setAttribute("aria-label", count ? `Notifications, ${count} unread` : "Notifications");
    };
    const refreshCount = async () => { try { count = await API.unreadCount(); paint(); } catch (e) {} };
    function closePanel(fromBack) {
      if (!panel) return;
      panel.remove(); panel = null; btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", outside, true); document.removeEventListener("keydown", onKey);
      const e = entry; entry = null; router.modalClosed(e, fromBack === true);
    }
    const outside = (e) => { if (panel && !panel.contains(e.target) && !btn.contains(e.target)) closePanel(); };
    const onKey = (e) => { if (e.key === "Escape") closePanel(); };
    async function goTo(n) {
      closePanel();
      if (!n.read_at) { n.read_at = new Date().toISOString(); count = Math.max(0, count - 1); paint(); try { await API.markRead([n.id]); } catch (e) {} }
      if (!n.link) return;
      router.open(n.link);
      const sel = SPOT[n.kind];
      if (sel) for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 150)); const el = document.querySelector(sel); if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); break; } }
    }
    async function openPanel() {
      panel = h(`<div class="bellpanel" role="dialog" aria-label="Notifications"><div class="bh"><b>Notifications</b><button type="button" class="link" data-all>Mark all as read</button></div><div class="pushrow" hidden></div><div class="bl"><div class="spinner"></div></div></div>`);
      drawPushRow($(".pushrow", panel));
      panel.style.top = Math.max(8, Math.round(btn.getBoundingClientRect().bottom + 10)) + "px";
      document.body.append(panel); btn.setAttribute("aria-expanded", "true");
      entry = { close: (fromBack) => closePanel(fromBack) }; router.modalOpened(entry);
      setTimeout(() => { document.addEventListener("click", outside, true); document.addEventListener("keydown", onKey); }, 0);
      $("[data-all]", panel).onclick = async () => { try { await API.markAllRead(); count = 0; paint(); $$(".ni.unread", panel).forEach((x) => x.classList.remove("unread")); } catch (e) { toast(e.message); } };
      let list = [];
      try { list = await API.notifications(); } catch (e) { if (panel) $(".bl", panel).innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
      if (!panel) return;
      const bl = $(".bl", panel); bl.innerHTML = list.length ? "" : '<p class="muted" style="margin:8px 4px">Nothing new yet.</p>';
      list.forEach((n) => {
        const it = h(`<button type="button" class="ni ${n.read_at ? "" : "unread"}"><b>${esc(n.title)}</b>${n.body ? `<span class="nb">${esc(n.body)}</span>` : ""}<span class="muted nt">${esc(ago(n.created_at))}</span></button>`);
        it.onclick = () => goTo(n);
        bl.append(it);
      });
    }
    // the "get these on this phone" row at the top of the list
    async function drawPushRow(row) {
      const me = await API.me().catch(() => null); if (!me || !row.isConnected) return;
      const st = await push.state(me.id).catch(() => "unsupported");
      const T = {
        off: `<span>Get these on this ${push.ios ? "iPhone" : "device"} too, even when the hub is closed.</span><button type="button" class="btn sm g" data-on>Turn on</button>`,
        on: `<span>✓ This device gets notifications.</span><button type="button" class="link" data-off>Turn off</button>`,
        install: `<span><b>To get notifications on this iPhone or iPad:</b> tap Share, then <b>Add to Home Screen</b>, then open the hub from its new icon and come back here.</span>`,
        blocked: `<span>Notifications are blocked for the hub in this device's settings.</span>`,
      }[st];
      if (!T) { row.hidden = true; return; }
      row.innerHTML = T + (st === "on" ? `<label class="quiet"><input type="checkbox" data-quiet ${me.quiet_hours === false ? "" : "checked"}> <span><b>Quiet hours</b> 9 pm – 7 am: no buzzing at night, they arrive in the morning</span></label>` : "");
      row.hidden = false; row.dataset.state = st;
      const q = $("[data-quiet]", row);
      if (q) q.onchange = async () => {
        q.disabled = true;
        try { const v = await API.setQuietHours(q.checked); me.quiet_hours = v; toast(v ? "Quiet hours on: nothing buzzes 9 pm – 7 am" : "Quiet hours off: notifications come at any hour"); }
        catch (e) { q.checked = !q.checked; toast(e.message); }
        q.disabled = false;
      };
      const on = $("[data-on]", row), off = $("[data-off]", row);
      if (on) on.onclick = async () => { on.disabled = true; try { await push.turnOn(me.id); toast("Notifications are on for this device"); } catch (e) { toast(e.message, 4000); } drawPushRow(row); };
      if (off) off.onclick = async () => { try { await push.turnOff(); toast("Notifications are off for this device"); } catch (e) { toast(e.message); } drawPushRow(row); };
    }
    API.me().then((m) => m && push.sync(m.id)).catch(() => {});
    btn.onclick = () => (panel ? closePanel() : openPanel());
    const stopWatch = API.watchNotifications((n) => {
      count++; paint();
      toast("🔔 " + n.title, 3500);
      if (panel) { closePanel(); openPanel(); }
    });
    const onVis = () => { if (!document.hidden) refreshCount(); };   // the live link can drop while a phone sleeps
    document.addEventListener("visibilitychange", onVis);
    refreshCount();
    bellStop = () => { stopWatch(); document.removeEventListener("visibilitychange", onVis); closePanel(); btn.remove(); bellStop = null; };
    return bellStop;
  }

  G.UI = { router, onReturn, bell, push, LAYERS, LAYER_ORDER, layerTag, layerBg, setArt, mascot, bigword, get ART() { return ART; }, $, $$, esc, h, ago, toast, modal, confirmBox, labelChip, teamTitle, parade, progressPct, progressBricks, levels, nowNext, tower, libraryGrid, openItem, addItemModal, coinHtml, studHtml };
})(window);
