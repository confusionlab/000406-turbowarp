export interface Feature {
  id: string;
  displayName: string;
  getBlocks(): any[];
  getMenus?(): Record<string, any> | undefined;
  getHandlers(): Record<string, (...args: any[]) => any>;
  tick?(): void;
  onProjectStopAll?(): void;
}


