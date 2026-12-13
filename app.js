"use strict";
const $ = (id) => document.getElementById(id);
const canvas = $("map"), ctx = canvas.getContext("2d");
const TILE = 256, MAXZ = 19, MINZ = 2;
const view = { lat: 20, lon: 0, z: 2 };
const photos = []; // {id, name, thumb(Image), lat, lon}
let selected = null, placing = null, dpr = 1, W = 0, H = 0, nextId = 1;

// ---- projection ----
const worldSize = (z) => TILE * Math.pow(2, z);
function project(lat, lon, z) {
  const s = worldSize(z), r = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
  return { x: (lon + 180) / 360 * s, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * s };
}
function unproject(x, y, z) {
  const s = worldSize(z), n = Math.PI - 2 * Math.PI * y / s;
  return { lat: 180 / Math.PI * Math.atan(Math.sinh(n)), lon: x / s * 360 - 180 };
}

// ---- tiles ----
const tiles = new Map();
let redrawQueued = false;
function queueDraw() {
  if (redrawQueued) return;
  redrawQueued = true;
  requestAnimationFrame(() => { redrawQueued = false; draw(ctx, W, H, view, false); });
}
function tile(z, x, y) {
  const k = z + "/" + x + "/" + y;
  let t = tiles.get(k);
  if (!t) {
    t = new Image();
    t.crossOrigin = "anonymous";
    t.onload = () => { t.ok = true; queueDraw(); onTileLoaded(); };
    t.onerror = () => { t.err = true; onTileLoaded(); setTimeout(() => tiles.delete(k), 5000); };
    t.src = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    tiles.set(k, t);
    if (tiles.size > 400) tiles.delete(tiles.keys().next().value);
  }
  return t;
}
let tileWaiters = [];
function onTileLoaded() { tileWaiters.forEach((f) => f()); }

// Draws the map; returns true when every needed tile has loaded.
function draw(c, w, h, v, forExport) {
  const tz = Math.max(0, Math.min(MAXZ, Math.floor(v.z + 0.0001)));
  const scale = Math.pow(2, v.z - tz), ts = TILE * scale;
  const ctr = project(v.lat, v.lon, tz);
  const n = Math.pow(2, tz);
  const ox = w / 2 - ctr.x * scale, oy = h / 2 - ctr.y * scale;
  c.fillStyle = "#e5e3df";
  c.fillRect(0, 0, w, h);
  let done = true;
  const x0 = Math.floor(-ox / ts), x1 = Math.floor((w - ox) / ts);
  const y0 = Math.max(0, Math.floor(-oy / ts)), y1 = Math.min(n - 1, Math.floor((h - oy) / ts));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const t = tile(tz, ((tx % n) + n) % n, ty);
      if (t.ok) c.drawImage(t, Math.round(ox + tx * ts), Math.round(oy + ty * ts), Math.ceil(ts), Math.ceil(ts));
      else if (!t.err) done = false;
    }
  }
  const pts = photos.filter((p) => p.lat != null);
  pts.forEach((p) => {
    const q = toScreen(p, v, w, h);
    marker(c, q.x, q.y, photos.indexOf(p) + 1, p.thumb, !forExport && p === selected);
  });
  return done;
}
function toScreen(p, v, w, h) {
  const a = project(p.lat, p.lon, v.z), b = project(v.lat, v.lon, v.z);
  let dx = a.x - b.x;
  const ws = worldSize(v.z);
  if (dx > ws / 2) dx -= ws; else if (dx < -ws / 2) dx += ws;
  return { x: w / 2 + dx, y: h / 2 + a.y - b.y };
}
function marker(c, x, y, num, img, sel) {
  const r = 22;
  c.save();
  c.shadowColor = "#0006"; c.shadowBlur = 5;
  c.fillStyle = sel ? "#f59e0b" : "#2563eb";
  c.beginPath(); c.moveTo(x, y); c.lineTo(x - 9, y - r - 6); c.lineTo(x + 9, y - r - 6); c.fill();
  c.beginPath(); c.arc(x, y - r - 12, r + 3, 0, 7); c.fill();
  c.restore();
  c.save();
  c.beginPath(); c.arc(x, y - r - 12, r, 0, 7); c.clip();
  if (img && img.complete) c.drawImage(img, x - r, y - r * 2 - 12, r * 2, r * 2);
  c.restore();
  c.fillStyle = "#111"; c.beginPath(); c.arc(x + r - 4, y - r * 2 - 8, 10, 0, 7); c.fill();
  c.fillStyle = "#fff"; c.font = "bold 12px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(num, x + r - 4, y - r * 2 - 8);
}

// ---- sizing ----
function resize() {
  dpr = window.devicePixelRatio || 1;
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  queueDraw();
}
new ResizeObserver(resize).observe(canvas);

