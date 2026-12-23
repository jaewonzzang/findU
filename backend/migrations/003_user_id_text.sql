-- 구글 회원 번호는 21자리라 bigint에 들어가지 않는다. 글자로 바꾸고 구글은 "google:번호"로 저장한다.
-- 카카오 회원은 번호를 그대로 쓰므로 기존 데이터는 바뀌지 않는다.
-- 칸 이름은 돌고 있는 서버가 쓰고 있어 그대로 둔다.
alter table public.saved_addresses alter column kakao_user_id type text using kakao_user_id::text;
alter table public.favorite_universities alter column kakao_user_id type text using kakao_user_id::text;
comment on column public.saved_addresses.kakao_user_id is '회원 번호. 카카오는 숫자 그대로, 구글은 google:번호';
comment on column public.favorite_universities.kakao_user_id is '회원 번호. 카카오는 숫자 그대로, 구글은 google:번호';
