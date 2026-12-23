# 구글 로그인 설정

`GOOGLE_CLIENT_ID`와 `GOOGLE_CLIENT_SECRET`이 모두 있어야 화면에 버튼이 나온다.

1. 저장 테이블의 회원 번호 칸을 글자로 바꾼다: `backend/migrations/003_user_id_text.sql`. 먼저 하지 않으면 구글 회원은 주소를 저장할 수 없다.
2. [Google Cloud 콘솔](https://console.cloud.google.com/auth/overview)에서 프로젝트를 만들고 앱 이름과 이메일을 넣는다. 대상은 **외부**로 고른다.
3. **클라이언트 → 클라이언트 만들기 → 웹 애플리케이션**에서 승인된 리디렉션 URI를 넣는다.
   - 배포: `https://find-u-iota.vercel.app/api/auth/google/callback`
   - 로컬: `http://localhost:5173/api/auth/google/callback`
4. 받은 ID와 보안 비밀번호를 Railway 변수 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`에 넣고 배포한다.
5. **대상 → 앱 게시**를 눌러 프로덕션으로 바꾼다. 브랜딩에 홈페이지 `https://find-u-iota.vercel.app`과 개인정보처리방침 `https://find-u-iota.vercel.app/privacy`가 있어야 게시된다.

이름과 사진만 요청한다(`openid profile`). 주소는 `FRONTEND_URL`로 만들며, 다르게 써야 하면 `GOOGLE_REDIRECT_URI`로 정한다. 도메인을 바꾸면 3번 주소도 추가한다.
