-- 하루 검색 횟수. 백엔드(service role)만 접근한다.
create table public.search_usage (
    day date not null,
    subject text not null,
    count integer not null default 0,
    primary key (day, subject)
);
alter table public.search_usage enable row level security;
revoke all on public.search_usage from anon, authenticated;

-- 확인과 증가를 한 트랜잭션에서 처리해, 동시에 들어온 검색이 한도를 넘지 못하게 한다.
create function public.consume_search(p_subject text, p_subject_limit integer, p_global_limit integer)
returns text
language plpgsql
set search_path = ''
as $$
declare
    today date := (now() at time zone 'Asia/Seoul')::date;
begin
    perform pg_advisory_xact_lock(hashtext('findu.consume_search'));

    delete from public.search_usage where day < today - 7;

    if coalesce((select count from public.search_usage where day = today and subject = p_subject), 0) >= p_subject_limit then
        return 'subject';
    end if;
    if coalesce((select count from public.search_usage where day = today and subject = 'all'), 0) >= p_global_limit then
        return 'global';
    end if;

    insert into public.search_usage as u (day, subject, count)
    values (today, p_subject, 1), (today, 'all', 1)
    on conflict (day, subject) do update set count = u.count + 1;
    return 'ok';
end;
$$;
revoke execute on function public.consume_search(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_search(text, integer, integer) to service_role;
