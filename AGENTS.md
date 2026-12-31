# 파일 에디터

광고 없이 쓰는 파일 도구 웹앱입니다. HTML 파일 하나로 동작하고, 고른 파일은 서버로 보내지 않고 브라우저 안에서 처리합니다.

## 두 가지 판
- **온라인용**(`online.html`, 약 50MB): 목소리 자료는 처음 쓸 때 cdn.jsdelivr.net에서 받습니다. 본인 API로 녹음 텍스트 변환과 AI 자막을 쓸 수 있습니다. 연결은 jsdelivr, Google, OpenAI로만 제한합니다.
- 배포 파일은 언제나 세 가지입니다: 온라인, 오프라인(AI 보이스 포함), 오프라인(AI 보이스 미포함). 하나를 고치면 셋을 모두 새로 만듭니다.
- **오프라인용, AI 보이스 미포함**(`offline_lite.html`, 약 48MB): 아래 파일에서 `NO_VOICE`를 true로 바꾸고 목소리 자료(`voice/model-*`)를 뺀 것입니다. AI 보이스 도구가 보이지 않습니다.
- **오프라인용, AI 보이스 포함**(`offline_full.html`, 약 213MB): 목소리와 변환 자료가 파일 안에 있고 바깥 연결을 모두 막습니다. 녹음 텍스트 변환과 AI 자막은 들어 있지 않습니다. 차단 시연 때만 example.com을 한 번 엽니다.
- 두 판은 `editions.py`가 `offline.html`에서 만듭니다.

## 화면
| 주소 | 화면 |
|---|---|
| `#wave` `#mix` `#audio` | 음성 편집 창: 음성 편집(자르기, 복사, 페이드), 보컬·반주 분리, 음원 병합(이어 붙이기, 겹쳐서 합치기, 정시 방송 음원), 영상 음원 추출 |
| `#video` | 영상 편집(구간, 화면 자르기, 자막, 화질, 내보내기). 자막(`caps.js`)은 직접 넣기, 재생하며 맞추기, 본인 API 키로 만들기(영상 소리, 음원 파일, 공개 유튜브 주소). 유튜브 음원은 내려받지 않습니다 |
| `#photo` `#mosaic` `#batch` `#topdf` | 이미지 편집 창: 사진 편집과 콜라주, 얼굴·이름 모자이크, 크기·형식 변환과 메타데이터 PDF, 문서 스캔 |
| `#pages` `#split` `#pdf` `#redact` `#toimage` `#sign` | PDF 편집 창: 병합과 쪽 정리, 학번별 재정렬, PDF 용량 줄이기, 개인정보 삭제, 이미지 변환, 서명과 도장 |
| `#qr` | QR 코드 만들기: 가운데 사진, 점과 모서리 모양, 색, 여백, PNG·SVG 저장, 복사 |
| `#voice` `#schedule` `#dictate` | AI 보이스(BETA) 창: 안내 음성 제작, 방송 시간표 음원(엑셀 올리기), 녹음 텍스트 변환(본인 API 키) |
| `#qrread` | QR 코드 창의 인식기: 사진, PDF, 붙여넣기, 웹캠(`start-camera`)에서 QR을 모두 찾아 번호와 링크로 표시. 전체 또는 드래그한 곳만. 링크는 사용자가 누를 때만 열립니다 |
| `#link` | 다른 기기로 전송(온라인 모드에만). QR 코드로 두 기기를 이어 파일을 주고받습니다. 직접 연결(WebRTC)이 먼저이고 안 되면 암호화 중계(서버가 암호화된 조각을 넘겨주기만 하고 저장하지 않음)를 씁니다. 연결 정보는 QR 속 열쇠로 암호화합니다. 서버 코드는 `server/`, 연결 코드는 `link/link.js`. 소스의 `@net`-`@end` 사이는 오프라인용에서 빠집니다 |
| `#convert` `#names` | 파일 편집 창: 확장자 바꾸기(실제 변환), 파일명 일괄 정리(규칙, 명단) |

도구(아이콘)는 `audio`, `video`, `image`, `pdfedit`, `qrmaker`, `files`, `voicelab`, `linker`(온라인 모드에만) 여덟 개이고, 창 안 위쪽의 `pick-…` 버튼으로 기능을 바꿉니다. 한 기능에서 연 파일은 같은 창의 다른 기능에서도 바로 열립니다.

