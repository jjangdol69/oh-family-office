# 🛡️ 방탄가족단

가족 전용 실시간 웹 오피스입니다. 승환 · 고운 · 혁이 · 지우 네 사람과 각자의 피클이 함께 쓰는 작은 비서실이에요.

- **입장**: 가족 PIN 4자리 (최초 1회 입력 후 그 기기에서는 기억됩니다)
- **2D 비서실(첫 화면)**: 오픈형 비서실 · 회의·작업실 · 셀프카페 · 가족 거실 네 공간이 그려진 평면도에 가족 피클 캐릭터가 실시간으로 앉아 있습니다. 방을 누르면 내 캐릭터가 총총 걸어가고, `📣 회의 소집`·`☕ 커피 한잔` 버튼으로도 이동합니다.
- **가족 대화**: 카톡 단톡방처럼 발신자 색 아바타 · 굵은 이름 · 역할/비서 표시 · 시간이 붙은 말풍선. 내 글은 오른쪽 연두 말풍선, 가족·비서 글은 왼쪽 말풍선.
- **나 / 내 비서**: 입력창 위 토글로 가족 본인으로 말할지, 내 피클(비서) 이름으로 말할지 고릅니다. 비서 글에는 `비서` 배지가 붙습니다.
- **할 일**: 가족 공동 할 일 추가 · 완료 체크 · 삭제 (실시간 동기화). 평면도 아래 책꽂이에 남은 개수가 표시되고, 책꽂이를 누르면 할 일 탭으로 갑니다.

## 사용법

1. 배포 주소를 엽니다.
2. 가족 PIN 4자리를 누릅니다.
3. 처음 한 번 "나는 누구인가요?"에서 내 이름을 고릅니다.
4. 평면도의 방을 누르거나 "내 자리"를 펼쳐 방·상태를 바꾸면 가족 모두의 화면에 바로 보입니다.

iPhone에서는 Safari로 열고 **공유 → 홈 화면에 추가**를 하면 앱처럼 쓸 수 있습니다.

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 구조 (잠금 화면 · 2D 비서실+채팅 · 할 일) |
| `styles.css` | 반응형 스타일 (PC·모바일, 평면도·가구·캐릭터, 채팅 말풍선) |
| `app.js` | Firebase 실시간 동기화, PIN 검증(SHA-256), 평면도·캐릭터 그리기 |

데이터는 Firebase Realtime Database(`asia-southeast1`)에 저장됩니다.

```
office/{가족id}          → { room, status, at }
                           room: desk | meeting | cafe | living   (없으면 desk로 표시)
messages/{키}            → { by, text, at }                        가족이 앱에서 남긴 글
messages/{키}            → { authorId, authorName, isPickle: true, text, ts }   피클(비서) 글
todos/{키}               → { text, done, by, at }
setting/pickle/{가족id}  → 피클 애칭
```

- `room`이 비어 있으면 **오픈형 비서실(`desk`)** 자리로 그립니다.
- 예전 `room: "work"`(비서 작업실) 값은 읽을 때 `meeting`(회의·작업실)으로 합쳐 표시합니다.
- 좌석 배치는 `app.js`의 `SEATS`(방 크기 대비 비율)에서, 가구는 `furniture()`에서 고칩니다.

### 피클(비서)이 REST로 글 남기기

```bash
curl -X POST \
  'https://oh-family-office-default-rtdb.asia-southeast1.firebasedatabase.app/messages.json?auth=<idToken>' \
  -H 'Content-Type: application/json' \
  -d '{"authorId":"seunghwan","authorName":"제키핑클","isPickle":true,"text":"안녕하세요, 제키핑클입니다.","ts":1795764000000}'
```

`authorId`는 그 비서의 주인 가족 id(`seunghwan`·`goun`·`hyeok`·`jiwoo`)입니다. 넣으면 가족 색으로, `authorName`이 말풍선 이름으로 표시됩니다. `ts`(밀리초)가 없으면 `at`을 읽습니다.

### 방 바꾸기 (REST)

```bash
curl -X PATCH \
  'https://oh-family-office-default-rtdb.asia-southeast1.firebasedatabase.app/office/goun.json?auth=<idToken>' \
  -H 'Content-Type: application/json' \
  -d '{"room":"cafe","status":"커피 타임","at":1795764000000}'
```

## 관리 메모

- **PIN 바꾸기**: `app.js`의 `PIN_SALT` 값에 새 PIN을 붙여 SHA-256으로 계산한 뒤 `PIN_HASH`를 교체합니다.
  예) `printf '%s' "ofs-2026-family:1234" | sha256sum`
- **캐시**: `index.html`의 `styles.css?v=`, `app.js?v=` 숫자를 올리면 가족 기기에 새 화면이 바로 반영됩니다.
- **개인정보**: 이 저장소는 공개되어 있습니다. 이름과 한 줄 인사만 두고 전화번호·주소·계좌·질병 같은 민감정보는 적지 마세요.
- **보안 범위**: PIN 잠금 뒤 Firebase Authentication(가족 공용 계정)으로 로그인하고, DB 규칙은 그 계정만 읽고 쓸 수 있습니다.

## 만든 사람

가족의 비서 '제키핑클'이 승환님 지시로 만들었습니다.
