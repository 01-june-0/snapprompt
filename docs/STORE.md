# Chrome 웹스토어 게시 가이드 (메인테이너용)

SnapPrompt를 Chrome 웹스토어에 올리는 전체 절차와, 그대로 복사해 쓸 등록 자료입니다. 일반 기여에는 필요하지 않습니다.

---

## 0. 준비물 (미리 만들어 둠)

| 항목 | 위치 / 값 |
| --- | --- |
| 업로드 패키지 | `release/snapprompt-1.1.0.zip` (`npm run package`로 생성) |
| 스토어 아이콘 128×128 | `docs/store/store-icon-128.png` (PNG, 둥근 모서리) |
| 스토어 스크린샷 1280×800 | `docs/store/screens/<lang-mode>/` — 4개국어 × 라이트/다크 = 8세트, 각 5장 (popup·picker·vars·image·history). 세트: `ko/en/ja/zh` × `light/dark` |
| 작은 프로모 타일 440×280 | `docs/store/promo-small-440x280.jpg` (JPEG, 알파 없음) |
| 마키 프로모 타일 1400×560 | `docs/store/promo-marquee-1400x560.jpg` (JPEG, 알파 없음) |
| 개인정보 처리방침 URL | <https://gist.github.com/01-june-0/fbb55ecf763df7ea02af4b364e952f79> (공개 Gist, 게시 완료) |

> 그래픽은 `design/promo.html`(아이콘·프로모 타일) + `design/shots.html`(스크린샷)을 헤드리스 Chrome으로 렌더해 생성. 다시 만들려면 각 파일의 캡처 명령 참고.

> 프로젝트 루트에서 `npm ci` 후 `npm run package`를 실행합니다. 소스맵 없는 프로덕션 빌드를 `release/snapprompt-<version>.zip`으로 만들고, ZIP 내부의 매니페스트를 검사합니다. `[audit] PASS`를 확인하세요.
>
> 프로젝트 루트에 남아 있는 예전 `snapprompt-1.0.0.zip`은 더 이상 쓰지 않는 패키지입니다. 업로드하지 마세요.

---

## 1. 개발자 등록 (최초 1회)
1. <https://chrome.google.com/webstore/devconsole> 접속 (Google 계정 로그인).
2. **일회성 등록비 $5** 결제 + 2단계 인증 활성화.

## 2. 새 항목 만들기 + 업로드
1. 최초 등록 시 콘솔 → **새 항목(New item)** → 0절에서 만든 `release/snapprompt-1.1.0.zip` 업로드. 기존 SnapPrompt 항목은 7절을 따릅니다.
2. 업로드되면 "스토어 등록정보 / 개인정보 보호 / 배포" 탭이 열립니다.

## 3. 스토어 등록정보 입력

