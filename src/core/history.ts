/**
 * Unified Undo/Redo History Engine for Axral Codex & Story Studio
 */
import type { Event as WorldEvent } from './events';

export interface HistorySnapshot {
  id: string;
  timestamp: number;
  description: string;
  text: string;
  events: WorldEvent[];
  graphPositions: Record<string, { x: number; y: number }>;
  timelineMode: boolean;
  currentTimestamp: number;
}

export class HistoryManager {
  private undoStack: HistorySnapshot[] = [];
  private redoStack: HistorySnapshot[] = [];
  private maxDepth: number;
  private lastPushTime: number = 0;
  private debounceMs: number;

  constructor(maxDepth: number = 50, debounceMs: number = 600) {
    this.maxDepth = maxDepth;
    this.debounceMs = debounceMs;
  }

  /** Initialize or reset with base snapshot */
  init(initial: Omit<HistorySnapshot, 'id' | 'timestamp' | 'description'>, description: string = '初期状態') {
    const snapshot: HistorySnapshot = {
      ...initial,
      id: `snap_${Date.now()}`,
      timestamp: Date.now(),
      description,
      events: JSON.parse(JSON.stringify(initial.events)),
      graphPositions: { ...initial.graphPositions }
    };
    this.undoStack = [snapshot];
    this.redoStack = [];
    this.lastPushTime = Date.now();
  }

  /** Push new state with automatic debouncing for continuous typing */
  pushState(
    current: Omit<HistorySnapshot, 'id' | 'timestamp' | 'description'>,
    description: string = '編集',
    force: boolean = false
  ): void {
    const now = Date.now();
    const last = this.undoStack[this.undoStack.length - 1];

    // Check if nothing actually changed
    if (
      last &&
      last.text === current.text &&
      last.timelineMode === current.timelineMode &&
      last.currentTimestamp === current.currentTimestamp &&
      JSON.stringify(last.events) === JSON.stringify(current.events) &&
      JSON.stringify(last.graphPositions) === JSON.stringify(current.graphPositions)
    ) {
      return;
    }

    // Debounce typing within debounceMs if only text changed
    const isTypingOnly =
      last &&
      last.events.length === current.events.length &&
      last.timelineMode === current.timelineMode &&
      last.currentTimestamp === current.currentTimestamp;

    if (!force && isTypingOnly && now - this.lastPushTime < this.debounceMs && this.undoStack.length > 1) {
      // Update the topmost snapshot instead of creating a new one
      this.undoStack[this.undoStack.length - 1] = {
        ...current,
        id: last.id,
        timestamp: now,
        description,
        events: JSON.parse(JSON.stringify(current.events)),
        graphPositions: { ...current.graphPositions }
      };
      this.lastPushTime = now;
      return;
    }

    const snapshot: HistorySnapshot = {
      ...current,
      id: `snap_${now}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      description,
      events: JSON.parse(JSON.stringify(current.events)),
      graphPositions: { ...current.graphPositions }
    };

    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.maxDepth) {
      this.undoStack.shift();
    }
    // Any new change clears redo stack
    this.redoStack = [];
    this.lastPushTime = now;
  }

  canUndo(): boolean {
    return this.undoStack.length > 1;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): HistorySnapshot | null {
    if (!this.canUndo()) return null;
    const current = this.undoStack.pop()!;
    this.redoStack.push(current);
    const previous = this.undoStack[this.undoStack.length - 1];
    return previous ? JSON.parse(JSON.stringify(previous)) : null;
  }

  redo(): HistorySnapshot | null {
    if (!this.canRedo()) return null;
    const next = this.redoStack.pop()!;
    this.undoStack.push(next);
    return JSON.parse(JSON.stringify(next));
  }

  getUndoCount(): number {
    return Math.max(0, this.undoStack.length - 1);
  }

  getRedoCount(): number {
    return this.redoStack.length;
  }
}