// ---- interaction ----
const ptrs = new Map();
let drag = null;
function clampView() {
  view.z = Math.max(MINZ, Math.min(MAXZ, view.z));
  view.lat = Math.max(-84, Math.min(84, view.lat));
  view.lon = ((view.lon + 540) % 360) - 180;
}
function panBy(dx, dy) {
  const c = project(view.lat, view.lon, view.z);
  Object.assign(view, unproject(c.x - dx, c.y - dy, view.z));
  clampView(); queueDraw();
}
function zoomAt(px, py, nz) {
  nz = Math.max(MINZ, Math.min(MAXZ, nz));
  const before = unproject(project(view.lat, view.lon, view.z).x + (px - W / 2), project(view.lat, view.lon, view.z).y + (py - H / 2), view.z);
  view.z = nz;
  const a = project(before.lat, before.lon, nz);
  Object.assign(view, unproject(a.x - (px - W / 2), a.y - (py - H / 2), nz));
  clampView(); queueDraw();
}
const dist = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
const mid = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  drag = { moved: false, sx: e.offsetX, sy: e.offsetY, d: ptrs.size === 2 ? dist() : 0 };
});
canvas.addEventListener("pointermove", (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  const nx = e.offsetX, ny = e.offsetY;
  if (ptrs.size === 1) {
    panBy(nx - p.x, ny - p.y);
    if (Math.hypot(nx - drag.sx, ny - drag.sy) > 6) drag.moved = true;
    p.x = nx; p.y = ny;
  } else if (ptrs.size === 2) {
    const m0 = mid(), d0 = dist();
    p.x = nx; p.y = ny;
    const m1 = mid(), d1 = dist();
    panBy(m1.x - m0.x, m1.y - m0.y);
    if (d0 > 0) zoomAt(m1.x, m1.y, view.z + Math.log2(d1 / d0));
    drag.moved = true;
  }
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (e.type === "pointerup" && drag && !drag.moved && ptrs.size === 0) tap(e.offsetX, e.offsetY);
  if (ptrs.size === 0) drag = null; else drag.moved = true;
}
canvas.addEventListener("pointerup", endPtr);
canvas.addEventListener("pointercancel", endPtr);
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  zoomAt(e.offsetX, e.offsetY, view.z - e.deltaY * 0.0025);
}, { passive: false });
canvas.addEventListener("dblclick", (e) => zoomAt(e.offsetX, e.offsetY, Math.round(view.z) + 1));
$("zin").onclick = () => zoomAt(W / 2, H / 2, Math.round(view.z) + 1);
$("zout").onclick = () => zoomAt(W / 2, H / 2, Math.round(view.z) - 1);

function tap(x, y) {
  if (placing) {
    const c = project(view.lat, view.lon, view.z);
    const g = unproject(c.x + x - W / 2, c.y + y - H / 2, view.z);
    placing.lat = g.lat; placing.lon = g.lon;
    placing = null; hint(); renderList(); queueDraw();
    return;
  }
  let best = null, bd = 30 * 30;
  photos.forEach((p) => {
    if (p.lat == null) return;
    const q = toScreen(p, view, W, H);
    const d = (q.x - x) ** 2 + (q.y - 34 - y) ** 2;
    if (d < bd) { bd = d; best = p; }
  });
  select(best);
}
function select(p) {
  selected = p; renderList(); queueDraw();
  const li = p && document.querySelector(`li[data-id="${p.id}"]`);
  if (li) li.scrollIntoView({ block: "nearest" });
}
function hint(t) { $("hint").hidden = !t; $("hint").textContent = t || ""; }

