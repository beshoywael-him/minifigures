/* Layer art (admins): one picture per rainforest layer and the sign-in page. A plain white background is cut out. */
(function (G) {
  const { $, $$, esc, h, toast, confirmBox } = G.UI;
  const API = G.API;

  // Remove a plain background by flood-filling from the photo's edges, then trim to the piece.
  function cutout(img, tol) {
    const max = 900, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), hgt = Math.round(img.naturalHeight * k);
    const c = document.createElement("canvas"); c.width = w; c.height = hgt;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, w, hgt);
    const im = x.getImageData(0, 0, w, hgt), d = im.data;
    // background colour = median of the border pixels
    const R = [], Gc = [], B = [];
    for (let i = 0; i < w; i += 3) [0, hgt - 1].forEach((yy) => { const p = (yy * w + i) * 4; R.push(d[p]); Gc.push(d[p + 1]); B.push(d[p + 2]); });
    for (let j = 0; j < hgt; j += 3) [0, w - 1].forEach((xx) => { const p = (j * w + xx) * 4; R.push(d[p]); Gc.push(d[p + 1]); B.push(d[p + 2]); });
    const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
    const bg = [med(R), med(Gc), med(B)];
    const dist = (p) => Math.hypot(d[p] - bg[0], d[p + 1] - bg[1], d[p + 2] - bg[2]);
    const seen = new Uint8Array(w * hgt), q = new Int32Array(w * hgt); let qh = 0, qt = 0;
    const push = (i) => { if (!seen[i] && dist(i * 4) < tol) { seen[i] = 1; q[qt++] = i; } };
    for (let i = 0; i < w; i++) { push(i); push((hgt - 1) * w + i); }
    for (let j = 0; j < hgt; j++) { push(j * w); push(j * w + w - 1); }
    while (qh < qt) { const i = q[qh++], px = i % w, py = (i / w) | 0; d[i * 4 + 3] = 0;
      if (px > 0) push(i - 1); if (px < w - 1) push(i + 1); if (py > 0) push(i - w); if (py < hgt - 1) push(i + w); }
    // soften the edge: pixels touching the removed area that are close to the background get partly see-through
    for (let i = 0; i < w * hgt; i++) {
      if (seen[i]) continue; const px = i % w, py = (i / w) | 0;
      const nb = (px > 0 && seen[i - 1]) || (px < w - 1 && seen[i + 1]) || (py > 0 && seen[i - w]) || (py < hgt - 1 && seen[i + w]);
      if (nb) { const t = Math.min(1, Math.max(0, (dist(i * 4) - tol) / tol)); d[i * 4 + 3] = Math.round(255 * (0.35 + 0.65 * t)); }
    }
    x.putImageData(im, 0, 0);
    let x0 = w, y0 = hgt, x1 = -1, y1 = -1;
    for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 20) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    if (x1 < 0) return null;
    const pad = 4; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(hgt - 1, y1 + pad);
    const out = document.createElement("canvas"); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext("2d").drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  function asIs(img) {
    const max = 900, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), hgt = Math.round(img.naturalHeight * k);
    const c = document.createElement("canvas"); c.width = w; c.height = hgt;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, w, hgt);
    const d = x.getImageData(0, 0, w, hgt).data;
    let x0 = w, y0 = hgt, x1 = -1, y1 = -1;
    for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 20) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    if (x1 < 0) return null;
    const out = document.createElement("canvas"); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext("2d").drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }
  // true when the picture already has a see-through background (a PNG cut-out)
  function hasAlpha(img) {
    const c = document.createElement("canvas"); c.width = 40; c.height = 40;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 40, 40);
    const d = x.getImageData(0, 0, 40, 40).data; let n = 0;
    for (let i = 0; i < 40; i++) [0, 39].forEach((j) => { if (d[(j * 40 + i) * 4 + 3] < 200) n++; if (d[(i * 40 + j) * 4 + 3] < 200) n++; });
    return n > 40;
  }

  let ALL = [];
  async function open(view, back) {
    view.innerHTML = `<button class="btn sm w back" id="bk">◀ All teams</button><div class="card" id="artcard"></div>`;
    $("#bk").onclick = back;
    artCard($("#artcard"));
  }

  // Layer art: one 3D animal (or any picture) per rainforest layer, plus the sign-in picture
  async function artCard(box) {
    const art = await API.art(); G.UI.setArt(art);
    const SLOTS_ART = [["hero", "Sign-in page"], ["emergent", "Emergent layer"], ["canopy", "Canopy"], ["understory", "Understory"], ["floor", "Forest floor"]];
    box.innerHTML = `<h3>Layer art</h3><p style="margin-top:0">Put one 3D animal (or any picture) in each rainforest layer. PNGs with a see-through background look best; a plain white background is cut out for you.</p>
      <div class="artgrid">${SLOTS_ART.map(([k, n]) => `<div class="artslot" data-layer="${k === "hero" ? "emergent" : k}"><div class="artpv">${art[k] ? `<img src="${esc(art[k])}" alt="">` : '<span>Empty</span>'}</div>
        <b>${n}</b><div class="acts"><label class="btn sm" style="cursor:pointer">${art[k] ? "Change" : "Upload"}<input type="file" accept="image/*" data-k="${k}" hidden></label>${art[k] ? `<button class="btn sm w" data-x="${k}">Remove</button>` : ""}</div></div>`).join("")}</div>`;
    $$("input[data-k]", box).forEach((inp) => (inp.onchange = () => {
      const file = inp.files[0]; if (!file) return;
      const im = new Image();
      im.onload = () => {
        const c = hasAlpha(im) ? asIs(im) : cutout(im, 38);
        if (!c) { toast("Nothing left after cutting. Try a picture with a plainer background."); return; }
        c.toBlob(async (b) => { try { await API.setArt(inp.dataset.k, b); toast("Saved"); artCard(box); } catch (e) { toast(e.message, 3500); } }, "image/png");
      };
      im.onerror = () => toast("This picture can't be opened. Try a JPG or PNG.");
      im.src = URL.createObjectURL(file);
    }));
    $$("[data-x]", box).forEach((b) => (b.onclick = async () => { if (await confirmBox("Remove this picture?", "The layer will show without art.", "Remove", "r")) { await API.clearArt(b.dataset.x); artCard(box); } }));
  }

  G.STUDIO = { open, cutout };
})(window);
