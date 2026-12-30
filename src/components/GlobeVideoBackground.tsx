import React from 'react';

/**
 * Lightweight GPU-friendly cyber-grid & radial glow backdrop.
 * Zero background video decoding so PC Chrome and mobile scroll with 0ms delay.
 */
export const GlobeVideoBackground: React.FC = () => {
  return (
    <div className="sellix-bg-stage ab-hacker-bg" aria-hidden="true">
      <div className="sellix-bg-scrim" />
      <div className="ab-3d-floor-wrap opacity-50">
        <div className="ab-3d-floor" />
      </div>
    </div>
  );
};
