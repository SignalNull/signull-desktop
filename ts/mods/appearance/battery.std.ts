// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- bağımsız mod
let check = () => false;
export function setMediaPolicy(next: () => boolean): void {
  check = next;
}
export function deferAutomaticMedia(): boolean {
  return check();
}
export function batteryPolicy(
  threshold: unknown,
  battery: { level: number; charging: boolean } | undefined,
  onBattery: boolean
): boolean {
  if (
    typeof threshold !== 'number' ||
    !Number.isFinite(threshold) ||
    threshold <= 0 ||
    threshold > 100
  )
    return false;
  return battery
    ? !battery.charging && battery.level * 100 <= threshold
    : onBattery;
}
