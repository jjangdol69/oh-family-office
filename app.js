/* 방탄가족단 · app.js */
const firebaseConfig = {
  apiKey: "AIzaSyDubF2Hn1AH3vz7eCDjTulnKcBRX5ntcPU",
  authDomain: "oh-family-office.firebaseapp.com",
  databaseURL: "https://oh-family-office-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "oh-family-office",
  storageBucket: "oh-family-office.firebasestorage.app",
  messagingSenderId: "173882626242",
  appId: "1:173882626242:web:c27a8630688707e2c46b5b"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.database();
const auth = typeof firebase.auth === "function" ? firebase.auth() : null;

/* 가족 (이름·애칭만) */
const MEMBERS = [
  { id: "seunghwan", name: "승환", role: "아빠", color: "#a8d36b", ink: "#5f8f33", mark: "ㅂ", pickle: "제키핑클" },
  { id: "goun",      name: "고운", role: "엄마", color: "#f7a8b8", ink: "#c4597a", mark: "ㄱ", pickle: "고운의 피클" },
  { id: "hyeok",     name: "혁이", role: "아들", color: "#8fc9f2", ink: "#2f7bb8", mark: "ㅎ", pickle: "혁이의 피클" },
  { id: "jiwoo",     name: "지우", role: "딸",   color: "#ffd47e", ink: "#a97d00", mark: "ㅈ", pickle: "지우의 피클" }
];

/* 비서실 4개 공간 (예전 '비서 작업실'은 회의·작업실로 합쳐 읽는다) */
const ROOMS = [
  { id: "desk",    name: "오픈형 비서실", short: "비서실" },
  { id: "meeting", name: "회의·작업실",   short: "회의실" },
  { id: "cafe",    name: "셀프카페",      short: "카페" },
  { id: "living",  name: "가족 거실",     short: "거실" }
];
const ROOM_IDS = ROOMS.map((r) => r.id);
const DEFAULT_ROOM = "desk";   /* 방 미설정 가족은 비서실에 앉아 있게 한다 */

function normRoom(room) {
  if (room === "work") return "meeting";
  return ROOM_IDS.indexOf(room) >= 0 ? room : null;
}
function roomById(id) { const r = normRoom(id); return r ? ROOMS.find((x) => x.id === r) : null; }
/* 표시용 방: 미설정이면 비서실 */
function roomOf(id) { return normRoom((state.office[id] || {}).room) || DEFAULT_ROOM; }

/* 방 안 좌석 위치 — 방 크기 대비 비율, MEMBERS 순서대로 */
const SEATS = {
  desk:    [[0.25, 0.40], [0.75, 0.40], [0.25, 0.72], [0.75, 0.72]],
  meeting: [[0.25, 0.28], [0.75, 0.28], [0.25, 0.72], [0.75, 0.72]],
  cafe:    [[0.26, 0.46], [0.74, 0.46], [0.26, 0.70], [0.74, 0.70]],
  living:  [[0.26, 0.34], [0.50, 0.34], [0.74, 0.34], [0.82, 0.76]]
};

const PIN_SALT = "ofs-2026-family:";
const PIN_HASH = "aa5cbb473ced295ba4835b53968b12c9c8bb72864e543aa3345ef1256ca10e77";
/* Firebase 인증용 가족 공용 계정: PIN에서 유도한 비밀번호로만 로그인한다 */
const AUTH_SALT = "ofs-2026-auth:";
const AUTH_EMAIL = "family@oh-family-office.local";
const LS_PASS = "ofo.pass";
const LS_ME = "ofo.me";
const LS_AS = "ofo.as";

const state = {
  me: localStorage.getItem(LS_ME) || null,
  /* 말하는 사람: "me"(가족 본인) 또는 "pickle"(내 비서) */
  as: localStorage.getItem(LS_AS) === "pickle" ? "pickle" : "me",
  office: {}, messages: [], todos: {}, pickles: {}, tab: "desk", pin: "", entering: false
};

const $ = (s) => document.querySelector(s);
const memberById = (id) => MEMBERS.find((m) => m.id === id);
const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function pickleName(id) {
  const m = memberById(id);
  return (state.pickles && state.pickles[id]) || (m ? m.pickle : "피클");
}
function ago(at) {
  if (!at) return "";
  const d = Date.now() - at;
  const min = Math.floor(d / 60000);
  if (min < 1) return "지금";
  if (min < 60) return min + "분 전";
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + "시간 전";
  return Math.floor(hr / 24) + "일 전";
}
function clock(at) {
  const d = new Date(at || Date.now());
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}
const isLive = (at) => !!at && Date.now() - at < 5 * 60 * 1000;

/* 색 → 옅은 톤 (비서 말풍선 배경) */
function tint(hex, a) {
  const h = String(hex || "#cfc4ba").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  if (isNaN(n)) return "rgba(207,196,186," + a + ")";
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* 메시지 한 건을 화면용으로 정규화
   · 앱에서 보낸 가족 글: { by, text, at }
   · 피클(비서) 글:        { authorId, authorName, isPickle:true, text, ts }
   둘 다 같은 말풍선으로 읽는다. */
function normMsg(key, m) {
  if (!m || typeof m !== "object") return null;
  const isPickle = m.isPickle === true || m.senderType === "pickle" || m.authorType === "pickle";
  const ownerId = m.authorId || m.by || m.ownerId || "";
  const owner = memberById(ownerId) || null;
  const ts = Number(m.ts || m.at || 0) || 0;
  let name = m.authorName || (isPickle ? pickleName(ownerId) : owner && owner.name) || ownerId || "가족";
  name = String(name).slice(0, 20);
  const text = String(m.text == null ? "" : m.text).slice(0, 400);
  if (!text) return null;
  return { key, text, ts, isPickle, ownerId, owner, name };
}

function dayKey(at) {
  const d = new Date(at || Date.now());
  return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
}
function dayLabel(at) {
  const d = new Date(at);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return "오늘";
  if (diff === 1) return "어제";
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${"일월화수목금토"[d.getDay()]})`;
}

/* 받침에 맞는 조사 (회의·작업실로 / 거실로) */
function josaRo(word) {
  const c = word.charCodeAt(word.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return word + "로";
  const jong = (c - 0xac00) % 28;
  return word + (jong === 0 || jong === 8 ? "로" : "으로");
}

/* 피클 캐릭터 */
function critter(m) {
  const c = (m && m.color) || "#cfc4ba";
  const mark = (m && m.mark) || "";
  return `<svg viewBox="0 0 64 64" role="img" aria-label="${esc((m && m.name) || "")}의 피클">
    <path d="M32 8c13.4 0 22.6 9 22.6 21.4C54.6 43.2 44.7 55 32 55S9.4 43.2 9.4 29.4C9.4 17 18.6 8 32 8Z" fill="${c}"/>
    <g stroke="#ffffff" stroke-opacity=".5" stroke-width="1.6" fill="none" stroke-linecap="round">
      <path d="M18 42c2.4-2.3 4.9-2.3 7.3 0s4.9 2.3 7.3 0 4.9-2.3 7.3 0 4.9 2.3 7.3 0"/>
      <path d="M18 48c2.4-2.3 4.9-2.3 7.3 0s4.9 2.3 7.3 0 4.9-2.3 7.3 0 4.9 2.3 7.3 0"/>
    </g>
    ${mark ? `<text x="32" y="39" text-anchor="middle" font-size="8.5" font-weight="800" fill="#3b2f2a" opacity=".22">${esc(mark)}</text>` : ""}
    <circle cx="24.5" cy="27" r="2.6" fill="#3b2f2a"/>
    <circle cx="39.5" cy="27" r="2.6" fill="#3b2f2a"/>
    <circle cx="25.2" cy="26.2" r=".9" fill="#ffffff"/>
    <circle cx="40.2" cy="26.2" r=".9" fill="#ffffff"/>
    <ellipse cx="18.8" cy="32" rx="3.2" ry="1.9" fill="#ff9db0" opacity=".5"/>
    <ellipse cx="45.2" cy="32" rx="3.2" ry="1.9" fill="#ff9db0" opacity=".5"/>
  </svg>`;
}
$("#lock-critter").innerHTML = critter(memberById("seunghwan"));

/* ── 잠금 ─────────────────────────────── */
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function paintPin() {
  const dots = $("#pin-dots").children;
  for (let i = 0; i < dots.length; i++) dots[i].classList.toggle("on", i < state.pin.length);
}
async function submitPin() {
  if (state.pin.length < 4 || state.entering) return;
  if ((await sha256(PIN_SALT + state.pin)) === PIN_HASH) {
    state.entering = true;
    $("#pin-msg").textContent = "";
    try {
      if (!auth) throw new Error("auth-unavailable");
      await auth.signInWithEmailAndPassword(AUTH_EMAIL, await sha256(AUTH_SALT + state.pin));
    } catch (err) {
      console.warn("[인증] 실패", err && err.code);
      $("#pin-msg").textContent = "인증에 실패했어요. 다시 시도해 주세요";
      state.pin = ""; paintPin();
      state.entering = false;
      return;
    }
    localStorage.setItem(LS_PASS, PIN_HASH);
    state.pin = ""; paintPin();
    state.entering = false;
    enterApp();
  } else {
    $("#pin-msg").textContent = "PIN이 맞지 않아요";
    const card = $("#lock .lock-card");
    card.classList.add("shake");
    setTimeout(() => card.classList.remove("shake"), 340);
    state.pin = ""; paintPin();
  }
}
$("#keypad").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-key]");
  if (!btn) return;
  const k = btn.dataset.key;
  $("#pin-msg").textContent = "";
  if (k === "clear") { state.pin = ""; paintPin(); return; }
  if (k === "back") { state.pin = state.pin.slice(0, -1); paintPin(); return; }
  if (state.pin.length >= 4) return;
  state.pin += k; paintPin();
  if (state.pin.length === 4) setTimeout(submitPin, 120);
});
document.addEventListener("keydown", (e) => {
  if (!$("#app").hidden) return;
  if (/^[0-9]$/.test(e.key) && state.pin.length < 4) {
    state.pin += e.key; paintPin();
    if (state.pin.length === 4) setTimeout(submitPin, 120);
  } else if (e.key === "Backspace") { state.pin = state.pin.slice(0, -1); paintPin(); }
});

/* ── 입장 / 잠금 ─────────────────────── */
let started = false;
function enterApp() {
  $("#lock").style.display = "none";
  $("#app").hidden = false;
  buildOffice();
  if (!started) { started = true; startRealtime(); }
  paintOffice(); renderSeat();
  if (window.matchMedia && window.matchMedia("(min-width: 860px)").matches) setSeatOpen(true);
  if (!state.me) openWhoSheet();
}
$("#lock-btn").addEventListener("click", () => {
  localStorage.removeItem(LS_PASS);
  if (!auth) { location.reload(); return; }
  auth.signOut().catch(() => {}).then(() => location.reload());
});

/* ── 실시간 ───────────────────────────── */
function startRealtime() {
  db.ref(".info/connected").on("value", (s) => {
    $("#conn-label").textContent = s.val() ? "" : "· 연결 중";
  });
  db.ref("office").on("value", (s) => {
    const v = s.val() || {};
    const norm = {};
    Object.keys(v).forEach((id) => {
      const p = Object.assign({}, v[id]);
      if (p.room != null) p.room = normRoom(p.room);
      norm[id] = p;
    });
    state.office = norm;
    paintOffice(); renderSeat();
  });
  db.ref("messages").limitToLast(200).on("value", (s) => {
    const v = s.val() || {};
    state.messages = Object.keys(v)
      .map((k) => normMsg(k, v[k]))
      .filter(Boolean)
      .sort((a, b) => (a.ts || 0) - (b.ts || 0));
    renderChat(); paintOffice();
  });
  db.ref("todos").on("value", (s) => { state.todos = s.val() || {}; renderTodos(); });
  db.ref("setting/pickle").on("value", (s) => { state.pickles = s.val() || {}; renderSeat(); renderChat(); renderTodos(); paintOffice(); });

  if (state.me) db.ref("office/" + state.me).update({ at: Date.now() });
  setInterval(() => { if (state.me) db.ref("office/" + state.me).update({ at: Date.now() }); }, 45 * 1000);
  setInterval(() => { paintOffice(); renderSeat(); renderChat(); }, 60 * 1000);

  if (window.ResizeObserver) {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => placeChars(false));
    }).observe($("#office"));
  }
  window.addEventListener("resize", () => { placeChars(true); });
}

/* ── 2D 비서실 평면도 ─────────────────── */
/* 가구는 방 크기 대비 % — 방은 어느 화면에서도 같은 가로세로비(1.5)를 쓴다 */
function furniture(id) {
  const F = (cls, style, inner) => `<i class="fu ${cls}" style="${style}">${inner || ""}</i>`;
  const desk = (x, y) => F("dk", `left:${x}%;top:${y}%;width:46%;height:22%`, `<b class="mon"></b><b class="kb"></b><b class="cup"></b>`);
  const chair = (x, y) => F("chr", `left:${x}%;top:${y}%`);

  if (id === "desk") {
    return [
      desk(2, 10), desk(52, 10), desk(2, 42), desk(52, 42),
      chair(25, 40), chair(75, 40), chair(25, 72), chair(75, 72),
      F("plt", "left:94%;top:88%"),
      F("plt sm", "left:5%;top:90%"),
      F("mat", "left:34%;top:2%;width:32%;height:6%"),
      F("mat", "left:34%;top:84%;width:32%;height:9%")
    ].join("");
  }
  if (id === "meeting") {
    return [
      F("wb", "left:31%;top:5%;width:42%;height:11%"),
      F("tbl", "left:18%;top:34%;width:64%;height:32%"),
      chair(25, 24), chair(75, 24), chair(25, 70), chair(75, 70),
      F("cbn", "left:2%;top:74%;width:13%;height:20%"),
      F("plt", "left:93%;top:88%")
    ].join("");
  }
  if (id === "cafe") {
    return [
      F("cm", "left:7%;top:16%;width:17%;height:16%"),
      F("bar", "left:5%;top:33%;width:90%;height:10%"),
      F("tbl sm", "left:17%;top:72%;width:18%"),
      F("tbl sm", "left:65%;top:72%;width:18%"),
      chair(26, 46), chair(74, 46), chair(26, 70), chair(74, 70),
      F("plt", "left:94%;top:15%"),
      F("plt sm", "left:47%;top:86%")
    ].join("");
  }
  /* living */
  return [
    F("rug", "left:6%;top:27%;width:88%;height:64%"),
    F("sofa", "left:8%;top:13%;width:84%;height:21%"),
    F("tbl sm", "left:38%;top:55%;width:24%"),
    F("cush", "left:75%;top:68%;width:15%;height:12%"),
    F("tv", "left:57%;top:3%;width:29%;height:8%"),
    F("plt", "left:94%;top:88%"),
    F("plt sm", "left:5%;top:88%")
  ].join("");
}

let officeBuilt = false;
function buildOffice() {
  if (officeBuilt) return;
  officeBuilt = true;
  $("#rooms").innerHTML = ROOMS.map((r) => `
    <div class="room room-${r.id}" data-room="${r.id}" role="button" tabindex="0"
         aria-label="${esc(r.name)}로 이동">
      <span class="room-tag"><b>${esc(r.name)}</b><em data-room-n="${r.id}">0</em></span>
      <span class="room-furn" aria-hidden="true">${furniture(r.id)}</span>
    </div>`).join("");

  $("#stage").innerHTML = MEMBERS.map((m) => `
    <div class="ch" data-ch="${m.id}" style="--ch:${m.color};--chInk:${m.ink}">
      <div class="ch-bob">
        <span class="ch-bubble" data-bubble="${m.id}" hidden></span>
        <span class="ch-face">${critter(m)}<i class="ch-live" data-live="${m.id}"></i></span>
        <span class="ch-name">${esc(m.name)}</span>
      </div>
    </div>`).join("");
}

/* 말풍선 글: 상태 → 최근 대화 한 줄 */
function bubbleText(m) {
  const st = ((state.office[m.id] || {}).status || "").trim();
  if (st) return st;
  const mine = state.messages.filter((x) => x.ownerId === m.id);
  const last = mine[mine.length - 1];
  if (last && Date.now() - last.ts < 30 * 60 * 1000) return last.text;
  return "";
}

function paintOffice() {
  const rooms = $("#rooms");
  if (!rooms || !rooms.children.length) return;
  const office = $("#office");
  const compact = office.getBoundingClientRect().width < 520;

  let newestId = "";
  for (let i = state.messages.length - 1; i >= 0; i--) {
    const m = state.messages[i];
    if (m.ownerId && Date.now() - m.ts < 30 * 60 * 1000) { newestId = m.ownerId; break; }
  }

  ROOMS.forEach((r) => {
    const el = rooms.querySelector(`.room[data-room="${r.id}"]`);
    if (!el) return;
    const n = MEMBERS.filter((m) => roomOf(m.id) === r.id).length;
    const cnt = el.querySelector(`[data-room-n="${r.id}"]`);
    if (cnt) cnt.textContent = n + "명";
    el.classList.toggle("mine", !!state.me && roomOf(state.me) === r.id);
  });

  MEMBERS.forEach((m) => {
    const ch = office.querySelector(`[data-ch="${m.id}"]`);
    if (!ch) return;
    const my = state.office[m.id] || {};
    ch.classList.toggle("me", state.me === m.id);
    ch.classList.toggle("live", isLive(my.at));
    const live = ch.querySelector(`[data-live="${m.id}"]`);
    if (live) live.classList.toggle("on", isLive(my.at));
    const room = roomById(roomOf(m.id));
    ch.title = `${m.name} · ${room ? room.name : ""}${my.status ? " · " + my.status : ""}`;

    const bub = ch.querySelector(`[data-bubble="${m.id}"]`);
    const txt = bubbleText(m);
    /* 좁은 화면에선 말풍선이 겹치지 않게 가장 최근 한 명(+내 상태)만 */
    const show = !!txt && (!compact || m.id === newestId || (state.me === m.id && !!my.status));
    if (bub) {
      bub.textContent = txt;
      bub.hidden = !show;
    }
  });

  /* 접속 인원 · 책꽂이 남은 할 일 */
  const liveN = MEMBERS.filter((m) => isLive((state.office[m.id] || {}).at)).length;
  const here = $("#here-count");
  if (here) here.textContent = liveN ? `${liveN}명 접속 중` : "";
  const chatLive = $("#chat-live");
  if (chatLive) chatLive.textContent = liveN ? `${liveN}명 접속` : "";

  /* 방이 바뀌면 캐릭터가 새 좌석으로 총총 걸어간다 */
  requestAnimationFrame(() => placeChars(false));
}

/* 캐릭터를 좌석 좌표로 옮긴다 (방을 바꾸면 CSS transition이 걷는 느낌을 낸다) */
const walkingTimers = {};
function placeChars(instant) {
  const office = $("#office");
  if (!office) return;
  const ob = office.getBoundingClientRect();
  if (ob.width < 60) return;

  const roomEl0 = office.querySelector(".room");
  if (!roomEl0) return;
  const roomW = roomEl0.getBoundingClientRect().width;
  const cw = Math.round(Math.min(34, Math.max(22, roomW * 0.115)));
  office.style.setProperty("--cw", cw + "px");

  if (instant) office.classList.add("no-anim");

  MEMBERS.forEach((m) => {
    const ch = office.querySelector(`[data-ch="${m.id}"]`);
    if (!ch) return;
    const rid = roomOf(m.id);
    const roomEl = office.querySelector(`.room[data-room="${rid}"]`);
    if (!roomEl) return;
    const rb = roomEl.getBoundingClientRect();
    const idx = MEMBERS.indexOf(m);
    const seats = SEATS[rid] || SEATS[DEFAULT_ROOM];
    const s = seats[idx] || [0.5, 0.5];
    const x = (rb.left - ob.left) + rb.width * s[0];
    const y = (rb.top - ob.top) + rb.height * s[1];

    const before = ch.dataset.room;
    const walked = before && before !== rid;
    ch.style.left = x + "px";
    ch.style.top = y + "px";
    ch.dataset.room = rid;

    if (walked && !instant) {
      ch.classList.add("walking");
      clearTimeout(walkingTimers[m.id]);
      walkingTimers[m.id] = setTimeout(() => ch.classList.remove("walking"), 820);
    }
  });

  /* 첫 배치가 한 번 그려진 뒤에만 이동 애니메이션을 켠다 (모서리에서 날아오지 않게) */
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      MEMBERS.forEach((m) => {
        const ch = office.querySelector(`[data-ch="${m.id}"]`);
        if (ch) ch.classList.add("armed");
      });
      if (instant) office.classList.remove("no-anim");
    });
  });
}

/* ── 방 이동 · 도구 버튼 ───────────────── */
function moveTo(rid, note) {
  if (!state.me) { openWhoSheet(); return; }
  const room = roomById(rid);
  if (!room) return;
  if (roomOf(state.me) === room.id) { if (note) toast(room.name + "에 있어요"); return; }
  setPresence({ room: room.id }, note || (josaRo(room.name) + " 이동"));
}

$("#rooms").addEventListener("click", (e) => {
  const r = e.target.closest(".room");
  if (r) moveTo(r.dataset.room);
});
$("#rooms").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const r = e.target.closest(".room");
  if (!r) return;
  e.preventDefault();
  moveTo(r.dataset.room);
});

let meetingNoticeAt = 0;
$("#meet-call").addEventListener("click", () => {
  if (!state.me) { openWhoSheet(); return; }
  setPresence({ room: "meeting", status: "회의 소집!" }, "📣 회의·작업실로 총총…");
  /* 같은 취지를 1분 안에 두 번 올리지 않는다 */
  if (Date.now() - meetingNoticeAt > 60 * 1000) {
    meetingNoticeAt = Date.now();
    db.ref("messages").push({ by: state.me, text: "📣 회의·작업실로 모여요!", at: Date.now() });
  }
});
$("#coffee").addEventListener("click", () => {
  if (!state.me) { openWhoSheet(); return; }
  setPresence({ room: "cafe", status: "커피 한잔 ☕" }, "☕ 셀프카페로 총총…");
});
$("#to-desk").addEventListener("click", () => {
  if (!state.me) { openWhoSheet(); return; }
  moveTo("desk");
});
$("#shelf-btn").addEventListener("click", () => setTab("todo"));

/* 접기 / 펼치기 */
function setOfficeOpen(open) {
  $("#office-body").hidden = !open;
  $("#office-fold").setAttribute("aria-expanded", open ? "true" : "false");
  $("#office-fold").textContent = open ? "접기 ▴" : "펼치기 ▾";
  if (open) requestAnimationFrame(() => placeChars(true));
}
$("#office-fold").addEventListener("click", () => setOfficeOpen($("#office-body").hidden));

/* ── 내 자리 ──────────────────────────── */
function renderSeat() {
  const me = state.me ? memberById(state.me) : null;
  const my = me ? (state.office[me.id] || {}) : {};
  const myRoom = me ? roomById(roomOf(me.id)) : null;

  $("#seat-ava").innerHTML = me ? critter(me) : `<span class="seat-ava-empty"></span>`;
  $("#seat-sum-name").textContent = me ? `${me.name} · ${me.role}` : "나 선택";
  $("#seat-sum-sub").textContent = me
    ? [myRoom ? myRoom.name : "방 미정", my.status || ""].filter(Boolean).join(" · ")
    : "내 자리를 골라 주세요";

  $("#who-row").innerHTML = MEMBERS.map((m) =>
    `<button type="button" class="who-btn ${state.me === m.id ? "sel" : ""}" data-who="${m.id}">
      <span class="ava">${critter(m)}</span>${esc(m.name)}
    </button>`).join("");

  $("#room-seg").innerHTML = ROOMS.map((r) =>
    `<button type="button" class="${myRoom && myRoom.id === r.id ? "sel" : ""}" data-room-pick="${r.id}">${esc(r.short)}</button>`).join("");

  if (me) {
    $("#me-name").textContent = me.name;
    $("#me-dot").style.background = isLive(my.at) ? "#7fb84e" : "#cfcec9";
    if (document.activeElement !== $("#status-input")) $("#status-input").value = my.status || "";
  } else {
    $("#me-name").textContent = "나 선택";
    $("#me-dot").style.background = "#cfcec9";
  }
  renderAsToggle();
}

function setSeatOpen(open) {
  $("#seat-panel").hidden = !open;
  $("#seat-toggle").setAttribute("aria-expanded", open ? "true" : "false");
  $("#seat-caret").textContent = open ? "접기 ▴" : "내 자리 ▾";
}
$("#seat-toggle").addEventListener("click", () => setSeatOpen($("#seat-panel").hidden));

function setPresence(patch, note) {
  if (!state.me) { openWhoSheet(); return; }
  const cur = state.office[state.me] || {};
  db.ref("office/" + state.me).update(Object.assign({ room: roomOf(state.me), status: cur.status || "", at: Date.now() }, patch));
  if (note) toast(note);
}
$("#who-row").addEventListener("click", (e) => {
  const b = e.target.closest("[data-who]"); if (b) pickMe(b.dataset.who);
});
$("#room-seg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-room-pick]");
  if (b) moveTo(b.dataset.roomPick);
});
$("#status-save").addEventListener("click", () => {
  setPresence({ status: $("#status-input").value.trim().slice(0, 30) }, "저장했어요");
});
$("#status-input").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#status-save").click(); } });

/* ── 프로필 ───────────────────────────── */
function openWhoSheet() {
  $("#who-list").innerHTML = MEMBERS.map((m) =>
    `<button type="button" class="who-card ${state.me === m.id ? "sel" : ""}" data-pick="${m.id}">
      <span class="ava">${critter(m)}</span>
      <span><span class="who-card-name">${esc(m.name)}</span><span class="who-card-role">${esc(m.role)} · ${esc(pickleName(m.id))}</span></span>
    </button>`).join("");
  $("#who-sheet").hidden = false;
}
$("#who-close").addEventListener("click", () => { $("#who-sheet").hidden = true; });
$("#me-chip").addEventListener("click", openWhoSheet);
$("#who-sheet").addEventListener("click", (e) => { if (e.target.id === "who-sheet") $("#who-sheet").hidden = true; });
$("#who-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick]");
  if (!b) return;
  pickMe(b.dataset.pick);
  $("#who-sheet").hidden = true;
});
function pickMe(id) {
  if (!memberById(id)) return;
  state.me = id;
  localStorage.setItem(LS_ME, id);
  const cur = state.office[id];
  db.ref("office/" + id).update({ room: normRoom(cur && cur.room) || DEFAULT_ROOM, status: (cur && cur.status) || "", at: Date.now() });
  paintOffice(); renderSeat(); renderChat();
  toast(memberById(id).name + "으로 입장");
}

/* ── 가족 대화 (카톡 단톡방처럼) ────────── */
let chatInit = false;
function renderChat() {
  const list = $("#chat-list");
  if (!list) return;
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  if (!state.messages.length) {
    list.innerHTML = `<p class="empty">아직 메모가 없어요.<br>첫 한마디를 남겨 보세요.</p>`;
    chatInit = true;
    return;
  }
  let lastDay = "";
  list.innerHTML = state.messages.map((m) => {
    const owner = m.owner;
    const mine = !!state.me && m.ownerId === state.me && !m.isPickle;
    const delOk = !!state.me && m.ownerId === state.me;
    const color = owner ? owner.color : (m.isPickle ? "#9aa79a" : "#cfc4ba");
    const ink = owner ? owner.ink : (m.isPickle ? "#5c6b5c" : "#8b8b86");
    const role = m.isPickle
      ? (owner ? owner.name + " 님 비서" : "비서")
      : (owner ? owner.role : "");
    const face = owner || { color: color, name: m.name, mark: "" };
    const dk = dayKey(m.ts);
    const divider = dk !== lastDay ? `<div class="day-div"><span>${esc(dayLabel(m.ts))}</span></div>` : "";
    lastDay = dk;
    return `${divider}<div class="msg ${mine ? "mine" : "other"} ${m.isPickle ? "pickle" : ""}" style="--who:${esc(color)};--whoInk:${esc(ink)};--whoTint:${tint(color, 0.16)}">
      <span class="ava">${critter(face)}</span>
      <div class="msg-col">
        <div class="msg-head">
          <span class="msg-name">${esc(m.name)}</span>
          ${m.isPickle ? `<span class="pkl-badge">비서</span>` : ""}
          ${role ? `<span class="msg-role">${esc(role)}</span>` : ""}
          <span class="msg-time">${clock(m.ts)}</span>
          ${delOk ? `<button type="button" class="msg-del" data-msg-del="${esc(m.key)}" aria-label="삭제">✕</button>` : ""}
        </div>
        <div class="bubble">${esc(m.text)}</div>
      </div>
    </div>`;
  }).join("");
  if (!chatInit || nearBottom || list.scrollTop === 0) {
    list.scrollTop = list.scrollHeight;
    chatInit = true;
  }
}

/* 말하는 사람 전환: 나 / 내 비서 */
function renderAsToggle() {
  const box = $("#as-toggle");
  if (!box) return;
  box.querySelectorAll("[data-as]").forEach((b) => b.classList.toggle("sel", b.dataset.as === state.as));
  const pkl = state.me ? pickleName(state.me) : "내 비서";
  $("#chat-input").placeholder = state.as === "pickle" ? pkl + "로 말하기" : "가족·비서에게 한마디";
}
$("#as-toggle").addEventListener("click", (e) => {
  const b = e.target.closest("[data-as]");
  if (!b) return;
  if (!state.me) { openWhoSheet(); return; }
  state.as = b.dataset.as === "pickle" ? "pickle" : "me";
  localStorage.setItem(LS_AS, state.as);
  renderAsToggle();
});

$("#chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("#chat-input");
  const text = input.value.trim();
  if (!text) return;
  if (!state.me) { openWhoSheet(); return; }
  if (state.as === "pickle") {
    db.ref("messages").push({
      authorId: state.me,
      authorName: pickleName(state.me),
      isPickle: true,
      text: text.slice(0, 200),
      ts: Date.now()
    });
  } else {
    db.ref("messages").push({ by: state.me, text: text.slice(0, 200), at: Date.now() });
  }
  input.value = "";
  setTimeout(() => { const l = $("#chat-list"); l.scrollTop = l.scrollHeight; }, 200);
});
$("#chat-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-msg-del]");
  if (b) db.ref("messages/" + b.dataset.msgDel).remove();
});

/* ── 할 일 ───────────────────────────── */
function renderTodos() {
  const items = Object.keys(state.todos).map((k) => Object.assign({ key: k }, state.todos[k]))
    .sort((a, b) => (a.done === b.done ? (a.at || 0) - (b.at || 0) : (a.done ? 1 : 0) - (b.done ? 1 : 0)));
  const left = items.filter((t) => !t.done).length;
  $("#todo-empty").hidden = items.length > 0;
  $("#todo-count").textContent = left + "개 남음";
  const shelfN = $("#shelf-n");
  if (shelfN) shelfN.textContent = String(left);
  const tabN = $("#tab-todo-n");
  if (tabN) tabN.textContent = left ? String(left) : "";
  $("#todo-list").innerHTML = items.map((t) => {
    const who = memberById(t.by);
    return `<li class="todo ${t.done ? "done" : ""}">
      <button type="button" class="todo-check" data-toggle="${esc(t.key)}" aria-label="완료">${t.done ? "✓" : ""}</button>
      <span class="todo-txt">${esc(t.text || t.title || "")}<span class="todo-meta">${esc(who ? who.name : "가족")} · ${esc(ago(t.at || t.ts))}</span></span>
      <button type="button" class="todo-del" data-todo-del="${esc(t.key)}" aria-label="삭제">✕</button>
    </li>`;
  }).join("");
}
$("#todo-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("#todo-input");
  const text = input.value.trim();
  if (!text) return;
  if (!state.me) { openWhoSheet(); return; }
  db.ref("todos").push({ text: text.slice(0, 80), done: false, by: state.me, at: Date.now() });
  input.value = "";
});
$("#todo-list").addEventListener("click", (e) => {
  const t = e.target.closest("[data-toggle]");
  if (t) { db.ref("todos/" + t.dataset.toggle).update({ done: !(state.todos[t.dataset.toggle] || {}).done }); return; }
  const d = e.target.closest("[data-todo-del]");
  if (d) db.ref("todos/" + d.dataset.todoDel).remove();
});

/* ── 탭 · 토스트 ──────────────────────── */
/* 아이폰 키보드가 올라오면 화면 높이를 맞춰 입력줄이 가리지 않게 한다 */
(function fitViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const fit = () => {
    document.documentElement.style.setProperty("--vvh", Math.round(vv.height) + "px");
  };
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  fit();
})();

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".tabbar button").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== "view-" + tab));
  if (tab === "desk") {
    const l = $("#chat-list");
    l.scrollTop = l.scrollHeight;
    requestAnimationFrame(() => placeChars(true));
  }
}
$("#tabbar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (b) setTab(b.dataset.tab);
});

let toastTimer = null;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 1600);
}

(function boot() {
  paintPin();
  if (!auth) {
    /* 인증 모듈을 못 불러오면 PIN만으로는 들어갈 수 없다 */
    $("#pin-msg").textContent = "연결을 확인한 뒤 새로고침해 주세요";
    return;
  }
  let booted = false;
  auth.onAuthStateChanged((user) => {
    if (booted) return;
    booted = true;
    if (user && localStorage.getItem(LS_PASS) === PIN_HASH) {
      enterApp();
    } else {
      /* 옛 비밀번호 흔적만 있거나 인증 세션이 없으면 PIN을 한 번 받는다 */
      localStorage.removeItem(LS_PASS);
      state.pin = ""; paintPin();
    }
  });
})();