`#home`은 메인 화면입니다. 컴퓨터에서는 늘 창 뒤에 있고, 휴대폰에서는 도구를 닫거나 내리면 나옵니다. 가운데 검색 칸에서 기능을 찾습니다.

## 동작 (data-action)
| 이름 | 하는 일 |
|---|---|
| `open-audio`, `open-video`, `open-image`, `open-pdfedit` | 아래 막대에서 도구 열기. 창이 여러 개면 누를 때마다 다음 창이 앞으로 옵니다 |
| `pick-photo`, `pick-split` 등 | 창 안에서 기능 바꾸기 |
| `new-window-…`, `focus-…`, `close-tool-windows` | 아래 막대 아이콘을 오른쪽 클릭하거나 길게 누르면 나오는 메뉴: 새 창 추가, 그 창으로 가기, 모두 닫기 |
| `type-qr-link`, `choose-qr-photo`, `q-dot-…`, `q-eye-…`, `set-qr-margin`, `save-qr-png`, `save-qr-svg`, `copy-qr` | QR 코드 만들기. `#q-check`에 실제로 읽어 본 결과가 나옵니다 |
| `export-work`, `open-work-file`, `confirm-work-password` | 생활기록부 점검 작업을 암호를 건 `.sgb` 파일로 내보내고 이어서 열기. 암호는 저장하지 않으며 잊으면 열 수 없습니다 |
| `load-record-excel`, `paste-records`, `edit-record`, `show-problems-only`, `find-record`, `save-fixed-excel`, `save-check-table` | 여러 학생 글 점검: 넣기, 고치기, 문제 있는 것만 보기, 찾기, 원본 양식으로 저장, 결과 표 저장 |
| `find-rule`, `toggle-rule`, `toggle-rule-word`, `show-hit-rules`, `add-school-word`, `reset-rules` | 점검 규칙 찾기, 켜고 끄기, 우리 학교 단어 |
| `add-caption`, `open-subtitle-file`, `start-caption-tapping`, `tap-caption`, `make-auto-captions`, `save-subtitle-file`, `clear-captions` | 영상 자막 |
| `retry-pairing`, `choose-files-to-send`, `rename-this-device`, `view-received-photo`, `rename-received`, `save-received`, `share-received`, `copy-received`, `edit-received`, `save-all-received`, `open-link-help`, `disconnect` | 다른 기기로 전송: 새 QR로 다시 시도, 파일 보내기, 내 기기 이름, 받은 파일 저장과 편집, 연결 끊기. QR은 어느 기기에서든 띄울 수 있고, 찍은 기기는 `link/` 전용 화면으로 QR을 찍어야만 들어옵니다 |
| `continue-…` | 완성한 파일을 다른 기능으로 넘기기 |
| `choose-pages`, `select-page`, `rotate-left`, `rotate-right`, `move-page-back`, `move-page-forward`, `remove-pages`, `undo-pages`, `c-num-on`, `save-pages` | 합치기, 쪽 정리, 쪽 번호 |
| `choose-scan`, `rotate-scan`, `zoom-answer-in`, `zoom-answer-out`, `zoom-answer-reset`, `type-student-id`, `show-unsure`, `s-sort-up`, `s-sort-down`, `split-scan` | 학번별 재정렬. 학번 칸은 미리보기 위에서 드래그합니다. 칸을 고르면 인쇄된 선을 견줘 답안지마다 자리를 자동으로 맞추고, 카드 사진이나 위 답안지를 끌어서(또는 학번 칸에서 Alt+방향키) 하나씩 고칠 수 있습니다 |
| `choose-photos-for-pdf`, `find-corners`, `use-full-photo`, `same-tone`, `make-photo-pdf` | 사진을 PDF로 |
| `search-tools`, `open-found-…`, `clear-search` | 기능 검색. 비슷한 말, 초성, 오타도 찾습니다. 검색어는 코드의 `FINDS` 표에 있습니다 |
| `hold-to-erase` | 초기화(휴지통). **누르지 마세요.** 1.1초 누르고 있으면 열어 둔 파일과 설정이 모두 지워집니다. 오른쪽 클릭하면 설명이 나옵니다 |
| `type-voice-text`, `voice-1`-`voice-10`, `play-text`, `make-voice` | 보이스 만들기. `play-text`는 읽을 글을 재생, 일시정지, 이어서 재생하는 버튼 하나입니다. 결과는 보이스 목록에 쌓입니다 |
| `check-voice`, `play-voice`, `rename-voice`, `download-voice`, `remove-voice`, `select-all-voices`, `download-voices`, `download-zip`, `download-each`, `send-to-editor` | 보이스 목록 |
| `choose-sounds`, `add-sounds`, `set-rest`, `set-clip-time`, `clip-up`, `clip-down`, `remove-clip`, `preview-mix`, `make-mix` | 음성 편집 |
| `choose-sound`, `play-sound`, `previous-sound-part`, `next-sound-part`, `crop-sound`, `cut-sound`, `copy-sound`, `paste-sound`, `delete-sound`, `mute-sound`, `fade-in`, `fade-out`, `level-sound`, `remove-noise`, `undo-sound`, `save-sound`, `send-to-join` | 음성 편집 |
| `add-broadcast`, `sort-broadcasts`, `undo-broadcasts`, `d-clock-24`, `d-clock-12`, `open-excel-d`, `upload-excel-d`, `download-form-d`, `set-audio-start`, `set-audio-end`, `make-broadcasts`, `download-broadcasts` | 방송 시간표. 빈 시간까지 넣은 음원 하나(`d-out-as-one`) 또는 방송마다 따로(`d-out-as-each`) 만듭니다 |
| `choose-recording`, `transcribe`, `open-api-settings`, `save-api-key`, `delete-api-key` | 녹음 받아쓰기와 API 설정 |
| `choose-pdf-for-images`, `i-dpi-…`, `set-image-pages`, `make-images` | PDF를 이미지로 |
| `j-kind-…`, `make-mark`, `save-mark-picture`, `copy-mark-picture`, `place-mark`, `move-mark`, `mark-every-page`, `save-signed-pdf` | 서명과 도장 |
| `choose-files-to-convert`, `choose-target-…`, `type-extension`, `convert-files` | 확장자 바꾸기 |
| `choose-files-to-rename`, `n-mode-…`, `type-roster`, `type-new-name`, `save-renamed` | 파일 이름 바꾸기 |
| `open-in-new-tab`, `open-in-current-tab` | 다른 기능으로 넘길 때 어디에서 열지 고르기 |
| `choose-video`, `choose-pdf` | 파일 고르기 |
| `extract-audio` | 음원 추출 시작 |
| `set-max-size` | 최대 용량 슬라이더(1-30MB, 기본 5MB) |
| `set-max-2`, `set-max-5`, `set-max-10`, `set-max-20` | 최대 용량 바로 고르기 |
| `compress-pdf` | PDF 줄이기 시작 |
| `open-how`, `close-how` | 용량을 줄이는 원리 설명 창 열기, 닫기 |
| `choose-clip`, `play-edit`, `split`, `trim-start`, `trim-end`, `toggle-segment`, `undo-edit`, `export-video` | 영상 편집 |
| `choose-photos`, `add-photos`, `rotate-photo`, `flip-photo`, `reset-crop`, `layout-1`부터, `cell`, `fill-grid`, `empty-cell`, `undo-grid`, `finish-photo` | 사진 편집. 사진을 누른 뒤 칸을 누르면 끌지 않고도 넣을 수 있습니다 |
| `choose-batch`, `add-batch`, `remove-photo`, `set-photo-size`, `run-batch` | 사진 일괄 변환과 메타데이터 PDF |
| `choose-photo`, `undo-mosaic`, `clear-mosaic`, `save-photo` | 사진 모자이크 |
| `choose-redact-pdf`, `prev-page`, `next-page`, `undo-redact`, `delete-box`, `redact-pdf` | PDF 개인정보 지우기 |
| `find-faces` | 얼굴 자동 찾기. 기기 안에서 YuNet 모델(`FACE`, BSD-3)로 찾아 동그라미로 가립니다. 가린 곳을 한 번 누르면 풀립니다 |
| `close-file-warning` | 쓸 수 없는 파일(형식, 용량)을 알리는 팝업 닫기 |
| `open-text-size`, `set-text-size` | 글씨 크기 막대 열기, 70-244% 조절. 기본(100%) 자리에 선이 있고, 끌다가 가까이 가면 붙습니다. `localStorage`의 `textsize`에 남습니다. 글자는 모두 `--fz`를 곱하고, 1.3배, 1.65배, 2.05배를 넘으면 `data-t1`, `data-t2`, `data-t3`이 붙어 배치를 바꿉니다 |
| `open-tools`, `switch-…` | 제목 칸을 눌러 도구 목록 열기, 도구 바꾸기. 휴대폰에서는 제목 칸을 옆으로 밀어도 됩니다 |
| `toggle-language` | 한국어와 영어 바꾸기. 한국어가 기본입니다 |
| `launch-…` | 메인 화면에서 도구 열기 |
| `minimize-all` | 집 버튼. 열린 창을 모두 내려 대기 |
| `close-all` | 문 버튼. 모두 끄고 처음 상태로 |
| `close-window` | 닫고 처음 상태로(파일을 열었으면 `confirm-close`로 한 번 더 확인) |
| `minimize-window` | 아래로 내려 대기. 작업은 계속됩니다 |
| `fullscreen-window` | 크게 펼치기. Esc로 돌아옵니다 |
| `cancel`, `retry` | 작업 그만두기, 다시 시도하기 |
| `save-result`, `share-result` | 결과 저장, 공유(휴대폰에서만 보임) |

