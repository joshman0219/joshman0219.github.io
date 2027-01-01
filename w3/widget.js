// The weather widget for Scriptable: pictures of the 3D models, the temperature, the next rain, sunset or candles.
// Pictures of the 3D models in the person's own weather apps, by place, season, light and weather. They stand on the person's own site.
const PICS = "https://joshman0219.github.io/w3/", HR = 36e5, NB = "\u00a0", RAD = Math.PI / 180
const PLACES = [
  { id: "atl", name: "Atlanta", lat: 33.86, lon: -84.35, zone: "America/New_York", ratio: 1.0949 },
  { id: "memphis", name: "Memphis", lat: 35.12, lon: -89.88, zone: "America/Chicago", ratio: 1.0791 },
  { id: "sky", name: "Big Sky", lat: 45.29, lon: -111.42, zone: "America/Denver", ratio: 1.0291 },
]
const SWITCH = "Tap to switch"
// the sky behind the model: top, middle, bottom. White words pass on the upper half
const SKIES = { dawn: ["#38568F", "#8A7BA3", "#EDB794"], clear: ["#1F64AA", "#4A8CC8", "#BCD9EC"], part: ["#23629F", "#4C88BE", "#B9D3E3"], gold: ["#3E4A86", "#96618A", "#EFA277"], dusk: ["#2B3569", "#5E5288", "#B4788C"], cloud: ["#355F88", "#567E9E", "#AFC3CF"], fog: ["#395B79", "#5B7D97", "#A6BAC6"], rain: ["#37536C", "#4F6B82", "#93A7B4"], storm: ["#2E445B", "#465E75", "#8599A8"], snow: ["#335F8D", "#547FA5", "#B9CDD9"], night: ["#0F1838", "#1D2A56", "#3B4A7C"], wetNight: ["#121B35", "#222F4C", "#3A4A64"] }
const INK = "#FFFFFF", SOFT = "#FFFFFFD9", SUN = "#FFD15C", WARN = "#FFD54A", NAVY = "#0B1330"
const WORD = { rain: "Rain", snow: "Snow", storm: "Storms" }, SAYS = { clear: "Clear", part: "Partly cloudy", cloud: "Cloudy", fog: "Fog", rain: "Rain", snow: "Snow", storm: "Storms" }, GLYPH = { clear: "clear", part: "partly", cloud: "cloud", fog: "fog", rain: "rain", snow: "snow", storm: "storm" }
const kindOf = k => k >= 95 ? "storm" : (k >= 71 && k <= 77) || k === 85 || k === 86 ? "snow" : k >= 51 ? "rain" : k >= 45 ? "fog" : k >= 3 ? "cloud" : k === 2 ? "part" : "clear"
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;                                           // month: 1 to 12. dayAt(2026, 11, 31) is Dec 1
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };   // each format is made 1 time: to make one is slow
const dayOf = (when, zone) => {   // NaN when there is no date: null, "", a text that is no date. Guard it, and show a dash
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;   // a day already
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};   // 1e9 to 4e9 are the seconds of 2001 to 2096. As ms they would be 5 weeks of 1970
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};

