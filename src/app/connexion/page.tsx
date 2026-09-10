import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { FormulaireConnexion } from './formulaire';

export const metadata = { title: 'Connexion — CRM Rapide Chauffage' };

export default async function PageConnexion() {
  if (await getSessionUser()) redirect('/');

  return (
    <main className="flex min-h-dvh flex-col justify-center bg-encre-950 px-5 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-flamme-600 text-2xl font-black text-white">
            RC
          </div>
          <h1 className="text-2xl font-bold text-white">Rapide Chauffage</h1>
          <p className="mt-1 text-sm text-encre-300">Outil de vente terrain</p>
        </div>

        <div className="carte p-5">
          <FormulaireConnexion />
        </div>

        <p className="mt-6 text-center text-xs leading-relaxed text-encre-500">
          Cet outil traite des données personnelles et fiscales.
          <br />
          Toute connexion est journalisée.
        </p>
      </div>
    </main>
  );
}
