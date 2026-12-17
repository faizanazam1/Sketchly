import { describe, expect, it } from 'vitest'
import { BoardModel } from '../board/BoardModel'
import { seededRandom } from '../testing/random'
import { SimulatedNetwork, type LinkSettingsPatch } from './SimulatedNetwork'

const rect = { kind: 'rectangle' as const, x: 0, y: 0, width: 10, height: 10 }
const ids = (model: BoardModel) => model.getShapes().map((shape) => shape.id)

function setup(peerCount = 2, linkSettings: LinkSettingsPatch = {}) {
  const network = new SimulatedNetwork({ random: seededRandom(7) })
  const names = Array.from({ length: peerCount }, (_, i) => `p${i}`)
  const models = names.map((name) => {
    const model = new BoardModel()
    network.addPeer(name, model)
    return model
  })
  // Joining starts a resync on the default (instant) links. Let it finish so each test starts
  // with an empty queue and the clock at 0, then apply the test's link settings.
  network.settle()
  for (const from of names) {
    for (const to of names) if (from !== to) network.setLink(from, to, linkSettings)
  }
  return { network, names, models, a: models[0], b: models[1] }
}

describe('SimulatedNetwork', () => {
  it('delivers an update only once its simulated delay has passed', () => {
    const { network, a, b } = setup(2, { minDelayMs: 100, maxDelayMs: 100 })
    const id = a.createShape(rect)

    network.tick(99)
    expect(b.getShape(id)).toBeUndefined()

    network.tick(1)
    expect(b.getShape(id)).toBeDefined()
    expect(network.now).toBe(100)
  })

  it('draws each delay from the configured range', () => {
    const { network, a } = setup(2, { minDelayMs: 20, maxDelayMs: 30 })
    for (let i = 0; i < 20; i++) a.createShape({ ...rect, x: i })

    const delays = network.queue().map((message) => message.deliverAt)
    expect(delays.length).toBe(20)
    for (const deliverAt of delays) {
      expect(deliverAt).toBeGreaterThanOrEqual(20)
      expect(deliverAt).toBeLessThanOrEqual(30)
    }
  })

  it('loses dropped updates, and a later resync recovers them', () => {
    const { network, a, b } = setup(2)
    network.setLink('p0', 'p1', { dropRate: 1 })
    const id = a.createShape(rect)
    network.tick(0)

    expect(network.queue()).toEqual([])
    expect(b.getShape(id)).toBeUndefined()

    network.setLink('p0', 'p1', { dropRate: 0 })
    network.resync()
    network.settle()
    expect(b.getShape(id)).toBeDefined()
    expect(ids(b)).toEqual(ids(a))
  })

  it('treats duplicate deliveries as harmless', () => {
    const { network, a, b } = setup(2, { duplicateRate: 1 })
    const id = a.createShape(rect)

    expect(network.queue().filter((message) => message.kind === 'update')).toHaveLength(2)
    network.settle()

    expect(ids(b)).toEqual([id])
    expect(ids(a)).toEqual([id])
  })

  it('lets a later message overtake an earlier one when reorder is on', () => {
    const { network, a, b } = setup(2)
    network.setLink('p0', 'p1', { minDelayMs: 100, maxDelayMs: 100, reorder: true })
    const first = a.createShape(rect)
    network.setLink('p0', 'p1', { minDelayMs: 0, maxDelayMs: 0 })
    const second = a.createShape({ ...rect, x: 50 })
    expect(network.queue().map((message) => message.deliverAt)).toEqual([0, 100])

    // The later update arrives first. Yjs holds it back, because a client's updates must
    // arrive in clock order, so the copy shows nothing until the earlier one lands.
    network.tick(10)
    expect(network.queue()).toHaveLength(1)
    expect(b.getShapes()).toEqual([])

    network.tick(90)
    expect(b.getShape(first)).toBeDefined()
    expect(b.getShape(second)).toBeDefined()
  })

  it('keeps send order on a link when reorder is off', () => {
    const { network, a, b } = setup(2)
    network.setLink('p0', 'p1', { minDelayMs: 100, maxDelayMs: 100 })
    const first = a.createShape(rect)
    network.setLink('p0', 'p1', { minDelayMs: 0, maxDelayMs: 0 })
    const second = a.createShape({ ...rect, x: 50 })

    network.tick(10)
    expect(b.getShape(second)).toBeUndefined()

    network.tick(90)
    expect(b.getShape(first)).toBeDefined()
    expect(b.getShape(second)).toBeDefined()
  })

  it('does not queue updates sent while disconnected', () => {
    const { network, a, b } = setup(2)
    network.disconnect('p0', 'p1')
    const id = a.createShape(rect)

    expect(network.queue()).toEqual([])
    network.settle()
    expect(b.getShape(id)).toBeUndefined()
  })

  it('discards in-flight messages when their pair disconnects', () => {
    const { network, a, b } = setup(2, { minDelayMs: 100, maxDelayMs: 100 })
    const id = a.createShape(rect)
    expect(network.queue()).toHaveLength(1)

    network.disconnect('p0', 'p1')
    expect(network.queue()).toEqual([])
    network.tick(200)
    expect(b.getShape(id)).toBeUndefined()
  })

  it('resyncs a reconnected pair by exchanging state vectors', () => {
    const { network, a, b } = setup(2)
    network.disconnect('p0', 'p1')
    const fromA = a.createShape(rect)
    const fromB = b.createShape({ ...rect, x: 300 })

    network.reconnect('p0', 'p1')
    expect(network.queue().map((message) => [message.kind, message.phase])).toEqual([
      ['sync', 'step1'],
      ['sync', 'step1'],
    ])

    network.settle()
    expect(ids(a)).toEqual(ids(b))
    expect(b.getShape(fromA)).toBeDefined()
    expect(a.getShape(fromB)).toBeDefined()
  })

  it('settle delivers everything queued and converges all connected copies', () => {
    const { network, models } = setup(4, { minDelayMs: 0, maxDelayMs: 500, dropRate: 0.5, duplicateRate: 0.3 })
    models.forEach((model, i) => model.createShape({ ...rect, x: i * 100 }))
    models[2].createShape({ ...rect, x: 900 })

    network.settle()

    expect(network.queue()).toEqual([])
    const expected = ids(models[0])
    expect(expected).toHaveLength(5)
    for (const model of models) {
      expect(ids(model)).toEqual(expected)
      expect(model.fingerprint()).toEqual(models[0].fingerprint())
    }
  })

  it('settle leaves a disconnected pair unsynced', () => {
    const { network, a, b } = setup(2)
    network.disconnect('p0', 'p1')
    const onlyA = a.createShape(rect)
    const onlyB = b.createShape({ ...rect, x: 300 })

    network.settle()

    expect(a.getShape(onlyA)).toBeDefined()
    expect(b.getShape(onlyA)).toBeUndefined()
    expect(b.getShape(onlyB)).toBeDefined()
    expect(a.getShape(onlyB)).toBeUndefined()
  })

  it('does not echo applied updates back to their sender', () => {
    const { network, a } = setup(3)
    a.createShape(rect)
    network.settle()
    expect(network.queue()).toEqual([])
    expect(network.step()).toBe(false)
  })

  it('step delivers one message and advances the clock to its time', () => {
    const { network, a, b } = setup(2, { minDelayMs: 40, maxDelayMs: 40 })
    const id = a.createShape(rect)

    expect(network.step()).toBe(true)
    expect(network.now).toBe(40)
    expect(b.getShape(id)).toBeDefined()
    expect(network.step()).toBe(false)
  })

  it('inspects the queue with from, to, deliverAt, size and kind', () => {
    const { network, a } = setup(2, { minDelayMs: 5, maxDelayMs: 5 })
    a.createShape(rect)

    const [message] = network.queue()
    expect(message).toMatchObject({ from: 'p0', to: 'p1', deliverAt: 5, kind: 'update' })
    expect(message.size).toBeGreaterThan(0)
    expect(message).not.toHaveProperty('payload')
  })

  it('notifies queue subscribers after changes, until unsubscribed', () => {
    const { network, a } = setup(2, { minDelayMs: 10, maxDelayMs: 10 })
    const sizes: number[] = []
    const unsubscribe = network.subscribe((queue) => sizes.push(queue.length))

    a.createShape(rect)
    expect(sizes[sizes.length - 1]).toBe(1)

    network.tick(10)
    expect(sizes[sizes.length - 1]).toBe(0)

    unsubscribe()
    const before = sizes.length
    a.createShape(rect)
    expect(sizes).toHaveLength(before)
  })

  it('rejects a negative tick and out-of-range rates', () => {
    const { network } = setup(2)
    expect(() => network.tick(-1)).toThrow(RangeError)
    expect(() => network.setLink('p0', 'p1', { dropRate: 1.5 })).toThrow(RangeError)
  })

  it('rejects a peer that is already on the network', () => {
    const { network } = setup(2)
    expect(() => network.addPeer('p0', new BoardModel())).toThrow()
  })
})
