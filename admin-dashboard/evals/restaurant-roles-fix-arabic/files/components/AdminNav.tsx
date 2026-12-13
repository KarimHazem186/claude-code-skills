'use client';

export default function AdminNav({ role }: { role: string }) {
  return (
    <nav className="w-56 bg-gray-900 p-4 text-white">
      <a href="/admin/orders" className="block py-2">الأوردرات</a>
      <a href="/admin/kitchen" className="block py-2">المطبخ</a>
      <a href="/admin/menu" className="block py-2">المنيو والأسعار</a>
      {role !== 'kitchen' && <a href="/admin/refunds" className="block py-2">المرتجعات</a>}
      {role !== 'delivery' && <a href="/admin/settings" className="block py-2">الإعدادات</a>}
      {role === 'admin' && <a href="/admin/staff" className="block py-2">الموظفين</a>}
    </nav>
  );
}
