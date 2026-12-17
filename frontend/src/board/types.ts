/**
 * Plain, read-only shapes returned by the Board model's queries.
 * Later kinds (ellipse, arrow, freehand, text, sticky) join the `Shape` union and get
 * their own interface; common properties live in `ShapeCommon`.
 */

export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A position in Board coordinates. */
export interface Point {
  readonly x: number
  readonly y: number
}

export interface Style {
  readonly strokeColor: string
  readonly fillColor: string
  readonly strokeWidth: number
}

export interface ShapeCommon extends Box, Style {
  readonly id: string
  /** Fractional-index key for stacking order; equal keys are ordered by id. */
  readonly order: string
}

export interface RectangleShape extends ShapeCommon {
  readonly kind: 'rectangle'
}

/** An ellipse inscribed in its box. */
export interface EllipseShape extends ShapeCommon {
  readonly kind: 'ellipse'
}

/**
 * One sampled point of a freehand stroke: `[x, y, pressure]`. Stored relative to the Shape's
 * x and y, rounded to 0.01, with pressure in 0..1.
 */
export type FreehandPoint = readonly [x: number, y: number, pressure: number]

export interface FreehandShape extends ShapeCommon {
  readonly kind: 'freehand'
  /** Written once at Commit and never edited. See `board/freehand.ts` for how resizing maps them. */
  readonly points: readonly FreehandPoint[]
}

/**
 * One end of an arrow as queries report it. `x, y` is where the end is drawn: for an attached end,
 * the point where the arrow leaves the target's outline; otherwise the last known position.
 * `shapeId` is present only while `attached` is true.
 */
export interface ArrowEnd {
  readonly x: number
  readonly y: number
  readonly attached: boolean
  readonly shapeId?: string
}

/**
 * A straight arrow. Its box is the bounding box of its drawn ends (as queried). Ends are resolved
 * at query time; see `board/arrows.ts`.
 */
export interface ArrowShape extends ShapeCommon {
  readonly kind: 'arrow'
  readonly start: ArrowEnd
  readonly end: ArrowEnd
}

/** Every Shape kind currently understood by the Board model. */
export type Shape = RectangleShape | EllipseShape | FreehandShape | ArrowShape

export type ShapeKind = Shape['kind']

/** Input for creating a Shape. Style fields default when omitted. */
export type ShapeInput = BoxShapeInput | FreehandInput

/** Input for a Shape whose geometry is just its box (rectangle, ellipse). */
export type BoxShapeInput = { readonly kind: 'rectangle' | 'ellipse' } & Box & Partial<Style>

/**
 * Input for a freehand stroke. `points` are absolute Board coordinates with pressure. The Board
 * model rounds them and derives the Shape's box from them.
 */
export type FreehandInput = {
  readonly kind: 'freehand'
  readonly points: readonly (readonly [x: number, y: number, pressure: number])[]
} & Partial<Style>

/** New geometry for one Shape, used by `transformShapes`. */
export interface BoxChange extends Box {
  readonly id: string
}
