import { SPECIES, GENE_COUNT } from './species';

/** Structure-of-arrays creature store. Slots are reused; `id` is the stable identity (never reused). */
export class Creatures {
  readonly capacity: number;
  count = 0;
  /** highest used slot + 1 (iteration bound) */
  high = 0;
  nextId = 1;
  alive: Uint8Array; species: Uint8Array;
  /** 0 full simulation, 1 coarse (reserved for slice 5) */ tier: Uint8Array;
  action: Uint8Array;
  /** bit0 named, bit1 hurt, bit2 pregnant, bit3 infected, bit4 immune */ flags: Uint8Array;
  sex: Uint8Array;
  id: Uint32Array; parentIdA: Uint32Array; parentIdB: Uint32Array;
  x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array; heading: Float32Array;
  energy: Float32Array; water: Float32Array; health: Float32Array; age: Float32Array;
  /** pregnancy timer (ticks left), 0 = not pregnant */ gest: Float32Array;
  /** father's id for the pregnancy */ mate: Uint32Array;
  tx: Float32Array; ty: Float32Array;
  /** 1 rested .. 0 spent */ stamina: Float32Array;
  /** ticks left of standing still between moves (for a stalker: hours spent on this stalk) */ pause: Uint8Array;
  /** where and when this creature last got somewhere, for the stuck detector */
  anchorX: Float32Array; anchorY: Float32Array; anchorAt: Uint32Array;
  /** 0..1 winter reserves laid down in autumn */ fat: Float32Array;
  /** learned in life, -1..1: how early to run, and how much to prefer cover */
  wary: Float32Array; coverLove: Float32Array;
  /** generations since the founding animals */ gen: Uint16Array;
  /** for a visiting lion, the tick its visit ends; 0 for anyone who lives here */ leaveAt: Uint32Array;
  /** warren, earth or territory centre; -1 until the creature has one */
  homeX: Float32Array; homeY: Float32Array;
  /** the body this creature is eating, butchering or mourning (slot + body id) */
  bodySlot: Int32Array; bodyId: Uint32Array;
  /** a warning heard from another animal: tick it arrives, where the danger is, how far it may still be passed on */
  alarmDue: Uint32Array; alarmX: Float32Array; alarmY: Float32Array; alarmHops: Uint8Array; alarmCool: Uint32Array;
  targetSlot: Int32Array; targetId: Uint32Array;
  nextDecide: Uint32Array; cause: Uint8Array;
  /** committed dispersal trip lasts until this tick; 0 = none */ dispUntil: Uint32Array;
  /** 2 alleles per gene, 0..255 */ genes: Uint8Array;
  /** snapshot of the father's alleles for a pregnancy (he may die before the birth) */ sire: Uint8Array;
  private free: number[] = [];
  freeList(): number[] { return this.free; }
  setFreeList(f: number[]): void { this.free = f; }
  constructor(capacity: number) {
    this.capacity = capacity; const n = capacity;
    this.alive = new Uint8Array(n); this.species = new Uint8Array(n); this.tier = new Uint8Array(n);
    this.action = new Uint8Array(n); this.flags = new Uint8Array(n); this.sex = new Uint8Array(n);
    this.id = new Uint32Array(n); this.parentIdA = new Uint32Array(n); this.parentIdB = new Uint32Array(n);
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.heading = new Float32Array(n);
    this.energy = new Float32Array(n); this.water = new Float32Array(n); this.health = new Float32Array(n); this.age = new Float32Array(n);
    this.gest = new Float32Array(n); this.mate = new Uint32Array(n);
    this.tx = new Float32Array(n); this.ty = new Float32Array(n);
    this.stamina = new Float32Array(n).fill(1); this.pause = new Uint8Array(n); this.anchorX = new Float32Array(n); this.anchorY = new Float32Array(n); this.anchorAt = new Uint32Array(n); this.fat = new Float32Array(n); this.wary = new Float32Array(n); this.coverLove = new Float32Array(n); this.gen = new Uint16Array(n); this.leaveAt = new Uint32Array(n); this.homeX = new Float32Array(n).fill(-1); this.homeY = new Float32Array(n).fill(-1); this.bodySlot = new Int32Array(n).fill(-1); this.bodyId = new Uint32Array(n);
    this.alarmDue = new Uint32Array(n); this.alarmX = new Float32Array(n); this.alarmY = new Float32Array(n); this.alarmHops = new Uint8Array(n); this.alarmCool = new Uint32Array(n);
    this.targetSlot = new Int32Array(n).fill(-1); this.targetId = new Uint32Array(n);
    this.nextDecide = new Uint32Array(n); this.cause = new Uint8Array(n); this.dispUntil = new Uint32Array(n);
    this.genes = new Uint8Array(n * GENE_COUNT * 2); this.sire = new Uint8Array(n * GENE_COUNT * 2);
  }
  spawn(species: number, x: number, y: number): number {
    let i: number;
    if (this.free.length) i = this.free.pop()!;
    else if (this.high < this.capacity) i = this.high++;
    else return -1;
    this.alive[i] = 1; this.species[i] = species; this.tier[i] = 0; this.action[i] = 0; this.flags[i] = 0; this.sex[i] = 0;
    this.id[i] = this.nextId++; this.parentIdA[i] = 0; this.parentIdB[i] = 0;
    this.x[i] = x; this.y[i] = y; this.vx[i] = 0; this.vy[i] = 0; this.heading[i] = 0;
    this.energy[i] = 0.8; this.water[i] = 0.8; this.health[i] = 1; this.age[i] = 0;
    this.gest[i] = 0; this.mate[i] = 0; this.stamina[i] = 1; this.pause[i] = 0; this.anchorX[i] = x; this.anchorY[i] = y; this.anchorAt[i] = 0; this.fat[i] = 0; this.wary[i] = 0; this.coverLove[i] = 0; this.gen[i] = 0; this.leaveAt[i] = 0; this.homeX[i] = x; this.homeY[i] = y; this.bodySlot[i] = -1; this.bodyId[i] = 0;
    this.alarmDue[i] = 0; this.alarmX[i] = 0; this.alarmY[i] = 0; this.alarmHops[i] = 0; this.alarmCool[i] = 0; this.tx[i] = x; this.ty[i] = y;
    this.targetSlot[i] = -1; this.targetId[i] = 0; this.nextDecide[i] = 0; this.cause[i] = 0; this.dispUntil[i] = 0;
    this.genes.fill(127, i * GENE_COUNT * 2, (i + 1) * GENE_COUNT * 2);
    this.count++;
    void SPECIES;
    return i;
  }
  kill(i: number, cause: number): void {
    if (!this.alive[i]) return;
    this.alive[i] = 0; this.cause[i] = cause; this.count--; this.free.push(i);
    if (i === this.high - 1) { /* keep high; free list handles reuse */ }
  }
  forEachAlive(fn: (i: number) => void): void {
    for (let i = 0; i < this.high; i++) if (this.alive[i]) fn(i);
  }
  /** valid slot for a remembered (slot,id) pair, else -1 */
  resolve(slot: number, id: number): number {
    return slot >= 0 && slot < this.high && this.alive[slot] && this.id[slot] === id ? slot : -1;
  }
  getFlag(i: number, bit: number): boolean { return (this.flags[i] & bit) !== 0; }
  setFlag(i: number, bit: number, on: boolean): void { this.flags[i] = on ? this.flags[i] | bit : this.flags[i] & ~bit; }
}
export const FLAG_NAMED = 1, FLAG_HURT = 2, FLAG_PREGNANT = 4, FLAG_INFECTED = 8, FLAG_IMMUNE = 16, FLAG_DISPERSED = 32;
