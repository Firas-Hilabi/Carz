import { Suspense, lazy, useEffect, useState } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion.js';
import { StaticMark, type MarkKind } from './StaticMark.js';

const Lottie = lazy(() => import('lottie-react'));

const LOADERS: Record<MarkKind, () => Promise<{ default: unknown }>> = {
  scanning: () => import('../animations/scanning.json'),
  approved: () => import('../animations/approved.json'),
  review: () => import('../animations/review.json'),
  rejected: () => import('../animations/rejected.json'),
  offline: () => import('../animations/offline.json'),
};

interface AnimatedMarkProps {
  kind: MarkKind;
  className?: string;
  loop?: boolean;
  label?: string;
}

export function AnimatedMark({ kind, className, loop = true, label }: AnimatedMarkProps) {
  const reducedMotion = useReducedMotion();
  const [data, setData] = useState<unknown>(null);

  useEffect(() => {
    if (reducedMotion) return;

    let cancelled = false;
    void LOADERS[kind]().then((module) => {
      if (!cancelled) setData(module.default);
    });

    return () => {
      cancelled = true;
    };
  }, [kind, reducedMotion]);

  const fallback = <StaticMark kind={kind} className={className} />;

  return (
    <div
      className="contents"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {reducedMotion || !data ? (
        fallback
      ) : (
        <Suspense fallback={fallback}>
          <Lottie
            animationData={data}
            loop={loop}
            autoplay
            className={className}
            rendererSettings={{ preserveAspectRatio: 'xMidYMid meet' }}
          />
        </Suspense>
      )}
    </div>
  );
}
