import { redirect } from 'next/navigation';
import Image from 'next/image';
import { getSessionUser } from '@/lib/auth/session';
import { FormulaireConnexion } from './formulaire';

export const metadata = { title: 'Connexion — CRM Rapide Chauffage' };

export default async function PageConnexion() {
  if (await getSessionUser()) redirect('/');

  return (
    <main className="flex min-h-dvh flex-col justify-center bg-encre-950 px-5 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          {/* Le logo est posé sur une pastille claire : le lettrage bleu de la
              marque n'aurait pas assez de contraste sur le fond sombre. */}
          <div className="mb-5 rounded-2xl bg-white px-6 py-4 shadow-lg">
            <Image
              src="/logo-rapide-chauffage.png"
              alt="Rapide Chauffage"
              width={1303}
              height={384}
              priority
              className="h-11 w-auto"
            />
          </div>
          <p className="text-sm font-semibold text-encre-300">Outil de vente terrain</p>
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
