# 오래오래 — 프로젝트 인계 문서 (다른 LLM/에이전트용)

## 1. 무엇을 만드는가
끝이 없는(엔딩 없는) 개인용 웹 생애·관계 시뮬레이션. 심즈, 프린세스 메이커, 인생 시뮬레이터, 미연시, 크킹덤2 풍. 육성·관계·선택 분기·임신/출산/양육이 핵심이고, 영생(노화 동결)과 세대 이어가기가 "엔딩 대신" 쓰인다. 제목은 "오래오래"(임시). 사용자는 한국어 사용, 프런트엔드 개발자.

## 2. 작업 원칙 (중요)
- 답변은 한국어.
- **게임 글(대사/스토리)은 AI가 쓴 초안이고, 사용자가 고쳐 쓴다.** 사용자가 요청해서 events.json, npcs.json, actions.json, milestones.json의 글을 실제 장면 수준(프린세스메이커·심즈 참고)으로 채웠다. 사용자가 고친 글은 함부로 되돌리지 말 것. 주요 인물은 모두 창작 인물이며, 기존 작품의 인물·설정을 가져오지 않는다.
- Vue 3 **Options API** + SCSS + Vite + JavaScript. (Vuex, bootstrap-vue-next는 쓰지 않음: 게임 상태는 엔진이 가짐, 화면은 직접 디자인.) 나중에 Phaser(4)를 일부 장면에만 덧붙일 계획.
- 이벤트/마일스톤은 JSON 데이터. 코드 수정 없이 데이터만 추가해 확장.
- 디자인: "일기장과 주소록". 평범한 메모·연락처 앱처럼 조용하게(게임 티 안 나게). 차가운 종이색 바탕 + 만년필 잉크 남색 포인트. 폰트 IBM Plex Sans KR(UI), Gowun Batang(일기 문장). 3단 레이아웃: 나·시간·가계도 | 일기(월별) | 사람들(단계별 묶음).
- 이름은 한국 이름에 한정하지 않는다(milestones.json social.names / childNames).

## 3. 확정된 게임 규칙
- 시간: 일 단위 저장. 빠르게=1턴 30일, 천천히=1턴 14일. 타이머도 일 단위.
- 관계: 단기값(short, 감쇠)과 장기 유대(bond, 단기에서 가라앉음). bond가 max(floor, peak*ratio) 아래로 떨어지면 단절(estranged)+원망(resent). 원망은 줄어들고 확률적으로 재회. 연인이 식으면(bond<36) 친구로 되돌아감. 단계: stranger→acquaintance→friend→lover→spouse.
- 성격 6축(-10~10): 사교성, 다정함, 계획성, 안정성, 호기심, 친밀욕구. 축마다 확률적으로 유전(0.5).
- 외모 유전: 머리/눈 대립유전자(우성 순서, silver/violet은 돌연변이), 피부는 연속값, 나이에 따라 흰머리.
- 임신: 여성만, 배우자가 이성일 때만. 가임 19~50세(영생자는 멈춘 나이 기준).
- 이벤트 maxStage: 따로 사는 사이를 전제한 글(몸살 소식, 새벽 연락, 만난 지 일 년 등)은 lover까지만, 부부에게는 spouse_sick, spouse_night, wedding_anniv 같은 함께 사는 장면이 나온다. 조건 키 stage(관계 단계), sameSex(상대/배우자가 같은 성별), questOpen(영생 단서).
- 양육: 아이는 여러 명 가능하지만 막내가 SIBLING_MIN_AGE(6세) 이상이어야 다음 아이. 임신의 TWIN_CHANCE(4%)는 쌍둥이, 그중 1/3은 일란성(같은 성별·외모). 사용자 합의: 평균 3.5명까지 괜찮음. 양육 행동은 한 번에 한 아이(양육 대상, 기본 막내)에게. 부부가 갈라서면 "내가 키움/전 배우자와 함께 보냄"을 플레이어가 고른다(familySplit 결정).
- 영생: 이벤트 연쇄 quest(4단계)를 끝까지 완료해야만 얻음(유대와 무관). 직접 플레이할 때는 단서 이벤트(헌책방 일기 l_strange_diary, 친구의 전설 old_legend; 효과 unlock: "quest")로 단서를 얻어야 "영생의 길 찾아 나서기" 카드가 생기고(자동 40년 기준 2~6년 차), 25세부터 떠날 수 있다. 시작하면 단계마다 방법(과감/신중/그만두기)을 고른다. 전환 의식은 배우자에게 하는 행동으로 시작. 성인이 된 자녀의 전환도 플레이어가 고른다. 영생자는 convert(2단계)로 배우자를 전환 가능. 부모가 영생이면 아주 희박(2%)하게 선천 기질 유전. 슬롯: 1세대(주인공+배우자) 최대 2명, 2세대(직계 자녀) 최대 4명(가득 차면 선천 영생 없음). 영생은 노화 동결, 독립하면 영생이 풀려 멈춘 나이부터 다시 늙음.
- 가계도: 사람을 삭제하지 않고 status만 바꿈(사망/연락 두절/독립). 독립한 사람은 요약 소식만.
- 이벤트: hook(contact 기본, marry, birth, independent, estranged, reconciled), choices(weight/weightBy, effects: short/bond/setFlag/clearFlag/next/afterDays), chainOnly, text는 문자열 또는 변형 목록(마지막은 when 없음), 이름 붙인 conditions, 조건 키 short/bond/peak/mood/romance/noPartner/flag:이름, 연산자 gte/gt/lte/lt/eq. 문장 토큰 {name} {me} {child}, 조사 이(가) 등은 자동 교정.

