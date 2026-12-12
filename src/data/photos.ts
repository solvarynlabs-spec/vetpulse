export type PhotoSource = number | { uri: string };

// Real photographs bundled with the app (Unsplash licence / Wikimedia Commons) so they also display offline.
export const PHOTOS: Record<string, number> = {
  cow_holstein: require('../../assets/photos/cow_holstein.jpg'),
  cow_nose: require('../../assets/photos/cow_nose.jpg'),
  cow_jersey: require('../../assets/photos/cow_jersey.jpg'),
  cow_fleckvieh: require('../../assets/photos/cow_fleckvieh.jpg'),
  cow_bw: require('../../assets/photos/cow_bw.jpg'),
  sheep: require('../../assets/photos/sheep.jpg'),
  sheep_flock: require('../../assets/photos/sheep_flock.jpg'),
  goat_white: require('../../assets/photos/goat_white.jpg'),
  goat_kid: require('../../assets/photos/goat_kid.jpg'),
  goat_brown: require('../../assets/photos/goat_brown.jpg'),
  horse_white: require('../../assets/photos/horse_white.jpg'),
  horses: require('../../assets/photos/horses.jpg'),
  herd_sunset: require('../../assets/photos/herd_sunset.jpg'),
  field: require('../../assets/photos/field.jpg'),
  vet_field: require('../../assets/photos/vet_field.jpg'),
  vet_team: require('../../assets/photos/vet_team.jpg'),
  vet_auscultation: require('../../assets/photos/vet_auscultation.jpg'),
  pasture_seraidi: require('../../assets/photos/pasture_seraidi.jpg'),
  goats_kabylie: require('../../assets/photos/goats_kabylie.jpg'),
  esp32_board: require('../../assets/photos/esp32_board.jpg'),
  station_ecg: require('../../assets/photos/station_ecg.jpg'),
  station_montage: require('../../assets/photos/station_montage.jpg'),
  station_ecran: require('../../assets/photos/station_ecran.jpg'),
  ram_ouled_djellal: require('../../assets/photos/ram_ouled_djellal.jpg'),
};

export const SPECIES_DEFAULT_PHOTO: Record<string, string> = {
  cattle: 'asset:cow_holstein',
  sheep: 'asset:sheep',
  goat: 'asset:goat_white',
  horse: 'asset:horse_white',
  other: 'asset:herd_sunset',
};

export function photoSource(photo?: string): PhotoSource {
  if (!photo) return PHOTOS.herd_sunset;
  if (photo.startsWith('asset:')) return PHOTOS[photo.slice(6)] ?? PHOTOS.herd_sunset;
  return { uri: photo };
}
