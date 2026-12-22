-- 유료 리포트 수요 확인. 백엔드(service role)만 접근한다.

-- 하루에 몇 명이 했는지만 남긴다.
create table public.funnel_daily (
    day date not null,
    event text not null,
    people integer not null default 0,
    primary key (day, event)
);
-- 같은 사람을 두 번 세지 않으려고 잠시 두는 해시. 7일 뒤 지운다.
create table public.funnel_seen (
    day date not null,
    event text not null,
    subject text not null,
    primary key (day, event, subject)
);
-- 출시 알림 신청. 화면에 안내한 대로 2027년 9월 30일까지만 보관한다.
create table public.report_signups (
    email text primary key,
    price_shown integer not null,
    agreed_at timestamptz not null default now()
);
alter table public.funnel_daily enable row level security;
alter table public.funnel_seen enable row level security;
alter table public.report_signups enable row level security;
revoke all on public.funnel_daily, public.funnel_seen, public.report_signups from anon, authenticated;

create function public.record_event(p_event text, p_subject text)
returns void
language plpgsql
set search_path = ''
as $$
declare
    today date := (now() at time zone 'Asia/Seoul')::date;
begin
    delete from public.funnel_seen where day < today - 7;
    delete from public.report_signups where today > date '2027-09-30';

    insert into public.funnel_seen (day, event, subject)
    values (today, p_event, p_subject)
    on conflict do nothing;
    if found then
        insert into public.funnel_daily as f (day, event, people)
        values (today, p_event, 1)
        on conflict (day, event) do update set people = f.people + 1;
    end if;
end;
$$;
revoke execute on function public.record_event(text, text) from public, anon, authenticated;
grant execute on function public.record_event(text, text) to service_role;