## 4. 파일 구조와 실행
```
data/events.json, data/milestones.json   게임 데이터 (events.json의 _doc에 필드 설명)
data/economy.json                        돈: 생활비, 직업 12개, 상점 물건, 선물 반응 글 (_doc에 필드 설명)
data/npcs.json                           직접 쓴 주요 인물 18명 (arrive start 10명 + later 8명, 떠나지 않음)
data/actions.json                        플레이어 행동, 한 턴 행동 횟수, 양육 행동
data/wishes.json                         인생 목표(소원) 22개와 설정 (_doc에 필드 설명)
data/ties.json                           마을 인물끼리의 관계: 빈도 숫자(config), 소식 글(news), 소개하기 글, 끼어드는 장면(scenes)
src/saves.js                             저장 칸 3개, 파일 내보내기/불러오기
src/engine/game-data.js                  조건 평가·검증 (validateEvents/validateMilestones)
src/engine/engine.js                     createGame(opts) — Node/브라우저 공용 엔진
src/engine/diary.js                      일기 정리 digestMonths: 이달의 장면, 사소한 일 한 줄 요약 (순수 함수)
src/App.vue, src/components/*.vue        Vue 3 화면 (Options API)
src/styles/main.scss                     전체 스타일
sim.js                                   CLI 시뮬레이터 (엔진을 불러 씀)
tests/                                   node:test
```
- `npm run dev` / `npm run build` / `npm run preview`
- `node sim.js [seed] [years] [fast|slow]` (EVENTS=1, DEBUG=1, PLAYER_GENDER=M)
- `npm test` (= `node --test tests/game-data.test.mjs tests/engine.test.mjs tests/ties.test.mjs`; Node 22에서 `node --test tests/`는 실패)
- 엔진 API: `advance()`→{over,blocked}, `choose(id)`, `act(행동id, 대상id)`, `setParentFocus(id)`, `setMode`, `setFocus(id)`, `snapshot()`, `personLog(id)`, `exportState()/importState()`, `logs`. interactive:true면 선택지 이벤트가 대기열에 쌓이고 choose 전까지 시간이 멈춤.
- 화면 저장은 localStorage `oraora-slot-1~3`에 exportState(v2)를 자동 저장. 예전 `oraora-save-v1`은 1번 칸으로 옮김. v1 저장도 불러올 수 있음.
- 대기열(pendingQueue)은 두 종류: type 'event'(이벤트 선택지)와 type 'decision'(quest/convert/childImmortal/familySplit). 자동 시뮬레이션에서는 봇이 바로 고른다.

