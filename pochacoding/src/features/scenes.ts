type Target = any;

import type { Feature } from './types';

interface MembershipState {
  scenes: Set<number>;
}

/**
 * Scenes feature
 * - Global current scene string
 * - Scenes list the user can create
 * - Assign sprites to one or more scenes via command blocks
 * - When a sprite is not in the current scene, it is hidden and its scripts are stopped
 * - When a sprite's assigned scenes include the current scene, it is shown again
 */
export class ScenesFeature implements Feature {
  public readonly id = 'scenes';
  public readonly displayName = 'Scenes';

  private runtime: any;
  private currentScene: number = 1;
  private membership = new Map<string, MembershipState>();
  private hiddenByScenes = new WeakSet<Target>();
  private enforcementDisabledUntilMs: number | null = null;

  constructor(runtime: any) {
    this.runtime = runtime;
  }

  getBlocks() {
    return [
      {
        opcode: 'currentScene',
        blockType: Scratch.BlockType.REPORTER,
        text: 'Current scene'
      },
      {
        opcode: 'addToScene',
        blockType: Scratch.BlockType.COMMAND,
        text: 'add to scene [SCENE]',
        arguments: {
          SCENE: { type: Scratch.ArgumentType.NUMBER, menu: 'scenes' }
        }
      },
      {
        opcode: 'changeSceneTo',
        blockType: Scratch.BlockType.COMMAND,
        text: 'change scene to [SCENE]',
        arguments: {
          SCENE: { type: Scratch.ArgumentType.NUMBER, menu: 'scenes' }
        }
      }
    ];
  }

  getMenus() {
    return {
      scenes: {
        acceptReporters: true,
        items: () => {
          // Collect known scene indices from membership and current scene
          const indices = new Set<number>();
          indices.add(this.currentScene);
          try {
            for (const t of this.runtime.targets as Target[]) {
              if (!(t && t.isSprite && !t.isStage)) continue;
              const key = this.getTargetKey(t);
              const state = this.membership.get(key);
              if (!state) continue;
              for (const s of state.scenes) indices.add(s);
            }
          } catch (_e) { /* ignore */ }
          // Ensure a sensible default range [1..20]
          for (let i = 1; i <= 20; i++) indices.add(i);
          const list = Array.from(indices).sort((a, b) => a - b);
          return list.map((n) => [String(n), String(n)] as [string, string]);
        }
      }
    };
  }

  getHandlers() {
    return {
      currentScene: () => this.currentScene,
      addToScene: (args: { SCENE: unknown }, util: { target: Target }) => this.addToScene(args, util),
      changeSceneTo: (args: { SCENE: unknown }) => this.changeSceneTo(args)
    };
  }

  onProjectStopAll() {
    // Keep scenes and current scene; clear visibility enforcement
    this.hiddenByScenes = new WeakSet();
  }

  public debugLogSceneAssignments() {
    const rows: Array<{ name: string; scenes: number[]; isInCurrent: boolean }> = [];
    try {
      for (const t of this.runtime.targets as Target[]) {
        if (!(t && t.isSprite && !t.isStage)) continue;
        const key = this.getTargetKey(t);
        const state = this.membership.get(key);
        const scenes = state ? Array.from(state.scenes).sort((a, b) => a - b) : [];
        const name = (t.getName && t.getName()) || (t.sprite && t.sprite.name) || '(unknown)';
        rows.push({ name, scenes, isInCurrent: scenes.includes(this.currentScene) });
      }
    } catch (_e) { /* ignore */ }
    // Pretty-print
    // eslint-disable-next-line no-console
    console.group('[Scenes] Assignments');
    for (const r of rows) {
      // eslint-disable-next-line no-console
      console.log(`${r.name}: [${r.scenes.join(', ')}]${r.isInCurrent ? ' (in current)' : ''}`);
    }
    // eslint-disable-next-line no-console
    console.groupEnd();
    return rows;
  }

  onProjectRunStart() {
    // Allow one short tick for all sprites' when-flag-clicked init to run
    this.enforcementDisabledUntilMs = Date.now() + 50;
  }

