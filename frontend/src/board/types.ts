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

interface ShapeCommon extends Box, Style {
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

/** Every Shape kind currently understood by the Board model. */
export type Shape = RectangleShape | EllipseShape

export type ShapeKind = Shape['kind']

/** Input for creating a Shape. Style fields default when omitted. */
export type ShapeInput = { readonly kind: ShapeKind } & Box & Partial<Style>

/** New geometry for one Shape, used by `transformShapes`. */
export interface BoxChange extends Box {
  readonly id: string
}