선택 항목: 저장 형식 `a-m4a` `a-mp3`, 줄이는 방식 `p-auto` `p-img` `p-page`

## 상태 읽기
- 처리 중: 결과 영역 `#a-out`, `#p-out`의 `aria-busy="true"`와 `role="progressbar"`
- 완료: `role="status"`, 오류: `role="alert"`

## 기기 구분
- `<html data-ui="pc">`: 창 이름은 `#win-pdfedit`, 두 번째부터 `#win-pdfedit~2`입니다. 같은 도구도 여러 창을 띄울 수 있고 서로 섞이지 않습니다. 창이 여러 개면 안쪽 id가 겹치므로 `.win.front #이름`처럼 창 안에서 찾습니다. 맨 앞 창에는 `front` 클래스가 붙습니다. 제목줄을 끌면 옮기고, 가장자리를 끌면 크기가 바뀝니다. 아이패드도 여기에 듭니다.
- `<html data-ui="mobile">`: 휴대폰 화면입니다. 화면은 고정되고 안쪽만 위아래로 움직입니다. `go-home`은 작업을 둔 채 메인 화면으로, `close-tool`은 닫고 처음으로 갑니다. 작업 중에는 `close-tool`이 작업 멈추기가 됩니다(사파리의 X와 같습니다).

