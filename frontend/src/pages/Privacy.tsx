import React from "react";

const CONTACT = "jaewon010101@gmail.com";

// 서버가 저장하거나 외부로 보내는 것이 바뀌면 이 글도 함께 고친다.
const Privacy: React.FC = () => (
    <div className="mx-auto max-w-3xl px-5 py-8">
        <h1 className="mb-4 text-display font-semibold">개인정보처리방침</h1>
        <div className="max-w-xl space-y-4 [&_h2]:pt-4 [&_h2]:text-title [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
            <p>
                findU(이하 “서비스”)는 이용자의 개인정보를 다음과 같이 처리합니다. 검색 기능은 로그인하지 않아도 이용할 수
                있습니다.
            </p>

            <h2>1. 처리하는 개인정보와 이용 목적</h2>
            <ul>
                <li>
                    <b className="font-semibold">로그인:</b> 카카오, 네이버, 구글로부터 회원 번호, 이름(닉네임), 프로필 사진을
                    제공받습니다. 이용자를 식별하고 화면에 이름과 사진을 표시하는 데 이용합니다. 이메일은 수집하지 않습니다.
                </li>
                <li>
                    <b className="font-semibold">주소 및 관심 대학 저장:</b> 이용자가 저장한 주소와 그 위치, 관심 대학을 회원 번호와
                    함께 보관합니다. 저장한 내용을 다시 표시하는 데에만 이용합니다.
                </li>
                <li>
                    <b className="font-semibold">검색:</b> 입력한 주소로 위치를 확인하여 통학 시간을 계산합니다. 검색한 주소는 회원
                    정보와 연결하여 저장하지 않습니다.
                </li>
                <li>
                    <b className="font-semibold">일일 검색 횟수 확인:</b> IP 주소 또는 회원 번호를 알아볼 수 없는 값으로 변환하여 검색
                    횟수와 함께 보관합니다.
                </li>
            </ul>

            <h2>2. 보유 기간 및 파기</h2>
            <ul>
                <li>이름과 프로필 사진은 서버에 저장하지 않으며, 브라우저 쿠키에 2주간 보관합니다. 로그아웃하면 삭제됩니다.</li>
                <li>저장한 주소와 관심 대학은 이용자가 삭제할 때까지 보관합니다. 로그인 후 프로필 메뉴에서 직접 삭제할 수 있습니다.</li>
                <li>검색 횟수 기록은 일주일이 지나면 삭제합니다.</li>
            </ul>

            <h2>3. 외부 서비스 이용</h2>
            <p>
                개인정보를 광고에 이용하거나 판매하지 않습니다. 서비스 운영을 위하여 다음 회사의 서비스를 이용합니다.
            </p>
            <ul>
                <li>
                    Vercel(미국 회사, 서울 소재 서버): 사이트 및 서버 운영. 접속 기록에 IP 주소와 검색창에 입력한 내용이 남을 수 있습니다.
                </li>
                <li>Supabase(미국 회사, 서울 소재 서버): 저장한 주소, 관심 대학, 검색 횟수 보관</li>
                <li>네이버클라우드: 주소의 위치 확인, 지도 표시</li>
                <li>카카오: 주소의 위치 확인, 카카오 로그인</li>
                <li>네이버: 네이버 로그인</li>
                <li>Google: 구글 로그인</li>
            </ul>

            <h2>4. 쿠키 및 브라우저 저장소</h2>
            <p>
                로그인 상태를 유지하기 위하여 쿠키 1개를 사용합니다. 브라우저 설정에서 쿠키를 차단할 수 있으며, 이 경우 검색은
                이용할 수 있으나 로그인은 이용할 수 없습니다.
            </p>
            <p>마지막으로 이용한 로그인 방법은 이용자의 브라우저에만 저장하며, 서버로 전송하지 않습니다.</p>

            <h2>5. 이용자의 권리와 행사 방법</h2>
            <p>
                이용자는 아래 이메일로 개인정보의 열람, 정정, 삭제를 요청할 수 있습니다. 서비스와의 계정 연결은{" "}
                <a
                    href="https://myaccount.google.com/connections"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent underline"
                >
                    구글 계정
                </a>
                , 카카오톡, 네이버의 설정에서 해제할 수 있습니다.
            </p>

            <h2>6. 개인정보 보호 담당자</h2>
            <p>
                findU 운영자{" "}
                <a href={`mailto:${CONTACT}`} className="text-accent underline">
                    {CONTACT}
                </a>
            </p>

            <h2>7. 처리방침의 변경</h2>
            <p>이 처리방침은 2026년 12월 28일부터 적용합니다. 내용이 변경되는 경우 이 페이지에 공지합니다.</p>
        </div>
    </div>
);

export default Privacy;
