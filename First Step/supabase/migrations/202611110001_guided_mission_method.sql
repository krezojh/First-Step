begin;

-- 숨 고르기와 스트레칭처럼 화면이 박자를 이끄는 미션이 생겼다.
-- 기존 경로는 그대로 두고 'guided' 하나만 더한다.
alter table public.mission_completions drop constraint if exists mission_completions_method_check;
alter table public.mission_completions add constraint mission_completions_method_check
  check (method in ('photo', 'timer', 'manual', 'capture', 'photoOrCapture',
    'beforeAfter', 'bracket', 'note', 'record', 'steps', 'guided'));

commit;
