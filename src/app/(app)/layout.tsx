import Link from 'next/link';
import Image from 'next/image';
import { requireUser } from '@/lib/auth/session';
import { ROLE_LABELS, can } from '@/lib/auth/rbac';
import { seDeconnecter } from '@/app/connexion/actions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  const initiales = `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase();
  const liens = [
    ...(can(user.role, 'prospect:manage')
      ? [
          { href: '/prospection', libelle: 'Prospection' },
          { href: '/partenaires', libelle: 'Partenaires' },
        ]
      : []),
    ...(can(user.role, 'admin:settings') ? [{ href: '/admin', libelle: 'Administration' }] : []),
  ];

  return (
    <div className="min-h-dvh">
      <header className="sans-impression sticky top-0 z-40 border-b border-encre-100 bg-white zone-sure-haut">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
          <Link href="/" aria-label="Groupe FOURIER — accueil" className="flex shrink-0 items-center">
            {/* Logo complet dès que la place le permet, icône seule sur petit écran. */}
            <Image
              src="/logo-groupe-fourier.png"
              alt="Groupe FOURIER"
              width={1303}
              height={384}
              priority
              className="hidden h-8 w-auto sm:block"
            />
            <Image
              src="/icone-groupe-fourier.png"
              alt="Groupe FOURIER"
              width={512}
              height={512}
              priority
              className="h-9 w-9 sm:hidden"
            />
          </Link>

          <nav className="ml-auto flex items-center gap-1">
            {/* Liens visibles à partir de 640 px ; en dessous, ils passent dans le menu de l'avatar. */}
            {liens.map((l) => (
              <Link key={l.href} href={l.href} className="btn btn-discret hidden text-sm sm:inline-flex">
                {l.libelle}
              </Link>
            ))}
            <details className="relative">
              <summary
                aria-label="Menu du compte"
                className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full bg-encre-100 text-xs font-bold text-encre-700"
              >
                {initiales}
              </summary>
              <div className="carte absolute right-0 top-12 w-60 max-w-[calc(100vw-2rem)] p-3">
                <p className="text-sm font-bold text-encre-900">
                  {user.firstName} {user.lastName}
                </p>
                <p className="mt-0.5 text-xs text-encre-500">{ROLE_LABELS[user.role]}</p>
                <p className="mt-0.5 truncate text-xs text-encre-500">{user.email}</p>
                {liens.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-encre-100 pt-3 sm:hidden">
                    {liens.map((l) => (
                      <li key={l.href}>
                        <Link href={l.href} className="btn btn-discret w-full justify-start text-sm">
                          {l.libelle}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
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