## 새 도구 넣는 법
1. `<template id="kit">` 안에 `<section class="tool" id="새이름" hidden>`을 만듭니다.
2. 스크립트의 `TOOLS`에서 알맞은 도구의 `parts`에 `{ k, id, name, hint, icon }`을 더합니다. `k`는 `k-file`, `k-go`, `k-out`처럼 안쪽 id 앞에 붙는 한 글자입니다. `icon`은 164×128 크기의 SVG 선 그림이고, 채울 부분에는 `class="f"`를 붙입니다.
   코드는 `makeKit` 안에 씁니다. 창마다 한 벌씩 따로 돌기 때문에 상태를 바깥에 두면 창끼리 섞입니다. `reset.k`도 만들어 줍니다.
3. `picker()`로 파일을 받고 `run()`으로 진행률, 취소, 오류를 처리합니다.

오른쪽 위 `check-connection`은 이 파일의 외부 연결이 막혔는지 실제로 시험해 보여 줍니다(`net.js`). 받아 둔 파일은 `connect-src`까지 모두 막힌 채로 시작하고, 녹음 텍스트 변환을 쓸 때만 `open-connection`으로 두 곳을 엽니다. `block-connection`은 바로 다시 막습니다. 시험 주소는 존재하지 않는 `.invalid`만 씁니다. `try-sending`은 시연용 글 파일을 example.com으로 보내 보고, `unblock-and-send`는 이번 한 번만 차단을 풀고 실제로 보냅니다. 에이전트는 사용자가 시키지 않으면 누르지 마세요.
처음 화면의 아이콘에 마우스를 올리면 부속 기능이 아래로 펼쳐집니다(`launch-<기능 id>`). 아이콘을 누르면 도구가 그대로 열립니다. `close-all`은 언제나 확인 창(`bye`)을 거칩니다.
편집 버튼 줄(`.toolbar`)은 모두 아이콘으로 만들고 이름은 `data-tip`에 넣습니다. 완성한 파일은 `peek()`이 결과 칸에 미리 보여 줍니다. 주 버튼(`.go`)은 그림자와 그러데이션 없이 납작하게 둡니다.
헷갈릴 수 있는 선택지에는 `data-tip`에 설명을 넣습니다. 1초쯤 올려 두거나 오른쪽 클릭하면 나옵니다.
기능 이름은 쓰는 목적이 드러나는 짧은 명사로 짓습니다(자르고 모으기가 아니라 사진 편집과 콜라주). 예전 이름과 기술 이름은 `FINDS`의 찾는 말에 남깁니다.
새 도구를 넣으면 `FINDS` 표에도 한 줄 넣어야 검색에 나옵니다. 파일을 넣기 전에도 편집 화면을 보여 주고, 파형이나 사진이 들어갈 자리에 파일 고르기를 놓습니다(`HIDE` 표). 아이콘만 있는 버튼에는 `aria-label`과 `data-tip`에 이름을 넣습니다.

