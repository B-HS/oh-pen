# Impeccable 기반 웹 고도화 검증 (2026-12-01)

## 적용 기준

- pbakaus/impeccable의 `SKILL.md`, `craft-floor.md`, `polish.md`, `typeset.md`, `layout.md`, `audit.md`, `adapt.md`를 1회 읽고 적용했습니다. md/skill 파일은 프로젝트에 복사하지 않았습니다.
- 금지 항목 중 heading 위 kicker/eyebrow, hero metric strip, 과도한 section 번호 카드, self-moving hover, 10px 이하 UI 텍스트를 제거했습니다.

## 변경

- Schibsted Grotesk variable 폰트를 `scripts/site/fonts/`에 셀프호스트하고 OFL 라이선스를 함께 배포합니다.
- 본문 16px·72ch 측정폭, heading tracking -0.04em 이하, 카드 제목 18px·본문 14px로 역할 간격을 벌렸습니다.
- `::selection`, focus ring, caret, scrollbar를 팔레트 토큰으로 맞췄습니다.
- hero 터미널 단계에 한 번의 authored motion을 넣고 reduced motion에서는 제거합니다.
- 모바일 hero 버튼 전체 폭(346px, 44px 높이), nav 유지, quickstart 코드 줄바꿈, docs 카드 높이를 수정했습니다.

## 검증

- [x] `npx impeccable detect dist` — 랜딩 0 findings, 문서 본문 em-dash 2건만 콘텐츠 경고로 잔여
- [x] Playwright 데스크톱 1440·모바일 390·다크 모드 스크린샷 확인, 모바일 `scrollWidth == innerWidth`, hero 버튼 346px·44px
- [x] `bun test` 121, `bun run typecheck`, `bun run build:site` (9 pages, 16 assets)
- [ ] 공개 Pages 배포 후 렌더링 확인

## 잔여

- `installer.html`·`process.html` 본문의 em-dash 과다(27·93건)는 문서 콘텐츠 경고로 남습니다. 시각 결함이 아니므로 이번 범위에서 문장을 재작성하지 않았습니다.