// The sun to the minute (NOAA's method). under: degrees below the horizon. rise: the morning in place of the evening
function sunAt(day, p, under = .833, rise = false) {
  let t = day * DAY + (12 - p.lon / 15) * HR
  for (let i = 0; i < 3; i++) {
    const T = (t / DAY + 2440587.5 - 2451545) / 36525, L = (280.46646 + T * 36000.76983) % 360, M = (357.52911 + T * 35999.05029) * RAD, e = .016708634 - T * .000042037, s = Math.sin
    const C = s(M) * (1.914602 - T * .004817) + s(2 * M) * .019993 + s(3 * M) * .000289, om = (125.04 - 1934.136 * T) * RAD, lam = (L + C - .00569 - .00478 * s(om)) * RAD, ep = (23.4392911 - .0130042 * T + .00256 * Math.cos(om)) * RAD, y = Math.tan(ep / 2) ** 2, l2 = 2 * L * RAD
    const dec = Math.asin(s(ep) * s(lam)), eq = 4 / RAD * (y * s(l2) - 2 * e * s(M) + 4 * e * y * s(M) * Math.cos(l2) - .5 * y * y * s(2 * l2) - 1.25 * e * e * s(2 * M))
    const c = (Math.sin(-under * RAD) - Math.sin(p.lat * RAD) * s(dec)) / (Math.cos(p.lat * RAD) * Math.cos(dec)); t = day * DAY + (720 - 4 * p.lon - eq + (rise ? -4 : 4) * Math.acos(c) / RAD) * 6e4
  }
  return t
}
// Shabbos and the holidays when candles are lit
const hebrew = (() => { try { return new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long", timeZone: "UTC" }) } catch { return null } })()
const weekday = day => ((day + 4) % 7 + 7) % 7
function holy(day) {
  if (!hebrew) return ""; const p = Object.fromEntries(hebrew.formatToParts(day * 864e5 + 432e5).map(x => [x.type, x.value])), m = p.month || "", n = +p.day
  if (/^Tish/.test(m)) return n === 10 ? "The fast" : [1, 2, 15, 16, 22, 23].includes(n) ? "Yom tov" : ""
  return (/^Nis/.test(m) && [15, 16, 21, 22].includes(n)) || (/^Siv/.test(m) && [6, 7].includes(n)) ? "Yom tov" : ""
}
const rests = day => weekday(day) === 6 || !!holy(day)
const clock = (ms, round, loc, p) => formatOf(loc, { timeZone: p.zone, hour: "numeric", minute: "2-digit" }).format(round(ms / 6e4) * 6e4).replace(/\s/g, NB)
const hourSay = (ms, loc, p) => formatOf(loc, { timeZone: p.zone, hour: "numeric" }).format(ms).replace(/\s/g, NB)
const daySay = (day, loc, weekday = "short") => formatOf(loc, { timeZone: "UTC", weekday }).format(day * DAY + 432e5)
const brief = s => s.replace(/\s?[AP]M$/i, "")
// Only on a Friday: the candle time, a live countdown for the last 3 hours, and from lighting until midnight when Shabbos ends. On all other days: the next sunset or sunrise
function eveningAt(now, loc, p) {
  const d = dayOf(now, p.zone), up = sunAt(d, p, .833, true), down = sunAt(d, p), at = (t, how) => clock(t, how, loc, p)
  if (weekday(d) === 5) {
    const t = down - 18 * 6e4; if (now < t) return { candles: true, long: `Candles at ${at(t, Math.floor)}`, short: `Candles ${at(t, Math.floor)}`, next: t, live: t - now < 3 * HR }
    let e = d + 1; while (rests(e + 1) && e < d + 5) e++; const z = at(sunAt(e, p, 8.5), Math.ceil), far = e > d + 1 ? daySay(e, loc) + " " : ""
    return { candles: true, long: `${holy(e) || "Shabbos"} ends ${far}${z}`, short: `${holy(e) || "Shabbos"} ends ${far}${brief(z)}`, next: 0 }
  }
  const text = now < up ? `Sunrise ${at(up, Math.round)}` : now < down ? `Sunset ${at(down, Math.round)}` : `Sunrise ${at(sunAt(d + 1, p, .833, true), Math.round)}`
  return { candles: false, long: text, short: text, next: 0 }
}
function rainAt(s, now, loc, p) {
  const i0 = Math.max(0, Math.floor((now - s.from) / HR)), n = s.T.length, wet = i => i < n && s.K[i] >= 51 && s.P[i] >= 40, when = i => s.from + i * HR, today = dayOf(now, p.zone)
  const label = i => { const t = when(i), d = dayOf(t, p.zone); if (d === today + 1 && dayOf(t - 1, p.zone) === today && /^en/.test(loc)) return "midnight"; return hourSay(t, loc, p) + (d === today ? "" : " " + daySay(d, loc)) }
  if (wet(i0)) { let e = i0; while (e < n && (wet(e) || wet(e + 1))) e++; const w = WORD[kindOf(s.K[i0])]; return e - i0 > 24 || e >= n ? `${w} on and off` : `${w} until ${label(e)}` }
  let i = i0; while (i < n && !wet(i)) i++
  if (i >= n) return "Dry all week"
  const w = WORD[kindOf(s.K[i])]; return i - i0 < 36 ? `${w} at ${label(i)}` : ((D) => D - today > 3 ? `Dry through ${daySay(D - 1, loc, "long")}` : `${w} on ${daySay(D, loc, "long")}`)(dayOf(when(i), p.zone))
}
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]))
const placeOf = ctx => { const i = PLACES.findIndex(p => p.name === settingsOf(ctx).option); return { fixed: i >= 0, i: i >= 0 ? i : (ctx.state.at ?? 0) % 3 } }
// which picture: the season, the light and the weather
function lightAt(now, p, kind) {
  const d = dayOf(now, p.zone), up = sunAt(d, p, .833, true), down = sunAt(d, p), m = partsOf(d), gloom = kind !== "clear" && kind !== "part"
  const season = m.month === 12 || m.month < 3 || (m.month === 3 && m.n < 10) ? "winter" : m.month < 6 ? "spring" : m.month < 9 || (m.month === 9 && m.n < 22) ? "summer" : "fall"
  let slot = now < up - .5 * HR || now > down + .65 * HR ? "night" : now < up + HR ? "dawn" : now > down ? "dusk" : now > down - HR ? "gold" : "day"
  if (gloom && slot !== "day") slot = slot === "night" || slot === "dusk" ? "night" : "day"
  const sky = slot === "night" ? (gloom ? "wetNight" : "night") : slot === "day" ? kind : slot
  let s = slot, k = slot === "day" || slot === "night" ? kind : "clear"; if (season === "summer" && k === "snow") k = "rain"
  if (p.id !== "atl") { if (s === "dawn") s = "gold"; k = { part: "clear", storm: "rain", fog: "cloud" }[k] ?? k }
  // these four were never drawn in every size: the gold one is the same light
  if (/^(atl-(fall|winter)-dawn|sky-(spring|summer)-dusk)$/.test(`${p.id}-${season}-${s}`)) s = "gold"
  return { pic: `${p.id}-${season}-${s}-${k}`, sky, slot, up, down }
}
const partsOf = day => { const d = new Date(day * DAY); return { month: d.getUTCMonth() + 1, n: d.getUTCDate() } }
function facts(ctx) {
  const { i, fixed } = placeOf(ctx), p = PLACES[i], s = ctx.state.wx?.[i], now = ctx.now, loc = ctx.locale, f = ctx.units.temperature === "fahrenheit", deg = c => String(Math.round(f ? c * 1.8 + 32 : c)).replace("-", "−")
  const d = { p, fixed, temp: "—", hi: "—", lo: "—", kind: "clear", rain: "Forecast on its way", eve: eveningAt(now, loc, p), hours: [], days: [], warn: "" }
  if (s) {
    const j = Math.min(s.T.length - 1, Math.max(0, Math.floor((now - s.from) / HR))), fresh = now - s.at < 45 * 6e4, today = dayOf(now, p.zone), day = s.D.indexOf(today)
    d.temp = deg(fresh ? s.now.t : s.T[j]) + "°" + (f ? "F" : "C"); d.kind = kindOf(fresh ? s.now.k : s.K[j])
    if (day >= 0) { d.hi = deg(Math.max(s.hi[day], fresh ? s.now.t : -99)) + "°"; d.lo = deg(Math.min(s.lo[day], fresh ? s.now.t : 99)) + "°" }
    d.rain = now - s.at > 2 * HR + 5 * 6e4 ? `As of ${hourSay(s.at, loc, p)}${dayOf(s.at, p.zone) === today ? "" : " " + daySay(dayOf(s.at, p.zone), loc)}` : rainAt(s, now, loc, p)
    for (let q = 1; q < 12; q += 2) if (j + q < s.T.length) d.hours.push({ t: hourSay(s.from + (j + q) * HR, loc, p), v: deg(s.T[j + q]) + "°", k: kindOf(s.K[j + q]), n: !s.N[j + q] })
    for (let q = day + 1; day >= 0 && q < s.D.length && d.days.length < 5; q++) d.days.push({ t: daySay(s.D[q], loc), hi: deg(s.hi[q]) + "°", lo: deg(s.lo[q]) + "°", k: kindOf(s.C[q]) })
    d.warn = (s.W || []).filter(w => w.b < now + 12 * HR && w.e > now)[0]?.n ?? ""
  }
  d.light = lightAt(now, p, d.kind); d.sky = !s ? "" : d.kind === "clear" && !/^(night|dusk)$/.test(d.light.slot) ? "Sunny" : SAYS[d.kind]; return d
}

