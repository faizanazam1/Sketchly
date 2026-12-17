import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { LabController, type LabSettings } from './LabController'

const HOSTILE: LabSettings = {
  minDelayMs: 0,
  maxDelayMs: 600,
  dropRate: 0.3,
  duplicateRate: 0.2,
  reorder: true,
}

function fingerprints(lab: LabController): string[] {
  return lab.snapshot().participants.map((participant) => participant.fingerprint)
}

/** Random edits interleaved with simulated time, then settle. */
function runBurst(lab: LabController, rounds: number, ticksPerRound: number): void {
  for (let round = 0; round < rounds; round++) {
    lab.randomEdits(5)
    lab.tick(ticksPerRound)
  }
}

describe('LabController', () => {
  it('after random edits and settle, every copy has the same fingerprint', () => {
    const lab = new LabController({ participantCount: 3, seed: 42, settings: HOSTILE })
    try {
      lab.randomEdits(40)
      lab.settle()
      const prints = fingerprints(lab)
      expect(new Set(prints).size).toBe(1)
      expect(lab.snapshot().converged).toBe(true)
      expect(lab.snapshot().queue).toHaveLength(0)
    } finally {
      lab.dispose()
    }
  })

  it('converges for any seed, participant count and hostile network', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 5 }),
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.double({ min: 0, max: 0.8, noNaN: true }),
        fc.boolean(),
        (participantCount, seed, dropRate, reorder) => {
          const lab = new LabController({
            participantCount,
            seed,
            settings: { ...HOSTILE, dropRate, reorder },
          })
          try {
            runBurst(lab, 6, 150)
            lab.settle()
            expect(lab.snapshot().converged).toBe(true)
          } finally {
            lab.dispose()
          }
        },
      ),
      { numRuns: 40 },
    )
  })

  it('keeps a disconnected Participant apart until it reconnects, then converges', () => {
    const lab = new LabController({ participantCount: 3, seed: 7, settings: HOSTILE })
    try {
      lab.setOnline('p3', false)
      lab.randomEdits(30)
      lab.settle()
      expect(lab.snapshot().converged).toBe(false)
      expect(lab.snapshot().offlineNames).toEqual(['Participant 3'])

      lab.setOnline('p3', true)
      lab.settle()
      expect(lab.snapshot().converged).toBe(true)
    } finally {
      lab.dispose()
    }
  })

  it('shows messages in flight until they are delivered', () => {
    const lab = new LabController({
      participantCount: 2,
      seed: 3,
      settings: { minDelayMs: 5000, maxDelayMs: 5000, dropRate: 0, duplicateRate: 0, reorder: false },
    })
    try {
      lab.snapshot()
      lab.randomEdits(1)
      const queued = lab.snapshot().queue
      expect(queued.length).toBeGreaterThan(0)
      expect(queued.every((message) => message.from !== message.to)).toBe(true)
      lab.tick(4999)
      expect(lab.snapshot().queue.length).toBe(queued.length)
      lab.tick(1)
      expect(lab.snapshot().queue).toHaveLength(0)
    } finally {
      lab.dispose()
    }
  })

  it('makes the same edits for the same seed', () => {
    const run = () => {
      const lab = new LabController({ participantCount: 4, seed: 99, settings: HOSTILE })
      try {
        const kinds = lab.randomEdits(25)
        return { kinds, counts: lab.snapshot().participants.map((participant) => participant.shapeCount) }
      } finally {
        lab.dispose()
      }
    }
    expect(run()).toEqual(run())
  })

  it('rejects participant counts outside 2 to 5', () => {
    expect(() => new LabController({ participantCount: 1, seed: 1 })).toThrow(RangeError)
    expect(() => new LabController({ participantCount: 6, seed: 1 })).toThrow(RangeError)
  })
})
