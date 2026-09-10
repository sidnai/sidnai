'use client';

import { useActionState, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { signerDevis } from '@/app/(app)/opportunites/[id]/signature/actions';
import { Carte, Champ } from '@/components/ui';

function Bouton({ pret }: { pret: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending || !pret}>
      {pending ? 'Signature en cours…' : 'Signer le devis'}
    </button>
  );
}

/** Capture de signature manuscrite au doigt ou au stylet. */
export function PadSignature({
  opportuniteId,
  nomClientPropose,
  emailPropose,
}: {
  opportuniteId: string;
  nomClientPropose: string;
  emailPropose: string | null;
}) {
  const action = signerDevis.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dessine = useRef(false);
  const [signee, setSignee] = useState(false);
  const [accord, setAccord] = useState(false);
  const [image, setImage] = useState('');

  const contexte = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    // Adapte la résolution du canevas à l'écran (net sur iPhone).
    if (canvas.width !== canvas.offsetWidth * 2) {
      canvas.width = canvas.offsetWidth * 2;
      canvas.height = canvas.offsetHeight * 2;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0a1628';
    return ctx;
  };

  const position = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const commencer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const ctx = contexte();
    if (!ctx) return;
    dessine.current = true;
    const { x, y } = position(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
    canvasRef.current?.setPointerCapture(event.pointerId);
  };

  const tracer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dessine.current) return;
    event.preventDefault();
    const ctx = contexte();
    if (!ctx) return;
    const { x, y } = position(event);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const terminer = () => {
    if (!dessine.current) return;
    dessine.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setImage(canvas.toDataURL('image/png'));
    setSignee(true);
  };

  const effacer = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setSignee(false);
    setImage('');
  };

  return (
    <form action={formAction}>
      <Carte titre="Signature du client">
        <div className="space-y-4">
          <Champ label="Nom du signataire" obligatoire>
            <input name="signerName" required maxLength={120} className="champ" defaultValue={nomClientPropose} />
          </Champ>

          <Champ label="E-mail du signataire" hint="Pour l'envoi du devis signé.">
            <input name="signerEmail" type="email" className="champ" defaultValue={emailPropose ?? ''} />
          </Champ>

          <div>
            <span className="etiquette">Signature</span>
            <canvas
              ref={canvasRef}
              className="h-44 w-full touch-none rounded-xl border-2 border-dashed border-encre-300 bg-white"
              onPointerDown={commencer}
              onPointerMove={tracer}
              onPointerUp={terminer}
              onPointerLeave={terminer}
              onPointerCancel={terminer}
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs text-encre-500">Signez avec le doigt ou un stylet.</span>
              <button type="button" className="btn btn-discret text-xs" onClick={effacer}>
                Effacer
              </button>
            </div>
          </div>

          <input type="hidden" name="signatureImage" value={image} />

          <label className="option-carte">
            <input
              type="checkbox"
              className="h-6 w-6 shrink-0 accent-flamme-600"
              checked={accord}
              onChange={(event) => setAccord(event.target.checked)}
            />
            <span className="text-sm text-encre-800">
              Le client confirme son accord sur ce devis (mention «&nbsp;Bon pour accord&nbsp;»).
            </span>
          </label>
          <input type="hidden" name="consentement" value={accord ? 'true' : ''} />

          {state.erreur && (
            <div className="alerte alerte-bloquant" role="alert">
              {state.erreur}
            </div>
          )}

          <Bouton pret={signee && accord} />

          <p className="text-xs text-encre-500">
            La signature est horodatée et le devis est figé : le document signé ne peut plus être modifié.
          </p>
        </div>
      </Carte>
    </form>
  );
}