async function load(ctx) {
    const list = k => PLACES.map(p => p[k]).join(","), url = `https://api.open-meteo.com/v1/forecast?latitude=${list("lat")}&longitude=${list("lon")}&timezone=auto&timeformat=unixtime&forecast_days=7&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,precipitation_probability,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min`
    const alerts = Promise.all(PLACES.map(async p => { try { const r = await fetch(`https://api.weather.gov/alerts/active?point=${p.lat},${p.lon}`); if (!r.ok) return null; return ((await r.json()).features || []).map(f => f.properties).filter(a => a?.status === "Actual" && /warning$/i.test(a.event || "")).slice(0, 3).map(a => ({ n: a.event, b: Date.parse(a.onset || a.effective) || 0, e: Date.parse(a.ends || a.expires) || 0 })) } catch { return null } }))
    const r = await fetch(url); if (!r.ok) throw new Error("HTTP " + r.status + " for the forecast: " + (await r.text()).slice(0, 200))
    const all = [].concat(await r.json()), W = await alerts; if (all.length < 3) throw new Error("The forecast came back short")
    ctx.state.wx = all.slice(0, 3).map((j, i) => { const h = j.hourly, c = j.current; if (!h?.time?.length || c?.temperature_2m == null) throw new Error("The forecast came back empty")
      return { at: Date.now(), from: h.time[0] * 1000, T: h.temperature_2m.map((t, q) => t ?? h.temperature_2m[q - 1] ?? c.temperature_2m), P: h.precipitation_probability.map(p => p ?? 0), K: h.weather_code.map(k => k ?? 2), N: h.is_day.map(n => n ? 1 : 0), D: j.daily.time.map(t => dayOf(t * 1000 + 12 * HR, PLACES[i].zone)), C: j.daily.weather_code.map(k => k ?? 2), hi: j.daily.temperature_2m_max, lo: j.daily.temperature_2m_min, now: { t: c.temperature_2m, k: c.weather_code ?? 2 }, W: W[i] ?? ctx.state.wx?.[i]?.W ?? [] } })
}
function timeline(ctx) {
    const h = Math.floor(ctx.now / HR) * HR, p = PLACES[placeOf(ctx).i], { up, down } = lightAt(ctx.now, p, "clear"), c = eveningAt(ctx.now, ctx.locale, p), L = [1, 2, 3, 4].map(i => h + i * HR).concat([up - .5 * HR, up + HR, down - HR, down, down + .65 * HR].map(t => t + 1000), c.next ? [c.next + 1000, c.next - 3 * HR + 1000] : [])
    return [...new Set(L.filter(t => t > ctx.now + 6e4 && t <= h + 4 * HR).sort((a, b) => a - b))].slice(0, 6).map(at => ({ at }))
}

