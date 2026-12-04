import { loadSettings, settingString } from '@/lib/server/settings';
import { lireParametresCoutChauffage } from '@/lib/prospection/cout-chauffage';
import { WidgetCoutChauffage } from './widget';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Combien vous coûte votre chauffage ? — contenu proposé par Groupe FOURIER',
  robots: { index: false, follow: false },
};

/**
 * Canal 8 : widget « coût du chauffage » intégrable en iframe par un journal
 * local ou un bulletin municipal (en-têtes : next.config.ts, règle /widget).
 * Page publique, sans authentification, qui n'enregistre rien : le foyer qui
 * veut aller plus loin ouvre le simulateur d'éligibilité dans un nouvel onglet.
 *
 * Paramètre d'URL : ?p=CODE (code du partenaire éditorial, transmis au simulateur).
 */
export default async function PageWidgetCoutChauffage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const code = /^[A-Z0-9-]{1,40}$/i.test(p ?? '') ? p! : '';
  const settings = await loadSettings().catch(() => new Map<string, string>());
  const lecture = lireParametresCoutChauffage(settings);
  const raison = settingString(settings, 'COMPANY_NAME') ?? 'Groupe FOURIER';

  const qs = new URLSearchParams();
  if (code) qs.set('p', code);
  qs.set('c', 'PRESSE');
  const lienEligibilite = `/eligibilite?${qs.toString()}`;

  return (
    <main className="min-h-dvh bg-white px-4 py-4 text-encre-900">
      <div className="mx-auto w-full max-w-xl">
        <p className="mb-3 inline-block rounded-md bg-encre-50 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-encre-700">
          Contenu proposé par {raison}
        </p>
        <h1 className="text-lg font-bold leading-snug">Combien vous coûte votre chauffage, et combien avec une pompe à chaleur ?</h1>
        <WidgetCoutChauffage
          parametres={lecture.complet ? lecture.parametres : null}
          lienEligibilite={lienEligibilite}
          raison={raison}
        />
        <p className="mt-4 text-[11px] leading-relaxed text-encre-500">
          Ce module est fourni par {raison}, entreprise privée d’installation de pompes à chaleur, dans le cadre d’un
          partenariat avec ce média. Il n’émane ni de l’État, ni de l’ANAH, ni de France Rénov’. Les informations
          saisies ne sont ni enregistrées ni transmises. Le service public France Rénov’ peut aussi vous conseiller :
          france-renov.gouv.fr
        </p>
      </div>
    </main>
  );
}
