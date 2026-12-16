// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Hareket stüdyosunun ortak durumu ve kesilebilir geçiş yardımcısı (120).
// Bütün mod geçişleri buradan geçer: yeni geçiş eskisini o anki konumundan
// devralır, 85 ms'yi aşan karelerde (bütçe) ve azaltılmış harekette çalışmaz.
import { z } from 'zod';
import { getModReducedMotion } from './hooks.std.ts';
import { lerpFrame } from './transition.std.ts';

export const motionSchema = z.object({
  mode: z.enum(['Kapalı', 'Akıcı', 'Sade']).default('Kapalı'),
  duration: z.number().int().min(120).max(650).default(290),
  tension: z.number().int().min(1).max(10).default(5),
  damping: z.number().int().min(1).max(10).default(7),
  budget: z.boolean().default(true),
  parallax: z.boolean().default(false),
  corners: z.boolean().default(false),
  first: z.number().min(0).max(32).default(18),
  middle: z.number().min(0).max(32).default(6),
  last: z.number().min(0).max(32).default(16),
});
export type MotionOptions = z.infer<typeof motionSchema>;

export function readMotion(input: unknown): MotionOptions {
  return motionSchema.safeParse(input).data ?? motionSchema.parse({});
}

export const motion = {
  config: readMotion(null),
  pausedUntil: 0,
};

export function curve(p: MotionOptions): string {
  return (
    'cubic-bezier(' +
    (0.38 - p.tension * 0.03) +
    ',0.8,0.3,' +
    (1.5 - p.damping * 0.05) +
    ')'
  );
}

export function allowed(): boolean {
  return (
    !document.hidden &&
    !getModReducedMotion() &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Akıcı profil açık, hareket serbest ve bütçe molası yok. */
export function fluid(): boolean {
  return (
    motion.config.mode === 'Akıcı' &&
    allowed() &&
    performance.now() >= motion.pausedUntil
  );
}

export type Timing = Readonly<{
  duration?: number;
  easing?: string;
  /** Çalışan animasyonun o anki değerinden başla (varsayılan açık). */
  resume?: boolean;
}>;

const active = new WeakMap<Element, Animation>();
const RESUMED = [
  'translate',
  'transform',
  'opacity',
  'scale',
  'clipPath',
] as const;

export function animate(
  el: Element,
  frames: Array<Keyframe>,
  p: MotionOptions = motion.config,
  timing: Timing = {}
): Animation | undefined {
  if (!allowed() || performance.now() < motion.pausedUntil) return undefined;
  const previous = active.get(el);
  const first = frames[0];
  if (timing.resume !== false && previous?.playState === 'running' && first) {
    const style = getComputedStyle(el);
    for (const prop of RESUMED) {
      if (prop in first) first[prop] = style[prop];
    }
  }
  previous?.cancel();
  const animation = el.animate(frames, {
    duration: timing.duration ?? p.duration,
    easing: timing.easing ?? curve(p),
  });
  active.set(el, animation);
  return animation;
}

/** Çalışan animasyonu durdurur; o anki görünümü korumak isteyen çağırır. */
export function stop(el: Element): void {
  active.get(el)?.cancel();
}

const slots = new Map<
  string,
  { animation: Animation; frames: Array<Keyframe> }
>();

/**
 * Aynı yuvadaki (yan panel, bölüm, klasör) önceki geçiş bitmeden yenisi
 * gelirse yenisi eskisinin o anki karesinden başlar; öğe değişmiş olsa bile
 * (React yeni düğüm takmış olabilir).
 */
export function handoff(
  slot: string,
  el: Element,
  frames: Array<Keyframe>,
  timing: Timing = {}
): Animation | undefined {
  const previous = slots.get(slot);
  const first = frames[0];
  const last = previous?.frames.at(-1);
  if (previous?.animation.playState === 'running' && first && last) {
    const from = previous.frames[0] ?? last;
    const progress = previous.animation.effect?.getComputedTiming().progress;
    if (typeof progress === 'number') {
      Object.assign(first, lerpFrame(from, last, progress));
    }
    previous.animation.cancel();
  }
  const animation = animate(el, frames, motion.config, {
    ...timing,
    resume: false,
  });
  if (animation) slots.set(slot, { animation, frames });
  else slots.delete(slot);
  return animation;
}

/**
 * 118. Azaltılmış harekette (Sade profil, sıfır animasyon, güç tasarrufu)
 * Signal'in JS ile istediği yumuşak kaydırmalar da anında olur.
 */
export function installCalmScroll(): void {
  type ScrollFn = (this: unknown, ...args: Array<unknown>) => void;
  function calmArgs(args: Array<unknown>): Array<unknown> {
    const [options] = args;
    if (
      getModReducedMotion() &&
      options != null &&
      typeof options === 'object' &&
      'behavior' in options &&
      options.behavior === 'smooth'
    ) {
      return [{ ...options, behavior: 'instant' }, ...args.slice(1)];
    }
    return args;
  }
  function wrap(target: object, name: string): void {
    const original = Reflect.get(target, name) as ScrollFn | undefined;
    if (typeof original !== 'function') return;
    Reflect.set(
      target,
      name,
      function calm(this: unknown, ...args: Array<unknown>) {
        return original.apply(this, calmArgs(args));
      }
    );
  }
  for (const name of ['scrollIntoView', 'scrollTo', 'scrollBy', 'scroll']) {
    wrap(Element.prototype, name);
  }
  for (const name of ['scrollTo', 'scrollBy', 'scroll']) wrap(window, name);
}
