import React, { useEffect, useRef } from 'react';

const GLOBE_VIDEO_SRC =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260912_104036_bd6924f6-3c8e-417e-8465-6d03c8c2e9e6.mp4';
const GLOBE_POSTER_SRC =
  'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/82e7eb75-c65f-490a-99b5-f3d1cad54200.webp';

const FADE_SECONDS = 0.9;

/**
 * Full-viewport dual-video cross-fading violet dot-matrix globe background.
 * Uses two stacked <video> elements cross-fading near the end of the loop so
 * rotation stays seamless with zero visible jump. Respects prefers-reduced-motion.
 */
export const GlobeVideoBackground: React.FC = () => {
  const videoARef = useRef<HTMLVideoElement | null>(null);
  const videoBRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const a = videoARef.current;
    const b = videoBRef.current;
    if (!a || !b) return;

    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    if (mql?.matches) {
      a.removeAttribute('autoplay');
      b.removeAttribute('autoplay');
      try {
        a.pause();
        b.pause();
        a.currentTime = 0;
        b.currentTime = 0;
      } catch {
        // Ignore media seek errors before metadata loads
      }
      a.classList.add('is-active');
      b.classList.remove('is-active');
      return;
    }

    let active: HTMLVideoElement = a;
    let standby: HTMLVideoElement = b;
    let fading = false;
    let timerId: number | null = null;
    let disposed = false;

    const safePlay = (el: HTMLVideoElement) => {
      try {
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // Autoplay may be blocked in some headless/battery-saver contexts
          });
        }
      } catch {
        // Ignore playback errors
      }
    };

    const crossfade = () => {
      if (disposed || fading) return;
      fading = true;

      try {
        standby.currentTime = 0;
      } catch {
        // Ignore seek errors
      }
      safePlay(standby);
      standby.classList.add('is-active');
      active.classList.remove('is-active');

      const prev = active;
      active = standby;
      standby = prev;

      timerId = window.setTimeout(() => {
        if (disposed) return;
        try {
          standby.pause();
        } catch {
          // Ignore pause errors
        }
        fading = false;
        timerId = null;
      }, FADE_SECONDS * 1000 + 80);
    };

    const onTimeUpdate = (el: HTMLVideoElement) => {
      if (el !== active || fading) return;
      const dur = el.duration;
      if (Number.isFinite(dur) && dur > FADE_SECONDS * 2 && dur - el.currentTime <= FADE_SECONDS) {
        crossfade();
      }
    };

    const handleTimeA = () => onTimeUpdate(a);
    const handleTimeB = () => onTimeUpdate(b);
    const handleEndedA = () => {
      if (active === a) crossfade();
    };
    const handleEndedB = () => {
      if (active === b) crossfade();
    };

    const handleVisibility = () => {
      if (disposed) return;
      if (document.hidden) {
        try {
          a.pause();
          b.pause();
        } catch {
          // ignore
        }
      } else {
        safePlay(active);
      }
    };

    a.addEventListener('timeupdate', handleTimeA);
    b.addEventListener('timeupdate', handleTimeB);
    a.addEventListener('ended', handleEndedA);
    b.addEventListener('ended', handleEndedB);
    document.addEventListener('visibilitychange', handleVisibility);

    a.classList.add('is-active');
    b.classList.remove('is-active');
    safePlay(a);

    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      a.removeEventListener('timeupdate', handleTimeA);
      b.removeEventListener('timeupdate', handleTimeB);
      a.removeEventListener('ended', handleEndedA);
      b.removeEventListener('ended', handleEndedB);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <div className="sellix-bg-stage" aria-hidden="true">
      <video
        ref={videoARef}
        id="bgVideoA"
        className="sellix-bg-video is-active"
        src={GLOBE_VIDEO_SRC}
        poster={GLOBE_POSTER_SRC}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
      />
      <video
        ref={videoBRef}
        id="bgVideoB"
        className="sellix-bg-video"
        src={GLOBE_VIDEO_SRC}
        poster={GLOBE_POSTER_SRC}
        muted
        loop
        playsInline
        preload="none"
      />
      <div className="sellix-bg-scrim" />
    </div>
  );
};
