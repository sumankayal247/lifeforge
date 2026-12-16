const F = ['Asha', 'Nia', 'Luma', 'Iri', 'Sela', 'Tova', 'Mara', 'Ona', 'Kesi', 'Ama', 'Rhea', 'Zuri', 'Noor', 'Eno', 'Vela', 'Isha', 'Dara', 'Lio', 'Sana', 'Yara', 'Meri', 'Anu', 'Tala', 'Ines'];
const M = ['Tomo', 'Kai', 'Baro', 'Iden', 'Oren', 'Sefu', 'Aru', 'Dani', 'Moro', 'Niko', 'Tau', 'Rami', 'Eko', 'Jal', 'Umar', 'Pax', 'Ravi', 'Soren', 'Hani', 'Lev', 'Obi', 'Taro', 'Yonas', 'Zeb'];
/** Stable name for a person, derived from their id. */
export function nameOf(id: number, sex: number): string {
  const h = Math.imul(id ^ 0x9e3779b9, 2654435761) >>> 0;
  const list = sex === 0 ? F : M;
  return list[h % list.length];
}
