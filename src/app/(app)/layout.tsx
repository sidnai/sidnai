import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { ROLE_LABELS, can } from '@/lib/auth/rbac';
import { seDeconnecter } from '@/app/connexion/actions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');

  const initiales = `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase();

  return (
    <div className="min-h-dvh">
      <header className="sans-impression sticky top-0 z-40 border-b border-encre-100 bg-white/95 backdrop-blur zone-sure-haut">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-flamme-600 text-sm font-black text-white">
              RC
            </span>
            <span className="hidden text-sm font-bold text-encre-900 sm:block">Rapide Chauffage</span>
          </Link>

          <nav className="ml-auto flex items-center gap-1">
            {can(user.role, 'admin:settings') && (
              <Link href="/admin" className="btn btn-discret text-sm">
                Administration
              </Link>
            )}
            <details className="relative">
              <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full bg-encre-100 text-xs font-bold text-encre-700">
                {initiales}
              </summary>
              <div className="carte absolute right-0 top-12 w-60 p-3">
                <p className="text-sm font-bold text-encre-900">
                  {user.firstName} {user.lastName}
                </p>
                <p className="mt-0.5 text-xs text-encre-500">{ROLE_LABELS[user.role]}</p>
                <p className="mt-0.5 truncate text-xs text-encre-500">{user.email}</p>
                <form action={seDeconnecter} className="mt-3">
                  <button type="submit" className="btn btn-secondaire w-full text-sm">
                    Se déconnecter
                  </button>
                </form>
              </div>
            </details>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 zone-sure-bas">{children}</main>
    </div>
  );
}