**a. 기본 정보** — 아래 "등록 텍스트" 사용
- 카테고리: **생산성(Productivity)**
- 개발자 대시보드의 **스토어 등록정보(Store listing)** 상단 언어 메뉴에서 한국어(`ko`), 영어(`en`), 일본어(`ja`), 중국어 간체(`zh_CN`)를 선택합니다. 일본어와 중국어 간체 등록정보를 추가하고, 각 언어의 **자세한 설명**을 해당 입력란에 붙여넣습니다. [Chrome의 등록정보 현지화 안내](https://developer.chrome.com/docs/webstore/cws-dashboard-listing#localize-your-listing)
- **간단한 설명**은 업로드한 패키지의 현지화된 매니페스트에서 가져옵니다. 각 `public/_locales/<언어>/messages.json`의 `appDescription.message`에 아래 문구가 반영되어 있습니다. 문구를 바꿀 때는 이 문서와 로케일 파일을 함께 갱신합니다. 현지화한 이름은 선택 사항이며 이 항목은 모든 언어에서 **SnapPrompt**를 사용합니다. [Chrome의 매니페스트 설명 안내](https://developer.chrome.com/docs/extensions/reference/manifest/description)

**b. 그래픽** (모두 `docs/store/`에 준비됨)
- 스토어 아이콘 128×128: `store-icon-128.png`
- 스크린샷 1280×800 — 4개국어 × 라이트/다크 = 8세트, 각 5장 (`docs/store/screens/<세트>/`)
  - `ko-light·ko-dark` · `en-light·en-dark` · `ja-light·ja-dark` · `zh-light·zh-dark`
  - 언어별 스크린샷은 선택 사항입니다. 추가할 경우 한국어는 `ko-*`, 영어는 `en-*`, 일본어는 `ja-*`, 중국어 간체는 `zh-*` 폴더에서 최대 5장을 선택합니다. 언어별 이미지가 없으면 공통 스크린샷이 표시됩니다.
- 작은 프로모 타일 440×280: `promo-small-440x280.jpg`
- 마키 프로모 타일 1400×560: `promo-marquee-1400x560.jpg` (검색·카테고리 노출 시 사용, 선택)

> 스크린샷 재생성(테마·언어 자유 조합): `design/shots.html`에 `?theme=light|dark&lang=ko|en|ja|zh#<shot>` 파라미터 지원. shot = popup·picker·vars·image·history.
> ```bash
> node scripts/sync-shot-data.mjs
> CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
> for lang in ko en ja zh; do for mode in light dark; do d="docs/store/screens/$lang-$mode"; mkdir -p "$d"
>   for s in popup picker vars image history; do
>     "$CHROME" --headless=new --force-device-scale-factor=1 --window-size=1280x800 \
>       --screenshot="$d/$s.png" "file://$PWD/design/shots.html?theme=$mode&lang=$lang#$s" --virtual-time-budget=1500
>   done; done; done
> ```

**c. 개인정보 처리방침 URL (필수)** — ✅ 준비됨
- 공개 Gist로 게시 완료. 아래 URL을 그대로 등록:
  ```
  https://gist.github.com/01-june-0/fbb55ecf763df7ea02af4b364e952f79
  ```
- **v1.1.0 제출 전 메인테이너가 위 공개 Gist 본문을 [갱신된 개인정보 처리방침](PRIVACY.md)으로 수동 교체해야 합니다.** 저장 후 공개 페이지에서 2026-12-08 날짜와 참조 이미지 미리보기 안내를 확인하세요.

## 4. 개인정보 보호(Privacy practices) 탭 — 심사 핵심
- **단일 목적(Single purpose)**: 아래 "전용 목적 설명" 붙여넣기
- **권한 사유**: 선언된 권한 5개에는 아래 "권한별 사유"를, 사이트 접근 설명에는 "호스트 권한 사용 근거"를 사용
- **원격 코드 사용**: **아니오** (모든 코드가 패키지에 포함)
- **데이터 사용 공개**: 웹사이트 콘텐츠(선택해 저장한 텍스트), 웹 기록(저장 출처 URL 및 삽입한 사이트의 호스트), 프롬프트와 변수 값의 로컬 처리를 공개합니다. 데이터 유형과 제한적 사용 확인 항목을 이 동작에 맞춰 작성합니다. 이 데이터는 `chrome.storage.local`에 저장되며 분석·추적·판매·개발자 서버 전송에 쓰이지 않습니다.
- **외부 이미지 및 백업**: 참조 이미지 미리보기는 사용자가 입력하거나 가져온 이미지 URL에 브라우저 요청을 보낼 수 있습니다. JSON 백업은 사용자 요청 시 로컬 파일로 다운로드합니다. 공개 개인정보 처리방침에도 이 두 동작을 명시합니다.

## 5. 배포(Distribution) 설정 → 비공개
- 공개 범위(Visibility)를 **공개 안 함(Unlisted)** 으로 선택
  - Unlisted = 검색엔 안 뜨고 **링크를 아는 사람만 설치** 가능 → 제한된 테스트에 적합
  - 더 닫고 싶으면 **비공개(Private)** + "신뢰할 수 있는 테스터(trusted testers)"에 테스터 Google 계정 이메일 추가
- 지역: 전체 또는 원하는 국가

## 6. 제출 & 심사
- **검토를 위해 제출(Submit for review)**.
- 심사: 보통 수 시간~수 일. named LLM 호스트(콘텐츠 스크립트 matches) 때문에 "호스트 권한 → 자세한 검토" 안내가 떠 조금 더 걸릴 수 있음(아래 "호스트 권한 사용 근거"를 명확히 적으면 통과 수월).
- 승인되면 항목 URL이 활성화 → 테스터에게 그 **링크 공유** → 각자 "Chrome에 추가".

## 7. 업데이트 배포
1. 3절의 네 언어 간단한 설명을 릴리스 패키지에 반영합니다. `npm ci`와 `npm run package`를 실행하고 `[audit] PASS`와 출시할 버전을 확인합니다.
2. 개발자 대시보드에서 **기존 SnapPrompt 항목**을 엽니다. **패키지(Package) → 새 패키지 업로드(Upload New Package)**에서 `release/snapprompt-<version>.zip`을 선택하고 표시된 버전을 확인합니다.
3. 3절에 따라 네 언어의 스토어 등록정보와 개인정보 보호 답변을 갱신합니다. 자세한 설명의 🆕 문단은 출시할 버전의 변경 사항으로 교체합니다. 3절의 공개 Gist를 갱신한 뒤 심사 참고란(테스트 안내 탭의 추가 안내)에 아래 영어 블록을 붙여넣고 변경사항을 저장합니다.
4. 기존 공개 범위를 확인하고 **검토를 위해 제출(Submit for review)**을 선택합니다. 업데이트가 게시되면 Chrome이 같은 항목 ID로 자동 업데이트하며 기존 로컬 프롬프트를 유지합니다.

### 심사 참고 문구 (Notes to reviewer)

```
Since the previous submission, SnapPrompt 1.1.0 has removed web_accessible_resources and bundled the content script as one standalone file (src/content/index.js). Chrome loads it automatically only on the LLM sites listed in content_scripts.matches. On other supported pages, SnapPrompt uses the same file on demand with activeTab and scripting after a shortcut, context-menu action, or toolbar-initiated insertion. No remote code is executed.

Suggested defaults are Alt+Shift+U to open the picker and Alt+Shift+S to save selected text (Option+Shift+U and Option+Shift+S on macOS). No account is required.

1. On a standard web page with a text field, select some plain text. Press Alt+Shift+S or right-click and choose “Save to SnapPrompt.” Confirm the selection in the save dialog, then save it.
2. Focus a text field on that page and press Alt+Shift+U. Choose the saved prompt and confirm it is inserted. This also works on supported pages outside the listed LLM sites. Chrome blocks injection on pages such as chrome:// pages and the Chrome Web Store.
3. Focus the text field again, click the SnapPrompt toolbar icon to open the default popup, and click Insert on the saved prompt.
4. Open Options → Shortcuts to see the actual bindings. If a suggested key is unavailable or differs on this profile, use chrome://extensions/shortcuts to assign or change it.
```

---

# 📋 복사용 등록 텍스트

### 개인정보처리방침 URL (필수 입력)
> 대시보드 → "개인정보 보호" 탭 → **개인정보처리방침 URL** 칸에 그대로 붙여넣기.
```
https://gist.github.com/01-june-0/fbb55ecf763df7ea02af4b364e952f79
```

### 이름
```
SnapPrompt
```

### 간단한 설명 (Short description, ≤132자)

**한국어 (ko)**
```
LLM 프롬프트를 로컬에 저장하고 단축키로 찾아, 변수를 채운 뒤 지원되는 웹페이지의 입력창에 삽입하세요.
```

**English (en)**
```
Save LLM prompts locally, find them with a shortcut, fill in variables, and insert them into fields on supported web pages.
```

**日本語 (ja)**
```
LLMプロンプトをローカルに保存。ショートカットで呼び出し、変数を入力して、対応するウェブページの入力欄に挿入できます。
```

**简体中文 (zh_CN)**
```
将大语言模型提示词保存在本地，用快捷键调出，填好变量后即可插入受支持网页的输入框。
```

### 자세한 설명 (Detailed description)

> 메인테이너는 릴리스마다 네 언어의 🆕 문단을 출시할 버전의 변경 사항으로 갱신합니다. 아래 문단은 현재 CHANGELOG.md의 [Unreleased]를 반영했습니다. 언어별 코드 블록 안의 일반 텍스트만 복사하세요.

**한국어 (ko)**
```
SnapPrompt는 자주 쓰는 LLM 프롬프트를 Chrome에 로컬로 저장하고, 필요할 때 찾아 변수 값을 채운 뒤 지원되는 웹페이지의 입력창에 넣는 프롬프트 매니저입니다.

🎯 이런 작업에 써 보세요
· 회의록 요약, 번역, 이메일 초안처럼 매일 반복하는 작업이 있다면 지시문을 한 번 저장해 두세요. 다음번에는 원문이나 받는 사람만 바꾸고 익숙한 형식을 그대로 쓸 수 있습니다.
· 캠페인마다 비슷한 브리프와 문안이 필요하다면 채널, 대상 독자, 말투, 글자 수를 변수로 만들어 보세요. 캠페인별로 값을 넣으면서 편집 기준은 한곳에서 관리할 수 있습니다.
· 코드 리뷰나 리팩터링을 할 때 확인할 항목을 프롬프트로 묶어 두세요. 코드 블록 변수에는 이번에 살펴볼 코드를, 여러 줄 텍스트 변수에는 제약 사항이나 재현 조건을 넣을 수 있습니다.
· 이미지나 영상을 만들 때 쓴 참조 이미지 URL과 화면비, 움직임 등 파라미터를 본문과 함께 저장하세요. 작업 폴더에서 이전 프롬프트를 찾아 필요한 파라미터만 켠 채 다시 쓸 수 있습니다.
· 팀에서 공통 용어와 검토 기준을 담은 프롬프트를 준비했다면 라이브러리를 JSON으로 내보내 공유할 수 있습니다. 팀원은 파일을 가져온 뒤 각자의 Chrome에서 사용합니다.

🚀 세 단계로 시작하기
1. 저장하기. 지원되는 웹페이지에서 텍스트를 선택하고 우클릭해 ‘SnapPrompt에 저장’을 누르거나 Alt+Shift+S(macOS ⌥⇧S)를 누릅니다. 저장 창에서 제목과 본문을 확인하고 폴더와 태그를 정할 수 있습니다. 본문의 변수는 자동으로 감지되며, 공백을 정리한 본문이 기존 항목과 같으면 저장 전에 경고가 표시됩니다.
2. 찾아 열기. 프롬프트를 넣을 입력창에 커서를 두고 Alt+Shift+U(macOS ⌥⇧U)를 눌러 프롬프트 피커를 엽니다. 검색 결과에서 쓸 항목을 고릅니다. 위 두 단축키는 새로 설치할 때 제안되는 키입니다.
3. 채워서 삽입하기. 변수가 있는 프롬프트는 입력 양식이 열립니다. 값을 채우고 실시간 미리보기로 전체 문장을 확인한 뒤 삽입합니다. 이미지·영상 프롬프트는 함께 넣을 파라미터도 확인할 수 있습니다. 툴바 팝업에서 삽입할 수 없으면 클립보드로 복사를 시도하고 결과를 알려 줍니다.

✨ 주요 기능
· 변수 템플릿. 본문에 {{이름}}을 적어 빈칸을 만들거나 {{이름|기본값}}으로 기본값을 정합니다. 텍스트, 여러 줄 텍스트, 드롭다운, 날짜, 숫자, 색상, 토글, 코드 블록까지 8가지 타입을 지원합니다. {{#if 예시}}…{{/if}} 같은 조건부 블록으로 필요할 때만 예시 문단을 넣을 수 있습니다.
· 이미지·영상 옵션. 이미지 프롬프트에는 Midjourney, 영상 프롬프트에는 Pika 파라미터 프리셋이 있으며 사용자 정의 파라미터도 만들 수 있습니다. 삽입 결과는 참조 이미지 URL → 본문 → 켜 둔 파라미터 → 네거티브 프롬프트 순으로 조립됩니다. 같은 본문으로 쓸 때도 이번 작업에 필요 없는 옵션을 끌 수 있습니다.
· 폴더와 태그. 프로젝트 아래에 용도별 하위 폴더를 만들고, 여러 폴더에서 공통으로 쓰는 주제는 태그로 표시합니다. 자주 여는 항목은 즐겨찾기에 고정하고, 옮길 프롬프트는 여러 개를 선택해 폴더로 끌어 놓을 수 있습니다.
· 버전 히스토리와 기록. 내용을 수정해 저장하면 이전 버전이 프롬프트당 최대 15개까지 남습니다. 이전 내용으로 되돌리거나, 저장된 두 버전 또는 현재 편집본과 이전 버전을 나란히 비교할 수 있습니다. 옵션의 ‘기록’ 탭에는 최근 삽입·복사 내역이 최대 200개 표시됩니다. 변수 입력 창에서 최근 사용값을 다시 불러올 수 있습니다.
· 세 가지 열기 방식. 툴바 팝업, 분리된 창, Chrome 사이드 패널 중 원하는 형태로 열고 다음에도 같은 형태를 사용할 수 있습니다. 계속 입력할 때는 창이나 사이드 패널을 열어 둘 수 있습니다. 화면 언어는 한국어, 영어, 일본어, 중국어 간체 중에서 선택할 수 있습니다.

🆕 이번 업데이트
· 옵션 → 정보의 ‘업데이트 확인’에서 Chrome 웹스토어에 새 버전이 있는지 확인할 수 있습니다.
· 피커 단축키가 미설정이면 팝업과 옵션에 안내가 표시되며, 안내를 닫을 수 있습니다.
· 업데이트 전에 이미 열어 둔 탭에서 피커를 열거나 프롬프트를 삽입하는 동작이 더 안정적으로 작동합니다.

🔒 개인정보 보호와 권한
· 저장한 텍스트와 출처 URL, 설정, 삽입 기록은 Chrome 프로필에 로컬로 저장됩니다. 분석 도구나 추적기를 사용하지 않습니다. 프롬프트 라이브러리는 JSON 파일로 내보내거나 가져올 수 있고, 프롬프트와 폴더는 자동 로컬 스냅샷으로도 복원할 수 있습니다.
· 사용자가 입력했거나 가져온 참조 이미지 URL이 있으면 Chrome이 미리보기를 표시하기 위해 해당 주소에서 이미지를 요청할 수 있습니다.
· 설치 시 Chrome에서 다음 기본 LLM 사이트의 데이터를 읽고 변경할 수 있다고 안내할 수 있습니다. chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, aistudio.google.com, perplexity.ai(www.perplexity.ai 포함), copilot.microsoft.com, chat.deepseek.com, grok.com, poe.com, chat.mistral.ai. 선택한 텍스트 저장, 입력창에 프롬프트 삽입, 페이지 안에서 피커를 여는 버튼에 쓰이는 접근 권한입니다.
· SnapPrompt가 꺼져 있으면 chrome://extensions에서 켜세요.

❓ 자주 묻는 질문
Q. 단축키가 미설정이거나 눌러도 열리지 않아요.
옵션 → 단축키에서 실제로 등록된 키를 확인하세요. chrome://extensions/shortcuts에서 새로 지정하거나 변경할 수 있습니다. 1.0.0에서 업데이트한 경우 피커 단축키가 비어 있을 수 있습니다.

Q. 목록에 없는 사이트에서도 쓸 수 있나요?
Chrome이 확장 프로그램의 접근을 허용하는 페이지라면 우클릭 메뉴나 단축키로 현재 탭에서 호출할 수 있습니다. 플로팅 버튼은 기본 지원 목록에 있는 사이트 중 버튼을 켠 곳에서만 표시됩니다. Chrome 설정과 Chrome 웹스토어 같은 페이지는 접근이 제한됩니다.

Q. 저장한 프롬프트는 어디에 있나요? 기기 간 동기화가 되나요?
데이터는 현재 Chrome 프로필에만 저장됩니다. 다른 기기나 프로필로 라이브러리를 옮기려면 옵션 → 백업에서 JSON 파일을 내보낸 뒤 새 환경에서 가져오세요.

Q. 업데이트는 어떻게 받나요?
웹스토어에서 설치한 확장 프로그램은 Chrome이 자동으로 업데이트합니다. 직접 확인하려면 옵션 → 정보 → 업데이트 확인을 누르세요.

Q. 변수는 어떻게 써 보나요?
본문에 ‘{{대상|입문자}}에게 {{주제}}를 설명해 줘’라고 적어 저장해 보세요. 다시 불러왔을 때 주제를 채우고, 대상은 기본값인 ‘입문자’를 쓰거나 이번에 필요한 값으로 바꾸면 됩니다.

💬 문의와 피드백
오류를 신고하거나 기능을 제안하려면 GitHub 이슈를 이용해 주세요.
https://github.com/01-june-0/snapprompt/issues
```

**English (en)**
```
SnapPrompt saves your LLM prompts locally in Chrome so you can find, customize, and insert them into supported fields.

🎯 Who it’s for
· Reuse the same instructions for meeting summaries, translations, or email drafts.
· Build campaign templates with fields for audience, channel, or tone.
· Save code review or refactoring instructions with a variable for the code snippet.
· Reuse image and video prompts with reference URLs and aspect ratios.
· Share a JSON library backup for teammates to import.

🚀 Get started in three steps
1. Save. Select text, then choose “Save to SnapPrompt” from the right-click menu or press Alt+Shift+S (macOS ⌥⇧S). The dialog detects variables and warns about matches after normalizing whitespace.
2. Find. Focus a supported input field and press Alt+Shift+U (macOS ⌥⇧U) to open the prompt picker and search. Both shortcuts are suggested for new installs.
3. Insert. Choose a prompt, fill any variables, and check the live preview. For image or video prompts, review the parameters to include. If page insertion fails, the toolbar popup tries copying to the clipboard.

✨ Key features
· Templates. Use {{name}} or {{name|default}}. Eight input types cover text, multiline text, dropdown, date, number, color, toggle, and code block. Use {{#if examples}}…{{/if}} for optional text.
· Image and video options. Use Midjourney or Pika presets and custom parameters. SnapPrompt assembles reference image URLs, the body, enabled parameters, and the negative prompt in that order.
· Organization. Nest folders, tag prompts, pin favorites, and drag selected prompts between folders.
· History. Restore one of up to 15 past versions per prompt or compare two versions side by side, including your current draft. The History tab shows up to 200 insertions and copies. Reuse recent values in the variable form.
· Open as a toolbar popup, detached window, or Chrome side panel. SnapPrompt remembers your choice. The interface supports Korean, English, Japanese, and Simplified Chinese.

🆕 What’s new
· Check for a Web Store release in Options → About → Check for updates.
· The popup and Options show a dismissible reminder if the picker shortcut is unset.
· The picker and insertion work more reliably in already-open tabs after an update.

🔒 Privacy and permissions
· Prompts, settings, and history stay in your Chrome profile. SnapPrompt uses no analytics or trackers. Export and import your library as JSON, or restore prompts and folders from automatic local snapshots.
· For reference image previews, Chrome may request the image from the URL you entered or imported.
· At install, Chrome may show read and change access for chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, aistudio.google.com, perplexity.ai (including www.perplexity.ai), copilot.microsoft.com, chat.deepseek.com, grok.com, poe.com, and chat.mistral.ai. This access lets you save selected text, insert prompts, and open the picker from the in-page button.
· If SnapPrompt is off, turn it on at chrome://extensions.

❓ FAQ
Q. My shortcut is unset or doesn’t work. Where do I check?
See Options → Shortcuts, then assign or change keys at chrome://extensions/shortcuts. Upgrading from 1.0.0 may leave the picker shortcut unset.

Q. Can I use it on other sites?
Yes, on supported pages. Use the right-click menu or a shortcut to give SnapPrompt temporary access to the tab. The floating button appears only on sites matching enabled entries in the built-in list.

Q. Does my data sync?
Data stays in your local Chrome profile. Use JSON export and import to move your library between profiles or devices.

Q. How do I update?
Chrome updates Web Store installs automatically. To check manually, use Options → About → Check for updates.

Q. How do variables work?
Save “Explain {{topic}} for {{audience|beginners}}.” Choose the prompt, fill in a topic, and keep or change the audience.

💬 Support and feedback
Report bugs or suggest features.
https://github.com/01-june-0/snapprompt/issues
```

**日本語 (ja)**
```
SnapPromptは、よく使うLLMプロンプトをChromeにローカル保存し、必要なときに呼び出して変数を入力し、対応するウェブページの入力欄に挿入できるプロンプト管理ツールです。

🎯 こんな作業に
· 議事録の要約、翻訳、メールの下書きなど、繰り返し使う指示を保存しておきたいとき。たとえば議事録なら「決定事項と次の対応に分ける」という指示を残し、会議のメモだけを差し替えられます。
· 広告文や記事の構成を作るとき。読者、掲載先、文体、文字数を変数にしておけば、媒体や企画が変わっても同じ下書きから始められます。
· コードレビューやリファクタリングの依頼をまとめたいとき。毎回確認する観点を本文に書き、今回はどのファイルを見てほしいか、どんな制約があるかを変数で指定できます。
· 画像や動画の試作で使った設定を再利用したいとき。参照画像のURLや、アスペクト比、動きの強さなどのパラメータを本文と一緒に保存すれば、前回の設定から調整できます。
· チームで依頼文の書式やレビューの観点をそろえたいとき。ベースとなるプロンプトをまとめてJSONで書き出し、受け取った人が自分のChromeにインポートして使えます。

🚀 使い方は3ステップ
1. 保存する。対応するページでテキストを選択し、右クリックして「SnapPromptに保存」を選ぶか、Alt+Shift+S（macOSでは⌥⇧S）を押します。保存画面で本文とタイトルを確認し、必要に応じてフォルダやタグを指定します。本文の変数は自動で検出されます。空白の違いを除いて本文が同じ項目がある場合は、保存前に確認できます。
2. 呼び出す。挿入先の入力欄にカーソルを置き、Alt+Shift+U（macOSでは⌥⇧U）でプロンプトピッカーを開きます。検索欄にキーワードを入力し、使いたい項目を選びます。2つのショートカットは、新規インストール時にChromeに提示される初期候補です。
3. 入力して挿入する。変数がある場合は、フォームで値を入力し、結果が反映されるプレビューを確認して挿入します。画像・動画用のプロンプトでは、挿入前に付けるパラメータも調整できます。ツールバーのポップアップから挿入できない場合は、クリップボードへのコピーを試みて結果を表示します。

✨ 主な機能
· 変数テンプレート。本文に{{名前}}と書くと、呼び出したときにその値を入力できます。{{名前|既定値}}と書けば、よく使う値をあらかじめ指定できます。入力タイプはテキスト、複数行テキスト、ドロップダウン、日付、数値、色、トグル、コードブロックの8種類です。{{#if 例}}…{{/if}}のような条件ブロックを使うと、オプションを切り替えて例文や補足説明を入れられます。
· 画像・動画オプション。画像用のMidjourneyや動画用のPikaのプリセットからパラメータを追加できます。独自のパラメータ、参照画像、ネガティブプロンプトも設定できます。挿入するテキストは、参照画像のURL、本文、有効なパラメータ、ネガティブプロンプトの順に組み立てます。たとえば同じ構図で縦長と横長を試すときに、本文を残してアスペクト比の指定だけを変えられます。
· フォルダとタグ。案件ごとのフォルダに「調査」「下書き」「チェック」などのサブフォルダを作れます。複数の案件に共通する項目にはタグを付け、よく使う項目はお気に入りにピン留めできます。ポップアップでは、複数の項目を選んでフォルダにドラッグできます。
· 変更履歴とA/B比較。本文などを編集して保存すると、プロンプトごとに過去のバージョンが最大15件残ります。必要になったら以前の内容に戻せます。保存済みの2件や、編集中の内容と以前のバージョンを並べて確認できます。
· 挿入とコピーの履歴。「履歴」には直近の挿入・コピーが最大200件表示されます。変数入力フォームの「最近使った値」から、前に入力した値を呼び出せます。たとえば定例レポートを作るときに、前回と同じ読者や文体を使い、日付だけを更新できます。
· 3つの開き方。ツールバーのポップアップ、独立したウィンドウ、Chromeのサイドパネルから選べます。ウィンドウやサイドパネルは開いたまま使えます。次回も最後に選んだ開き方が使われ、表示言語は日本語、英語、韓国語、中国語（簡体字）から選べます。

🆕 今回のアップデート
· 設定の「情報」から「アップデートを確認」を選ぶと、Chrome ウェブストアに新しいバージョンがあるか確認できます。
· プロンプトピッカーのショートカットが未設定の場合は、ポップアップと設定に案内が表示されます。案内は閉じられます。
· 更新前から開いていたタブでも、ピッカーの起動やプロンプトの挿入がより安定して動作するようになりました。

🔒 プライバシーと権限
· 保存したテキストと出典URL、設定、挿入履歴などは、お使いのChromeプロファイルに保存されます。アクセス解析やトラッカーは使用しません。「バックアップ」でJSONファイルのエクスポートとインポートができます。プロンプトやフォルダは自動作成された内部スナップショットからも復元できます。
· 参照画像をプレビューするために、入力またはインポートした画像URLにChromeがアクセスする場合があります。
· インストール時、Chromeが以下の標準対応LLMサイトでデータの読み取りと変更を許可するよう案内する場合があります。対象は chatgpt.com、chat.openai.com、claude.ai、gemini.google.com、aistudio.google.com、perplexity.ai（www.perplexity.ai を含む）、copilot.microsoft.com、chat.deepseek.com、grok.com、poe.com、chat.mistral.ai です。このアクセスは、選択テキストの保存、入力欄への挿入、ページ内のボタンからピッカーを開く機能に使われます。
· SnapPromptがオフと表示されている場合は、chrome://extensions でオンにしてください。

❓ よくある質問
Q. ショートカットが未設定、または押しても反応しません。
設定の「ショートカット」に、実際に割り当てられているキーが表示されます。割り当てや変更は chrome://extensions/shortcuts で行えます。1.0.0から更新した場合、ピッカーのキーが未設定のことがあります。

Q. 一覧に載っていないサイトでも使えますか？
拡張機能のアクセスが許可されているページであれば、右クリックメニューやショートカットから、現在のタブで使えます。ページ内のフローティングボタンは、標準対応サイトのうちボタンが有効な場所にだけ表示されます。Chromeの設定画面やウェブストアなどではアクセスが制限されます。

Q. 保存したデータはどこにありますか？ 別の端末にも同期されますか？
保存先は現在のChromeプロファイルです。別の端末やプロファイルへ移すときは、設定の「バックアップ」でJSONをエクスポートし、移行先でインポートしてください。

Q. どうやってアップデートしますか？
ウェブストアからインストールした拡張機能はChromeが自動で更新します。手動で確認するには、設定 → 情報 → アップデートを確認を選んでください。

Q. 変数の使い方を試したいのですが。
「{{対象|初心者}}向けに{{テーマ}}を説明してください」と書いて保存してみてください。呼び出したらテーマを入力します。対象は既定値の「初心者」を使うことも、今回の読者に合わせて変更することもできます。

💬 お問い合わせ・ご意見
不具合の報告や機能のご提案は、GitHubのIssueへお寄せください。
https://github.com/01-june-0/snapprompt/issues
```

**简体中文 (zh_CN)**
```
SnapPrompt 是一款 Chrome 提示词管理工具，把常用的大语言模型提示词保存在本地，需要时用快捷键调出，填好变量后插入受支持网页的输入框。

🎯 哪些场景适合用
· 整理会议纪要、翻译资料、起草邮件时，可以把经常重复的要求存下来。比如每次写会后总结，都用同一份提示词提取决策、负责人和待办事项，只需换掉当天的记录。
· 写广告文案、活动简报或文章提纲时，可以把受众、发布渠道、语气和篇幅设成变量。同一个模板既能用于面向新用户的说明，也能用于发给已有客户的通知。
· 做代码审查或重构时，可以把检查清单和约束条件放进模板。下次选中这条提示词，把本次的代码填入代码块变量，再补充希望重点检查的问题。
· 为图像或视频做多轮尝试时，可以把参考图地址、画面比例、镜头运动等设置和正文一起存起来。从上一次用过的组合开始，需要哪些参数就启用哪些。
· 团队有统一的需求描述、术语或评审标准时，可以整理成一套提示词，通过 JSON 备份文件共享。收到文件的人导入后，就能在各自的 Chrome 中使用这套模板。

🚀 三步开始使用
1. 保存。在受支持的网页上选中文本，右键选择“保存到 SnapPrompt”，或按 Alt+Shift+S（macOS 为 ⌥⇧S）。在保存窗口确认正文、填写标题，还可以指定文件夹和标签。保存窗口会自动识别正文中的变量。如果已有提示词的正文只有空白字符的差异，保存前会出现提醒。
2. 调出。将光标放在准备插入提示词的输入框中，按 Alt+Shift+U（macOS 为 ⌥⇧U）打开提示词选择器。可以按标题、标签或正文搜索，再从结果中选中所需条目。常用和近期用过的提示词在打开选择器时就能看到。这两组按键是全新安装时建议使用的快捷键，可在 Chrome 里修改。
3. 填写并插入。提示词带有变量时，先在表单里填值，通过实时预览确认最终内容，再插入输入框。图像或视频提示词还可以在这一步决定带上哪些参数。如果从工具栏弹窗发起的插入未能完成，SnapPrompt 会尝试复制到剪贴板，并显示结果。

✨ 主要功能
· 变量模板。用 {{名称}} 留出每次需要填写的位置，或用 {{名称|默认值}} 给常用内容设置默认值。八种输入类型包括文本、多行文本、下拉选项、日期、数字、颜色、开关和代码块。用 {{#if 示例}}…{{/if}} 这样的条件块，可以按需附上示例或额外说明。
· 图像和视频选项。可添加用于图像的 Midjourney 参数预设、用于视频的 Pika 参数预设，也可以设置自定义参数、参考图和负面提示词。插入时按参考图 URL、正文、已启用的参数、负面提示词的顺序拼接。比如测试同一画面的横版和竖版时，保留正文，只调整画面比例即可。
· 文件夹、标签和收藏。可以按项目建立文件夹，再按研究、起草、审校等用途创建子文件夹。用标签标记跨项目复用的条目，并将常用提示词固定在收藏栏。在弹窗里可以一次选中多条提示词，拖到目标文件夹中。
· 修改历史和 A/B 对比。修改正文等内容并保存时，每条提示词最多保留 15 个旧版本。在编辑器里可以恢复以前的内容。可以把任意两个旧版本并排比较，也可以用正在编辑的内容和旧版本对照，看清改过哪些指令，再决定是否恢复。
· 插入和复制记录。设置的“历史”页最多显示最近 200 条插入或复制记录。再次打开变量表单时，可以从“最近使用的值”取回之前填过的内容。写定期报告时，就能沿用上次的受众和语气，只更新日期和素材。如果一组变量值会反复使用，还可以把它命名并保存成预设，例如保存一套给同事看的内部简报用值，再保存一套给客户看的版本，之后按需载入。
· 三种打开方式。可选工具栏弹窗、独立窗口或 Chrome 侧边栏。连续使用时可以让窗口或侧边栏保持打开。SnapPrompt 会记住所选方式，下次点击工具栏图标时继续使用。界面支持简体中文、英语、韩语和日语。

🆕 本次更新
· 打开“设置”里的“关于”可以看到当前版本。点击“检查更新”，即可查看 Chrome 应用商店是否有新版本。
· 提示词选择器尚未设置快捷键时，工具栏弹窗和设置页会显示引导。可以从提示直接打开快捷键设置。关闭提示后，两个页面都不会再显示这条提醒。
· 更新完成后，在更新前就已打开的标签页中调用选择器或插入提示词，操作更加稳定。

🔒 隐私和权限
· 保存的文本及来源网址、设置和使用记录存放在当前 Chrome 个人资料的本地存储中。SnapPrompt 不使用分析工具或跟踪器。可以通过 JSON 文件导出和导入提示词库，也可以用自动保存的内部快照恢复提示词和文件夹。导出的 JSON 包含提示词、文件夹和设置。近期插入与复制记录仍保留在原个人资料中。
· 编辑带有参考图的提示词时，Chrome 可能向你输入或导入的图片 URL 发出请求，以显示预览。
· 安装时，Chrome 可能提示扩展程序能够读取和更改下列内置支持的大语言模型网站上的数据。站点包括 chatgpt.com、chat.openai.com、claude.ai、gemini.google.com、aistudio.google.com、perplexity.ai（含 www.perplexity.ai）、copilot.microsoft.com、chat.deepseek.com、grok.com、poe.com 和 chat.mistral.ai。此权限用于保存你选中的文本、把提示词插入输入框，以及显示用于打开选择器的页内按钮。
· 如果 SnapPrompt 显示为已关闭，请在 chrome://extensions 页面将它启用。

❓ 常见问题
问：快捷键没有设置，或者按了没反应，怎么办？
在“设置 → 快捷键”查看当前实际分配的按键。打开 chrome://extensions/shortcuts 可以指定或更改快捷键。从 1.0.0 升级后，选择器的快捷键可能仍未分配。

问：可以在列表之外的网站使用吗？
可以。在 Chrome 允许扩展程序访问的网页上，通过右键菜单或快捷键调用，SnapPrompt 会临时访问当前标签页。悬浮按钮只在内置支持且已启用该按钮的网站显示。Chrome 设置页和 Chrome 应用商店等页面限制扩展程序访问。

问：保存的数据在哪里？会同步到其他设备吗？
数据只保存在当前 Chrome 个人资料中。要把提示词库移到另一台设备或另一个个人资料，请在“设置 → 备份”导出 JSON，再到目标环境导入。如果同一条提示词已经存在，导入时可以跳过、覆盖或作为新条目添加。

问：怎样获得更新？
通过 Chrome 应用商店安装的扩展程序由 Chrome 自动更新。想手动查看时，打开“设置 → 关于 → 检查更新”。发现可用版本时，可以选择立即应用。

问：第一次用变量，可以从哪里开始？
可以先保存一句“请向{{读者|初学者}}解释{{主题}}”。再次选中这条提示词时，在表单里输入主题，读者可沿用默认的“初学者”，也可根据当次需要修改。

💬 支持与反馈
欢迎通过 GitHub Issues 报告问题或提出功能建议。
https://github.com/01-june-0/snapprompt/issues
```

### 전용 목적 설명 (Single purpose)

**한국어**
```
LLM 프롬프트를 로컬에 저장·관리하고, 검색한 프롬프트를 지원되는 웹페이지의 입력창에 삽입하는 확장 프로그램입니다.
```

**English**
```
SnapPrompt saves and organizes LLM prompts locally so users can find and insert them into text fields on supported web pages.
```

### 권한별 사유 (Permission justification)

> `permissions`에 선언된 권한은 아래 5개입니다. 사이트 접근은 다음 절의 `content_scripts.matches`와 사용자 호출 시의 `activeTab`으로 설명합니다.

**한국어**
```
storage: 프롬프트 라이브러리, 폴더, 태그, 설정, 사용 기록과 로컬 스냅샷을 chrome.storage.local에 저장합니다.

contextMenus: 선택한 텍스트를 프롬프트로 저장하거나 현재 페이지에서 피커를 여는 우클릭 메뉴를 제공합니다.

activeTab: 사용자가 단축키나 우클릭 메뉴를 사용하거나 툴바에서 삽입을 요청할 때 현재 탭에 일시적으로 접근합니다. 이 접근으로 피커를 열고, 선택 텍스트를 저장하거나, 포커스된 입력창에 프롬프트를 삽입합니다.

scripting: 사용자가 기능을 호출한 탭에 콘텐츠 스크립트가 아직 실행 중이지 않으면, 필요한 시점에 패키지에 포함된 단일 파일을 주입합니다.

sidePanel: Chrome 사이드 패널에서 프롬프트를 검색하고 삽입할 수 있도록 라이브러리를 표시합니다.
```

**English**
```
storage: Stores the prompt library, folders, tags, settings, usage history, and local snapshots in chrome.storage.local.

contextMenus: Provides right-click actions to save selected text as a prompt or open the picker on the current page.

activeTab: Provides temporary access to the current tab when the user invokes a shortcut, uses a context menu, or requests insertion from the toolbar. This lets SnapPrompt open the picker, save selected text, or insert a prompt into the focused field.

scripting: Injects the single packaged content script on demand into the tab where the user invokes SnapPrompt if the script is not already running.

sidePanel: Displays the library in Chrome's side panel so users can find and insert prompts.
```

### 호스트 권한 사용 근거 (Host permission justification)
> 대시보드 → "개인정보 보호" → "권한 요청 이유" → **호스트 권한 사용 근거** 칸에 붙여넣습니다. 이 항목은 `content_scripts.matches`에 선언된 사이트 접근을 설명합니다.

**한국어**
```
콘텐츠 스크립트는 지정된 LLM 호스트에서만 자동 실행됩니다. 매니페스트에는 HTTPS 패턴 12개가 있습니다. chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, aistudio.google.com, perplexity.ai 및 www.perplexity.ai, copilot.microsoft.com, chat.deepseek.com, grok.com, poe.com, chat.mistral.ai.

이 사이트에 대한 접근은 페이지 내 피커 버튼을 표시하고, 사용자가 저장할 텍스트를 읽고, 포커스된 입력창에 프롬프트를 삽입하는 데 사용합니다. 프롬프트 라이브러리와 관련 기록은 chrome.storage.local에 저장합니다.

매니페스트에는 별도 host_permissions 선언이 없습니다. 목록 외의 지원되는 사이트에서는 사용자가 단축키, 우클릭 메뉴, 툴바 삽입으로 기능을 호출할 때 activeTab을 통해 현재 탭에 일시적으로 접근하고, 필요한 경우에만 같은 패키지 파일을 주입합니다.
```

**English**
```
The content script runs automatically only on the listed LLM hosts. The manifest has 12 HTTPS match patterns covering chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, aistudio.google.com, perplexity.ai and www.perplexity.ai, copilot.microsoft.com, chat.deepseek.com, grok.com, poe.com, and chat.mistral.ai.

Access to these sites supports the in-page picker button, reading selected text when the user saves it, and inserting prompts into the focused text field. The library and its usage history are stored in chrome.storage.local.

The manifest has no separate host_permissions declaration. On other supported sites, a shortcut, context-menu action, or toolbar-initiated insertion uses activeTab for temporary access to the current tab. SnapPrompt injects the same packaged script only if needed.
```
