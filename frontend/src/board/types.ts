/**
 * Plain, read-only shapes returned by the Board model's queries. Each kind has its own interface;
 * common properties live in `ShapeCommon`.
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
  /**
   * The browser ID of whoever drew the Shape (see `presence/identity.ts`). Missing on Shapes drawn
   * before authors were recorded, and on Shapes from a Board model with no author set.
   */
  readonly createdBy?: string
}

/**
 * Geometric Shapes: their geometry is just their box, and their outline is a fixed figure fitted to
 * it (see `board/geoShapes.ts`). Stored and edited the same way; only the figure differs.
 */
export const GEO_KINDS = ['rectangle', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star', 'cloud', 'heart'] as const

export type GeoKind = (typeof GEO_KINDS)[number]

export function isGeoKind(value: unknown): value is GeoKind {
  return typeof value === 'string' && (GEO_KINDS as readonly string[]).includes(value)
}

/** A geometric Shape: a rectangle, an ellipse inscribed in its box, or another figure fitted to it. */
export interface GeoShape extends ShapeCommon {
  readonly kind: GeoKind
}

export interface RectangleShape extends GeoShape {
  readonly kind: 'rectangle'
}

/** An ellipse inscribed in its box. */
export interface EllipseShape extends GeoShape {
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

/** Font size for text and sticky note Shapes, in Board units. */
export interface TextStyle {
  readonly fontSize: number
}

/** A text Shape: shared text drawn in its stroke colour, wrapped to the box width. */
export interface TextShape extends ShapeCommon, TextStyle {
  readonly kind: 'text'
  /** The shared text as a plain string (the Board model reads the character-level text). */
  readonly text: string
}

export interface StickyStyle {
  readonly stickyColor: string
}

/** A sticky note: a square coloured background with shared text on it. */
export interface StickyShape extends ShapeCommon, TextStyle, StickyStyle {
  readonly kind: 'sticky'
  readonly text: string
}

/** Every Shape kind currently understood by the Board model. */
export type Shape = GeoShape | FreehandShape | TextShape | StickyShape | ArrowShape

/** Properties that `updateShapes` may set. Kind-specific ones apply only to the kinds that have them. */
export type ShapeProps = Partial<Style & TextStyle & StickyStyle & ArrowStyle>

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

/** Which ends of an arrow carry a head. An arrow with no heads is a line. */
export const ARROWHEADS = ['end', 'both', 'none'] as const

export type Arrowheads = (typeof ARROWHEADS)[number]

export function isArrowheads(value: unknown): value is Arrowheads {
  return typeof value === 'string' && (ARROWHEADS as readonly string[]).includes(value)
}

export interface ArrowStyle {
  /** Stored only when set; an arrow without it has a head at its end, as arrows always did. */
  readonly arrowheads: Arrowheads
}

/**
 * A straight arrow. Its box is the bounding box of its drawn ends (as queried). Ends are resolved
 * at query time; see `board/arrows.ts`.
 */
export interface ArrowShape extends ShapeCommon, ArrowStyle {
  readonly kind: 'arrow'
  readonly start: ArrowEnd
  readonly end: ArrowEnd
}


export type ShapeKind = Shape['kind']

/** Input for creating a Shape. Style fields default when omitted. */
export type ShapeInput = BoxShapeInput | FreehandInput | TextInput | StickyInput

/** Input for a text Shape. It starts with empty text. */
export type TextInput = { readonly kind: 'text' } & Box & Partial<Style> & Partial<TextStyle>

/** Input for a sticky note. It starts with empty text. */
export type StickyInput = { readonly kind: 'sticky' } & Box & Partial<Style> & Partial<TextStyle & StickyStyle>

/** Input for a geometric Shape: its geometry is just its box. */
export type BoxShapeInput = { readonly kind: GeoKind } & Box & Partial<Style>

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
