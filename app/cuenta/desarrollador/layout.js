'use client';
// Developer area inside Mi cuenta (Developer Packages). The parent app/cuenta/layout.js already
// applies the login guard and AccountShell. Follows the country switch (off / hidden / on).
import { useEffect, useState } from 'react';
import { useLang } from '@/lib/useLang';
import { tr } from '@/lib/i18n';
import { DevSubNav, card } from '@/components/developer/DevUi';
import { devpackVisible } from '@/components/devpack/useDevpackVisible';
import LoadingDots from '@/components/LoadingDots';

export default function DeveloperLayout({ children }) {
  const [lang] = useLang();
  const [visible, setVisible] = useState(null);
  useEffect(() => { devpackVisible().then(setVisible); }, []);
  if (visible === null) return <LoadingDots block />;
  if (!visible) {
    return <div className={`${card} p-6 max-w-md text-[14px] text-ink/65`}>{tr(lang, 'Esta sección todavía no está disponible.', 'This section is not available yet.', 'Esta seção ainda não está disponível.')}</div>;
  }
  return (
    <div className="max-w-5xl">
      <DevSubNav lang={lang} />
      {children}
    </div>
  );
}
