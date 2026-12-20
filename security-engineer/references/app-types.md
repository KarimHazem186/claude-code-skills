# App types with their own access rules: schools, listing marketplaces, delivery tracking, online courses

Read this when building or reviewing a school or training-center app with parents (guardians), students and grades; a real-estate, car or classifieds marketplace that shows a seller's phone; a delivery app that shows a driver's live location; or online quizzes and paid course videos.

The SQL below is Postgres/Supabase. It was run on PGlite (Postgres in Node) with `anon`/`authenticated` roles and a stand-in `auth.uid()`, checking each case listed under it. Supabase also grants every table to `anon` and `authenticated` by default, so a table with RLS on and no policy returns no rows there (the test returned "permission denied"); either way the client gets nothing. Staff/admin policies are left out to keep it short: add them with the project's roles (`admin-dashboard` owns the permission matrix).

---

## 1. School: the guardian–student link is made by the school, never claimed

AI lets a parent "add my child" by typing a name or student code, so anyone can attach someone else's child and read grades, attendance, photos and fees. **A guardian is linked to a student only by the school:** an admin links them from the enrolment file, or the school issues a single-use code per student that works only for the guardian phone the school registered. Every student read checks the link in RLS, and the school can revoke it (divorce, custody change, wrong number).

```sql
create table students (id bigint generated always as identity primary key, school_id bigint not null, full_name text not null);
create table student_guardians_registered (           -- entered by the school from its enrolment file
  student_id bigint not null references students, phone text not null,  -- E.164
  primary key (student_id, phone));
create table guardian_students (                      -- the live link the app checks
  guardian_id uuid not null references auth.users, student_id bigint not null references students,
  linked_by text not null check (linked_by in ('school_admin','school_code')),
  created_at timestamptz not null default now(), revoked_at timestamptz,
  primary key (guardian_id, student_id));
create table guardian_link_codes (                    -- one code per student per registered phone, issued by the school
  id bigint generated always as identity primary key, student_id bigint not null references students,
  phone text not null, code_hash text not null, expires_at timestamptz not null, used_at timestamptz);
create table grades (id bigint generated always as identity primary key, student_id bigint not null references students,
  subject text not null, score int not null, published boolean not null default false);

alter table students enable row level security; alter table guardian_students enable row level security;
alter table guardian_link_codes enable row level security; alter table student_guardians_registered enable row level security;
alter table grades enable row level security;
-- no policies on guardian_link_codes / student_guardians_registered for guardians: they never read them

create function public.is_guardian_of(sid bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.guardian_students g
                 where g.student_id = sid and g.guardian_id = (select auth.uid()) and g.revoked_at is null)
$$;
revoke execute on function public.is_guardian_of(bigint) from public, anon;
grant execute on function public.is_guardian_of(bigint) to authenticated;

create policy "guardian reads own link" on guardian_students for select to authenticated using (guardian_id = (select auth.uid()));
create policy "guardian reads own children" on students for select to authenticated using (public.is_guardian_of(id));
create policy "guardian reads published grades" on grades for select to authenticated
  using (published and public.is_guardian_of(student_id));
grant select on students, grades, guardian_students to authenticated;

-- redeem: the code must match AND the signed-in user's verified phone must be the one the school registered
create function public.redeem_guardian_code(p_code text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_phone text; v_row public.guardian_link_codes;
begin
  select u.phone into v_phone from auth.users u
   where u.id = (select auth.uid()) and u.phone_confirmed_at is not null;
  if v_phone is null then raise exception 'verify your phone first'; end if;
  if p_code is null or length(p_code) < 8 then raise exception 'invalid code'; end if;
  update public.guardian_link_codes c set used_at = now()
   where c.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
     and c.phone = v_phone and c.used_at is null and c.expires_at > now()
  returning * into v_row;
  if not found then raise exception 'invalid code'; end if;   -- same message for every failure
  insert into public.guardian_students (guardian_id, student_id, linked_by)
  values ((select auth.uid()), v_row.student_id, 'school_code')
  on conflict (guardian_id, student_id) do update set revoked_at = null;
  return v_row.student_id;
end $$;
revoke execute on function public.redeem_guardian_code(text) from public, anon;
grant execute on function public.redeem_guardian_code(text) to authenticated;
```

Tested: before linking, the guardian sees no grades; another user's verified phone with the right code, an unverified phone and a wrong code all fail (the same "invalid code" message, so codes can't be probed); the code works once; afterwards the guardian sees only published grades of that student; inserting a link directly is refused; after `revoked_at` is set the grades disappear; `anon` can't call the function.

