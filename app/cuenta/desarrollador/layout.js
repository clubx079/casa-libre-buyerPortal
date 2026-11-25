'use client';
// Developer area inside Mi cuenta (Developer Packages, Phase 1): front-end only, sample data.
// The parent app/cuenta/layout.js already applies the login guard and AccountShell.
import { useLang } from '@/lib/useLang';
import { SampleNote, DevSubNav } from '@/components/developer/DevUi';

export default function DeveloperLayout({ children }) {
  const [lang] = useLang();
  return (
    <div className="max-w-5xl">
      <SampleNote lang={lang} />
      <DevSubNav lang={lang} />
      {children}
    </div>
  );
}