## 5. 지금까지 한 일
- 설계 확정, JSON 분리와 검증기(상세 한국어 오류), 테스트 48개 통과(tests/ties.test.mjs 포함).
- 엔진을 브라우저 공용으로 분리(CLI 출력은 분리 전과 바이트 동일), 저장/불러오기 일치 테스트.
- 이벤트·선택지 임시 문장 추가.
- 새 인물 등장/퇴장: milestones.json의 social(maxActive, meetPer30d, names, drift). hook meet/parted. 멀어진 사람은 status departed, 관계 stage gone(목록에서 빠짐).
- 시간 배분: CFG.CONTACT_BUDGET_PER_30D. 연인·배우자를 먼저 챙기고 나머지가 남은 시간을 나눔. "함께"를 켜면 그 사람 비중이 커지고 나머지는 줄어듦.
- 소홀해서 떨어진 관계는 단절 대신 멀어짐(친구→지인, 지인→떠남). 다툼(분위기 나쁨)이나 연인·배우자만 단절.
- 입양: 아이를 낳을 수 없는 부부(동성, 가임 나이 밖)는 입양(hook adopt). 결혼 기준 완화(연인 42, 결혼 64).
- 정리(compact): 5년 전에 멀어지거나 떠난 남은 해마다 저장에서 삭제(가족·배우자 이력·부모는 남김). 저장 시 logs의 line(CLI용)은 뺌.
- 이웃 NPC 10명(npcs.json): 떠나지 않고 maxActive에 안 셈, 화면에 "이웃" 묶음. 상대가 먼저 고백/청혼(transitions의 hook: confessed/proposed → 선택지 효과 stage).
- 플레이어 행동(actions.json): 안부(연인까지), 선물, 고백, 청혼, 헤어지기, 화해, 영생 의식, 양육 5종. 연인·배우자: 데이트 신청(돈), 속마음 털어놓기. 배우자: 같이 저녁 차리기, 집안일 대신 해 두기, 동성 부부는 입양 이야기 꺼내기(adoptPlan 표식 → 입양 확률 ×3, ADOPT_PLAN_MUL). 한 턴 행동 횟수(빠르게 3/천천히 2), 사람별 쿨다운, 성공 확률은 화면에 말로("해 볼 만함").
- 자동 흐름은 선택 이벤트에서 꺼지지 않고, 고르면 다시 흐른다.
- 아바타: 사람마다 고정 생김새(styleOf: hairStyle/cloth/collar, 난수 미사용), 머리 모양 성별당 4종, 아기/아이/노인 표현.
- 주요 인물 18명(캐릭터챗 스타일 설정: tagline, bio, speech, likes, dislikes, secret). arrive later 인물은 CFG.ARRIVAL_CHANCE_PER_30D로 목록 순서대로 마을에 온다. 그 외 사람은 social.names에서 무작위 생성. 세대가 지나면 주요 인물은 늙고, 무작위 인물이 주가 된다.
- 이벤트 146개: 일상(단계별, 선택지와 연쇄), 시점 훅(결혼, 출산, 쌍둥이, 독립, 단절, 재회, 만남, 입양, 고백, 청혼), 인물 전용(첫 장면 → 사연 → 비밀 → 연인 장면, 그리고 전용 고백). 이벤트 필드 npc(그 사람에게만), once(관계마다 한 번), ask(항상 묻기). 조건 키 추가: npc, kids, married, age, immortal.
- 비밀: 전용 이벤트가 flag secret을 세우거나 유대 최고치가 CFG.SECRET_BOND(70)에 이르면 인물 카드에 보인다.
- 질문 빈도: 일상 이벤트의 선택은 CFG.CONTACT_ASK_TURN_CHANCE(35%) 턴에서만 한 번 묻고, 나머지는 주인공 성격대로 자동 선택. 인물 전용·시점 이벤트는 항상 묻는다. 천천히 모드에서 1년에 13번 정도.
- 최근 나온 일상 이벤트 12개는 가중치 0.1 (같은 장면 반복 방지, 저장에 recentEv 포함). createGame의 cfg 옵션으로 CFG 숫자를 덮어쓸 수 있다(테스트용).
- 행동·양육 결과 글은 문자열 배열이면 하나를 무작위로 쓴다.
- 경제(economy.json, 단위 만 원): 통장(player.money), 한 달마다 월급과 배우자 수입이 들어오고 생활비, 자녀 양육비, 씀씀이(lifestyleShare: 생활비를 넘는 수입의 절반)가 나간다. 마이너스가 되면 hook broke, 빚이 있으면 배우자 분위기가 조금씩 떨어짐.
- 직업 12개: 주요 인물의 가게(하람제과, 카페 반쯤, 도서관, 우체국, 꽃집, 목공소, 보건소, 법률사무소, 동물병원, 칼국수)와 회사, 프리랜서. 그 인물이 마을에 있어야 일자리가 열리고, 같이 일하면 자주 마주친다. 지원(시간 1, 확률은 성격), 열심히 일하기(시간 1, 평판과 수당), 그만두기. 평판과 기간으로 승진(3직급).
- 이벤트 hook work(일터, 전용 사건은 npc), life(상대 없는 생활·돈 사건), broke. 효과 money, perf. 조건 money, employed, job, perf. 결혼식 방식마다 비용, 돈 빌려주기 → 갚음 연쇄.
- 상점 37개: gift(인물마다 loved/hated, 무작위 인물은 사람마다 정해진 숨은 취향), ring(청혼 확률 +0.3, 쓰면 사라짐; actions.json의 boost), self(내 성격), home(아늑함 → 배우자 기분), kid(양육 대상 아이 성격). 사는 데는 시간이 안 든다. 선물은 인물 카드에서 준다(시간 1). 잘 아는 주요 인물(유대 최고치 30 이상)이나 한 번 줘 본 물건은 취향 힌트가 보인다. actions.json에 cost(돈) 필드.
- 시뮬레이션 봇(interactive 아님)은 일자리를 스스로 구한다. 40년 자동: 20년 차 저축 중간값 약 1억 1천만 원.
- 마을 관계(ties.json, 엔진의 tieStep): 주인공과 이어진 성인 NPC끼리 사이(ties: aff -100~100, 단계 known→friend→dating→married, 다툼이 크면 rival). 궁합으로 저절로 오르내리고, 다툼은 마을 전체에서 가끔 한 번. 일기에는 친구 이상인 사람의 소식이나 큰 소식(연애, 결혼, 이별)만 오른다(kind 'town', 친구가 된 소식은 minor). 장면(결정 key 'tie'): 다툼 중재/편들기, 결혼식, 짝사랑 상대가 다른 사람과 사귐(heartbreak), 내 연인이 다른 사람과 가까워짐(jealousPartner), 나를 좋아하던 사람이 내 연인을 질투(jealousAdmirer). 장면 사이 최소 간격 sceneCooldownDays. 친구가 자기 친구를 소개해 줌(새 만남). 플레이어 행동 introduce(인물 카드 '소개해 주기', 쿨다운 90일): 친구 둘을 이어 줌, 잘 맞으면 친구가 되고 가끔 불꽃(spark, 연애 확률 ×2). 조건 키 taken(상대가 마을에서 연애 중/결혼): 상대가 먼저 고백하지 않고, 내 고백은 어렵다(chance per taken -0.3). 고백이 성공하면 원래 연인과 헤어지고 앙숙이 된다(stolen). ties가 없으면 기능이 꺼지고 예전과 같다. 저장에 ties, tieSceneAt.
- Vue 화면: 시작 화면, 날짜/계절, 시간 컨트롤, 일기장, 선택 카드, 나/관계/가계도, 인물 시트(성격·생애 기록), SVG 아바타(유전자 반영), 함께 보내기(포커스), 이어하기.

