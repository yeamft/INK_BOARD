import type { ToolId } from '@/types/tools';
import type { Engine } from '../engine';
import { DrawTool } from './draw-tool';
import { EraserTool } from './eraser-tool';
import { HandTool } from './hand-tool';
import { LineTool } from './line-tool';
import { FrameTool, LassoTool, RegionTool } from './region-tools';
import { SelectTool } from './select-tool';
import { ShapeTool } from './shape-tool';
import { StickyTool, TextTool } from './text-tools';
import type { Tool } from './tool';

export const createTools = (engine: Engine): Record<ToolId, Tool> => ({
  select: new SelectTool(engine),
  hand: new HandTool(engine),
  pen: new DrawTool(engine, 'pen'),
  highlighter: new DrawTool(engine, 'highlighter'),
  eraser: new EraserTool(engine),
  text: new TextTool(engine),
  sticky: new StickyTool(engine),
  shape: new ShapeTool(engine),
  line: new LineTool(engine, false),
  arrow: new LineTool(engine, true),
  lasso: new LassoTool(engine),
  frame: new FrameTool(engine),
  region: new RegionTool(engine),
});
