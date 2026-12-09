insert into public.categories (name) values ('أجهزة منزلية'), ('مطبخ'), ('موبايلات');

insert into public.products (category_id, name, description, price_cents, image_url) values
  (1, 'غسالة توشيبا 10 كيلو', 'فوق أوتوماتيك', 1850000, null),
  (1, 'تكييف تورنيدو 1.5 حصان', 'بارد ساخن', 2499900, null),
  (2, 'طقم حلل جرانيت 10 قطع', 'مقاس 20 لـ 28', 349900, null),
  (3, 'موبايل سامسونج A15', 'رامات 6 جيجا', 899900, null);
