import { boxDrawingTool } from './boxDrawingTool'

export const rectangleTool = boxDrawingTool({
  id: 'rectangle',
  label: 'Rectangle',
  shortcut: 'r',
  kind: 'rectangle',
})
