import { Menu } from 'lucide-react';

export default function Header({ locale }: { locale: 'ar' | 'en' }) {
  return (
    <header dir={locale === 'ar' ? 'rtl' : 'ltr'} className="flex items-center justify-between bg-white px-4 py-3 shadow-sm">
      <a href={`/${locale}`} className="text-lg font-bold text-gray-900">myshop</a>
      {/* Fix: the icon was text-white in RTL (invisible on the white header). Same dark color in both languages now. */}
      <button aria-label={locale === 'ar' ? 'القائمة' : 'Menu'} className="text-gray-900 md:hidden">
        <Menu className="h-6 w-6" />
      </button>
    </header>
  );
}
