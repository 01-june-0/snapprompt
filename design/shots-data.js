// Generated from the extension catalogs and samples by scripts/sync-shot-data.mjs.
const shotData = {
  "ko": {
    "copy": {
      "common.back": "뒤로",
      "common.body": "본문",
      "common.cancel": "취소",
      "common.commaSeparated": "쉼표로 구분",
      "common.copy": "복사",
      "common.delete": "삭제",
      "common.folder": "폴더",
      "common.insert": "삽입",
      "common.memo": "메모",
      "common.memoPlaceholder": "이 프롬프트를 언제 쓰는지 등...",
      "common.newPrompt": "새 프롬프트",
      "common.optional": "선택",
      "common.preview": "미리보기",
      "common.save": "저장",
      "common.source": "출처",
      "common.tags": "태그",
      "common.tagsPlaceholder": "코딩, 리뷰",
      "common.title": "제목",
      "common.uncategorized": "분류 없음",
      "common.varsCount": "{0} vars",
      "content.default": "기본값: {0}",
      "content.hint.close": "닫기",
      "content.savePreset": "현재 값 저장",
      "content.savePromptSub": "선택한 텍스트가 본문에 채워졌어요",
      "content.savePromptTitle": "프롬프트 저장",
      "content.varModalSub": "{0}개 변수 채우기",
      "hist.current": "현재 (편집 중)",
      "hist.hour": "{0}시간 전",
      "hist.recentFills": "최근 사용값",
      "hist.restore": "되돌리기",
      "hist.title": "변경 기록",
      "hist.versions": "버전 {0}개",
      "ob.dot.features": "기능",
      "ob.dot.samples": "샘플",
      "ob.dot.shortcut": "단축키",
      "ob.dot.theme": "테마·언어",
      "ob.hero1.desc": "좋은 프롬프트를 발견하면 스냅, 필요할 때 한 번에 꺼내 쓰세요. 시작하기 전에 잠깐만 둘러봐요.",
      "ob.hero1.title": "환영해요 👋",
      "ob.next": "다음",
      "ob.openShortcuts": "chrome://extensions/shortcuts 열기",
      "ob.skip": "건너뛰기",
      "ob.step1.desc": "현재 피커 단축키는 아래에서 확인할 수 있어요. Chrome 단축키 설정에서 지정하거나 변경할 수 있어요.",
      "ob.step1.title": "단축키 확인",
      "opt.headerSub": "설정",
      "opt.kind.general": "일반",
      "opt.kind.image": "🖼 이미지",
      "opt.kind.label": "종류",
      "opt.kind.video": "🎬 영상",
      "opt.nav.about": "정보",
      "opt.nav.backup": "백업",
      "opt.nav.data": "데이터",
      "opt.nav.folders": "폴더",
      "opt.nav.general": "일반",
      "opt.nav.history": "기록",
      "opt.nav.prompts": "프롬프트",
      "opt.nav.shortcuts": "단축키",
      "opt.nav.stats": "통계",
      "opt.nav.tags": "태그",
      "opt.neg.placeholder": "제외할 요소 (예: blurry, text, watermark)",
      "opt.neg.styleLabel": "라벨 줄 (Negative prompt:)",
      "opt.neg.styleMj": "Midjourney (--no)",
      "opt.neg.title": "네거티브 프롬프트",
      "opt.output.title": "출력 미리보기",
      "opt.params.ctrl.number": "숫자",
      "opt.params.ctrl.select": "선택",
      "opt.params.ctrl.text": "텍스트",
      "opt.params.ctrl.toggle": "토글",
      "opt.params.custom": "직접 추가",
      "opt.params.enabled": "사용",
      "opt.params.fromPreset": "프리셋",
      "opt.params.labelPlaceholder": "이름 (예: 화면비)",
      "opt.params.optionsPlaceholder": "선택지 (쉼표로 구분)",
      "opt.params.title": "파라미터",
      "opt.params.tokenPlaceholder": "토큰 (예: --ar {})",
      "opt.params.valueLabel": "값",
      "opt.prompts.edit": "편집",
      "opt.refs.add": "추가",
      "opt.refs.notePlaceholder": "메모 (선택)",
      "opt.refs.title": "레퍼런스 이미지",
      "opt.refs.urlPlaceholder": "이미지 URL (https://…)",
      "popup.allFolders": "전체 폴더",
      "popup.count": "{0}개",
      "popup.favorites": "즐겨찾기",
      "popup.kindAll": "전체",
      "popup.search": "프롬프트 검색...",
      "popup.select": "선택",
      "popup.sort.mostUsed": "자주 사용",
      "popup.sort.name": "이름순",
      "popup.sort.recentSaved": "최근 저장",
      "popup.sort.recentUsed": "최근 사용"
    },
    "cards": [
      {
        "title": "코드 리뷰 (우선순위)",
        "line": "{{언어:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 코드를 리뷰해줘. 버그 → 보안 → 성능 ",
        "count": 2,
        "tags": [
          "코딩",
          "리뷰"
        ]
      },
      {
        "title": "이미지 프롬프트 (영문)",
        "line": "A {{스타일:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}} i",
        "count": 3,
        "tags": [
          "이미지"
        ]
      },
      {
        "title": "핵심 요약 & 다음 할 일",
        "line": "다음 내용을 읽고 정리해줘. 1) 핵심 요점 3가지 2) 놓치기 쉬운 포인트 3) 바로 실행할 다음 행동(체크리스트) {{내용:textarea}",
        "count": 1,
        "tags": [
          "요약",
          "업무"
        ]
      }
    ],
    "reviewBody": "{{언어:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 코드를 리뷰해줘. 버그 → 보안 → 성능 → 가독성 순서로, 각 항목에 우선순위(P0/P1/P2)와 수정 예시를 붙여줘.\n\n{{코드:code}}",
    "image": {
      "body": "A {{스타일:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}} image of {{주제}}, {{분위기}} mood, detailed lighting.",
      "reference": "https://example.com/ref-studio.jpg",
      "presets": [
        "화면비",
        "버전",
        "니지 (애니)",
        "스타일화",
        "카오스",
        "위어드",
        "품질",
        "Raw 스타일",
        "타일 (반복)",
        "시드"
      ],
      "params": [
        {
          "label": "화면비",
          "token": "--ar {}",
          "options": [
            "1:1",
            "16:9",
            "9:16",
            "4:3",
            "3:2",
            "2:3",
            "4:5"
          ],
          "value": "16:9",
          "preview": "--ar 16:9"
        },
        {
          "label": "버전",
          "token": "--v {}",
          "options": [
            "6.1",
            "6",
            "5.2"
          ],
          "value": "6.1",
          "preview": "--v 6.1"
        }
      ],
      "negative": "blurry, low quality, text, watermark, extra fingers",
      "output": "https://example.com/ref-studio.jpg A photorealistic image of {{주제}}, {{분위기}} mood, detailed lighting. --ar 16:9 --v 6.1 --no blurry, low quality, text, watermark, extra fingers"
    },
    "history": [
      {
        "line": "{{언어:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 코드를 리뷰해줘. 버그 → 보안 → 성능 ",
        "output": "TypeScript 코드를 리뷰해줘. 버그 → 보안 → 성능 → 가독성 순서로, 각 항목에 우선순위(P0/P1/P2)와 수정 예시를 붙여줘.\n\n{{코드:code}}"
      },
      {
        "line": "{{언어:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 코드를 리뷰해줘. {{코드:code}}",
        "output": "TypeScript 코드를 리뷰해줘.\n\n{{코드:code}}"
      },
      {
        "line": "{{코드:code}}",
        "output": "{{코드:code}}"
      }
    ],
    "vars": {
      "language": {
        "name": "언어",
        "options": [
          "TypeScript",
          "JavaScript",
          "Python",
          "Go",
          "Rust",
          "Java"
        ]
      },
      "code": {
        "name": "코드"
      },
      "preview": "TypeScript 코드를 리뷰해줘. 버그 → 보안 → 성능 → 가독성 순서로, 각 항목에 우선순위(P0/P1/P2)와 수정 예시를 붙여줘.\n\n{{코드:code}}"
    },
    "selection": "다음 내용을 읽고 정리해줘.\n1) 핵심 요점 3가지\n2) 놓치기 쉬운 포인트\n3) 바로 실행할 다음 행동(체크리스트)"
  },
  "en": {
    "copy": {
      "common.back": "Back",
      "common.body": "Body",
      "common.cancel": "Cancel",
      "common.commaSeparated": "comma-separated",
      "common.copy": "Copy",
      "common.delete": "Delete",
      "common.folder": "Folder",
      "common.insert": "Insert",
      "common.memo": "Memo",
      "common.memoPlaceholder": "When you use this prompt, etc.",
      "common.newPrompt": "New prompt",
      "common.optional": "optional",
      "common.preview": "Preview",
      "common.save": "Save",
      "common.source": "Source",
      "common.tags": "Tags",
      "common.tagsPlaceholder": "coding, review",
      "common.title": "Title",
      "common.uncategorized": "Uncategorized",
      "common.varsCount": "{0} vars",
      "content.default": "default: {0}",
      "content.hint.close": "Close",
      "content.savePreset": "Save current",
      "content.savePromptSub": "The selected text is filled into the body",
      "content.savePromptTitle": "Save prompt",
      "content.varModalSub": "Fill {0} variable(s)",
      "hist.current": "Current (editing)",
      "hist.hour": "{0}h ago",
      "hist.recentFills": "Recent fills",
      "hist.restore": "Restore",
      "hist.title": "History",
      "hist.versions": "{0} version(s)",
      "ob.dot.features": "Features",
      "ob.dot.samples": "Samples",
      "ob.dot.shortcut": "Shortcut",
      "ob.dot.theme": "Theme & language",
      "ob.hero1.desc": "Snap good prompts and pull them up instantly. Just a quick look before you start.",
      "ob.hero1.title": "Welcome 👋",
      "ob.next": "Next",
      "ob.openShortcuts": "Open chrome://extensions/shortcuts",
      "ob.skip": "Skip",
      "ob.step1.desc": "Your current picker shortcut is shown below. You can assign or change it in Chrome’s shortcut settings.",
      "ob.step1.title": "Check your shortcut",
      "opt.headerSub": "Settings",
      "opt.kind.general": "General",
      "opt.kind.image": "🖼 Image",
      "opt.kind.label": "Kind",
      "opt.kind.video": "🎬 Video",
      "opt.nav.about": "About",
      "opt.nav.backup": "Backup",
      "opt.nav.data": "Data",
      "opt.nav.folders": "Folders",
      "opt.nav.general": "General",
      "opt.nav.history": "History",
      "opt.nav.prompts": "Prompts",
      "opt.nav.shortcuts": "Shortcuts",
      "opt.nav.stats": "Stats",
      "opt.nav.tags": "Tags",
      "opt.neg.placeholder": "Things to exclude (e.g. blurry, text, watermark)",
      "opt.neg.styleLabel": "Label line (Negative prompt:)",
      "opt.neg.styleMj": "Midjourney (--no)",
      "opt.neg.title": "Negative prompt",
      "opt.output.title": "Output preview",
      "opt.params.ctrl.number": "Number",
      "opt.params.ctrl.select": "Select",
      "opt.params.ctrl.text": "Text",
      "opt.params.ctrl.toggle": "Toggle",
      "opt.params.custom": "Custom",
      "opt.params.enabled": "Enabled",
      "opt.params.fromPreset": "Preset",
      "opt.params.labelPlaceholder": "Name (e.g. Aspect ratio)",
      "opt.params.optionsPlaceholder": "Choices (comma-separated)",
      "opt.params.title": "Parameters",
      "opt.params.tokenPlaceholder": "Token (e.g. --ar {})",
      "opt.params.valueLabel": "Value",
      "opt.prompts.edit": "Edit",
      "opt.refs.add": "Add",
      "opt.refs.notePlaceholder": "Note (optional)",
      "opt.refs.title": "Reference images",
      "opt.refs.urlPlaceholder": "Image URL (https://…)",
      "popup.allFolders": "All folders",
      "popup.count": "{0}",
      "popup.favorites": "Favorites",
      "popup.kindAll": "All",
      "popup.search": "Search prompts...",
      "popup.select": "Select",
      "popup.sort.mostUsed": "Most used",
      "popup.sort.name": "Name",
      "popup.sort.recentSaved": "Recently saved",
      "popup.sort.recentUsed": "Recently used"
    },
    "cards": [
      {
        "title": "Code review (prioritized)",
        "line": "Review this {{language:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} code.",
        "count": 2,
        "tags": [
          "coding",
          "review"
        ]
      },
      {
        "title": "Image prompt (English)",
        "line": "A {{style:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}}",
        "count": 3,
        "tags": [
          "image"
        ]
      },
      {
        "title": "Key summary & next actions",
        "line": "Read the following and organize it. 1) 3 key points 2) Easy-to-miss points 3) Ne",
        "count": 1,
        "tags": [
          "summary",
          "work"
        ]
      }
    ],
    "reviewBody": "Review this {{language:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} code. In order of bugs → security → performance → readability, add a priority (P0/P1/P2) and a fix example to each.\n\n{{code:code}}",
    "image": {
      "body": "A {{style:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}} image of {{subject}}, {{mood}} mood, detailed lighting.",
      "reference": "https://example.com/ref-studio.jpg",
      "presets": [
        "Aspect ratio",
        "Version",
        "Niji (anime)",
        "Stylize",
        "Chaos",
        "Weird",
        "Quality",
        "Raw style",
        "Tile",
        "Seed"
      ],
      "params": [
        {
          "label": "Aspect ratio",
          "token": "--ar {}",
          "options": [
            "1:1",
            "16:9",
            "9:16",
            "4:3",
            "3:2",
            "2:3",
            "4:5"
          ],
          "value": "16:9",
          "preview": "--ar 16:9"
        },
        {
          "label": "Version",
          "token": "--v {}",
          "options": [
            "6.1",
            "6",
            "5.2"
          ],
          "value": "6.1",
          "preview": "--v 6.1"
        }
      ],
      "negative": "blurry, low quality, text, watermark, extra fingers",
      "output": "https://example.com/ref-studio.jpg A photorealistic image of {{subject}}, {{mood}} mood, detailed lighting. --ar 16:9 --v 6.1 --no blurry, low quality, text, watermark, extra fingers"
    },
    "history": [
      {
        "line": "Review this {{language:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} code.",
        "output": "Review this TypeScript code. In order of bugs → security → performance → readability, add a priority (P0/P1/P2) and a fix example to each.\n\n{{code:code}}"
      },
      {
        "line": "Review this {{language:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} code.",
        "output": "Review this TypeScript code.\n\n{{code:code}}"
      },
      {
        "line": "{{code:code}}",
        "output": "{{code:code}}"
      }
    ],
    "vars": {
      "language": {
        "name": "language",
        "options": [
          "TypeScript",
          "JavaScript",
          "Python",
          "Go",
          "Rust",
          "Java"
        ]
      },
      "code": {
        "name": "code"
      },
      "preview": "Review this TypeScript code. In order of bugs → security → performance → readability, add a priority (P0/P1/P2) and a fix example to each.\n\n{{code:code}}"
    },
    "selection": "Read the following and organize it.\n1) 3 key points\n2) Easy-to-miss points\n3) Next actions to take now (checklist)"
  },
  "ja": {
    "copy": {
      "common.back": "戻る",
      "common.body": "本文",
      "common.cancel": "キャンセル",
      "common.commaSeparated": "カンマ区切り",
      "common.copy": "コピー",
      "common.delete": "削除",
      "common.folder": "フォルダ",
      "common.insert": "挿入",
      "common.memo": "メモ",
      "common.memoPlaceholder": "このプロンプトを使う場面など",
      "common.newPrompt": "新規プロンプト",
      "common.optional": "任意",
      "common.preview": "プレビュー",
      "common.save": "保存",
      "common.source": "出典",
      "common.tags": "タグ",
      "common.tagsPlaceholder": "コーディング, レビュー",
      "common.title": "タイトル",
      "common.uncategorized": "未分類",
      "common.varsCount": "変数{0}個",
      "content.default": "既定値: {0}",
      "content.hint.close": "閉じる",
      "content.savePreset": "現在の値を保存",
      "content.savePromptSub": "選択したテキストが本文に入りました",
      "content.savePromptTitle": "プロンプトを保存",
      "content.varModalSub": "変数{0}個を入力",
      "hist.current": "現在（編集中）",
      "hist.hour": "{0}時間前",
      "hist.recentFills": "最近使った値",
      "hist.restore": "元に戻す",
      "hist.title": "変更履歴",
      "hist.versions": "バージョン{0}個",
      "ob.dot.features": "機能",
      "ob.dot.samples": "サンプル",
      "ob.dot.shortcut": "ショートカット",
      "ob.dot.theme": "テーマ・言語",
      "ob.hero1.desc": "良いプロンプトをスナップして、必要なときにすぐ取り出しましょう。始める前にざっと見てみましょう。",
      "ob.hero1.title": "ようこそ 👋",
      "ob.next": "次へ",
      "ob.openShortcuts": "chrome://extensions/shortcuts を開く",
      "ob.skip": "スキップ",
      "ob.step1.desc": "現在のピッカーのショートカットを以下で確認できます。Chromeのショートカット設定で割り当てや変更ができます。",
      "ob.step1.title": "ショートカットを確認",
      "opt.headerSub": "設定",
      "opt.kind.general": "一般",
      "opt.kind.image": "🖼 画像",
      "opt.kind.label": "種類",
      "opt.kind.video": "🎬 動画",
      "opt.nav.about": "情報",
      "opt.nav.backup": "バックアップ",
      "opt.nav.data": "データ",
      "opt.nav.folders": "フォルダ",
      "opt.nav.general": "一般",
      "opt.nav.history": "履歴",
      "opt.nav.prompts": "プロンプト",
      "opt.nav.shortcuts": "ショートカット",
      "opt.nav.stats": "統計",
      "opt.nav.tags": "タグ",
      "opt.neg.placeholder": "除外する要素（例: blurry, text, watermark）",
      "opt.neg.styleLabel": "ラベル行 (Negative prompt:)",
      "opt.neg.styleMj": "Midjourney (--no)",
      "opt.neg.title": "ネガティブプロンプト",
      "opt.output.title": "出力プレビュー",
      "opt.params.ctrl.number": "数値",
      "opt.params.ctrl.select": "選択",
      "opt.params.ctrl.text": "テキスト",
      "opt.params.ctrl.toggle": "トグル",
      "opt.params.custom": "カスタム",
      "opt.params.enabled": "有効",
      "opt.params.fromPreset": "プリセット",
      "opt.params.labelPlaceholder": "名前（例: アスペクト比）",
      "opt.params.optionsPlaceholder": "選択肢（カンマ区切り）",
      "opt.params.title": "パラメータ",
      "opt.params.tokenPlaceholder": "トークン（例: --ar {}）",
      "opt.params.valueLabel": "値",
      "opt.prompts.edit": "編集",
      "opt.refs.add": "追加",
      "opt.refs.notePlaceholder": "メモ（任意）",
      "opt.refs.title": "参照画像",
      "opt.refs.urlPlaceholder": "画像URL (https://…)",
      "popup.allFolders": "全フォルダ",
      "popup.count": "{0}",
      "popup.favorites": "お気に入り",
      "popup.kindAll": "すべて",
      "popup.search": "プロンプトを検索...",
      "popup.select": "選択",
      "popup.sort.mostUsed": "よく使う順",
      "popup.sort.name": "名前順",
      "popup.sort.recentSaved": "最近保存した順",
      "popup.sort.recentUsed": "最近使った順"
    },
    "cards": [
      {
        "title": "コードレビュー（優先度）",
        "line": "{{言語:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} のコードをレビューして。バグ → セキュリティ",
        "count": 2,
        "tags": [
          "コーディング",
          "レビュー"
        ]
      },
      {
        "title": "画像プロンプト（英語）",
        "line": "A {{スタイル:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}} ",
        "count": 3,
        "tags": [
          "画像"
        ]
      },
      {
        "title": "要点まとめ & 次のアクション",
        "line": "次の内容を読んで整理して。 1) 要点3つ 2) 見落としやすい点 3) すぐ実行する次のアクション（チェックリスト） {{内容:textarea}}",
        "count": 1,
        "tags": [
          "要約",
          "仕事"
        ]
      }
    ],
    "reviewBody": "{{言語:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} のコードをレビューして。バグ → セキュリティ → パフォーマンス → 可読性 の順に、各項目へ優先度(P0/P1/P2)と修正例を付けて。\n\n{{コード:code}}",
    "image": {
      "body": "A {{スタイル:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}} image of {{被写体}}, {{雰囲気}} mood, detailed lighting.",
      "reference": "https://example.com/ref-studio.jpg",
      "presets": [
        "アスペクト比",
        "バージョン",
        "Niji（アニメ）",
        "スタイライズ",
        "カオス",
        "ウィアード",
        "品質",
        "Rawスタイル",
        "タイル",
        "シード"
      ],
      "params": [
        {
          "label": "アスペクト比",
          "token": "--ar {}",
          "options": [
            "1:1",
            "16:9",
            "9:16",
            "4:3",
            "3:2",
            "2:3",
            "4:5"
          ],
          "value": "16:9",
          "preview": "--ar 16:9"
        },
        {
          "label": "バージョン",
          "token": "--v {}",
          "options": [
            "6.1",
            "6",
            "5.2"
          ],
          "value": "6.1",
          "preview": "--v 6.1"
        }
      ],
      "negative": "blurry, low quality, text, watermark, extra fingers",
      "output": "https://example.com/ref-studio.jpg A photorealistic image of {{被写体}}, {{雰囲気}} mood, detailed lighting. --ar 16:9 --v 6.1 --no blurry, low quality, text, watermark, extra fingers"
    },
    "history": [
      {
        "line": "{{言語:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} のコードをレビューして。バグ → セキュリティ",
        "output": "TypeScript のコードをレビューして。バグ → セキュリティ → パフォーマンス → 可読性 の順に、各項目へ優先度(P0/P1/P2)と修正例を付けて。\n\n{{コード:code}}"
      },
      {
        "line": "{{言語:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} のコードをレビューして。 {{コード:code",
        "output": "TypeScript のコードをレビューして。\n\n{{コード:code}}"
      },
      {
        "line": "{{コード:code}}",
        "output": "{{コード:code}}"
      }
    ],
    "vars": {
      "language": {
        "name": "言語",
        "options": [
          "TypeScript",
          "JavaScript",
          "Python",
          "Go",
          "Rust",
          "Java"
        ]
      },
      "code": {
        "name": "コード"
      },
      "preview": "TypeScript のコードをレビューして。バグ → セキュリティ → パフォーマンス → 可読性 の順に、各項目へ優先度(P0/P1/P2)と修正例を付けて。\n\n{{コード:code}}"
    },
    "selection": "次の内容を読んで整理して。\n1) 要点3つ\n2) 見落としやすい点\n3) すぐ実行する次のアクション（チェックリスト）"
  },
  "zh": {
    "copy": {
      "common.back": "返回",
      "common.body": "正文",
      "common.cancel": "取消",
      "common.commaSeparated": "逗号分隔",
      "common.copy": "复制",
      "common.delete": "删除",
      "common.folder": "文件夹",
      "common.insert": "插入",
      "common.memo": "备注",
      "common.memoPlaceholder": "使用该提示词的场景等",
      "common.newPrompt": "新建提示词",
      "common.optional": "可选",
      "common.preview": "预览",
      "common.save": "保存",
      "common.source": "来源",
      "common.tags": "标签",
      "common.tagsPlaceholder": "编程, 评审",
      "common.title": "标题",
      "common.uncategorized": "未分类",
      "common.varsCount": "{0} 个变量",
      "content.default": "默认: {0}",
      "content.hint.close": "关闭",
      "content.savePreset": "保存当前",
      "content.savePromptSub": "所选文本已填入正文",
      "content.savePromptTitle": "保存提示词",
      "content.varModalSub": "填写 {0} 个变量",
      "hist.current": "当前（编辑中）",
      "hist.hour": "{0} 小时前",
      "hist.recentFills": "最近使用的值",
      "hist.restore": "恢复",
      "hist.title": "修改历史",
      "hist.versions": "{0} 个版本",
      "ob.dot.features": "功能",
      "ob.dot.samples": "示例",
      "ob.dot.shortcut": "快捷键",
      "ob.dot.theme": "主题与语言",
      "ob.hero1.desc": "把好提示词一键收藏，需要时立即取用。开始前先快速看一眼。",
      "ob.hero1.title": "欢迎 👋",
      "ob.next": "下一步",
      "ob.openShortcuts": "打开 chrome://extensions/shortcuts",
      "ob.skip": "跳过",
      "ob.step1.desc": "下方显示选择器的当前快捷键。可在 Chrome 的快捷键设置中分配或更改快捷键。",
      "ob.step1.title": "查看快捷键",
      "opt.headerSub": "设置",
      "opt.kind.general": "一般",
      "opt.kind.image": "🖼 图像",
      "opt.kind.label": "类型",
      "opt.kind.video": "🎬 视频",
      "opt.nav.about": "关于",
      "opt.nav.backup": "备份",
      "opt.nav.data": "数据",
      "opt.nav.folders": "文件夹",
      "opt.nav.general": "常规",
      "opt.nav.history": "历史",
      "opt.nav.prompts": "提示词",
      "opt.nav.shortcuts": "快捷键",
      "opt.nav.stats": "统计",
      "opt.nav.tags": "标签",
      "opt.neg.placeholder": "要排除的元素（如 blurry, text, watermark）",
      "opt.neg.styleLabel": "标签行 (Negative prompt:)",
      "opt.neg.styleMj": "Midjourney (--no)",
      "opt.neg.title": "负面提示词",
      "opt.output.title": "输出预览",
      "opt.params.ctrl.number": "数字",
      "opt.params.ctrl.select": "选择",
      "opt.params.ctrl.text": "文本",
      "opt.params.ctrl.toggle": "开关",
      "opt.params.custom": "自定义",
      "opt.params.enabled": "启用",
      "opt.params.fromPreset": "预设",
      "opt.params.labelPlaceholder": "名称（如 画面比例）",
      "opt.params.optionsPlaceholder": "选项（逗号分隔）",
      "opt.params.title": "参数",
      "opt.params.tokenPlaceholder": "令牌（如 --ar {}）",
      "opt.params.valueLabel": "值",
      "opt.prompts.edit": "编辑",
      "opt.refs.add": "添加",
      "opt.refs.notePlaceholder": "备注（可选）",
      "opt.refs.title": "参考图",
      "opt.refs.urlPlaceholder": "图片 URL (https://…)",
      "popup.allFolders": "全部文件夹",
      "popup.count": "{0}",
      "popup.favorites": "收藏",
      "popup.kindAll": "全部",
      "popup.search": "搜索提示词...",
      "popup.select": "选择",
      "popup.sort.mostUsed": "最常用",
      "popup.sort.name": "名称",
      "popup.sort.recentSaved": "最近保存",
      "popup.sort.recentUsed": "最近使用"
    },
    "cards": [
      {
        "title": "代码评审（按优先级）",
        "line": "评审这段 {{语言:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 代码。按 缺陷 → 安全 → 性能 ",
        "count": 2,
        "tags": [
          "编程",
          "评审"
        ]
      },
      {
        "title": "图像提示词（英文）",
        "line": "A {{风格:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}} im",
        "count": 3,
        "tags": [
          "图像"
        ]
      },
      {
        "title": "要点总结 & 下一步",
        "line": "阅读以下内容并整理。 1) 三个要点 2) 容易忽略的点 3) 可立即执行的下一步（清单） {{内容:textarea}}",
        "count": 1,
        "tags": [
          "总结",
          "工作"
        ]
      }
    ],
    "reviewBody": "评审这段 {{语言:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 代码。按 缺陷 → 安全 → 性能 → 可读性 的顺序，为每项标注优先级(P0/P1/P2)并给出修改示例。\n\n{{代码:code}}",
    "image": {
      "body": "A {{风格:select(photorealistic,cinematic,watercolor,3D render,anime,line art)}} image of {{主体}}, {{氛围}} mood, detailed lighting.",
      "reference": "https://example.com/ref-studio.jpg",
      "presets": [
        "画面比例",
        "版本",
        "Niji（动漫）",
        "风格化",
        "混乱度",
        "怪异度",
        "质量",
        "Raw 风格",
        "平铺",
        "种子"
      ],
      "params": [
        {
          "label": "画面比例",
          "token": "--ar {}",
          "options": [
            "1:1",
            "16:9",
            "9:16",
            "4:3",
            "3:2",
            "2:3",
            "4:5"
          ],
          "value": "16:9",
          "preview": "--ar 16:9"
        },
        {
          "label": "版本",
          "token": "--v {}",
          "options": [
            "6.1",
            "6",
            "5.2"
          ],
          "value": "6.1",
          "preview": "--v 6.1"
        }
      ],
      "negative": "blurry, low quality, text, watermark, extra fingers",
      "output": "https://example.com/ref-studio.jpg A photorealistic image of {{主体}}, {{氛围}} mood, detailed lighting. --ar 16:9 --v 6.1 --no blurry, low quality, text, watermark, extra fingers"
    },
    "history": [
      {
        "line": "评审这段 {{语言:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 代码。按 缺陷 → 安全 → 性能 ",
        "output": "评审这段 TypeScript 代码。按 缺陷 → 安全 → 性能 → 可读性 的顺序，为每项标注优先级(P0/P1/P2)并给出修改示例。\n\n{{代码:code}}"
      },
      {
        "line": "评审这段 {{语言:select(TypeScript,JavaScript,Python,Go,Rust,Java)}} 代码。 {{代码:code}}",
        "output": "评审这段 TypeScript 代码。\n\n{{代码:code}}"
      },
      {
        "line": "{{代码:code}}",
        "output": "{{代码:code}}"
      }
    ],
    "vars": {
      "language": {
        "name": "语言",
        "options": [
          "TypeScript",
          "JavaScript",
          "Python",
          "Go",
          "Rust",
          "Java"
        ]
      },
      "code": {
        "name": "代码"
      },
      "preview": "评审这段 TypeScript 代码。按 缺陷 → 安全 → 性能 → 可读性 的顺序，为每项标注优先级(P0/P1/P2)并给出修改示例。\n\n{{代码:code}}"
    },
    "selection": "阅读以下内容并整理。\n1) 三个要点\n2) 容易忽略的点\n3) 可立即执行的下一步（清单）"
  }
};
