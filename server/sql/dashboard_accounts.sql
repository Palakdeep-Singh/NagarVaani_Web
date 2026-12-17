-- NagarVaani dashboard accounts (CM, DMs, department heads).
-- Run once in the Supabase SQL editor. Passwords are stored only as bcrypt hashes.
-- Existing rows with the same email (cm@delhi.gov.in, dm.newdelhi@..., nodal.health@...) get their password reset.

alter table public.admins add column if not exists department text;

with data(name, email, password_hash, role, state, district, designation, department) as (
values
  ('Chief Minister Office', 'cm@delhi.gov.in', '$2b$10$eBQHAjJbD7M6zXkE6GU7y.fe6SrMqrOdBS7d00dGyBT9hwSX60Nty', 'central', null, null, 'Chief Minister', null),
  ('New Delhi DM Office', 'dm.newdelhi@delhi.gov.in', '$2b$10$dehXo0fe9jM9cbtHAO24JejpdIvY/RIU8PKvrEbT5UStMKwCo7Wpm', 'district', 'Delhi', 'New Delhi', 'District Magistrate', null),
  ('Gurugram DM Office', 'dm.gurugram@haryana.gov.in', '$2b$10$CIWpuRMgA8.kw1BkxzqicuOWGJvdfT0O41oOAB4wz4OwQxHPKZxrq', 'district', 'Haryana', 'Gurugram', 'District Magistrate', null),
  ('Jaipur DM Office', 'dm.jaipur@rajasthan.gov.in', '$2b$10$iuUsUJ.IUhI0aPhQ3XtYq.jOgKw0lV2OtTmef/HLorXuMaeQMp0KW', 'district', 'Rajasthan', 'Jaipur', 'District Magistrate', null),
  ('Mumbai DM Office', 'dm.mumbai@maharashtra.gov.in', '$2b$10$mTEFWwZNEknOIX6A1tQnSu1/kRAgs9ko5qQtZ55Kr7w58d3.oGA/O', 'district', 'Maharashtra', 'Mumbai', 'District Magistrate', null),
  ('Director Health Services', 'nodal.health@delhi.gov.in', '$2b$10$RGtlI5e3VVxXY70zNCpGR.FO.7IU0guvk2yPTPTBJ34EbBTD6UHjm', 'state', 'Delhi', null, 'Department Head - Health', 'Health & Family Welfare'),
  ('Director Power Department', 'head.power@nagarvaani.gov.in', '$2b$10$605r0j6mMqYkpvv7VnSQAunA6WKwzo5peuzA8.4/g3XaMjTbISs1C', 'state', null, null, 'Department Head - Power', 'Power Department'),
  ('Director Water & Sewage', 'head.water@nagarvaani.gov.in', '$2b$10$o0MZEGeLVdMOJzMR5MPb8eLW.BJ9QQ8TToFEqVnTt.Fg5DFGWCgZ.', 'state', null, null, 'Department Head - Water', 'Delhi Jal Board'),
  ('Director PWD & Infrastructure', 'head.pwd@nagarvaani.gov.in', '$2b$10$/aZiBkwqMOCObKdDA9WudekdYBvs2epL9AAohcAxOWlZcOrxX.Xia', 'state', null, null, 'Department Head - PWD', 'PWD & Infrastructure'),
  ('Director Social Welfare', 'head.welfare@nagarvaani.gov.in', '$2b$10$Bb0Ln.6cXeW9ecseNAJ2Ouow7VjeprKUXZuGwHSEsykBJB4AsHk9e', 'state', null, null, 'Department Head - Social Welfare', 'Social Welfare Department')
),
upd as (
  update public.admins a
     set name = d.name, password_hash = d.password_hash, role = d.role, state = d.state, district = d.district,
         designation = d.designation, department = d.department, is_active = true
    from data d
   where lower(a.email) = d.email
  returning lower(a.email) as email
)
insert into public.admins (name, email, password_hash, role, state, district, designation, department, is_active)
select d.name, d.email, d.password_hash, d.role, d.state, d.district, d.designation, d.department, true
  from data d
 where d.email not in (select email from upd);
