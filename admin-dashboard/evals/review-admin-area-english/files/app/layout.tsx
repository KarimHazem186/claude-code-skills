export const metadata = { title: 'MyShop', description: 'Handmade goods from Cairo' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
