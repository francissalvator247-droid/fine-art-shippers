create type public.app_role as enum ('admin', 'moderator', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Users read own roles" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));

-- First account ever created becomes the admin
create or replace function public.assign_first_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(74120931);
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;
revoke execute on function public.assign_first_admin() from public, anon, authenticated;
create trigger on_auth_user_created_assign_admin
  after insert on auth.users for each row execute function public.assign_first_admin();

create or replace function public.admin_exists()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where role = 'admin')
$$;
revoke execute on function public.admin_exists() from public;
grant execute on function public.admin_exists() to anon, authenticated, service_role;

-- Support chat
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  visitor_name text not null,
  visitor_email text,
  admin_unread boolean not null default true,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index conversations_last_message_idx on public.conversations (last_message_at desc);
grant select, update, delete on public.conversations to authenticated;
grant all on public.conversations to service_role;
alter table public.conversations enable row level security;
create policy "Admins read conversations" on public.conversations for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update conversations" on public.conversations for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete conversations" on public.conversations for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender text not null check (sender in ('visitor', 'admin')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);
grant select, insert on public.messages to authenticated;
grant all on public.messages to service_role;
alter table public.messages enable row level security;
create policy "Admins read messages" on public.messages for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins send replies" on public.messages for insert to authenticated
  with check (sender = 'admin' and (select public.has_role((select auth.uid()), 'admin')));

create or replace function public.touch_conversation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.conversations
    set last_message_at = new.created_at, admin_unread = (new.sender = 'visitor')
    where id = new.conversation_id;
  return new;
end $$;
revoke execute on function public.touch_conversation() from public, anon, authenticated;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function public.touch_conversation();

-- Visitor-side chat: the conversation id is the visitor's private key
create or replace function public.chat_start(_name text, _email text, _body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  if char_length(btrim(coalesce(_name, ''))) not between 1 and 80 then raise exception 'Invalid name'; end if;
  if _email is not null and char_length(_email) > 200 then raise exception 'Invalid email'; end if;
  if char_length(btrim(coalesce(_body, ''))) not between 1 and 2000 then raise exception 'Invalid message'; end if;
  insert into public.conversations (visitor_name, visitor_email)
    values (btrim(_name), nullif(btrim(coalesce(_email, '')), '')) returning id into _id;
  insert into public.messages (conversation_id, sender, body) values (_id, 'visitor', btrim(_body));
  return _id;
end $$;

create or replace function public.chat_send(_conversation_id uuid, _body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if char_length(btrim(coalesce(_body, ''))) not between 1 and 2000 then raise exception 'Invalid message'; end if;
  if not exists (select 1 from public.conversations where id = _conversation_id) then raise exception 'Conversation not found'; end if;
  insert into public.messages (conversation_id, sender, body) values (_conversation_id, 'visitor', btrim(_body));
end $$;

create or replace function public.chat_fetch(_conversation_id uuid)
returns table (id uuid, sender text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.sender, m.body, m.created_at from public.messages m
  where m.conversation_id = _conversation_id order by m.created_at limit 500
$$;
revoke execute on function public.chat_start(text, text, text) from public;
revoke execute on function public.chat_send(uuid, text) from public;
revoke execute on function public.chat_fetch(uuid) from public;
grant execute on function public.chat_start(text, text, text) to anon, authenticated;
grant execute on function public.chat_send(uuid, text) to anon, authenticated;
grant execute on function public.chat_fetch(uuid) to anon, authenticated;

-- Blog
create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  excerpt text not null default '',
  content text not null default '',
  category text not null default 'Insights',
  published boolean not null default true,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index blog_posts_published_idx on public.blog_posts (published_at desc);
grant select on public.blog_posts to anon;
grant select, insert, update, delete on public.blog_posts to authenticated;
grant all on public.blog_posts to service_role;
alter table public.blog_posts enable row level security;
create policy "Public reads published posts" on public.blog_posts for select to anon using (published);
create policy "Signed-in reads posts" on public.blog_posts for select to authenticated
  using (published or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins add posts" on public.blog_posts for insert to authenticated
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins edit posts" on public.blog_posts for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete posts" on public.blog_posts for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

insert into public.blog_posts (slug, title, excerpt, category, content) values
('air-sea-or-road-choosing-the-right-route', 'Air, sea or road: choosing the right route for your shipment',
 'Speed, cost and care pull in different directions. Here is how we help clients decide which mode suits their goods.',
 'Guides',
 E'Every shipment starts with the same three questions: how soon does it need to arrive, how fragile is it, and what is it worth?\n\nAir freight is the fastest option and the gentlest on delicate pieces, because handling points are few and transit times are short. It suits high-value works, urgent business consignments and anything that cannot sit in a container for weeks.\n\nSea freight is the most economical way to move large volumes. With proper crating and climate-controlled containers it is a dependable choice for furniture, household moves and bulk commercial goods.\n\nRoad transport connects everything else. Dedicated vehicles with air-ride suspension carry goods door to door across the continent, and they are the natural first and last leg of every air or sea journey.\n\nMost shipments combine two or three modes. Tell us your deadline and your budget and we will plan the route around them.'),
('how-we-pack-fragile-and-high-value-items', 'How we pack fragile and high-value items',
 'From custom crates to shock indicators, a look at the materials and methods that keep delicate goods safe in transit.',
 'Behind the scenes',
 E'Good packing is invisible when it works. The piece arrives exactly as it left, and nobody thinks about the journey in between.\n\nWe begin with a condition check and measurements, then build the packing around the object rather than fitting the object to a standard box. Paintings travel in lined, custom-built crates. Sculpture and ceramics are braced with shaped foam so no weight rests on a weak point.\n\nFor sensitive consignments we add tilt and shock indicators to the outside of the crate, so any rough handling is visible the moment it happens.\n\nThe same care applies to personal goods. A family heirloom deserves the same attention as a gallery consignment, and it gets it.'),
('what-a-safe-house-is-and-when-you-need-one', 'What a safe house is and when you need one',
 'Secure, monitored storage between journeys: why it matters and how clients use it.',
 'Storage',
 E'Not every shipment goes straight from A to B. Sometimes a property is not ready, a buyer has not been confirmed, or goods need to wait for customs clearance.\n\nOur safe houses are secure storage facilities built for exactly these gaps. Goods are held in monitored, access-controlled rooms with stable temperature and humidity, and every item is logged in and out.\n\nPrivate clients use them during relocations and renovations. Businesses use them to hold stock or consignments close to their destination, ready for release on short notice.\n\nIf your goods need somewhere safe to pause, ask our support team about availability at the facility nearest you.');