// ---- drawn with Scriptable
const VERSION = 3, NAVY3 = NAVY, SIZES = { small: [162, 162], medium: [342, 162], large: [342, 358] }
const files = FileManager.local(), fileOf = n => files.joinPath(files.cacheDirectory(), "weather-" + n)
const C = (hex, a = 1) => new Color(hex.slice(0, 7), a)
async function fetch(url) { const r = new Request(url); r.timeoutInterval = /weather\.gov/.test(url) ? 3 : 12; const s = await r.loadString(), k = r.response?.statusCode ?? 0; return { ok: k >= 200 && k < 300, status: k, json: async () => JSON.parse(s), text: async () => s } }
const seasonOf = m => m === 12 || m < 3 ? "winter" : m < 6 ? "spring" : m < 9 ? "summer" : "fall"
const picFile = (set, pic) => fileOf(`v${VERSION}-${set || "l"}-${pic}.png`), picUrl = (set, pic) => PICS + (set ? set + "/" : "") + pic + ".png?v=" + VERSION
async function pictureOf(set, pic) {
  const f = picFile(set, pic); if (files.fileExists(f)) { const i = files.readImage(f); if (i) return i }
  const r = new Request(picUrl(set, pic)); r.timeoutInterval = 12; const i = await r.loadImage(); try { files.write(f, Data.fromPNG(i)) } catch (e) {} return i
}
const mix = (list, t) => { const q = Math.min(list.length - 1.0001, Math.max(0, t * (list.length - 1))), i = Math.floor(q), f = q - i, n = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)), a = n(list[i]), b = n(list[i + 1]); return "#" + a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, "0")).join("") }
const ramp = (list, t) => { const q = Math.min(list.length - 1.0001, Math.max(0, t * (list.length - 1))), i = Math.floor(q); return list[i] + (list[i + 1] - list[i]) * (q - i) }
// the ground: the sky of the hour, the model, and shade where the words stand
// It is drawn once and kept, so that after a tap the phone only opens one finished picture
async function groundOf(d, f) {
  const to = fileOf(`ground${VERSION}b-${f[0]}-${d.light.pic}-${d.light.sky}.png`); if (files.fileExists(to)) { const i = files.readImage(to); if (i) return i }
  const [i, whole] = await drawGround(d, f); if (whole) try { files.write(to, Data.fromPNG(i)) } catch (e) { console.error("keep: " + e) }
  return i
}
async function drawGround(d, f) {
  let whole = true
  const [W, H] = SIZES[f], c = new DrawContext(), S = SKIES[d.light.sky], sky = [S[0], S[0], S[1], S[2]]; c.size = new Size(W, H); c.opaque = true; c.respectScreenScale = true
  const box = (x, y, w, h, hex, a = 1) => { if (a <= 0) return; c.setFillColor(C(hex, a)); c.fillRect(new Rect(x, y, w, h)) }
  for (let y = 0; y < H; y++) box(0, y, W, 1, mix(sky, y / H))
  if (d.light.sky === "night") { let s = 41; const r = () => (s = s * 16807 % 2147483647) / 2147483647; c.setFillColor(C("#FFFFFF", .7)); for (let i = 0; i < 34; i++) { const x = r() * W, y = r() * .6 * H, q = .5 + r() * .7; c.fillEllipse(new Rect(x - q, y - q, 2 * q, 2 * q)) } }
  try {
    if (f === "large") { const r = d.p.ratio, w = Math.min(276, 242 * r); c.drawImageInRect(await pictureOf("", d.light.pic), new Rect(W - w - 6, 30 + (242 - w / r) / 2, w, w / r)) }
    else { const im = await pictureOf(f[0], d.light.pic), k = Math.max(W / im.size.width, H / im.size.height), w = im.size.width * k, h = im.size.height * k; c.drawImageInRect(im, new Rect((W - w) / 2, (H - h) / 2, w, h)) }
  } catch (e) { whole = false; console.error("picture: " + e) }
  const up = (h, a) => { for (let y = 0; y < h; y++) box(0, H - h + y, W, 1, NAVY, ramp([0, .55, a], y / h)) }
  if (f === "small") { for (let y = 0; y < 76; y++) box(0, y, W, 1, NAVY, .42 * (1 - y / 76)); up(84, .96) }
  if (f === "medium") { for (let x = 0; x < W; x++) box(x, 0, 1, H, NAVY, ramp([.7, .5, .05, 0], x / W)); up(92, .88) }
  if (f === "large") up(160, .95)
  return [c.getImage(), whole]
}
const symbol = (name, size, hex, weight = "semibold") => { const s = SFSymbol.named(name); s.applyFont(weight === "bold" ? Font.boldSystemFont(size) : Font.semiboldSystemFont(size)); return s.image }
const icon = (row, name, size, hex, box = size * 1.3) => { const i = row.addImage(symbol(name, size * 2, hex)); i.tintColor = C(hex); i.imageSize = new Size(box, box); return i }
const say = (row, s, size, o = {}) => { const t = row.addText(String(s)); t.font = o.weight === "bold" ? Font.boldSystemFont(size) : o.weight === "regular" ? Font.systemFont(size) : Font.semiboldSystemFont(size); t.textColor = C(o.color || INK, o.a ?? 1); t.lineLimit = 1; t.minimumScaleFactor = o.least ?? .7; return t }
function candles(size) {
  const w = size * .82, h = size * 1.1, c = new DrawContext(); c.size = new Size(w, h); c.opaque = false; c.respectScreenScale = true
  for (const x of [0, w * .54]) { const b = w * .44, m = x + b / 2, g = h * .44, p = new Path(); p.move(new Point(m, 0)); p.addCurve(new Point(x + b, g * .7), new Point(m + b * .45, g * .45), new Point(x + b, g * .6)); p.addCurve(new Point(m, g), new Point(x + b, g * .9), new Point(m + b * .3, g)); p.addCurve(new Point(x, g * .7), new Point(m - b * .3, g), new Point(x, g * .9)); p.addCurve(new Point(m, 0), new Point(x, g * .6), new Point(m - b * .45, g * .45)); p.closeSubpath(); c.addPath(p); c.setFillColor(C("#FFC163")); c.fillPath(); c.setFillColor(C(INK)); c.fillRect(new Rect(x + b * .04, h * .5, b * .92, h * .5)) }
  return { image: c.getImage(), size: new Size(w, h) }
}
const SIGN = { clear: ["sun.max.fill", "moon.fill"], part: ["cloud.sun.fill", "cloud.moon.fill"], cloud: ["cloud.fill", "cloud.fill"], fog: ["cloud.fog.fill", "cloud.fog.fill"], rain: ["cloud.rain.fill", "cloud.rain.fill"], snow: ["cloud.snow.fill", "cloud.snow.fill"], storm: ["cloud.bolt.rain.fill", "cloud.bolt.rain.fill"] }
const line2 = (box, f) => { const r = box.addStack(); r.layoutHorizontally(); r.centerAlignContent(); r.spacing = f; return r }
function lines(box, d, size, icons) {
  const a = line2(box, 6), slot = 21
  if (d.warn) { icon(a, "exclamationmark.triangle.fill", 15, WARN, icons ? slot : 17); say(a, icons ? d.warn : d.warn.replace(/ Warning$/, ""), size, { color: WARN }) }
  else { if (icons) icon(a, /^Snow/.test(d.rain) ? "snowflake" : /^(Dry|As|Fore)/.test(d.rain) ? "sun.max.fill" : "umbrella.fill", 15, "#9AD8FF", slot); say(a, d.rain, size) }
  box.addSpacer(icons ? 6 : 4); const b = line2(box, 6)
  if (d.eve.candles) { const k = candles(size), i = b.addImage(k.image); i.imageSize = k.size; say(b, icons ? d.eve.long : d.eve.short, size, { color: "#FFE0A8" }) }
  else { if (icons) icon(b, /^Sunrise/.test(d.eve.long) ? "sunrise.fill" : "sunset.fill", 15, SUN, slot); say(b, icons ? d.eve.long : d.eve.short, size) }
  if (icons && d.told) { b.addSpacer(); const t = say(b, d.eve.long.length > 21 ? d.told.replace("Updated ", "") : d.told, 13, { a: .95 }); t.shadowColor = C(NAVY, .95); t.shadowRadius = 4 }
}
// A button. The phone takes a tap only where something is drawn, so each one has a ground of its own and a fixed size
const press = (box, id, title, w, h, draw) => { const s = box.addStack(); s.layoutHorizontally(); s.centerAlignContent(); s.size = new Size(w, h); s.cornerRadius = h / 2; s.backgroundColor = C(INK, .2); s.addSpacer(); draw(s); s.addSpacer(); s.setAction(title, { id }); return s }
const WIDE = { atl: 3.7, memphis: 4.25, sky: 3.65 }
const cityButton = (box, d, size, h) => press(box, "next", d.p.name + ", next place", Math.round(WIDE[d.p.id] * size + (size < 15 ? 34 : 40)), h, s => { say(s, d.p.name, size); s.addSpacer(4); icon(s, "chevron.right", size - 3, INK, size - 2) })
function head(box, d, size) {
  const r = line2(box, 0), can = !!r.setAction; if (can && !d.fixed) cityButton(r, d, size, 34); else say(r, d.p.name, size)
  r.addSpacer(); if (can && !d.rest) press(r, "refresh", "Refresh", 34, 34, s => icon(s, d.done < 0 ? "exclamationmark.triangle.fill" : "arrow.clockwise", 14, d.done < 0 ? WARN : INK, 17))
}
async function build(ctx, f, tap) {
  const d = facts(ctx), w = new ListWidget(), at = ctx.state.wx?.[0].at; d.done = ctx.done || 0; d.rest = ctx.rest
  d.told = d.done < 0 ? "Couldn’t update" : at ? "Updated " + formatOf(ctx.locale, { hour: "numeric", minute: "2-digit" }).format(at).replace(/\s/g, NB) : ""; if (tap) w.url = tap // with no link, a tap runs the script in the app, which shows the site itself
  if (/^accessory/.test(f)) {
    if (f === "accessoryRectangular") { w.addText(`${d.temp} ${d.p.name}`).font = Font.semiboldSystemFont(15); for (const s of [d.warn || d.rain, d.eve.short]) { const t = w.addText(s); t.font = Font.systemFont(15); t.lineLimit = 1; t.minimumScaleFactor = .7 } }
    else if (f === "accessoryInline") w.addText(`${d.temp} ${d.rain}`)
    else { const s = w.addText(d.temp); s.font = Font.semiboldSystemFont(17); s.centerAlignText(); s.minimumScaleFactor = .6; s.lineLimit = 1 }
    return w
  }
  f = SIZES[f] ? f : "large"; w.backgroundColor = C(SKIES[d.light.sky][0]); w.backgroundImage = await groundOf(d, f)
  if (f === "small") {
    w.setPadding(12, 16, 14, 12); const b = line2(w, 0); if (!d.fixed && b.setAction) cityButton(b, d, 13, 32); else say(b, d.p.name, 15); b.addSpacer()
    w.addSpacer(2); say(w, d.temp, 24, { weight: "bold" }); w.addSpacer(); lines(w, d, 13, false)
  } else if (f === "medium") {
    w.setPadding(14, 20, 18, 16); head(w, d, 15); w.addSpacer(2); const r = line2(w, 12); say(r, d.temp, 34, { weight: "bold" }); const q = r.addStack(); q.layoutVertically(); q.spacing = d.sky ? 2 : 3; if (d.sky) say(q, d.sky, 15); for (const s of d.sky ? [`H ${d.hi}  L ${d.lo}`] : ["H " + d.hi, "L " + d.lo]) say(q, s, 13, { weight: "regular", a: .85 }); r.addSpacer()
    w.addSpacer(); lines(w, d, 15, true)
  } else {
    w.setPadding(16, 20, 18, 16); head(w, d, 17); w.addSpacer(4); say(w, d.temp, 48, { weight: "bold" }); if (d.sky) say(w, d.sky, 15); w.addSpacer(6); say(w, `H ${d.hi}  L ${d.lo}`, 15, { weight: "regular", a: .85 }); w.addSpacer(); lines(w, d, 15, true); w.addSpacer(12)
    const r = line2(w, 0); d.hours.forEach((h, i) => { if (i) r.addSpacer(); const q = r.addStack(); q.layoutVertically(); q.size = new Size(46, 0); q.spacing = 3; const mid = g => { const m = q.addStack(); m.layoutHorizontally(); m.addSpacer(); g(m); m.addSpacer() }; mid(m => say(m, h.t, 13, { weight: "regular", a: .85 })); mid(m => icon(m, SIGN[h.k][h.n ? 1 : 0], 15, h.k === "clear" ? SUN : INK, 22)); mid(m => say(m, h.v, 15)) })
  }
  return w
}
// The phone runs a tap in the app and draws in the widget, and the two do not share the cache folder. So what both need stands in the documents folder. Only a tap writes the city. SHOWN is what the widget last drew: the next tap goes on from there, and the app opens there
const SHARED = n => files.joinPath(files.documentsDirectory(), n), CITY = SHARED("weather-city.txt"), TAP = SHARED("weather-tap.txt"), PICKED = SHARED("weather-picked.txt"), SHOWN = SHARED("weather-shown.txt"), MARK = SHARED("weather-refreshed.txt"), STAY = 18e5, REST = 27e4, AFTER = [2, 0, 1] // Atlanta, Big Sky, Memphis, and Atlanta again
const readNum = f => { try { return files.fileExists(f) ? +files.readString(f) || 0 : 0 } catch (e) { return 0 } }, cityNow = () => readNum(CITY) % 3, since = f => Date.now() - readNum(f)
const write = (f, x) => { try { files.writeString(f, String(x)) } catch (e) { console.error("save: " + e) } }
// tap: "" from the older script on the phone, which knows only the city of the last tap. "weather-open" from the newer one: Atlanta comes back half an hour after the last pick
async function run(tap, home = "") {
  const newer = tap === "weather-open", place = () => newer && since(PICKED) > STAY ? 0 : cityNow(), here = () => newer && files.fileExists(SHOWN) && since(PICKED) > 8e3 ? readNum(SHOWN) % 3 : place(); if (newer) tap = ""
  const inApp = !args.widgetAction && !config.runsInWidget && !config.runsInAccessoryWidget, f = config.widgetFamily || "large", want = String(args.widgetParameter || "").trim().toLowerCase()
  const p = PLACES.find(q => q.name.toLowerCase() === want)
  if (inApp && newer) { // a tap on the model: the app itself, full screen, at the place on the widget
    const id = (p || PLACES[here()]).id, page = new WebView(); page.loadURL("https://joshman0219.github.io/" + (id === "atl" ? "" : "?to=" + id) + home); return page.present(true)
  }
  const save = SHARED("weather-forecast.json"); let s = {}; try { s = JSON.parse(files.readString(save)) || {} } catch (e) {}
  const act = args.widgetAction?.id || "", go = /^go-[012]$/.test(act) ? +act[3] : act === "next" || act === "menu" ? AFTER[here()] : -1
  if (act) write(TAP, Date.now())
  if (go >= 0) { write(CITY, go); write(PICKED, Date.now()) }
  if (go >= 0 && s.wx) { write(fileOf("state.json"), JSON.stringify({ last: PLACES[cityNow()].id })); return Script.setWidget(new ListWidget()) }
  const ctx = { state: { at: place(), wx: s.wx || null }, now: Date.now(), locale: "en-US", timeZone: "America/New_York", units: { temperature: "fahrenheit", hours: 12 }, settings: { option: p ? p.name : "" }, family: f }
  const last = () => write(fileOf("state.json"), JSON.stringify({ last: PLACES[placeOf(ctx).i].id })); if (!inApp) last() // the city that a tap on the model opens
  const age = ctx.state.wx ? ctx.now - ctx.state.wx[0].at : 1e12, tapped = !act && Date.now() - readNum(TAP) < 15e3 // right after a tap: draw at once with the forecast on hand, and fetch a new one a little later
  if (age > 36e5 * 2 || act === "refresh" || (age > 12 * 6e4 && !act && !tapped)) { try { await load(ctx); ctx.now = Date.now(); write(save, JSON.stringify({ wx: ctx.state.wx })); if (act) write(MARK, Date.now()) } catch (e) { if (act) write(MARK, -Date.now()); console.error("forecast: " + e) } }
  if (act === "refresh" && ctx.state.wx) return Script.setWidget(new ListWidget()) // the phone draws the widget again by itself
  if (inApp) {
    const a = new Alert(); a.title = "Your weather widget is ready"; a.message = "Try the tap first. It should open your Weather app, full screen."; a.addAction("Try the tap"); a.addAction("Try it through Shortcuts"); a.addAction("See the small widget"); a.addAction("See the medium widget"); a.addAction("See the large widget"); a.addCancelAction("Done")
    const i = await a.presentSheet(); if (i < 0) return
    if (i < 2) { await new Promise(ok => Timer.schedule(900, false, ok)); return Safari.open(i ? "shortcuts://run-shortcut?name=Open%20URL" : tap) } // after the menu is gone, or the phone drops it
    const g = ["small", "medium", "large"][i - 2], w = await build(ctx, g, tap); return g === "small" ? w.presentSmall() : g === "medium" ? w.presentMedium() : w.presentLarge()
  }
  ctx.state.at = place(); if (!p) { last(); write(SHOWN, ctx.state.at) } // a tap may have come while the forecast loaded
  const mark = readNum(MARK), away = newer && !p && ctx.state.at > 0; ctx.rest = mark > 0 && Date.now() - mark < REST // a refresh that worked takes its button away, and the next drawing brings it back. The phone draws again after about 5 minutes at the soonest
  ctx.done = mark < 0 && Date.now() + mark < 6e4 ? -1 : 0 // only a refresh that failed leaves a sign: the phone would keep a check mark for minutes
  const w = await build(ctx, f, tap), next = timeline(ctx).map(x => x.at)[0] || 1e15
  w.refreshAfterDate = new Date(ctx.rest ? mark + 3e5 : Math.min(next, ctx.now + (ctx.done ? 5 : tapped && age > 12 * 6e4 ? 1 : away ? 30 : 15) * 6e4, away ? readNum(PICKED) + STAY + 1000 : 1e15)); Script.setWidget(w)
  if (!act && !tapped && SIZES[f] && !p) await ahead(ctx, f)
}
// The finished pictures of the other places, made ahead, so that a tap waits for no download and no drawing
async function ahead(ctx, f) { for (let at = 0; at < 3; at++) await groundOf(facts({ ...ctx, state: { ...ctx.state, at } }), f) }
return run // weather-widget-end
