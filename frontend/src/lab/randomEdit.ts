import type { BoardModel } from '../board/BoardModel'
import type { Shape } from '../board/types'

/** The kind of Commit (or history step) a random edit produced. */
export type EditKind = 'create' | 'move' | 'resize' | 'recolour' | 'delete' | 'undo'

const STROKES = ['#1e1e1e', '#e03131', '#2f9e44', '#1971c2', '#f08c00', '#9c36b5']
const FILLS = ['transparent', '#ffec99', '#b2f2bb', '#a5d8ff', '#ffc9c9']
const BOARD_EXTENT = { width: 640, height: 420 }

/**
 * Makes one random Commit (or an undo) on a copy, through the Board model's public commands.
 * Most edits pick one of the first few Shapes in stacking order, so concurrent edits from
 * different copies tend to hit the same Shape and conflict.
 *
 * `random` must return numbers in [0, 1). Pass a seeded source for replayable runs.
 */
export function randomEdit(model: BoardModel, random: () => number): EditKind {
  const shapes = model.getShapes()
  const roll = random()
  if (shapes.length === 0 || roll < 0.2) {
    createRandomRectangle(model, random)
    return 'create'
  }
  const target = pickShape(shapes, random)
  if (roll < 0.45) {
    model.transformShapes([
      {
        id: target.id,
        x: target.x + between(random, -120, 120),
        y: target.y + between(random, -80, 80),
        width: target.width,
        height: target.height,
      },
    ])
    return 'move'
  }
  if (roll < 0.6) {
    model.transformShapes([
      {
        id: target.id,
        x: target.x,
        y: target.y,
        width: clamp(target.width * between(random, 0.6, 1.4), 10, 400),
        height: clamp(target.height * between(random, 0.6, 1.4), 10, 400),
      },
    ])
    return 'resize'
  }
  if (roll < 0.75) {
    model.updateShapes([target.id], { strokeColor: pick(random, STROKES), fillColor: pick(random, FILLS) })
    return 'recolour'
  }
  if (roll < 0.85) {
    model.deleteShapes([target.id])
    return 'delete'
  }
  if (model.canUndo()) {
    model.undo()
    return 'undo'
  }
  createRandomRectangle(model, random)
  return 'create'
}

function createRandomRectangle(model: BoardModel, random: () => number): void {
  model.createShape({
    kind: 'rectangle',
    x: between(random, 0, BOARD_EXTENT.width),
    y: between(random, 0, BOARD_EXTENT.height),
    width: between(random, 40, 200),
    height: between(random, 30, 160),
    strokeColor: pick(random, STROKES),
  })
}

function pickShape(shapes: readonly Shape[], random: () => number): Shape {
  const pool = random() < 0.7 ? shapes.slice(0, Math.min(3, shapes.length)) : shapes
  return pool[Math.floor(random() * pool.length)]
}

function pick<T>(random: () => number, values: readonly T[]): T {
  return values[Math.floor(random() * values.length)]
}

function between(random: () => number, min: number, max: number): number {
  return Math.round(min + random() * (max - min))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}
