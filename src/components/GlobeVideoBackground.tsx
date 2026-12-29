import React from 'react';

/**
 * Lightweight GPU-friendly cyber-grid & radial glow backdrop.
 * Zero background video decoding so PC Chrome and mobile scroll with 0ms delay.
 */
export const GlobeVideoBackground: React.FC = () => {
  return (
    <div className="sellix-bg-stage" aria-hidden="true">
      <div className="sellix-bg-scrim" />
    </div>
  );
};
