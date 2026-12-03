'use client';

/** Coche / décoche toutes les cases `name` du formulaire englobant. */
export function CaseToutCocher({ name, label = 'Tout cocher' }: { name: string; label?: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      title={label}
      onChange={(e) => {
        const form = e.currentTarget.form;
        if (!form) return;
        form.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="${name}"]`).forEach((c) => {
          c.checked = e.currentTarget.checked;
        });
      }}
    />
  );
}
