import { boxDrawingTool } from './boxDrawingTool'

export const ellipseTool = boxDrawingTool({
  id: 'ellipse',
  label: 'Ellipse',
  shortcut: 'o',
  kind: 'ellipse',
})
