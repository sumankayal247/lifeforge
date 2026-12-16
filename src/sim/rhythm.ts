/** When each species is up and about. Hours are 0-23; windows may wrap past midnight. */
const WINDOWS: [number, number][][] = [
  [[4, 9], [17, 24]],  // rabbit: dawn, and dusk into the night
  [[5, 10], [16, 22]], // deer: dawn and dusk, bedded down chewing cud in between
  [[18, 25], [3, 8]],  // lion: evening and pre-dawn; idle most of the day
  [[18, 31]],          // fox: the night shift, 18:00 to 07:00
  [[5, 21]],           // people: daylight and the evening fire
];
/** Is this species in one of its active windows? Individuals differ by an hour either way, so nobody all gets up at once. */
export function isActiveHour(species: number, hour: number, id: number): boolean {
  const h = (hour + (id % 3) - 1 + 24) % 24;
  for (const [a, b] of WINDOWS[species]) if ((h >= a && h < b) || (h + 24 >= a && h + 24 < b)) return true;
  return false;
}
