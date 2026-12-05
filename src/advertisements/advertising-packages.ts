export interface AdvertisingPackage {
  durationHours: number;
  credits: number;
  label: string;
}

export const ADVERTISING_PACKAGES: AdvertisingPackage[] = [
  {
    durationHours: 24,
    credits: 10,
    label: '24 Hours',
  },
  {
    durationHours: 168,
    credits: 50,
    label: '7 Days',
  },
  {
    durationHours: 720,
    credits: 150,
    label: '30 Days',
  },
];

export function getAdvertisingPackage(durationHours: number) {
  return ADVERTISING_PACKAGES.find(
    (item) => item.durationHours === durationHours,
  );
}