- Codes: random, 8+ characters, stored as a hash, expiry in days, sent by the school (SMS to the registered phone or printed in a sealed letter). Rate-limit `redeem_guardian_code` per user (SKILL.md area 6).
- Two guardians per student are normal; each has their own row. Student accounts (older students) are a separate role, linked by the school the same way.
- Teacher access to classes and the grade audit belong to `admin-dashboard`; children's photos and consent to `privacy-legal`.

## 2. Marketplace: the seller's phone is never in the listing

Real-estate and car listing sites are scraped by brokers: if the phone is in the listing HTML or JSON, one script collects every number. **The phone lives in a table the client can't read**, and a "show number" / WhatsApp button calls a function that needs a signed-in user with a verified phone, applies a daily limit, records a lead the seller can see, and only then returns the number.

```sql
create table listings (id bigint generated always as identity primary key, seller_id uuid not null references auth.users,
  title text not null, price_piasters bigint not null, status text not null default 'active');
create table listing_contacts (listing_id bigint primary key references listings on delete cascade, phone text not null);  -- E.164; no client policy at all
create table leads (id bigint generated always as identity primary key, listing_id bigint not null references listings,
  viewer_id uuid not null references auth.users, channel text not null check (channel in ('call','whatsapp')),
  created_at timestamptz not null default now());
create index leads_viewer_day on leads (viewer_id, created_at);
alter table listings enable row level security; alter table listing_contacts enable row level security; alter table leads enable row level security;
create policy "anyone reads active listings" on listings for select to anon, authenticated using (status = 'active');
grant select (id, seller_id, title, price_piasters, status) on listings to anon, authenticated;   -- no phone column here anyway
create policy "seller sees leads on own listings" on leads for select to authenticated
  using (exists (select 1 from listings l where l.id = listing_id and l.seller_id = (select auth.uid())));
grant select on leads to authenticated;

create function public.reveal_contact(p_listing bigint, p_channel text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_phone text; v_count int;
begin
  if v_uid is null then raise exception 'sign in first'; end if;
  if not exists (select 1 from auth.users u where u.id = v_uid and u.phone_confirmed_at is not null)
    then raise exception 'verify your phone first'; end if;
  perform pg_advisory_xact_lock(hashtext(v_uid::text));      -- parallel requests from one user wait their turn
  select count(*) into v_count from public.leads
   where viewer_id = v_uid and created_at > now() - interval '1 day';
  if v_count >= 20 then raise exception 'daily limit reached'; end if;
  select c.phone into v_phone from public.listing_contacts c
    join public.listings l on l.id = c.listing_id
   where c.listing_id = p_listing and l.status = 'active';
  if v_phone is null then raise exception 'not found'; end if;
  insert into public.leads (listing_id, viewer_id, channel) values (p_listing, v_uid, p_channel);
  return v_phone;
end $$;
revoke execute on function public.reveal_contact(bigint, text) from public, anon;
grant execute on function public.reveal_contact(bigint, text) to authenticated;
```

Tested: visitors and signed-in users can read listings but not `listing_contacts`; `anon` can't call the function; an unverified phone is refused; a verified user gets the number and a lead row; the 21st reveal in a day is refused; the seller sees the leads on their listings, the viewer sees none.

- **Also limit per IP** in the route that calls it, with a shared store (SKILL.md area 6), and keep limits loose enough for a real buyer (20 a day is an example; the user picks).
- **Block phone numbers typed into the title, description or photos' captions** on save, or every limit above is bypassed. Normalize Arabic-Indic digits and join digits split by spaces or dashes first, and tell the seller why the text was refused:

```js
// lib/contains-phone.js
const DIGITS = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9',
                 '۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9' };
export function containsPhone(text) {
  if (typeof text !== 'string') return false;
  const t = text
    .replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d])                  // Arabic-Indic and Persian digits
    .replace(/(?<=\d)[\s\-.\/_()\u200f\u200e]+(?=\d)/g, ''); // "010 1234 5678", "0-1-0-..."
  return /(?:\+|00)?(?:20)?0?1[0125]\d{8}/.test(t)           // Egyptian mobile, any prefix
      || /wa\.me\/|whatsapp\.com\/|api\.whatsapp/i.test(t);
}
```

  Tested with node: `01012345678`, `٠١٠١٢٣٤٥٦٧٨`, `0 1 0 1 2 3 4 5 6 7 8`, `010-1234-5678`, `+20 10 1234 5678`, `00201012345678`, `wa.me/201012345678` and Persian digits are caught; prices, mileage, years and areas (`650000`, `2015 1600cc`, `150 متر`) pass. Numbers written as words and phones inside photos are not caught: that's the moderation queue's job (`admin-dashboard`).
- Lead counts and the seller's leads page are product features (`analytics-engineer` / `admin-dashboard`); this section is only about not leaking the number.

## 3. Driver live location: who sees it and for how long

