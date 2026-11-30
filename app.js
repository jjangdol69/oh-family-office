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

/* ── 1구역 통합 비서실 ────────────────────────
   예전 4개 방(비서실·회의실·카페·거실)을 한 공간으로 합쳤다.
   한 방 안의 네 존으로만 나뉜다: 업무석 / 회의 테이블 / 커피 바 / 라운지 */
const ZONES = [
  { id: "desk",    name: "업무석",      short: "업무석" },
  { id: "meeting", name: "회의 테이블", short: "회의" },
  { id: "cafe",    name: "커피 바",     short: "커피" },
  { id: "lounge",  name: "라운지",      short: "라운지" }
];
const ZONE_IDS = ZONES.map((z) => z.id);
const DEFAULT_ZONE = "desk";
const ZONE_STATUS = { desk: "업무 중", meeting: "회의 중", cafe: "커피 한잔 ☕", lounge: "쉬는 중" };
const AUTO_STATUS = [ZONE_STATUS.desk, ZONE_STATUS.meeting, ZONE_STATUS.cafe, ZONE_STATUS.lounge];

/* 옛 DB의 room 값(work·meeting·cafe·living)도 1구역 존으로 자연스럽게 읽는다 */
const ZONE_ALIAS = { work: "desk", desk: "desk", meeting: "meeting", cafe: "cafe", living: "lounge", lounge: "lounge" };
function normZone(z) {
  const v = ZONE_ALIAS[String(z == null ? "" : z).trim()];
  return ZONE_IDS.indexOf(v) >= 0 ? v : null;
}
function zoneById(id) { const v = normZone(id); return v ? ZONES.find((x) => x.id === v) : null; }
/* 표시용 존: 미설정이면 업무석 */
function zoneOf(id) { return normZone((state.office[id] || {}).room) || DEFAULT_ZONE; }

/* 캐릭터 좌석 — office-3d.jpg(1536×1024) 전체 대비 % (px÷1536, px÷1024).
   가구·벽을 가리지 않는 바닥 위 좌표 */
const SEATS = {
  desk:    [[33.0, 40.0], [36.5, 49.0], [34.0, 59.5], [38.5, 66.5]],
  meeting: [[42.2, 52.5], [50.0, 57.5], [57.0, 50.5], [59.0, 59.0]],
  cafe:    [[67.0, 44.0], [73.0, 46.5], [79.0, 50.5], [90.5, 51.5]],
  lounge:  [[62.5, 63.5], [59.5, 70.0], [66.0, 76.5], [69.5, 58.5]]
};

/* 존 중심 — 비서실 안 아무 데나 눌러도 가장 가까운 존으로 걸어간다 */
const ZONE_CENTERS = { desk: [33, 52], meeting: [50, 45], cafe: [78, 43], lounge: [65, 68] };

/* ── 가족 게시판 ────────────────────────────── */
const CATS = [
  { id: "idea",    label: "💡 제안" },
  { id: "opinion", label: "💬 의견" },
  { id: "trip",    label: "✈️ 여행·모임" },
  { id: "notice",  label: "📢 공지" }
];
const BSTATS = [
  { id: "open", label: "논의 중" },
  { id: "done", label: "결정됨" },
  { id: "hold", label: "보류" }
];

const PIN_SALT = "ofs-2026-family:";
const PIN_HASH = "aa5cbb473ced295ba4835b53968b12c9c8bb72864e543aa3345ef1256ca10e77";
/* Firebase 인증용 가족 공용 계정: PIN에서 유도한 비밀번호로만 로그인한다 */
const AUTH_SALT = "ofs-2026-auth:";
const AUTH_EMAIL = "family@oh-family-office.local";
const LS_PASS = "ofo.pass";
const LS_ME = "ofo.me";
const LS_AS = "ofo.as";
const LS_SEEN = "ofo.board.seen";

