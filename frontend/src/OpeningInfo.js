import React from 'react';

export default function OpeningInfo({ opening }) {
  const label = opening
    ? `${opening.eco} · ${opening.name}`
    : 'Opening not identified';

  return (
    <section className="opening-info" aria-live="polite" aria-label="Current opening">
      <span>Opening</span>
      <strong>{label}</strong>
    </section>
  );
}
