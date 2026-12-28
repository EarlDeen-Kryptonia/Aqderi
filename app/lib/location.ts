export type Place = { lat: number; lng: number; accuracy: number };

/** The phone's position, or nothing if it is refused or cannot be found in time. */
export const whereAmI = (): Promise<Place | null> => new Promise((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  // The browser's own timeout does not run while it is still asking for permission.
  const give = setTimeout(() => resolve(null), 20000);
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => { clearTimeout(give); resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }); },
    () => { clearTimeout(give); resolve(null); },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
});