const state = {
  me: localStorage.getItem(LS_ME) || null,
  /* 말하는 사람: "me"(가족 본인) 또는 "pickle"(내 비서) */
  as: localStorage.getItem(LS_AS) === "pickle" ? "pickle" : "me",
  office: {}, messages: [], todos: {}, pickles: {}, board: {},
  tab: "desk", pin: "", entering: false,
  boardCat: "all", writing: false, wAs: "me", wCat: "idea"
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

/* 받침에 맞는 조사 (회의 테이블로 / 라운지로) */
function josaRo(word) {
  const c = word.charCodeAt(word.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return word + "로";
  const jong = (c - 0xac00) % 28;
  return word + (jong === 0 || jong === 8 ? "로" : "으로");
}
/* 받침에 맞는 '은/는' */
function josaNeun(word) {
  const c = word.charCodeAt(word.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return word + "는";
  return word + ((c - 0xac00) % 28 ? "은" : "는");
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
  paintOffice(); renderSeat(); renderBoard(); renderPeek();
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
      if (p.room != null) p.room = normZone(p.room) || p.room;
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
  db.ref("board").on("value", (s) => {
    state.board = s.val() || {};
    renderBoard(); renderPeek(); paintBoardBadges();
  });
  db.ref("setting/pickle").on("value", (s) => { state.pickles = s.val() || {}; renderSeat(); renderChat(); renderTodos(); paintOffice(); renderBoard(); });

  if (state.me) db.ref("office/" + state.me).update({ at: Date.now() });
  setInterval(() => { if (state.me) db.ref("office/" + state.me).update({ at: Date.now() }); }, 45 * 1000);
  setInterval(() => { paintOffice(); renderSeat(); renderChat(); paintBoardBadges(); }, 60 * 1000);

  if (window.ResizeObserver) {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => placeChars(false));
    }).observe($("#office"));
  }
  window.addEventListener("resize", () => { placeChars(true); });
}

