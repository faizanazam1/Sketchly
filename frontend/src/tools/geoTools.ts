import { boxDrawingTool } from './boxDrawingTool'

/**
 * Tools for the geometric figures beyond rectangle and ellipse. Each drags out a box, like the
 * rectangle tool. The toolbar groups them under one "More shapes" button.
 */
export const diamondTool = boxDrawingTool({ id: 'diamond', label: 'Diamond', shortcut: 'd', kind: 'diamond' })
export const triangleTool = boxDrawingTool({ id: 'triangle', label: 'Triangle', shortcut: 'g', kind: 'triangle' })
export const hexagonTool = boxDrawingTool({ id: 'hexagon', label: 'Hexagon', shortcut: 'h', kind: 'hexagon' })
export const starTool = boxDrawingTool({ id: 'star', label: 'Star', shortcut: 'k', kind: 'star' })
export const cloudTool = boxDrawingTool({ id: 'cloud', label: 'Cloud', shortcut: 'c', kind: 'cloud' })
export const heartTool = boxDrawingTool({ id: 'heart', label: 'Heart', shortcut: 'e', kind: 'heart' })

/** The tools behind the toolbar's "More shapes" button, in the order the menu lists them. */
export const MORE_SHAPE_TOOLS = [diamondTool, triangleTool, hexagonTool, starTool, cloudTool, heartTool] as const
