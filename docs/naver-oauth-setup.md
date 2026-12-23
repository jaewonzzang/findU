# 네이버 로그인 설정

`NAVER_LOGIN_CLIENT_ID`와 `NAVER_LOGIN_CLIENT_SECRET`이 모두 있어야 화면에 버튼이 나온다. 지도와 주소 검색에 쓰는 `NAVER_CLIENT_ID`(네이버클라우드)와는 다른 키다.

1. [네이버 개발자센터](https://developers.naver.com/apps/#/register)에서 애플리케이션을 등록한다. 사용 API는 **네이버 로그인**, 제공 정보는 **별명**과 **프로필 사진**만 고른다.
2. 서비스 환경은 **PC 웹**으로 하고 주소를 넣는다.
   - 서비스 URL: `https://find-u-iota.vercel.app`
   - Callback URL: `https://find-u-iota.vercel.app/api/auth/naver/callback`
   - 로컬 Callback URL: `http://localhost:5173/api/auth/naver/callback`
3. 받은 Client ID와 Client Secret을 Railway 변수 `NAVER_LOGIN_CLIENT_ID`, `NAVER_LOGIN_CLIENT_SECRET`에 넣고 배포한다.
4. **검수 요청**을 한다. 승인 전에는 앱을 등록한 계정과 멤버관리에 넣은 테스터만 로그인할 수 있다.

주소는 `FRONTEND_URL`로 만들며, 다르게 써야 하면 `NAVER_LOGIN_REDIRECT_URI`로 정한다. 도메인을 바꾸면 2번 주소도 고친다.