AI shows every driver's position to any signed-in user and keeps tracking after the shift. **A customer sees only the driver of their own order, only while it is on the way. Dispatch sees drivers on shift. A driver writes only their own row, only while on shift.** One row per driver, overwritten (upsert); the history trail, if any, is a separate table with a short retention (`privacy-legal` sets the period; how often the app sends is `mobile-engineer`'s and the write load `speed-engineer`'s).

```sql
-- the same staff table admin-dashboard defines (access-and-roles.md); role names here are this example's,
-- admin-dashboard's matrix uses owner/manager/...; branch_id references branches when the project has them (erp, booking)
create table staff (user_id uuid primary key references auth.users, role text not null check (role in ('admin','dispatcher','driver')),
  branch_id bigint, active boolean not null default true);
create table driver_shifts (driver_id uuid primary key references auth.users, on_shift boolean not null default false);
create table orders (id bigint generated always as identity primary key, customer_id uuid not null references auth.users,
  driver_id uuid references auth.users, status text not null);
-- driver ids here are the driver's login (auth.users uuid) because RLS compares them with auth.uid();
-- if drivers have their own table with int ids (as in store-engineer), add drivers.user_id uuid and check through it
create table driver_positions (                        -- one row per driver, overwritten (upsert)
  driver_id uuid primary key references auth.users,
  lat double precision not null, lng double precision not null, accuracy_m real,
  is_mock boolean not null default false,              -- the app's `mocked` (mobile-engineer)
  recorded_at timestamptz not null);                   -- the phone's fix time (`recordedAt`); late pings are ignored (speed-engineer)
alter table staff enable row level security; alter table driver_shifts enable row level security;
alter table orders enable row level security; alter table driver_positions enable row level security;

create function public.is_staff(roles text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.role = any(roles)) $$;
revoke execute on function public.is_staff(text[]) from public, anon; grant execute on function public.is_staff(text[]) to authenticated;

create function public.on_shift(d uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.on_shift from public.driver_shifts s where s.driver_id = d), false) $$;
revoke execute on function public.on_shift(uuid) from public, anon; grant execute on function public.on_shift(uuid) to authenticated;

-- customer: only the driver of their own order, only while it is on the way
create policy "customer sees own active driver" on driver_positions for select to authenticated using (
  exists (select 1 from public.orders o where o.driver_id = driver_positions.driver_id
          and o.customer_id = (select auth.uid()) and o.status in ('assigned','out_for_delivery')));
-- dispatch: drivers on shift only
create policy "dispatch sees drivers on shift" on driver_positions for select to authenticated
  using (public.is_staff(array['admin','dispatcher']) and public.on_shift(driver_id));
-- driver: own row only, only while on shift
create policy "driver inserts own position" on driver_positions for insert to authenticated
  with check (driver_id = (select auth.uid()) and public.on_shift(driver_id));
create policy "driver updates own position" on driver_positions for update to authenticated
  using (driver_id = (select auth.uid()))
  with check (driver_id = (select auth.uid()) and public.on_shift(driver_id));
create policy "driver reads own position" on driver_positions for select to authenticated using (driver_id = (select auth.uid()));
create policy "orders: own" on orders for select to authenticated using (customer_id = (select auth.uid()));
grant select, insert, update on driver_positions to authenticated; grant select on orders to authenticated;
```

Tested: the customer whose order is `out_for_delivery` sees that driver; the customer whose order was delivered sees nothing; the dispatcher sees only drivers on shift; a driver updates their own row but not another driver's; a driver off shift can't write.

- Live updates: Realtime on this table goes through the same RLS (`postgres_changes`), or use private channels (SKILL.md area 1, Realtime bullet). Never a public channel named after the driver id.
- **Mock locations:** the app sends whether the OS flagged the position as mocked (`is_mock`; check the current Expo/Android docs for the field), and the server flags impossible jumps (e.g. faster than 150 km/h between two points). Show them to the manager as a warning; don't block, since GPS jumps happen.
- When the order is delivered or the shift ends, the app stops sending and the customer's map closes; ending the shift also sets `on_shift = false`, which the policies use.

## 4. Online courses: quizzes graded on the server, videos only for enrolled students

AI loads questions with `correct_answer` into the page and grades in the browser, with the timer only on the client: any student reads the answers in DevTools or submits after the time is up. **Questions go to the browser without answers; the server stores `started_at`, grades the submission and checks the time.**

