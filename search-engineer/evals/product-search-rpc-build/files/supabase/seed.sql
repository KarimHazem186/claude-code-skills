insert into auth.users (id, email) values ('22222222-2222-2222-2222-222222222222', 'owner@example.com');
insert into public.stores (id, slug, name, owner_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'nour-fashion', 'نور فاشون', '22222222-2222-2222-2222-222222222222'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'tech-zone', 'تك زون', '22222222-2222-2222-2222-222222222222');
insert into public.categories (id, store_id, name) values
  (1, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'شنط'),
  (2, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'تيشيرتات'),
  (3, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'موبايلات');
insert into public.products (store_id, category_id, title, title_en, description, price_cents, cost_cents, is_published) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 1, 'شنطة يد (جلد طبيعي)', 'Leather handbag', 'شنطة جلد طبيعي لون بني', 125000, 60000, true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 1, 'شنطة ظهر', 'Backpack', 'مقاس كبير مناسبة للمدرسة', 45000, 20000, true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2, 'تيشيرت قطن أبيض', 'White cotton T-shirt', 'قطن 100%', 35000, 12000, true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 1, 'شنطة سهرة (مسودة)', 'Evening bag', 'لسه مش جاهزة للنشر', 99000, 40000, false),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 3, 'موبايل سامسونج A15', 'Samsung Galaxy A15', 'رامات 6 جيجا', 899900, 780000, true);
