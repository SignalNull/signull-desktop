// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// Akşamüstü teması: gün doğumu/batımı NOAA "General Solar Position
// Calculations" formülüyle, tamamen çevrimdışı. Konum yalnızca kullanıcının
// elle girdiği enlem/boylamdır; ağ veya işletim sistemi konumu kullanılmaz.
import { z } from 'zod';

export const SUN_KEY = 'studio.sun';

export const sunLocationSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
});
export type SunLocation = z.infer<typeof sunLocationSchema>;

export function readSunLocation(value: unknown): SunLocation | undefined {
  return sunLocationSchema.safeParse(value).data;
}

export const SUN_CITIES: ReadonlyArray<
  Readonly<{ name: string; lat: number; lon: number }>
> = [
  { name: 'İstanbul', lat: 41.01, lon: 28.98 },
  { name: 'Ankara', lat: 39.93, lon: 32.86 },
  { name: 'İzmir', lat: 38.42, lon: 27.14 },
  { name: 'Bursa', lat: 40.19, lon: 29.06 },
  { name: 'Antalya', lat: 36.9, lon: 30.7 },
  { name: 'Adana', lat: 37.0, lon: 35.32 },
  { name: 'Konya', lat: 37.87, lon: 32.48 },
  { name: 'Gaziantep', lat: 37.07, lon: 37.38 },
  { name: 'Diyarbakır', lat: 37.91, lon: 40.24 },
  { name: 'Trabzon', lat: 41.0, lon: 39.72 },
  { name: 'Erzurum', lat: 39.9, lon: 41.27 },
  { name: 'Van', lat: 38.5, lon: 43.38 },
  { name: 'Berlin', lat: 52.52, lon: 13.4 },
  { name: 'Londra', lat: 51.51, lon: -0.13 },
  { name: 'Amsterdam', lat: 52.37, lon: 4.9 },
  { name: 'New York', lat: 40.71, lon: -74.01 },
];

export type SunTimes =
  | Readonly<{ kind: 'normal'; sunrise: number; sunset: number }>
  | Readonly<{ kind: 'polar-day' | 'polar-night' }>;

const RAD = Math.PI / 180;
const MINUTE = 60000;
const HOUR = 60 * MINUTE;

/** Konumun güneş gününe (boylama göre kaydırılmış UTC tarihi) ait doğuş/batış, UTC ms. */
export function getSunTimes(now: Date, { lat, lon }: SunLocation): SunTimes {
  const solar = new Date(now.getTime() + (lon / 15) * HOUR);
  const year = solar.getUTCFullYear();
  const dayStart = Date.UTC(year, solar.getUTCMonth(), solar.getUTCDate());
  const dayOfYear = Math.round((dayStart - Date.UTC(year, 0, 1)) / (24 * HOUR));
  const daysInYear =
    (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
  const g = ((2 * Math.PI) / daysInYear) * dayOfYear;
  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const cosHa =
    Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) -
    Math.tan(lat * RAD) * Math.tan(decl);
  if (cosHa > 1) return { kind: 'polar-night' };
  if (cosHa < -1) return { kind: 'polar-day' };
  const ha = Math.acos(cosHa) / RAD;
  return {
    kind: 'normal',
    sunrise: dayStart + (720 - 4 * (lon + ha) - eqtime) * MINUTE,
    sunset: dayStart + (720 - 4 * (lon - ha) - eqtime) * MINUTE,
  };
}

function ramp(t: number, from: number, to: number): number {
  return Math.max(0, Math.min(1, (t - from) / (to - from)));
}

/** 0 gündüz, 1 gece. Konum yoksa eski yerel saat kuralı (16-19 ısınma, 05-07 soğuma). */
export function getWarmth(
  now: Date,
  location: SunLocation | undefined
): number {
  if (!location) {
    const time = now.getHours() + now.getMinutes() / 60;
    const warmth = time < 12 ? (7 - time) / 2 : (time - 16) / 3;
    return Math.max(0, Math.min(1, warmth));
  }
  const sun = getSunTimes(now, location);
  if (sun.kind !== 'normal') return sun.kind === 'polar-day' ? 0 : 1;
  const t = now.getTime();
  if (t < sun.sunrise + HOUR)
    return 1 - ramp(t, sun.sunrise - HOUR, sun.sunrise + HOUR);
  return ramp(t, sun.sunset - 2 * HOUR, sun.sunset + HOUR);
}