- 인생 목표(소원, wishes.json): 나이(age 범위)와 조건(when)이 맞는 소원이 성격(weightBy)에 따라 떠오른다. 시작할 때 2개, 이후 자리가 비면 30일에 12% 확률로 하나(최대 3개). 직접 플레이하면 "품는다/흘려보낸다"를 묻는다(decision key wish). goal은 삶 전체 상태(friends, married, children, money, jobLevel, comfort, secrets 등)나 did:행동id(소원이 생긴 뒤 해낸 횟수, player.counts와 소원별 base로 셈)로 본다. 이루면 일기와 생애 기록, 보상(money, traits). 기간(expireDays)이 지나거나 나이를 넘기면 흐려지고 retryDays 뒤 다시 떠오를 수 있다. 플레이어는 내려놓기(dropWish, 시간 안 씀) 가능. checkWishes는 난수를 쓰지 않아 행동·선택 직후에도 부른다. 화면은 WishPanel.vue.

## 6. 예정된 작업 / 알려진 한계
1. 행동 확장: 사람끼리의 관계(친구의 친구, 소개), 선물 종류(likes/dislikes와 연결), 인물끼리의 이야기(오마르의 편지 → 그레타 같은 교차 이벤트).
2. 세대 교체 다듬기: 후계자 플레이는 됨. 남은 것: 미성년 자녀만 있을 때(지금은 끝남), 형제자매와의 관계, 후계자 전용 이벤트 더 쓰기.
3. - 일기 정리(diary.js): 한 달을 "이달의 장면"(무게 점수 상위 1~2개, 두 번째는 60점 이상), 보통 줄, 사소한 일 한 줄 요약("아이코, 미라 외 2명과 자잘한 일 7가지. 즐거운 일 5, 껄끄러운 일 2.", 펼치면 원문)으로 나눈다. 사소한 일 = 플레이어가 고르지 않은 일상 이벤트(logs의 minor). 첫해 한 달 보이는 줄 약 13 → 3~5. 화면은 12달씩 보여 준다.
- 선택 결과 표시: choose()가 { feedback }을 돌려준다 ("아이코 마음 ++", "유대 +", 돈, 평판, 관계 변화, "나중에 이어질 일"). 고른 직후 6초 동안 날짜 아래에, 그리고 일기 줄 옆에 칩으로 남는다. 숫자 대신 +/++/+++(1~2, 3~5, 6 이상).
- 지연된 결과(효과 later: { afterDays, text, short?, bond?, money? }): 직접 고른 선택(자동 시뮬레이션은 봇 선택도)에만 생기고, afterDays 뒤 그 사람과의 짧은 장면(logs kind echo)으로 돌아온다. 사이가 끊어졌으면 사라진다. 저장은 관계의 echoes. next 연쇄로 이어진 장면도 from(언제 무엇을 골랐는지)을 갖고, 일기에 "↳ ○월에 고른 일: ..."로 보인다. 지금 일상 선택지 12개에 붙어 있다(다툼, 고양이, 우산, 오해, 모험, 장날, 요리, 보드게임, 밥값).
- 후계자 플레이(세대 교체): 주인공이 죽으면 어른이 된 자녀(없으면 어른이 된 손주) 중 한 명을 골라 이어 간다(decision succession, "여기서 마친다"도 있음). 영생자는 self 행동 retire("세상 뒤편으로 물러나기")로 스스로 넘길 수 있고, 영생인 배우자는 함께 떠난다(status departed, retired). 물려받는 것: 인연(유대 × HEIR_BOND_SHARE, 단계는 유대에 맞게 낮아지고 연인·배우자는 많아야 친구), 원한(상대 앙금 × HEIR_RESENT_SHARE, 내 앙금 × HEIR_OWN_RESENT_SHARE, 단절 유지), 살아 있는 다른 부모는 "가족"(rel.kin parent/stepparent, fixed, romance 없음), 유산(돈 × (1-INHERIT_TAX), 빚은 안 물려받음), 물건·집 아늑함, 영생 단서. 따로 살며 결혼한 자녀는 배우자가 생기고 어린 아이들이 동거 가족이 된다. 세대는 지금 주인공 기준(영생 슬롯, 손주 세대 표시). 가계도는 처음 주인공(rootId)부터, lineage에 주인공이었던 사람들. hook heir(토큰 {prev}). 여러 세대가 지나면 오래된 곁가지는 pruneOldBranches로 정리. CFG.SUCCESSION=false면 예전처럼 끝난다. 100세 이상에서 사망 확률이 NaN이 되던 문제와 주인공 사망 시 첫 관계가 사별로 바뀌던 문제도 고쳤다.
- Vue 화면: 시작 화면, 날짜/계절, 시간 컨트롤, 일기장, 선택 카드, 나/관계/가계도, 인물 시트(성격·생애 기록), SVG 아바타(유전자 반영), 함께 보내기(포커스), 이어하기.
4. 양육: 부모-자녀 관계 수치(지금은 함께한 횟수만), 성장 단계별 양육 이벤트.
5. 영생 퀘스트 결과 글(성공/실패/좌절)과 그레타 비밀과의 연결 이벤트.
6. 밸런스(40년 자동 60회): 아이 평균 3.6, 첫 결혼 27세, 단절 0.75회. 선택지가 나쁜 일을 많이 상쇄해서 단절이 예전(11회)보다 크게 줄었다. 굴곡을 원하면 CFG.NEG_WEIGHT를 올리거나 나쁜 선택지 효과를 키운다.
7. 경제 확장: 집 대출, 은퇴, 자녀 교육비 단계, 배우자 직업, 인물 가게의 경영 이벤트.
8. Phaser 장면(선택 사항), 사운드, 설정(테마/글자 크기).
9. Yuka(게임 AI 라이브러리): 이 프로젝트의 핵심(턴제 사회 시뮬)에는 맞지 않음. 공간 이동/군집/내비메시용. Phaser 장면에서만 고려.