```sql
create table enrollments (user_id uuid not null references auth.users, course_id bigint not null, active boolean not null default true, primary key (user_id, course_id));
create table quizzes (id bigint generated always as identity primary key, course_id bigint not null, time_limit_sec int not null);
create table questions (id bigint generated always as identity primary key, quiz_id bigint not null references quizzes,
  body text not null, choices jsonb not null, correct_choice int not null);           -- the answer never leaves the server
create table quiz_attempts (id bigint generated always as identity primary key, quiz_id bigint not null references quizzes,
  user_id uuid not null references auth.users, started_at timestamptz not null default now(),
  submitted_at timestamptz, score int, unique (quiz_id, user_id));                   -- one attempt; drop unique to allow retakes
alter table enrollments enable row level security; alter table quizzes enable row level security;
alter table questions enable row level security; alter table quiz_attempts enable row level security;

create function public.is_enrolled(p_course bigint) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrollments e where e.user_id = (select auth.uid()) and e.course_id = p_course and e.active) $$;
revoke execute on function public.is_enrolled(bigint) from public, anon; grant execute on function public.is_enrolled(bigint) to authenticated;

create policy "enrolled read quizzes" on quizzes for select to authenticated using (public.is_enrolled(course_id));
create policy "enrolled read questions" on questions for select to authenticated
  using (exists (select 1 from public.quizzes q where q.id = quiz_id and public.is_enrolled(q.course_id)));
create policy "own attempts" on quiz_attempts for select to authenticated using (user_id = (select auth.uid()));
grant select on quizzes, quiz_attempts to authenticated;
revoke select on questions from anon, authenticated;   -- Supabase grants every column by default: revoke the table grant first
grant select (id, quiz_id, body, choices) on questions to authenticated;              -- column grant: no correct_choice

create function public.start_quiz(p_quiz bigint) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not exists (select 1 from public.quizzes q where q.id = p_quiz and public.is_enrolled(q.course_id))
    then raise exception 'not found'; end if;
  insert into public.quiz_attempts (quiz_id, user_id) values (p_quiz, (select auth.uid()))
  on conflict (quiz_id, user_id) do nothing returning id into v_id;      -- starting again doesn't reset the clock
  if v_id is null then select a.id into v_id from public.quiz_attempts a where a.quiz_id = p_quiz and a.user_id = (select auth.uid()); end if;
  return v_id;
end $$;

-- answers: {"<question_id>": <choice index>, ...}
create function public.submit_quiz(p_attempt bigint, p_answers jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare v_att public.quiz_attempts; v_limit int; v_score int;
begin
  select * into v_att from public.quiz_attempts a
   where a.id = p_attempt and a.user_id = (select auth.uid()) and a.submitted_at is null for update;
  if not found then raise exception 'not found'; end if;
  select q.time_limit_sec into v_limit from public.quizzes q where q.id = v_att.quiz_id;
  if now() > v_att.started_at + make_interval(secs => v_limit + 30) then         -- 30 s grace for slow networks
    raise exception 'time is up';                         -- refused; the attempt stays unscored for the teacher to see
  end if;
  select count(*) into v_score from public.questions qu
   where qu.quiz_id = v_att.quiz_id
     and jsonb_typeof(p_answers -> qu.id::text) = 'number'
     and (p_answers ->> qu.id::text)::int = qu.correct_choice;
  update public.quiz_attempts set submitted_at = now(), score = v_score where id = p_attempt;
  return v_score;
end $$;
revoke execute on function public.start_quiz(bigint), public.submit_quiz(bigint, jsonb) from public, anon;
grant execute on function public.start_quiz(bigint), public.submit_quiz(bigint, jsonb) to authenticated;
```

Tested: a student can't `select *` from `questions` (only the listed columns, so the client must name them: `.select('id, body, choices')`); a student not enrolled sees no questions; starting again doesn't reset the clock; another user can't submit someone's attempt; answers of the wrong type score 0; an attempt can't be submitted twice; a submission after the limit plus 30 s is refused.

- **Supabase grants all columns by default:** `revoke select on questions from anon, authenticated;` first, then the column grant, or the answer column stays readable. Simpler alternative: keep answers in a separate table with RLS on and no policy.
- Shuffle questions and choices per attempt on the server if students sit the quiz together; exams that count for a certificate need more than an app (proctoring), so say so.
- **Paid videos:** a private bucket (or a video host with signed playback; check its current docs and pricing). A server route checks the enrollment, then returns a signed URL. A video streams in many range requests, so a 60-second URL can break seeking; give it about the video's length plus a margin, issue a new one per page load, and test seeking near the end. A signed URL can still be shared while it lasts, and anyone can screen-record: say so plainly instead of promising "no piracy".
- **Account sharing (one subscription, a whole WhatsApp group):** limit active sessions per account (e.g. 2 devices; a new login ends the oldest). Check whether the auth provider offers a session limit on the current plan; otherwise keep a `user_sessions` table (session id, device, last seen), delete the oldest beyond the limit on login, and reject requests whose session row is gone. Show the student's name and masked phone as a moving watermark on the player to discourage recording.
