import React from "react";

const CONTACT = "jaewon010101@gmail.com";

// 서버가 저장하거나 외부로 보내는 것이 바뀌면 이 글도 함께 고친다.
const Privacy: React.FC = () => (
    <div className="mx-auto max-w-3xl px-5 py-8">
        <h1 className="mb-4 text-display font-semibold">개인정보처리방침</h1>
        <div className="max-w-xl space-y-4 [&_h2]:pt-4 [&_h2]:text-title [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
            <p>findU가 어떤 정보를 왜 받고, 언제 지우는지 적었어요. 로그인하지 않아도 검색할 수 있어요.</p>

            <h2>받는 정보와 쓰는 곳</h2>
            <ul>
                <li>
                    <b className="font-semibold">로그인할 때</b> 카카오, 네이버, 구글에서 회원 번호, 이름(닉네임), 프로필 사진을 받아요. 로그인한
                    사람을 알아보고 화면에 이름과 사진을 보여주는 데 써요. 이메일은 받지 않아요.
                </li>
                <li>
                    <b className="font-semibold">저장을 눌렀을 때</b> 저장한 주소와 그 위치, 관심 대학을 회원 번호와 함께 보관해요. 다음에
                    다시 보여주는 데만 써요.
                </li>
                <li>
                    <b className="font-semibold">검색할 때</b> 입력한 주소로 위치를 찾아 통학 시간을 계산해요. 검색한 주소를 회원 정보와 묶어 저장하지 않아요.
                </li>
                <li>
                    <b className="font-semibold">하루 검색 횟수를 셀 때</b> IP 주소나 회원 번호를 알아볼 수 없는 값으로 바꿔서 횟수와 함께
                    보관해요.
                </li>
            </ul>

            <h2>보관하는 기간</h2>
            <ul>
                <li>이름과 사진은 서버에 저장하지 않고 브라우저 쿠키에만 2주 동안 둬요. 로그아웃하면 지워져요.</li>
                <li>저장한 주소와 관심 대학은 직접 지울 때까지 보관해요. 로그인 메뉴에서 바로 지울 수 있어요.</li>
                <li>검색 횟수 기록은 일주일이 지나면 지워요.</li>
            </ul>

            <h2>정보를 다루는 회사</h2>
            <p>광고에 쓰거나 다른 곳에 팔지 않아요. 서비스를 운영하려고 아래 회사의 서비스를 써요.</p>
            <ul>
                <li>Vercel, Railway(미국): 사이트와 서버 운영. 접속 기록에 IP 주소와 검색창에 입력한 글자가 남을 수 있어요.</li>
                <li>Supabase(미국 회사, 서울에 있는 서버): 저장한 주소, 관심 대학, 검색 횟수 보관</li>
                <li>네이버클라우드, 카카오: 입력한 주소로 위치 찾기, 지도 표시, 카카오 로그인</li>
                <li>네이버: 네이버 로그인</li>
                <li>Google: 구글 로그인</li>
            </ul>

            <h2>쿠키</h2>
            <p>로그인 상태를 기억하는 쿠키 하나만 써요. 브라우저에서 쿠키를 막아도 검색은 할 수 있지만 로그인은 할 수 없어요. 마지막에
                어떤 방법으로 로그인했는지는 브라우저에만 적어 두고 서버로 보내지 않아요.</p>

            <h2>내 정보를 보거나 지우고 싶을 때</h2>
            <p>
                아래 이메일로 알려주면 저장된 정보를 알려주거나 고치거나 지워요. findU 연결은{" "}
                <a
                    href="https://myaccount.google.com/connections"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent underline"
                >
                    구글 계정
                </a>
                이나 카카오톡, 네이버 설정에서도 끊을 수 있어요.
            </p>
            <p>
                개인정보 담당: findU 운영자{" "}
                <a href={`mailto:${CONTACT}`} className="text-accent underline">
                    {CONTACT}
                </a>
            </p>

            <p className="pt-4">2026년 12월 23일부터 적용해요. 내용이 바뀌면 이 페이지에 알려요.</p>
        </div>
    </div>
);

export default Privacy;