/* ── 1구역 3D 비서실 ──────────────────── */
let officeBuilt = false;
function buildOffice() {
  if (officeBuilt) return;
  officeBuilt = true;

  $("#stage").innerHTML = MEMBERS.map((m) => `
    <div class="ch" data-ch="${m.id}" style="--ch:${m.color};--chInk:${m.ink}">
      <span class="ch-shadow" aria-hidden="true"></span>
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
  const office = $("#office");
  if (!office || !$("#stage").children.length) return;
  const compact = office.getBoundingClientRect().width < 520;

  let newestId = "";
  for (let i = state.messages.length - 1; i >= 0; i--) {
    const m = state.messages[i];
    if (m.ownerId && Date.now() - m.ts < 30 * 60 * 1000) { newestId = m.ownerId; break; }
  }

  MEMBERS.forEach((m) => {
    const ch = office.querySelector(`[data-ch="${m.id}"]`);
    if (!ch) return;
    const my = state.office[m.id] || {};
    ch.classList.toggle("me", state.me === m.id);
    ch.classList.toggle("live", isLive(my.at));
    const live = ch.querySelector(`[data-live="${m.id}"]`);
    if (live) live.classList.toggle("on", isLive(my.at));
    const zone = zoneById(zoneOf(m.id));
    ch.title = `${m.name} · ${zone ? zone.name : ""}${my.status ? " · " + my.status : ""}`;

    const bub = ch.querySelector(`[data-bubble="${m.id}"]`);
    const txt = bubbleText(m);
    /* 좁은 화면에선 말풍선이 겹치지 않게 가장 최근 한 명(+내 상태)만 */
    const show = !!txt && (!compact || m.id === newestId || (state.me === m.id && !!my.status));
    if (bub) {
      bub.textContent = txt;
      bub.hidden = !show;
    }
  });

  /* 접속 인원 */
  const liveN = MEMBERS.filter((m) => isLive((state.office[m.id] || {}).at)).length;
  const here = $("#here-count");
  if (here) here.textContent = liveN ? `${liveN}명 접속 중` : "";
  const chatLive = $("#chat-live");
  if (chatLive) chatLive.textContent = liveN ? `${liveN}명 접속` : "";

  requestAnimationFrame(() => placeChars(false));
}

/* 캐릭터를 좌석 좌표로 옮긴다 (존을 바꾸면 CSS transition이 걷는 느낌을 낸다) */
const walkingTimers = {};
function placeChars(instant) {
  const office = $("#office");
  if (!office) return;
  const ob = office.getBoundingClientRect();
  if (ob.width < 60) return;

  /* 캐릭터 크기는 무대 폭에 비례 — 폰에서도 좌석 좌표가 그대로 맞는다 */
  const cw = Math.round(Math.min(52, Math.max(23, ob.width * 0.052)));
  office.style.setProperty("--cw", cw + "px");

  if (instant) office.classList.add("no-anim");

  MEMBERS.forEach((m) => {
    const ch = office.querySelector(`[data-ch="${m.id}"]`);
    if (!ch) return;
    const zid = zoneOf(m.id);
    const seats = SEATS[zid] || SEATS[DEFAULT_ZONE];
    const s = seats[MEMBERS.indexOf(m)] || [50, 50];
    const x = ob.width * s[0] / 100;
    const y = ob.height * s[1] / 100;

    const before = ch.dataset.zone;
    const walked = before && before !== zid;
    ch.style.left = x + "px";
    ch.style.top = y + "px";
    ch.dataset.zone = zid;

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

/* ── 존 이동 ─────────────────────────── */
function setZone(id, note, statusText) {
  if (!state.me) { openWhoSheet(); return; }
  const z = zoneById(id);
  if (!z) return;
  const cur = state.office[state.me] || {};
  const cs = String(cur.status || "").trim();
  /* 손으로 적은 상태(예: 운행 중)는 건드리지 않고, 존 기본 상태만 따라 바뀐다 */
  const next = statusText || (cs && AUTO_STATUS.indexOf(cs) < 0 ? cs : ZONE_STATUS[z.id]);
  db.ref("office/" + state.me).update({ room: z.id, status: next, at: Date.now() });
  if (note) toast(note);
}

function nearestZone(px, py) {
  let best = DEFAULT_ZONE, bestD = Infinity;
  ZONE_IDS.forEach((id) => {
    const c = ZONE_CENTERS[id];
    const d = (c[0] - px) * (c[0] - px) + (c[1] - py) * (c[1] - py);
    if (d < bestD) { bestD = d; best = id; }
  });
  return best;
}

function officeClick(clientX, clientY) {
  const box = $("#office").getBoundingClientRect();
  const px = ((clientX - box.left) / box.width) * 100;
  const py = ((clientY - box.top) / box.height) * 100;
  const z = zoneById(nearestZone(px, py));
  if (!z) return;
  if (!state.me) { openWhoSheet(); return; }
  if (zoneOf(state.me) === z.id) { toast(josaNeun(z.name) + " 이미 여기예요"); return; }
  setZone(z.id, josaRo(z.name) + " 총총…");
}
$("#office").addEventListener("click", (e) => {
  if (e.target.closest(".board-hot")) return;
  officeClick(e.clientX, e.clientY);
});
$("#office").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  if (e.target.closest(".board-hot")) return;
  e.preventDefault();
  setZone(DEFAULT_ZONE, "🪑 내 자리로 총총…");
});

let meetingNoticeAt = 0;
$("#meet-call").addEventListener("click", () => {
  if (!state.me) { openWhoSheet(); return; }
  setZone("meeting", "📣 회의 테이블로 총총…", "회의 소집!");
  /* 같은 취지를 1분 안에 두 번 올리지 않는다 */
  if (Date.now() - meetingNoticeAt > 60 * 1000) {
    meetingNoticeAt = Date.now();
    db.ref("messages").push({ by: state.me, text: "📣 회의 테이블로 모여요!", at: Date.now() });
  }
});
$("#coffee").addEventListener("click", () => {
  if (!state.me) { openWhoSheet(); return; }
  setZone("cafe", "☕ 커피 바에서 한잔…", "커피 한잔 ☕");
});
$("#to-desk").addEventListener("click", () => {
  if (!state.me) { openWhoSheet(); return; }
  setZone(DEFAULT_ZONE, "🪑 내 자리로 복귀", ZONE_STATUS[DEFAULT_ZONE]);
});
$("#quick-board").addEventListener("click", () => setTab("board"));
$("#quick-todo").addEventListener("click", () => setTab("todo"));
$("#board-peek").addEventListener("click", () => setTab("board"));
$("#board-hot").addEventListener("click", (e) => { e.stopPropagation(); setTab("board"); });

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
  const myZone = me ? zoneById(zoneOf(me.id)) : null;

  $("#seat-ava").innerHTML = me ? critter(me) : `<span class="seat-ava-empty"></span>`;
  $("#seat-sum-name").textContent = me ? `${me.name} · ${me.role}` : "나 선택";
  $("#seat-sum-sub").textContent = me
    ? [myZone ? myZone.name : "자리 미정", my.status || ""].filter(Boolean).join(" · ")
    : "내 자리를 골라 주세요";

  $("#who-row").innerHTML = MEMBERS.map((m) =>
    `<button type="button" class="who-btn ${state.me === m.id ? "sel" : ""}" data-who="${m.id}">
      <span class="ava">${critter(m)}</span>${esc(m.name)}
    </button>`).join("");

  $("#zone-seg").innerHTML = ZONES.map((z) =>
    `<button type="button" class="${myZone && myZone.id === z.id ? "sel" : ""}" data-zone-pick="${z.id}">${esc(z.short)}</button>`).join("");

  if (me) {
    $("#me-name").textContent = me.name;
    $("#me-dot").style.background = isLive(my.at) ? "#7fb84e" : "#cfcec9";
    if (document.activeElement !== $("#status-input")) $("#status-input").value = my.status || "";
  } else {
    $("#me-name").textContent = "나 선택";
    $("#me-dot").style.background = "#cfcec9";
  }
  renderAsToggle();
  renderComposeWho();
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
  db.ref("office/" + state.me).update(Object.assign({ room: zoneOf(state.me), status: cur.status || "", at: Date.now() }, patch));
  if (note) toast(note);
}
$("#who-row").addEventListener("click", (e) => {
  const b = e.target.closest("[data-who]"); if (b) pickMe(b.dataset.who);
});
$("#zone-seg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-zone-pick]");
  if (!b) return;
  const z = zoneById(b.dataset.zonePick);
  if (z) setZone(z.id, josaRo(z.name) + " 이동");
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
  db.ref("office/" + id).update({ room: normZone(cur && cur.room) || DEFAULT_ZONE, status: (cur && cur.status) || "", at: Date.now() });
  paintOffice(); renderSeat(); renderChat(); renderBoard(); renderPeek(); paintBoardBadges();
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

/* ── 📌 가족 게시판 ───────────────────── */
function boardItems() {
  return Object.keys(state.board)
    .map((k) => Object.assign({ key: k }, state.board[k] || {}))
    .filter((p) => p && (p.title || p.text))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}
function catById(id) { return CATS.find((c) => c.id === id) || CATS[0]; }
function bstatById(id) { return BSTATS.find((s) => s.id === id) || BSTATS[0]; }
function likesOf(p) { return p && p.likes && typeof p.likes === "object" ? Object.keys(p.likes) : []; }
function commentsOf(p) {
  const c = (p && p.comments) || {};
  return Object.keys(c)
    .map((k) => Object.assign({ key: k }, c[k] || {}))
    .filter((x) => x && x.text)
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}
function postAuthor(p) {
  const m = memberById(p.by);
  const name = p.authorName || (p.as === "pickle" ? pickleName(p.by) : (m ? m.name : "가족"));
  return { m, name };
}

/* 미확인 글 수: 마지막으로 게시판을 본 뒤 올라온 남의 글(결정된 글 제외) */
function unseenCount() {
  if (state.tab === "board") return 0;
  const seen = Number(localStorage.getItem(LS_SEEN) || 0);
  return boardItems().filter((p) => (p.at || 0) > seen && p.by !== state.me && p.status !== "done").length;
}
function paintBoardBadges() {
  const n = unseenCount();
  const set = (sel, txt) => { const el = $(sel); if (el) el.textContent = txt; };
  set("#tab-board-n", n ? String(n) : "");
  set("#quick-board-n", n ? String(n) : "");
  const hot = $("#board-hot");
  if (hot) {
    hot.textContent = n ? "📌 게시판 · " + n : "📌 게시판";
    hot.classList.toggle("has-new", n > 0);
  }
  const q = $("#quick-todo-n");
  if (q) {
    const left = Object.keys(state.todos).filter((k) => !(state.todos[k] || {}).done).length;
    q.textContent = left ? String(left) : "";
  }
}
function markBoardSeen() {
  localStorage.setItem(LS_SEEN, String(Date.now()));
  paintBoardBadges();
}

function likeNames(p) {
  return likesOf(p).map((id) => { const m = memberById(id); return m ? m.name : id; }).join(", ");
}

function postHtml(p) {
  const cat = catById(p.cat);
  const st = bstatById(p.status || "open");
  const a = postAuthor(p);
  const likes = likesOf(p);
  const liked = !!state.me && likes.indexOf(state.me) >= 0;
  const who = likeNames(p);
  const cs = commentsOf(p);
  const ava = a.m ? a.m.color : "#cfc4ba";
  return `<article class="post" data-post="${esc(p.key)}">
    <div class="post-top">
      <span class="cat cat-${cat.id}">${cat.label}</span>
      <button type="button" class="stat st-${st.id}" data-stat="${esc(p.key)}" title="눌러서 논의 중 → 결정됨 → 보류">${st.label}</button>
      <span class="post-time">${esc(ago(p.at))}</span>
    </div>
    ${p.title ? `<h3 class="post-title">${esc(p.title)}</h3>` : ""}
    ${p.text ? `<p class="post-body">${esc(p.text)}</p>` : ""}
    <div class="post-foot">
      <span class="post-who"><span class="ava-mini" style="--who:${esc(ava)}">${esc(a.name.slice(0, 1))}</span>${esc(a.name)}${p.as === "pickle" ? `<span class="pkl-badge">비서</span>` : ""}</span>
      <button type="button" class="like-btn ${liked ? "on" : ""}" data-like="${esc(p.key)}" aria-pressed="${liked ? "true" : "false"}">👍 ${likes.length || ""}</button>
      <span class="cmt-n">💬 ${cs.length || ""}</span>
      <button type="button" class="post-del" data-post-del="${esc(p.key)}" aria-label="삭제">✕</button>
    </div>
    ${who ? `<div class="like-who">👍 ${esc(who)}</div>` : ""}
    <div class="cmts">
      ${cs.map((c) => {
        const nm = c.authorName || (memberById(c.by) ? memberById(c.by).name : "가족");
        return `<div class="cmt"><span class="cmt-name">${esc(nm)}</span><span class="cmt-txt">${esc(c.text)}</span><span class="cmt-time">${esc(clock(c.at))}</span></div>`;
      }).join("")}
    </div>
    <form class="cmt-form" data-cmt-form="${esc(p.key)}">
      <input type="text" maxlength="200" placeholder="댓글 달기" autocomplete="off">
      <button type="submit">등록</button>
    </form>
  </article>`;
}

function renderBoard() {
  const list = $("#board-list");
  if (!list) return;
  const all = boardItems();
  const cnt = $("#board-count");
  if (cnt) cnt.textContent = all.length ? all.length + "개" : "";

  /* 댓글 입력 중이던 내용이 다시 그리면서 사라지지 않게 보관 */
  const act = document.activeElement;
  const keepForm = act && act.closest ? act.closest("[data-cmt-form]") : null;
  const keepKey = keepForm ? keepForm.dataset.cmtForm : null;
  const keepVal = keepForm ? keepForm.querySelector("input").value : "";
  const keepSel = keepForm ? keepForm.querySelector("input").selectionStart : 0;
  const scroller = $("#view-board");
  const keepScroll = scroller ? scroller.scrollTop : 0;

  const filter = $("#board-filter");
  if (filter) {
    const chips = [{ id: "all", label: "전체" }].concat(CATS);
    filter.innerHTML = chips.map((c) => {
      const n = c.id === "all" ? all.length : all.filter((p) => p.cat === c.id).length;
      return `<button type="button" data-cat="${c.id}" class="${state.boardCat === c.id ? "sel" : ""}">${c.label}${n ? ` ${n}` : ""}</button>`;
    }).join("");
  }

  const shown = all.filter((p) => state.boardCat === "all" || (p.cat || "idea") === state.boardCat);
  list.innerHTML = shown.map(postHtml).join("");
  const empty = $("#board-empty");
  if (empty) {
    empty.hidden = shown.length > 0;
    empty.innerHTML = all.length
      ? "이 분류에는 아직 글이 없어요."
      : "아직 올라온 글이 없어요.<br>여행·모임 제안, 의견, 공지를 자유롭게 남겨 주세요.";
  }

  if (scroller) scroller.scrollTop = keepScroll;
  if (keepKey) {
    const f = list.querySelector(`[data-cmt-form="${keepKey}"] input`);
    if (f) { f.value = keepVal; f.focus(); try { f.setSelectionRange(keepSel, keepSel); } catch (_) {} }
  }
  paintBoardBadges();
}

function renderPeek() {
  const rows = $("#peek-rows");
  const sub = $("#peek-sub");
  if (!rows) return;
  const items = boardItems();
  if (!items.length) {
    if (sub) sub.textContent = "첫 제안을 남겨 보세요";
    rows.innerHTML = `<span class="peek-empty">아직 글이 없어요 · 눌러서 글쓰기</span>`;
    return;
  }
  if (sub) sub.textContent = items.length + "개 글 · 최신부터";
  rows.innerHTML = items.slice(0, 2).map((p) => {
    const cat = catById(p.cat);
    const a = postAuthor(p);
    return `<span class="peek-row">
      <span class="cat mini cat-${cat.id}">${cat.label.replace(/^[^ ]+ /, "")}</span>
      <span class="peek-title">${esc(p.title || p.text || "")}</span>
      <span class="peek-who">${esc(a.name)}</span>
    </span>`;
  }).join("");
}

/* 글쓰기 폼 */
function renderComposeWho() {
  const me = state.me ? memberById(state.me) : null;
  const ava = $("#compose-ava");
  const nm = $("#compose-who-name");
  if (ava) ava.innerHTML = me ? critter(me) : "";
  if (nm) nm.textContent = state.wAs === "pickle" ? pickleName(state.me) : (me ? me.name : "나 선택");
  const box = $("#board-as");
  if (box) box.querySelectorAll("[data-bas]").forEach((b) => b.classList.toggle("sel", b.dataset.bas === state.wAs));
  const pick = $("#cat-pick");
  if (pick && !pick.children.length) {
    pick.innerHTML = CATS.map((c) =>
      `<button type="button" data-wcat="${c.id}" class="${state.wCat === c.id ? "sel" : ""}">${c.label}</button>`).join("");
  } else if (pick) {
    pick.querySelectorAll("[data-wcat]").forEach((b) => b.classList.toggle("sel", b.dataset.wcat === state.wCat));
  }
}
function setWriting(open) {
  state.writing = open;
  const f = $("#board-form");
  if (!f) return;
  f.hidden = !open;
  if (open) {
    if (!state.me) { openWhoSheet(); }
    if (state.boardCat !== "all") state.wCat = state.boardCat;
    renderComposeWho();
    setTimeout(() => { const t = $("#board-title"); if (t) t.focus(); }, 60);
    if ($("#view-board")) $("#view-board").scrollTop = 0;
  } else {
    $("#board-title").value = "";
    $("#board-text").value = "";
  }
}
$("#board-new").addEventListener("click", () => setWriting(!state.writing));
$("#board-cancel").addEventListener("click", () => setWriting(false));
$("#compose-who").addEventListener("click", openWhoSheet);
$("#board-as").addEventListener("click", (e) => {
  const b = e.target.closest("[data-bas]");
  if (!b) return;
  if (!state.me) { openWhoSheet(); return; }
  state.wAs = b.dataset.bas === "pickle" ? "pickle" : "me";
  renderComposeWho();
});
$("#cat-pick").addEventListener("click", (e) => {
  const b = e.target.closest("[data-wcat]");
  if (!b) return;
  state.wCat = b.dataset.wcat;
  renderComposeWho();
});
$("#board-filter").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cat]");
  if (!b) return;
  state.boardCat = b.dataset.cat;
  renderBoard();
});

$("#board-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!state.me) { openWhoSheet(); return; }
  const title = $("#board-title").value.trim().slice(0, 60);
  const text = $("#board-text").value.trim().slice(0, 1000);
  if (!title && !text) { toast("제목이나 내용을 적어 주세요"); return; }
  const me = memberById(state.me);
  db.ref("board").push({
    by: state.me,
    as: state.wAs,
    authorName: state.wAs === "pickle" ? pickleName(state.me) : me.name,
    cat: state.wCat,
    title: title,
    text: text,
    status: "open",
    at: Date.now()
  });
  setWriting(false);
  toast("📌 게시판에 올렸어요");
});

/* 공감 · 상태 · 댓글 · 삭제 */
$("#board-list").addEventListener("click", (e) => {
  const like = e.target.closest("[data-like]");
  if (like) {
    if (!state.me) { openWhoSheet(); return; }
    const key = like.dataset.like;
    const p = state.board[key] || {};
    if (likesOf(p).indexOf(state.me) >= 0) db.ref(`board/${key}/likes/${state.me}`).remove();
    else db.ref(`board/${key}/likes/${state.me}`).set(Date.now());
    return;
  }
  const st = e.target.closest("[data-stat]");
  if (st) {
    const key = st.dataset.stat;
    const cur = (state.board[key] || {}).status || "open";
    const i = BSTATS.findIndex((s) => s.id === cur);
    const next = BSTATS[(i + 1) % BSTATS.length];
    db.ref(`board/${key}/status`).set(next.id);
    toast("상태 · " + next.label);
    return;
  }
  const del = e.target.closest("[data-post-del]");
  if (del) {
    const key = del.dataset.postDel;
    const p = state.board[key] || {};
    const t = p.title || p.text || "이 글";
    if (!window.confirm(`「${String(t).slice(0, 40)}」 글을 지울까요?\n댓글도 함께 지워집니다.`)) return;
    db.ref("board/" + key).remove();
    toast("글을 지웠어요");
  }
});
$("#board-list").addEventListener("submit", (e) => {
  const form = e.target.closest("[data-cmt-form]");
  if (!form) return;
  e.preventDefault();
  if (!state.me) { openWhoSheet(); return; }
  const input = form.querySelector("input");
  const text = input.value.trim();
  if (!text) return;
  const me = memberById(state.me);
  /* 먼저 비운다 (DB 반영 이벤트가 곧바로 다시 그리면서 입력값을 되살리지 않게) */
  input.value = "";
  db.ref(`board/${form.dataset.cmtForm}/comments`).push({ by: state.me, authorName: me.name, text: text.slice(0, 200), at: Date.now() });
});

/* ── 할 일 ───────────────────────────── */
function renderTodos() {
  const items = Object.keys(state.todos).map((k) => Object.assign({ key: k }, state.todos[k]))
    .sort((a, b) => (a.done === b.done ? (a.at || 0) - (b.at || 0) : (a.done ? 1 : 0) - (b.done ? 1 : 0)));
  const left = items.filter((t) => !t.done).length;
  $("#todo-empty").hidden = items.length > 0;
  $("#todo-count").textContent = left + "개 남음";
  const tabN = $("#tab-todo-n");
  if (tabN) tabN.textContent = left ? String(left) : "";
  paintBoardBadges();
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
    if (l) l.scrollTop = l.scrollHeight;
    requestAnimationFrame(() => placeChars(true));
  }
  if (tab === "board") markBoardSeen();
  paintBoardBadges();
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
