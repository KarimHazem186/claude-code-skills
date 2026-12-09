export function welcomeHtml(user: { name: string; clinicName: string }) {
  return `<html dir="rtl" lang="ar"><body>
    <h1>أهلاً ${user.name} 👋</h1>
    <p>حسابك في ${user.clinicName} جاهز.</p>
  </body></html>`;
}

export function welcomeText(user: { name: string; clinicName: string }) {
  return `أهلاً ${user.name}\nحسابك في ${user.clinicName} جاهز.`;
}

export function offersHtml(offers: { title: string; percent: number }[]) {
  const list = offers.map((o) => `<li>${o.percent}%</li>`).join('');
  return `<html dir="rtl" lang="ar"><body><h2>عروض الأسبوع</h2><ul>${list}</ul></body></html>`;
}
