import { arrowTool } from './arrowTool'
import { ellipseTool } from './ellipseTool'
import { freehandTool } from './freehandTool'
import { rectangleTool } from './rectangleTool'
import { selectTool } from './selectTool'
import { stickyTool } from './stickyTool'
import { textTool } from './textTool'
import type { ToolDefinition } from './types'

/**
 * Every tool, in toolbar order. A new tool is added by writing its module and listing it here:
 * the toolbar, keyboard shortcuts and the active-tool logic all read this list.
 */
export const TOOLS = [selectTool, rectangleTool, ellipseTool, freehandTool, textTool, stickyTool, arrowTool] as const satisfies readonly ToolDefinition[]

export type ToolId = (typeof TOOLS)[number]['id']

export const DEFAULT_TOOL: ToolId = 'select'

export function findTool(id: ToolId): ToolDefinition {
  const tool = TOOLS.find((candidate) => candidate.id === id)
  if (!tool) throw new Error(`Unknown tool: ${id}`)
  return tool
}
