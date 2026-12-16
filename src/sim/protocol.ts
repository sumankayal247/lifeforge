export type FromMain = Command | { type: 'start'; seed: number; w: number; h: number; capacity: number };
export type Command =
  | { type: 'speed'; value: number }
  | { type: 'spawn'; species: number; x: number; y: number; n: number }
  | { type: 'cull'; species: number }
  | { type: 'band' }
  | { type: 'pick'; x: number; y: number; r: number }
  | { type: 'inspect'; id: number }
  | { type: 'save' }
  | { type: 'load'; data: ArrayBuffer }
  | { type: 'step' }
  | { type: 'pause'; value: boolean }
  | { type: 'recycle'; buffer: Float32Array };

export interface Snapshot {
  tick: number; achievedSpeed: number;
  /** per creature: id, x, y, heading, species, action, flags, ageFraction */ data: Float32Array;
  /** per camp or ruin, CAMP_STRIDE values: x, y, shelter level, residents, has garden, days of firewood */ camps: number[];
  /** per body: x, y, species, share of meat left, age in ticks, buried */ bodies: number[];
  count: number; populations: number[]; season: number; rain: number; dayFraction: number;
}
export const SNAP_STRIDE = 8;
export interface CreatureInfo {
  wary?: number; cover?: number; generation?: number;
  person?: { name: string; partner: string | null; children: number; why: string; traits: number[]; camp: { people: number; food: number; wood: number } | null };
  id: number; species: number; sex: number; age: number; adult: boolean; energy: number; water: number; health: number; action: number;
  genes: number[]; parentIds: [number, number]; memory: { kind: number; x: number; y: number; w: number }[]; x: number; y: number; pregnant: boolean; infected: boolean;
}
export type ToMain =
  | { type: 'init'; w: number; h: number; elevation: Float32Array; water: Float32Array; seed: number }
  | { type: 'snap'; snap: Snapshot }
  | { type: 'fields'; plant: Float32Array; fertility: Float32Array; flora: Float32Array }
  | { type: 'picked'; info: CreatureInfo | null }
  | { type: 'events'; events: import('./events').SimEvent[]; history: { tick: number; pop: number[] }[]; lessons: import('./learning').Lesson[] }
  | { type: 'saved'; data: ArrayBuffer }
  | { type: 'error'; message: string };
export const CAMP_STRIDE = 6;