// ---- photos ----
function thumbOf(img) {
  const s = 96, c = document.createElement("canvas");
  c.width = c.height = s;
  const m = Math.min(img.width, img.height);
  c.getContext("2d").drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, s, s);
  const t = new Image(); t.src = c.toDataURL("image/jpeg", 0.7);
  return t;
}
async function addFile(f) {
  let gps = null;
  try { gps = readGps(await f.arrayBuffer()); } catch (e) { /* ignore */ }
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); return null; }
  const p = { id: nextId++, name: f.name, thumb: thumbOf(img), lat: gps && gps.lat, lon: gps && gps.lon };
  if (!gps) p.lat = p.lon = null;
  URL.revokeObjectURL(url);
  await p.thumb.decode().catch(() => {});
  photos.push(p);
  return p;
}
$("file").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  hint("Loading…");
  const added = [];
  for (const f of files) { const p = await addFile(f); if (p) added.push(p); }
  const missing = added.filter((p) => p.lat == null).length;
  hint(missing ? `${missing} photo(s) without GPS: tap “Place” in the list` : "");
  if (missing) setTimeout(() => hint(), 5000);
  fit();
  renderList();
});
function fit() {
  const pts = photos.filter((p) => p.lat != null);
  if (!pts.length) return;
  const lats = pts.map((p) => p.lat), lons = pts.map((p) => p.lon);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
  view.lat = (minLat + maxLat) / 2; view.lon = (minLon + maxLon) / 2;
  let z = MAXZ - 3;
  const padX = 90, padTop = 110, padBot = 30;
  for (; z > MINZ; z--) {
    const a = project(maxLat, minLon, z), b = project(minLat, maxLon, z);
    if (b.x - a.x < W - padX && b.y - a.y < H - padTop - padBot) break;
  }
  view.z = z; clampView(); queueDraw();
}
function fmt(p) { return `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`; }
function renderList() {
  const ul = $("list");
  ul.textContent = "";
  photos.forEach((p, i) => {
    const li = document.createElement("li");
    li.dataset.id = p.id;
    if (p === selected) li.className = "sel";
    li.innerHTML = '<span class="num"></span><img alt=""><div class="info"><div class="name"></div><div class="pos"></div></div>';
    li.querySelector(".num").textContent = i + 1;
    li.querySelector("img").src = p.thumb.src;
    li.querySelector(".name").textContent = p.name;
    li.querySelector(".pos").textContent = p.lat == null ? "No GPS data" : fmt(p);
    const place = document.createElement("button");
    place.textContent = p.lat == null ? "Place" : "Move";
    place.onclick = (e) => { e.stopPropagation(); placing = p; hint("Tap the map to place photo " + (i + 1)); };
    const del = document.createElement("button");
    del.className = "del"; del.textContent = "✕"; del.setAttribute("aria-label", "Remove");
    del.onclick = (e) => {
      e.stopPropagation(); photos.splice(i, 1);
      if (selected === p) selected = null;
      renderList(); queueDraw();
    };
    li.append(place, del);
    li.onclick = () => {
      select(p);
      if (p.lat != null) { view.lat = p.lat; view.lon = p.lon; queueDraw(); }
    };
    ul.append(li);
  });
  $("empty").hidden = photos.length > 0;
  $("exportBtn").disabled = !photos.some((p) => p.lat != null);
}

// ---- export ----
function coordText() {
  return photos.map((p, i) => p.lat == null ? null : `${i + 1}. ${p.name}: ${fmt(p)}`).filter(Boolean).join("\n");
}
async function exportMap() {
  const btn = $("exportBtn");
  btn.disabled = true; btn.textContent = "Rendering…";
  const ew = 1200, eh = Math.round(ew * Math.min(1.6, Math.max(0.6, H / W)));
  const ev = { ...view };
  // Match the on-screen framing, scaled to the export size.
  ev.z = view.z + Math.log2(ew / W);
  const off = document.createElement("canvas");
  off.width = ew; off.height = eh;
  const oc = off.getContext("2d");
  let ok = false;
  for (let i = 0; i < 40 && !ok; i++) {
    ok = draw(oc, ew, eh, ev, true);
    if (!ok) await new Promise((r) => { tileWaiters.push(r); setTimeout(r, 250); });
    tileWaiters = [];
  }
  const lines = coordText().split("\n");
  const pad = 20, lh = 26, legendH = pad * 2 + lines.length * lh;
  const out = document.createElement("canvas");
  out.width = ew; out.height = eh + legendH;
  const c = out.getContext("2d");
  c.fillStyle = "#fff"; c.fillRect(0, 0, out.width, out.height);
  c.drawImage(off, 0, 0);
  c.fillStyle = "#fffd"; c.font = "13px sans-serif"; c.textAlign = "right"; c.textBaseline = "alphabetic";
  c.fillRect(ew - 200, eh - 20, 200, 20);
  c.fillStyle = "#333"; c.fillText("© OpenStreetMap contributors", ew - 6, eh - 6);
  c.fillStyle = "#111"; c.font = "18px ui-monospace, Menlo, monospace"; c.textAlign = "left"; c.textBaseline = "middle";
  lines.forEach((l, i) => c.fillText(l, pad, eh + pad + lh * i + lh / 2));
  let blob;
  try { blob = await new Promise((r) => out.toBlob(r, "image/png")); } catch (e) { blob = null; }
  btn.disabled = false; btn.textContent = "Export";
  if (!blob) { alert("Could not render the map image (tiles failed to load)."); return; }
  exportBlob = blob;
  if ($("preview").src.startsWith("blob:")) URL.revokeObjectURL($("preview").src);
  $("preview").src = URL.createObjectURL(blob);
  $("coords").value = coordText();
  $("coords").rows = Math.min(10, lines.length + 1);
  $("dlg").showModal();
}
let exportBlob = null;
$("exportBtn").onclick = exportMap;
$("copy").onclick = async () => {
  const t = $("coords").value;
  try { await navigator.clipboard.writeText(t); }
  catch (e) { $("coords").select(); document.execCommand("copy"); }
  $("copy").textContent = "Copied ✓";
  setTimeout(() => ($("copy").textContent = "Copy coordinates"), 1500);
};
$("save").onclick = async () => {
  const file = new File([exportBlob], "picturemap.png", { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: $("coords").value }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(exportBlob); a.download = "picturemap.png"; a.click();
};

// ---- init ----
resize();
renderList();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