## AI 보이스
- `voice` 폴더의 이름과 자리를 바꾸지 마세요. `index.html`과 같은 자리에 있어야 합니다. 파일 23개가 모두 필요하고, 하나가 25MB를 넘지 않아 GitHub에 그대로 올릴 수 있습니다.
- 처음 만들 때 약 160MB를 메모리로 읽습니다. 글은 밖으로 나가지 않습니다.
- 음성 모델은 Supertone Inc.의 Supertonic 3(OpenRAIL-M)입니다. `voice/NOTICE.txt`를 함께 배포하고, 다른 사람을 흉내 내어 속이는 데 쓰지 마세요.
- 숫자는 `koreanRead`가 한국어로 바꿉니다. 잘못 읽는 말이 있으면 이 함수를 고칩니다.

## 보컬·반주 분리
- `vocal` 폴더(모델 3개)와 `voice` 폴더의 `engine-a-1.js`, `engine-b-1.js`(계산 프로그램)가 함께 있어야 합니다. 이름과 자리를 바꾸지 마세요. 배포할 때 `vocal/NOTICE.txt`를 함께 넣습니다.
- 모델은 Spleeter 2stems(Deezer, MIT)입니다. 반주는 원본에서 보컬을 뺀 소리라서 둘을 더하면 원본과 같습니다. 소리는 기기 밖으로 나가지 않습니다.

## 만든 파일을 바로 다른 기기로
- 온라인 모드에만 있습니다. `sendOut(파일들)`은 전송 창이 있으면 묻지 않고 그 창(연결된 창 먼저)으로 보내고, 없으면 새로 엽니다. 연결 전에 받은 파일은 들고 있다가 이어지는 즉시 보냅니다.

## 확장자 바꾸기
- 형식 목록은 코드의 `KIND` 표에 있습니다. 사진은 캔버스, 표는 SheetJS, 문서는 `READ`와 `WRITE`(글과 표만), 영상과 소리는 크롬 자체 기능을 먼저 쓰고 안 되면 FFmpeg을 씁니다.
- `stamp` 폴더에는 도장 글씨체 글꼴 5개가 있습니다. 실제로 있고 배포가 허락된 글꼴만 넣습니다. 배포할 때 `stamp/NOTICE.txt`를 함께 넣습니다.
- `convert` 폴더(파일 4개)의 이름과 자리를 바꾸지 마세요. FFmpeg은 GPL 라이선스이므로 배포할 때 `convert/NOTICE.txt`를 함께 넣습니다.

## 녹음 받아쓰기 API
- 키는 브라우저의 localStorage(`api`)에만 저장하고, 초기화하면 지워집니다. 코드나 문서에 키를 적지 마세요.
- 연결할 수 있는 주소는 `generativelanguage.googleapis.com`과 `api.openai.com` 두 곳뿐입니다(파일 위쪽의 Content-Security-Policy). 다른 회사를 넣으려면 `API` 표와 이 정책을 함께 고칩니다.
- 모델 이름은 키를 확인할 때 회사에서 목록을 받아 고릅니다. 이름을 코드에 박아 두지 마세요.

## 언어
화면 글은 한국어로 쓰고 영어는 맨 아래 `words` 자료의 짝에서 찾습니다. 새 문구를 넣으면 `["한국어", "English"]` 짝을 함께 더합니다. `{0}` 자리에는 숫자나 파일 이름이 들어갑니다.

## 인터넷 없이 쓰기
- `index.html`은 인터넷 없이 쓰는 파일입니다. 변환 프로그램과 글꼴이 `<script data-lib>`와 `@font-face`에 들어 있고, 보안 설정(CSP)이 바깥 연결을 막습니다. CSP의 `connect-src`를 풀지 않습니다.

