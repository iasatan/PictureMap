// Minimal JPEG EXIF GPS reader. Returns {lat, lon} or null.
function readGps(buf) {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let o = 2;
  while (o + 4 < v.byteLength) {
    const m = v.getUint16(o), len = v.getUint16(o + 2);
    if (m === 0xffe1 && v.getUint32(o + 4) === 0x45786966) return parseTiff(v, o + 10);
    if ((m & 0xff00) !== 0xff00 || m === 0xffda) break;
    o += 2 + len;
  }
  return null;
}

function parseTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (p) => v.getUint16(p, le), u32 = (p) => v.getUint32(p, le);
  const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };
  function ifd(off) {
    const tags = {};
    const n = u16(t + off);
    for (let i = 0; i < n; i++) {
      const e = t + off + 2 + i * 12;
      const type = u16(e + 2), cnt = u32(e + 4);
      const size = (sizes[type] || 1) * cnt;
      const p = size > 4 ? t + u32(e + 8) : e + 8;
      let val;
      if (type === 2) {
        val = "";
        for (let k = 0; k < cnt - 1; k++) val += String.fromCharCode(v.getUint8(p + k));
      } else if (type === 5) {
        val = [];
        for (let k = 0; k < cnt; k++) val.push(u32(p + k * 8) / (u32(p + k * 8 + 4) || 1));
      } else if (type === 3) val = u16(p);
      else val = u32(p);
      tags[u16(e)] = val;
    }
    return tags;
  }
  try {
    const gpsOff = ifd(u32(t + 4))[0x8825];
    if (gpsOff == null) return null;
    const g = ifd(gpsOff);
    if (!g[2] || !g[4]) return null;
    const dms = (a) => a[0] + a[1] / 60 + a[2] / 3600;
    let lat = dms(g[2]), lon = dms(g[4]);
    if (g[1] === "S") lat = -lat;
    if (g[3] === "W") lon = -lon;
    if (!isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0)) return null;
    return { lat, lon };
  } catch (e) {
    return null;
  }
}