  onBeforeGreenFlag() {
    // Ensure deletion happens strictly before hats run
    try {
      const removed: Array<{ name: string; scenes: number[] }> = [];
      for (const t of this.runtime.targets as Target[]) {
        if (!(t && t.isSprite && !t.isStage)) continue;
        const key = this.getTargetKey(t);
        const state = this.membership.get(key);
        if (state && state.scenes.size > 0) {
          const name = (t.getName && t.getName()) || (t.sprite && t.sprite.name) || '(unknown)';
          removed.push({ name, scenes: Array.from(state.scenes).sort((a, b) => a - b) });
        }
      }
      if (removed.length > 0) {
        // eslint-disable-next-line no-console
        console.group('[Scenes] Clearing assignments on green flag');
        for (const r of removed) {
          // eslint-disable-next-line no-console
          console.log(`Removed assignments: ${r.name}: [${r.scenes.join(', ')}]`);
        }
        // eslint-disable-next-line no-console
        console.groupEnd();
      } else {
        // eslint-disable-next-line no-console
        console.log('[Scenes] No assignments to clear on green flag');
      }
    } catch (_e) { /* ignore */ }
    this.membership = new Map();
    this.hiddenByScenes = new WeakSet();
  }

  private getTargetKey(target: Target): string {
    // Prefer stable IDs; fall back to name
    const spriteId = target && target.sprite && target.sprite.id;
    if (spriteId) return String(spriteId);
    const targetId = target && target.id;
    if (targetId) return String(targetId);
    const name = (target && target.getName && target.getName()) || (target && target.sprite && target.sprite.name);
    return `name:${String(name || '(unknown)')}`;
  }

  private ensureMembership(target: Target): MembershipState {
    const key = this.getTargetKey(target);
    if (!this.membership.has(key)) {
      this.membership.set(key, { scenes: new Set<number>() });
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return this.membership.get(key)!;
  }

  private normalizeSceneIndex(value: unknown): number {
    let n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n <= 0) n = 1;
    return n;
  }

  private addToScene(args: { SCENE: unknown }, util: { target: Target }) {
    const scene = this.normalizeSceneIndex(args.SCENE);
    const state = this.ensureMembership(util.target);
    state.scenes.add(scene);
    try {
      const name = (util.target.getName && util.target.getName()) || (util.target.sprite && util.target.sprite.name) || '(unknown)';
      const scenesNow = Array.from(state.scenes).sort((a, b) => a - b);
      // eslint-disable-next-line no-console
      console.log(`[Scenes] Added assignment: ${name} -> scene ${scene}. Now: [${scenesNow.join(', ')}]`);
    } catch (_e) { /* ignore */ }
    this.applySceneRuleForTarget(util.target);
  }

  private changeSceneTo(args: { SCENE: unknown }) {
    const scene = this.normalizeSceneIndex(args.SCENE);
    this.currentScene = scene;
    this.applySceneRules();
  }

  private applySceneRules() {
    for (const t of this.runtime.targets as Target[]) {
      if (!(t && t.isSprite && !t.isStage)) continue;
      this.applySceneRuleForTarget(t);
    }
  }

  private applySceneRuleForTarget(target: Target) {
    const key = this.getTargetKey(target);
    const state = this.membership.get(key);
    const isRestricted = !!state && state.scenes.size > 0;
    const shouldBeVisible = !isRestricted || state!.scenes.has(this.currentScene);

    if (!shouldBeVisible) {
      if (!this.hiddenByScenes.has(target)) {
        try {
          target.setVisible(false);
        } catch (_e) {
          // ignore
        }
        try {
          // Stop all running scripts for this target while hidden
          this.runtime.stopForTarget?.(target);
        } catch (_e) {
          // ignore
        }
        this.hiddenByScenes.add(target);
      }
    } else {
      if (this.hiddenByScenes.has(target)) {
        try {
          target.setVisible(true);
        } catch (_e) {
          // ignore
        }
        // Do NOT trigger when-flag-clicked here; entering a scene is not a project start
        this.hiddenByScenes.delete(target);
      }
    }
  }

  tick() {
    // Skip enforcement briefly at run start so all sprites can initialize
    if (this.enforcementDisabledUntilMs && Date.now() < this.enforcementDisabledUntilMs) return;
    this.enforcementDisabledUntilMs = null;
    // Enforce visibility in case targets are added/removed at runtime
    this.applySceneRules();
  }
}


