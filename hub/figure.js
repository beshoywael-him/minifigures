/* Mini Figures — each kid is one of six minifig pictures (hub/figs/*.png).
   Also holds the real rainforest photos (Wikimedia Commons) used by the hidden eggs. */
(function (G) {
  // Real rainforest photos from Wikimedia Commons (free licences, credited in the app).
  const PHOTOS = {
    fireflies: { file: "Fireflies (35082682316).jpg", name: "Fireflies at night" },
    firefly: { file: "Photinus pyralis Firefly 3.jpg", name: "Firefly" },
    mushroom: { file: "Mycena chlorophos.jpg", name: "Glowing mushroom" },
    mushroom2: { file: "Glowing Mushroom.jpg", name: "Glowing mushrooms" },
    frog: { file: "Red eyed tree frog edit2.jpg", name: "Red-eyed tree frog" },
    toucan: { file: "Ramphastos sulfuratus -Belize Zoo-6a-2c.jpg", name: "Keel-billed toucan" },
    morpho: { file: "Morpho peleides 2.jpg", name: "Blue morpho butterfly" },
    emergent: { file: "Primary Rainforest (10623380025).jpg", name: "Emergent layer: primary rainforest under open sky" },
    canopy: { file: "Rainforest Canopy El Yunque National Forest.jpg", name: "Canopy: El Yunque National Forest" },
    understory: { file: "Chiapas Rainforest.jpg", name: "Understory: Chiapas rainforest" },
    floor: { file: "Buttress Roots St Lucia 0312.jpg", name: "Forest floor: buttress roots, St Lucia" }
  };
  const photo = (k, w = 400) => "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(PHOTOS[k].file) + "?width=" + w;
  const photoPage = (k) => "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(PHOTOS[k].file.replace(/ /g, "_"));

  const hash = (s) => { let h = 0; for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Each Mini Figure is one of six minifig pictures (backgrounds removed), stored in look.fig.
  const FIGS = ["bunny", "butterfly", "croc", "lion", "monkey", "parrot"];
  const figOf = (look, seed) => (look && FIGS.includes(look.fig) ? look.fig : FIGS[hash(seed || "x") % FIGS.length]);
  function render(look, o = {}) {
    const size = o.size || 140, H = Math.round(size * 1.05);
    const f = figOf(look, o.seed);
    return `<span class="mfx" style="height:${H}px" role="img" aria-label="${esc(o.label || "Mini Figure")}"><img src="${G.HUB_BASE || ""}figs/${f}.png" alt="" loading="lazy"></span>`;
  }
  // Mentors are not Mini Figures: each has their own ranger picture (hub/rangers/<name>.png, in look.ranger).
  const RANGERS = [["glass", "Glass ranger"], ["stone", "Stone ranger"], ["wood", "Wood scientist"], ["mushroom", "Mushroom scientist"],
    ["gold", "Gold botanist"], ["leaf", "Leaf explorer"], ["chrome", "Chrome botanist"], ["amber", "Amber gardener"]];
  // Until their picture is added they show their initials on mentor teal.
  function mentor(look, o = {}) {
    const size = o.size || 56, name = o.name || "Mentor";
    const r = look && /^[a-z0-9-]{1,40}$/.test(look.ranger || "") ? look.ranger : null;
    if (r && o.full) return `<span class="mfm full" style="height:${size}px" role="img" aria-label="${esc(name)}"><img src="${G.HUB_BASE || ""}rangers/${r}.png" alt="" loading="lazy" style="height:${size}px"></span>`;
    if (r) return `<span class="mfm" style="width:${size}px;height:${size}px" role="img" aria-label="${esc(name)}"><img src="${G.HUB_BASE || ""}rangers/${r}.png" alt="" loading="lazy"></span>`;
    const ini = String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "M";
    return `<span class="mfm ini" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px" role="img" aria-label="${esc(name)}">${esc(ini)}</span>`;
  }
  G.FIG = { FIGS, figOf, PHOTOS, photo, photoPage, render, mentor, RANGERS };
})(window);
