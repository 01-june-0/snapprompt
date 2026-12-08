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
- 언어: **한국어**(기본), 필요시 영어 추가

**b. 그래픽** (모두 `docs/store/`에 준비됨)
- 스토어 아이콘 128×128: `store-icon-128.png`
- 스크린샷 1280×800 — 4개국어 × 라이트/다크 = 8세트, 각 5장 (`docs/store/screens/<세트>/`)
  - `ko-light·ko-dark` · `en-light·en-dark` · `ja-light·ja-dark` · `zh-light·zh-dark`
  - **언어별 등록정보당 한 세트(5장)** 업로드: 한국어 리스팅엔 `ko-*`, 영어 `en-*`, 일본어 `ja-*`, 중국어 `zh-*`. 라이트/다크는 한 테마로 통일 권장(또는 섞어도 무방).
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
1. `npm ci`와 `npm run package` 실행 후 `[audit] PASS`와 버전 `1.1.0`을 확인합니다.
2. 개발자 대시보드에서 **기존 SnapPrompt 항목**을 엽니다. **패키지(Package) → 새 패키지 업로드(Upload New Package)**에서 `release/snapprompt-1.1.0.zip`을 선택하고 표시된 버전이 `1.1.0`인지 확인합니다.
3. 스토어 등록정보와 개인정보 보호 답변을 아래 문구로 갱신합니다. 3절의 공개 Gist를 갱신한 뒤 심사 참고란(테스트 안내 탭의 추가 안내)에 아래 영어 블록을 붙여넣고 변경사항을 저장합니다.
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

**한국어**
```
웹서핑 중 발견한 LLM 프롬프트를 저장하고, 단축키로 꺼내 변수까지 채워 웹 입력창에 삽입하는 프롬프트 매니저. 프롬프트는 로컬 저장.
```

**English**
```
Save LLM prompts locally, then use a shortcut to find them, fill in variables, and insert them into web forms.
```

### 자세한 설명 (Detailed description)

**한국어**
```
SnapPrompt는 흩어진 LLM 프롬프트를 한곳에 모으고, 필요할 때 바로 꺼내 쓰게 해주는 프롬프트 매니저입니다. 프롬프트 라이브러리는 브라우저에 로컬 저장됩니다. 확장 프로그램 UI는 한국어·영어·일본어·중국어를 지원합니다.

■ 저장
· 웹페이지에서 텍스트 선택 → 우클릭 메뉴에서 저장 또는 Alt+Shift+S (macOS ⌥⇧S)
· 본문에서 변수를 자동 추출, 비슷한 프롬프트는 중복 경고

■ 꺼내쓰기
· ChatGPT·Claude·Gemini 등 지원되는 웹페이지 입력창에서 Alt+Shift+U (macOS ⌥⇧U)로 검색 피커 열기
· 프롬프트를 골라 입력창에 삽입. 툴바 팝업에서 삽입할 수 없으면 클립보드 복사를 시도
· 실제 등록된 키는 옵션 → 단축키에서 확인하고 chrome://extensions/shortcuts에서 변경

■ 변수 템플릿 (8가지 타입 + 조건부 블록)
· {{변수}} · {{변수|기본값}} · 드롭다운 · 날짜 · 숫자 · 컬러 · 토글 · 코드 블록
· 꺼낼 때 폼으로 채우고 실시간 미리보기, 최근 사용값 재사용

■ 이미지·영상 생성 옵션
· Midjourney·Pika 파라미터 토글, 네거티브 프롬프트, 레퍼런스 이미지
· [레퍼런스]+[본문]+[파라미터]+[네거티브] 자동 조립

■ 정리 · 기록
· 무제한 폴더 트리, 태그, 즐겨찾기 핀, 드래그앤드롭
· 편집 버전 히스토리·되돌리기·A/B 비교, 삽입 기록과 최근값 재사용

■ 사용 형태 3가지
· 툴바 팝업 · 분리된 창 · 사이드 패널 (마지막 형태 기억)

■ 프라이버시
· 프롬프트·설정·기록은 로컬 저장. 분석 도구나 추적기 없이 JSON 백업/복원과 자동 스냅샷을 지원합니다.
· 참조 이미지를 미리 볼 때 브라우저가 사용자가 지정한 URL에서 이미지를 불러올 수 있습니다.

■ 설치 안내
· Chrome은 ChatGPT·Claude·Gemini 등 지정된 LLM 사이트에 대한 읽기 및 변경 권한을 안내합니다. 이 접근은 프롬프트 삽입, 선택 텍스트 저장, 페이지 내 피커 버튼을 지원합니다.
· "확장 프로그램 추가"를 눌러 설치하세요. 만약 확장이 '꺼짐'으로 보이면 확장 관리 화면에서 "켜기"를 눌러 활성화하면 됩니다.
```

**English**
```
SnapPrompt brings your scattered LLM prompts into one place and lets you pull them up when you need them. Your prompt library is stored locally in your browser. The extension UI is available in Korean, English, Japanese, and Simplified Chinese.

■ Save
· Select text on a supported web page → use the right-click save menu or Alt+Shift+S (Option+Shift+S on macOS)
· Variables are auto-detected; near-duplicate prompts trigger a warning

■ Recall
· Press Alt+Shift+U (Option+Shift+U on macOS) to open the search picker on supported pages, including ChatGPT, Claude, and Gemini
· Pick a prompt to insert it into the focused field. The toolbar popup can try copying to the clipboard if insertion is unavailable
· See active bindings in Options → Shortcuts and change them at chrome://extensions/shortcuts

■ Variable templates (8 types + conditional blocks)
· {{name}} · {{name|default}} · dropdown · date · number · color · toggle · code block
· Fill them in a form with live preview, and reuse your recent values

■ Image & video generation options
· Midjourney/Pika parameter toggles, negative prompts, reference images
· Auto-assembled as [references] + [body] + [parameters] + [negative]

■ Organize & track
· Unlimited folder tree, tags, favorite pins, drag & drop
· Edit version history, restore, A/B compare, insertion log with recent-value reuse

■ Three open modes
· Toolbar popup · detached window · side panel (remembers your last one)

■ Privacy
· Prompts, settings, and usage history stay local. JSON backup/restore and automatic snapshots are available. No analytics or trackers.
· For reference image previews, your browser can load the image from the URL you provide.

■ Install note
· Chrome shows read and change access for listed LLM sites such as ChatGPT, Claude, and Gemini. This access supports prompt insertion, saving selected text, and the in-page picker button.
· Click "Add extension" to install. If the extension shows as off, open the extensions page and click "Enable" / turn the toggle on.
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