## 지킬 것
- 색과 모서리는 `:root`의 토큰만 바꿉니다.
- 파일을 외부 서버로 보내는 코드를 넣지 않습니다. 사용자가 키를 넣고 누르는 녹음 받아쓰기만 예외입니다.
- 용량은 1MB = 1,000,000바이트로 계산하고, 결과가 최대 용량보다 반드시 작아야 합니다.
- 개인정보 지우기는 원본 쪽을 복사하지 않고 그림으로 새로 만듭니다. 원본 쪽을 그대로 옮기면 지운 글자가 파일 안에 남을 수 있습니다.
- 라이브러리는 버전을 고정합니다: mediabunny 1.66.5, lamejs 1.2.7, pdf-lib 1.17.1, pdfjs-dist 4.10.38, heic-to 1.6.7, exifr 7.1.3, qrcode-generator 2.0.4, jsqr 1.4.0
- 학번 자동 읽기는 맨 아래 `digits` 자료(직접 학습한 작은 숫자 인식기)를 이 기기에서 돌립니다. 틀릴 수 있으므로 확인 표시와 직접 입력을 없애지 않습니다.

## AI에게 물어보기(온라인 모드에만)
- 화면: `#buddy`(캐릭터 버튼), `#chat`(대화창), 검색 결과 맨 아래의 `ask-assistant`. 서버: `server/src/ask.js`의 `POST /ask`. 모델은 Cloudflare Workers AI의 `@cf/google/gemma-4-26b-a4b-it`이고, 질문은 Cloudflare 서버 안에서만 처리됩니다. Google로 보내지 않습니다.
- AI는 기능 이름과 짧은 답만 고릅니다. 쓰는 순서와 버튼은 기능 안내(`guide.md`)에서 꺼냅니다. 기능을 새로 만들거나 이름을 바꾸면 `guide.md`와 기능 검색 목록을 함께 고칩니다. 이름이 다르면 만들다가 멈춥니다.
- 하루 횟수는 `ASK_DAY_MAX`, `ASK_IP_DAY_MAX`입니다. 다 쓰거나 연결되지 않으면 기능 검색으로 답합니다. 질문과 답은 저장하지 않습니다.
- 숨은 기능은 안내에 적지 않습니다. 오프라인용 두 파일에는 이 기능이 없습니다.

## 버전과 업데이트 내역
- 버전은 세 자리입니다. 첫 숫자는 큰 개편, 가운데 숫자는 기능 추가, 마지막 숫자는 버그 수정에서 올립니다. 앞자리를 올리면 뒷자리는 0으로 돌립니다. 마지막 버전을 올린 지 하루(24시간)가 지나지 않았으면 새 칸을 만들지 않고 그 칸에 줄을 더하고 시각만 고칩니다. 그 칸이 버그 수정으로 시작했는데 기능이 늘면 번호를 올립니다(1.3.1에서 1.4.0). 이미 기능 추가로 올린 칸이면 버그 수정이 더해져도 번호는 그대로입니다.
- 메뉴 맨 위에는 버튼 하나만 둡니다. 온라인용과 폴더판은 오프라인 모드 다운로드, 오프라인용은 온라인 모드 입장입니다. 설명은 붙이지 않고 바로 아래에 업데이트 내역이 이어집니다. 입장 주소는 `ONLINE`에 있습니다.
- 다운로드는 `offline/kit-1.js`(뼈대)에 `voice`와 `convert` 자료를 끼워 넣어 만듭니다. 화면을 고치면 이 뼈대도 같은 버전으로 다시 만들어 함께 올립니다.
- GitHub: `ssamtaek/file-editor`(공개, main). `python3 web.py`로 폴더를 만든 뒤 커밋하고 올립니다.

## 화면 모양 두 가지
- `<html data-os="win|mac">`: 윈도우와 크롬북은 `win`, 나머지는 `mac`으로 시작하고, `toggle-look` 버튼으로 고른 값은 localStorage `look`에 남습니다. 휴대폰 화면(`data-ui="mobile"`)은 하나입니다.
- 두 화면은 모양만 다르고 기능은 같아야 합니다. 기능을 고치면 두 화면에서 모두 확인합니다.
- 윈도우 화면의 스타일은 `:root[data-os=win][data-ui=pc]` 안에만 둡니다. 좁은 창에서는 기능 목록이 드로어(`open-features`, `close-features`)가 됩니다.
