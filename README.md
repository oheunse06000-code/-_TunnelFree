# 터널프리 스마트폰 내비게이션

현재 개발 버전은 **[mobile/](mobile/)** 폴더의 **Expo / React Native 앱 v3.5**입니다. LG 그램(Windows)에서 개발하고 iPhone의 Expo Go로 실행합니다. 아이폰 홈 화면에서 `Text strings must be rendered within a <Text> component`가 발생하던 불필요한 JSX 공백도 수정했습니다.

## Windows에서 아이폰으로 실행

1. 저장소를 내려받고 압축을 완전히 풉니다.
2. **[mobile/START-WINDOWS.cmd](mobile/START-WINDOWS.cmd)**를 실행합니다. 첫 실행에는 Node 패키지와 한국어 음성 인식 도구를 준비합니다.
3. 터미널을 켜 둔 상태에서 아이폰 기본 카메라로 새 QR 코드를 찍고 **Expo Go에서 열기**를 선택합니다.
4. 위치 권한과 정확한 위치를 허용합니다. 음성 명령을 사용할 때 마이크 권한도 허용합니다.

VS Code에서는 저장소 폴더를 열고 `mobile` 안의 코드를 수정합니다. `mobile/package.json`과 실행 파일이 같은 폴더에 있습니다. 전국 지도 자료는 `data/tunnelfree-v3.5` 브랜치에 분할 보관합니다. 첫 실행에서 약 456 MB의 자료를 자동으로 준비하며, 복원한 파일의 해시를 확인합니다. Git으로 함께 받은 자료가 있으면 먼저 사용합니다.

## 구현한 기능

| 기능 | 현재 동작 |
|---|---|
| 대한민국 지도와 위치 | 전국 OSM 벡터 지도, 장소 검색, 주변 지도 자동 확대, 현재 위치와 방향 표시 |
| 회피 조건 | 터널 허용 길이, 허용 추가 시간, 야간 회피 강화 설정 |
| 경로 비교와 선택 | 일반 경로와 터널 회피 경로의 거리, 예상 시간, 터널 수 비교 및 추천 |
| 주행 안내 | 터널 접근 안내, 경로 이탈 재탐색, GPS 신호 대기 표시 |
| 지상 주차장 | 지도에 등록된 지상 후보 선택, 주차장까지 운전 경로와 원래 목적지까지 도보 길찾기 연결 |
| 주행 비서 | 음성 또는 글 명령 실행과 계산된 경로 자료를 이용한 질의응답 |
| 주행 중 도움 | 호흡 안내, 위치 공유, 주차장 검색, 전화 앱 연결 |

Expo Go의 한국어 음성 인식은 노트북 Whisper 처리와 연결하므로 노트북의 개발 서버를 켜 두어야 합니다. 주행 비서의 답변은 앱 내부의 명령 규칙과 경로 자료를 사용합니다.

경로 시간은 내장 도로 자료의 예상값입니다. 실시간 교통, 주차장 만차와 운영 정보는 반영하지 않습니다. 터널과 주차장 분류도 지도에 등록된 자료를 기준으로 합니다.

## 코드와 문서

- [스마트폰 앱 전체 실행 안내](mobile/README.md)
- [아이폰 오류 수정과 GitHub 반영 안내](mobile/CHANGES-3.5-IOS.md)
- [기능 및 구현 범위](mobile/FEATURES-KO.md)
- [화면 확인 시나리오](mobile/SCREENS-KO.md)
- [외부 서비스 연동 안내](mobile/INTEGRATION-KO.md)
- [이전 차량용 및 Flutter 버전 안내](docs/legacy-vehicle-README.md)

루트의 `pleos-app`, `lib` 및 플랫폼 폴더는 이전 차량용/Flutter 구현의 기록입니다. 현재 아이폰 앱 실행과 수정은 `mobile`에서 진행합니다.

## 개발 검증

```sh
cd mobile
npm ci
npm run data:restore
npm run typecheck
npm test
npx expo export --platform ios
```

테스트는 동봉 도로 자료로 전국 경로, 회피 조건, 주차장 대안, 명령 해석을 확인합니다. 실제 단말의 GPS, 마이크와 통화 동작은 기기에서 확인합니다.

## 데이터 출처

전국 도로와 지도 파생 자료는 2026-11-26 UTC 기준 대한민국 OSM 추출본을 사용합니다. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). 자세한 출처와 재생성 방법은 `mobile/README.md`에 있습니다.
