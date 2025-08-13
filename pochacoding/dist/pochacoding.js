(function () {
    'use strict';

    class GrabFeature {
        constructor(runtime) {
            this.id = 'grab';
            this.displayName = 'Grab';
            this.state = new WeakMap();
            this.runtime = runtime;
        }
        getBlocks() {
            return [
                {
                    opcode: 'grabByName',
                    blockType: Scratch.BlockType.COMMAND,
                    text: 'grab [NAME]',
                    arguments: {
                        NAME: { type: Scratch.ArgumentType.STRING, menu: 'sprites' }
                    }
                },
                { opcode: 'release', blockType: Scratch.BlockType.COMMAND, text: 'release' },
                { opcode: 'isGrabbing', blockType: Scratch.BlockType.BOOLEAN, text: 'is grabbing?' },
                { opcode: 'grabbedName', blockType: Scratch.BlockType.REPORTER, text: 'grabbed sprite name' }
            ];
        }
        getMenus() {
            return {
                sprites: {
                    acceptReporters: true,
                    items: () => this.runtime.targets
                        .filter((t) => t.isSprite && !t.isStage)
                        .map((t) => {
                        const name = String(t.getName?.() ?? '');
                        return [name, name];
                    })
                }
            };
        }
        getHandlers() {
            return {
                grabByName: (args, util) => this.grabByName(args, util),
                release: (_args, util) => this.release(_args, util),
                isGrabbing: (_args, util) => this.isGrabbing(_args, util),
                grabbedName: (_args, util) => this.grabbedName(_args, util)
            };
        }
        onProjectStopAll() {
            this.state = new WeakMap();
        }
        getState(target) {
            if (!this.state.has(target))
                this.state.set(target, { grabbed: null, dx: 0, dy: 0 });
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            return this.state.get(target);
        }
        areTouching(a, b) {
            try {
                const r = this.runtime?.renderer;
                const aId = a?.drawableID;
                const bId = b?.drawableID;
                if (r && aId != null && bId != null && typeof r.isTouchingDrawables === 'function') {
                    return !!r.isTouchingDrawables(aId, [bId]);
                }
            }
            catch (_err) {
                // ignore and fall through to fallbacks
            }
            // Bounds overlap fallback
            try {
                const r = this.runtime?.renderer;
                const aId = a?.drawableID;
                const bId = b?.drawableID;
                const getBounds = (id) => typeof r?.getBoundsForDrawable === 'function'
                    ? r.getBoundsForDrawable(id)
                    : typeof r?.getBounds === 'function'
                        ? r.getBounds(id)
                        : null;
                if (r && aId != null && bId != null) {
                    const ba = getBounds(aId);
                    const bb = getBounds(bId);
                    if (ba && bb) {
                        const overlapsX = Math.max(ba.left, bb.left) <= Math.min(ba.right, bb.right);
                        const overlapsY = Math.max(ba.bottom, bb.bottom) <= Math.min(ba.top, bb.top);
                        return overlapsX && overlapsY;
                    }
                }
            }
            catch (_err) {
                // ignore and fall through to final fallback
            }
            const ax = Number(a?.x ?? 0);
            const ay = Number(a?.y ?? 0);
            const bx = Number(b?.x ?? 0);
            const by = Number(b?.y ?? 0);
            const distance = Math.hypot(ax - bx, ay - by);
            return distance < 10;
        }
        findByName(name) {
            const n = String(name).trim();
            if (!n)
                return null;
            let res = this.runtime.targets.find((t) => t.isSprite && !t.isStage && t.getName() === n);
            if (res)
                return res;
            const nl = n.toLowerCase();
            return (this.runtime.targets.find((t) => t.isSprite && !t.isStage && t.getName().toLowerCase() === nl) ?? null);
        }
        grabByName(args, util) {
            const me = util.target;
            const other = this.findByName(args.NAME);
            if (!other || other === me) {
                console.warn('[grab] no target', args.NAME);
                return;
            }
            if (!this.areTouching(me, other)) {
                console.warn('[grab] cannot grab because not touching', { me: me.getName?.(), other: other.getName?.() });
                return;
            }
            const s = this.getState(me);
            s.grabbed = other;
            s.dx = other.x - me.x;
            s.dy = other.y - me.y;
            console.log('[grab] grabbing', { me: me.getName(), other: other.getName(), dx: s.dx, dy: s.dy });
        }
        release(_args, util) {
            const s = this.getState(util.target);
            if (s.grabbed)
                console.log('[grab] release', s.grabbed.getName?.());
            s.grabbed = null;
        }
        isGrabbing(_args, util) {
            return !!this.getState(util.target).grabbed;
        }
        grabbedName(_args, util) {
            const g = this.getState(util.target).grabbed;
            return g ? g.getName() : '';
        }
        tick() {
            for (const me of this.runtime.targets) {
                if (!(me.isSprite && !me.isStage))
                    continue;
                const s = this.state.get(me);
                if (!s || !s.grabbed)
                    continue;
                if (!this.runtime.targets.includes(s.grabbed)) {
                    s.grabbed = null;
                    continue;
                }
                const other = s.grabbed;
                const tx = me.x + s.dx;
                const ty = me.y + s.dy;
                other.setXY(tx, ty);
            }
        }
    }

    class JumpFeature {
        constructor(runtime) {
            this.id = 'jump';
            this.displayName = 'Jump';
            this.state = new WeakMap();
            this.runtime = runtime;
        }
        getBlocks() {
            return [
                {
                    opcode: 'jump',
                    blockType: Scratch.BlockType.COMMAND,
                    text: 'jump [HEIGHT] high for [DURATION] seconds',
                    arguments: {
                        HEIGHT: { type: Scratch.ArgumentType.NUMBER, defaultValue: 100 },
                        DURATION: { type: Scratch.ArgumentType.NUMBER, defaultValue: 1 }
                    }
                }
            ];
        }
        getHandlers() {
            return {
                jump: (args, util) => this.jump(args, util)
            };
        }
        onProjectStopAll() {
            this.state = new WeakMap();
        }
        getState(target) {
            if (!this.state.has(target))
                this.state.set(target, {});
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            return this.state.get(target);
        }
        jump(args, util) {
            const height = Math.max(0, Number(args.HEIGHT) || 0);
            const durationSeconds = Math.max(0, Number(args.DURATION) || 0);
            const durationMs = Math.floor(durationSeconds * 1000);
            const me = util.target;
            if (durationMs <= 0 || height === 0) {
                return;
            }
            const s = this.getState(me);
            s.jumpActive = true;
            s.jumpStartMs = Date.now();
            s.jumpDurationMs = durationMs;
            s.jumpHeight = height;
            s.jumpBaseY = me.y;
            return new Promise((resolve) => {
                setTimeout(() => resolve(), durationMs);
            });
        }
        tick() {
            for (const me of this.runtime.targets) {
                if (!(me.isSprite && !me.isStage))
                    continue;
                const s = this.state.get(me);
                if (!s || !s.jumpActive || !s.jumpStartMs || !s.jumpDurationMs || s.jumpHeight == null || s.jumpBaseY == null)
                    continue;
                const now = Date.now();
                const t = (now - s.jumpStartMs) / s.jumpDurationMs;
                if (t >= 1) {
                    me.setXY(me.x, s.jumpBaseY);
                    s.jumpActive = false;
                }
                else if (t >= 0) {
                    const offset = Math.sin(Math.PI * t) * s.jumpHeight;
                    me.setXY(me.x, s.jumpBaseY + offset);
                }
            }
        }
    }

    /**
     * Scenes feature
     * - Global current scene string
     * - Scenes list the user can create
     * - Assign sprites to one or more scenes via command blocks
     * - When a sprite is not in the current scene, it is hidden and its scripts are stopped
     * - When a sprite's assigned scenes include the current scene, it is shown again
     */
    class ScenesFeature {
        constructor(runtime) {
            this.id = 'scenes';
            this.displayName = 'Scenes';
            this.currentScene = 1;
            this.membership = new Map();
            this.hiddenByScenes = new WeakSet();
            this.enforcementDisabledUntilMs = null;
            this.lastStartedScene = null;
            this.runtime = runtime;
        }
        getBlocks() {
            return [
                {
                    opcode: 'whenSceneStarts',
                    blockType: Scratch.BlockType.HAT,
                    text: 'when scene [SCENE] starts',
                    arguments: {
                        SCENE: { type: Scratch.ArgumentType.STRING, menu: 'sceneOptions' }
                    }
                },
                {
                    opcode: 'currentScene',
                    blockType: Scratch.BlockType.REPORTER,
                    text: 'Current scene'
                },
                {
                    opcode: 'nextScene',
                    blockType: Scratch.BlockType.COMMAND,
                    text: 'next scene'
                },
                {
                    opcode: 'previousScene',
                    blockType: Scratch.BlockType.COMMAND,
                    text: 'previous scene'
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
                sceneOptions: {
                    acceptReporters: false,
                    items: () => {
                        const indices = new Set();
                        indices.add(this.currentScene);
                        try {
                            for (const t of this.runtime.targets) {
                                if (!(t && t.isSprite && !t.isStage))
                                    continue;
                                const key = this.getTargetKey(t);
                                const state = this.membership.get(key);
                                if (!state)
                                    continue;
                                for (const s of state.scenes)
                                    indices.add(s);
                            }
                        }
                        catch (_e) { /* ignore */ }
                        for (let i = 1; i <= 20; i++)
                            indices.add(i);
                        const list = Array.from(indices).sort((a, b) => a - b);
                        return list.map((n) => [String(n), String(n)]);
                    }
                },
                scenes: {
                    acceptReporters: true,
                    items: () => {
                        // Collect known scene indices from membership and current scene
                        const indices = new Set();
                        indices.add(this.currentScene);
                        try {
                            for (const t of this.runtime.targets) {
                                if (!(t && t.isSprite && !t.isStage))
                                    continue;
                                const key = this.getTargetKey(t);
                                const state = this.membership.get(key);
                                if (!state)
                                    continue;
                                for (const s of state.scenes)
                                    indices.add(s);
                            }
                        }
                        catch (_e) { /* ignore */ }
                        // Ensure a sensible default range [1..20]
                        for (let i = 1; i <= 20; i++)
                            indices.add(i);
                        const list = Array.from(indices).sort((a, b) => a - b);
                        return list.map((n) => [String(n), String(n)]);
                    }
                }
            };
        }
        getHandlers() {
            return {
                // Hat predicate: only run if this sprite should react to the most recently started scene
                whenSceneStarts: (args, util) => {
                    const started = this.lastStartedScene;
                    if (started == null)
                        return false;
                    const desired = this.normalizeSceneIndex(args.SCENE);
                    if (desired !== started)
                        return false;
                    const key = this.getTargetKey(util.target);
                    const state = this.membership.get(key);
                    const isRestricted = !!state && state.scenes.size > 0;
                    const shouldReact = !isRestricted || state.scenes.has(started);
                    return shouldReact;
                },
                currentScene: () => this.currentScene,
                nextScene: () => this.changeSceneTo({ SCENE: this.currentScene + 1 }),
                previousScene: () => this.changeSceneTo({ SCENE: Math.max(1, this.currentScene - 1) }),
                addToScene: (args, util) => this.addToScene(args, util),
                changeSceneTo: (args) => this.changeSceneTo(args)
            };
        }
        onProjectStopAll() {
            // Keep scenes and current scene; clear visibility enforcement
            this.hiddenByScenes = new WeakSet();
        }
        debugLogSceneAssignments() {
            const rows = [];
            try {
                for (const t of this.runtime.targets) {
                    if (!(t && t.isSprite && !t.isStage))
                        continue;
                    const key = this.getTargetKey(t);
                    const state = this.membership.get(key);
                    const scenes = state ? Array.from(state.scenes).sort((a, b) => a - b) : [];
                    const name = (t.getName && t.getName()) || (t.sprite && t.sprite.name) || '(unknown)';
                    rows.push({ name, scenes, isInCurrent: scenes.includes(this.currentScene) });
                }
            }
            catch (_e) { /* ignore */ }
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
                const removed = [];
                for (const t of this.runtime.targets) {
                    if (!(t && t.isSprite && !t.isStage))
                        continue;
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
                }
                else {
                    // eslint-disable-next-line no-console
                    console.log('[Scenes] No assignments to clear on green flag');
                }
            }
            catch (_e) { /* ignore */ }
            this.membership = new Map();
            this.hiddenByScenes = new WeakSet();
        }
        getTargetKey(target) {
            // Prefer stable IDs; fall back to name
            const spriteId = target && target.sprite && target.sprite.id;
            if (spriteId)
                return String(spriteId);
            const targetId = target && target.id;
            if (targetId)
                return String(targetId);
            const name = (target && target.getName && target.getName()) || (target && target.sprite && target.sprite.name);
            return `name:${String(name || '(unknown)')}`;
        }
        ensureMembership(target) {
            const key = this.getTargetKey(target);
            if (!this.membership.has(key)) {
                this.membership.set(key, { scenes: new Set() });
            }
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            return this.membership.get(key);
        }
        normalizeSceneIndex(value) {
            let n = Math.floor(Number(value));
            if (!Number.isFinite(n) || n <= 0)
                n = 1;
            return n;
        }
        addToScene(args, util) {
            const scene = this.normalizeSceneIndex(args.SCENE);
            const state = this.ensureMembership(util.target);
            state.scenes.add(scene);
            try {
                const name = (util.target.getName && util.target.getName()) || (util.target.sprite && util.target.sprite.name) || '(unknown)';
                const scenesNow = Array.from(state.scenes).sort((a, b) => a - b);
                // eslint-disable-next-line no-console
                console.log(`[Scenes] Added assignment: ${name} -> scene ${scene}. Now: [${scenesNow.join(', ')}]`);
            }
            catch (_e) { /* ignore */ }
            this.applySceneRuleForTarget(util.target);
        }
        changeSceneTo(args) {
            const scene = this.normalizeSceneIndex(args.SCENE);
            this.currentScene = scene;
            this.applySceneRules();
            // Record started scene and trigger hats globally next tick
            this.lastStartedScene = scene;
            setTimeout(() => {
                try {
                    this.runtime.startHats && this.runtime.startHats('Pochacoding_whenSceneStarts');
                }
                catch (_e) { /* ignore */ }
            }, 0);
        }
        applySceneRules() {
            for (const t of this.runtime.targets) {
                if (!(t && t.isSprite && !t.isStage))
                    continue;
                this.applySceneRuleForTarget(t);
            }
        }
        applySceneRuleForTarget(target) {
            const key = this.getTargetKey(target);
            const state = this.membership.get(key);
            const isRestricted = !!state && state.scenes.size > 0;
            const shouldBeVisible = !isRestricted || state.scenes.has(this.currentScene);
            if (!shouldBeVisible) {
                if (!this.hiddenByScenes.has(target)) {
                    try {
                        target.setVisible(false);
                    }
                    catch (_e) {
                        // ignore
                    }
                    try {
                        // Stop all running scripts for this target while hidden
                        this.runtime.stopForTarget?.(target);
                    }
                    catch (_e) {
                        // ignore
                    }
                    this.hiddenByScenes.add(target);
                }
            }
            else {
                if (this.hiddenByScenes.has(target)) {
                    try {
                        target.setVisible(true);
                    }
                    catch (_e) {
                        // ignore
                    }
                    this.hiddenByScenes.delete(target);
                }
            }
        }
        // removed per-target firing; handled via global hat trigger above
        tick() {
            // Skip enforcement briefly at run start so all sprites can initialize
            if (this.enforcementDisabledUntilMs && Date.now() < this.enforcementDisabledUntilMs)
                return;
            this.enforcementDisabledUntilMs = null;
            // Enforce visibility in case targets are added/removed at runtime
            this.applySceneRules();
        }
    }

    class MoveFeature {
        constructor(runtime) {
            this.id = 'move';
            this.displayName = 'Move';
            this.runtime = runtime;
        }
        getBlocks() {
            return [
                {
                    opcode: 'moveWithKeys',
                    blockType: Scratch.BlockType.COMMAND,
                    text: 'move [MODE] at speed [SPEED] blocked by color [COLOR] this frame',
                    arguments: {
                        MODE: {
                            type: Scratch.ArgumentType.STRING,
                            menu: 'moveModes',
                            defaultValue: 'All Direction'
                        },
                        SPEED: { type: Scratch.ArgumentType.NUMBER, defaultValue: 5 },
                        COLOR: { type: Scratch.ArgumentType.COLOR, defaultValue: '#000000' }
                    }
                }
            ];
        }
        getMenus() {
            return {
                moveModes: {
                    acceptReporters: true,
                    items: () => [
                        ['Left and Right', 'Left and Right'],
                        ['All Direction', 'All Direction']
                    ]
                }
            };
        }
        getHandlers() {
            return {
                moveWithKeys: (args, util) => this.moveWithKeys(args, util)
            };
        }
        onProjectStopAll() {
            // stateless per-frame action
        }
        parseSpeed(raw) {
            const n = Number(raw);
            if (!Number.isFinite(n))
                return 0;
            const clamped = Math.max(-1e3, Math.min(1000, n));
            return clamped;
        }
        getKeyDown(key) {
            try {
                const kb = this.runtime?.ioDevices?.keyboard;
                if (!kb)
                    return false;
                // Try string first (e.g., 'ArrowLeft')
                if (typeof key === 'string')
                    return !!kb.getKeyIsDown(key);
                // Fallback numeric keyCode
                return !!kb.getKeyIsDown(key);
            }
            catch (_e) {
                return false;
            }
        }
        hexToRGBA(color) {
            try {
                if (typeof color === 'string') {
                    let s = color.trim();
                    if (!s)
                        return null;
                    if (s.startsWith('#'))
                        s = s.slice(1);
                    if (s.length === 3) {
                        const r = parseInt(s[0] + s[0], 16);
                        const g = parseInt(s[1] + s[1], 16);
                        const b = parseInt(s[2] + s[2], 16);
                        return { r, g, b, a: 255 };
                    }
                    if (s.length >= 6) {
                        const r = parseInt(s.slice(0, 2), 16);
                        const g = parseInt(s.slice(2, 4), 16);
                        const b = parseInt(s.slice(4, 6), 16);
                        return { r, g, b, a: 255 };
                    }
                    return null;
                }
                if (typeof color === 'number') {
                    const n = Math.max(0, Math.min(0xffffff, Math.floor(color)));
                    const r = (n >> 16) & 0xff;
                    const g = (n >> 8) & 0xff;
                    const b = n & 0xff;
                    return { r, g, b, a: 255 };
                }
            }
            catch (_e) {
                return null;
            }
            return null;
        }
        toColorVariants(rgba) {
            const f = [rgba.r / 255, rgba.g / 255, rgba.b / 255, rgba.a / 255];
            const b = [rgba.r, rgba.g, rgba.b, rgba.a];
            return { float4: f, byte4: b };
        }
        isTouchingColor(target, colorArg) {
            const r = this.runtime?.renderer;
            const id = target?.drawableID;
            if (!r || id == null)
                return false;
            const rgba = this.hexToRGBA(colorArg);
            if (!rgba)
                return false;
            const { float4, byte4 } = this.toColorVariants(rgba);
            // Try a variety of likely renderer APIs; return true on first success.
            try {
                if (typeof r.isTouchingColor === 'function') {
                    const res = r.isTouchingColor(id, float4);
                    if (typeof res === 'boolean')
                        return res;
                }
            }
            catch (_e) { /* ignore */ }
            try {
                if (typeof r.isTouchingColor === 'function') {
                    const res2 = r.isTouchingColor(id, byte4);
                    if (typeof res2 === 'boolean')
                        return res2;
                }
            }
            catch (_e2) { /* ignore */ }
            try {
                if (typeof r._isTouchingColor === 'function') {
                    const res3 = r._isTouchingColor(id, float4);
                    if (typeof res3 === 'boolean')
                        return res3;
                }
            }
            catch (_e3) { /* ignore */ }
            return false;
        }
        moveWithKeys(args, util) {
            const me = util.target;
            if (!(me && me.isSprite && !me.isStage))
                return;
            const speed = this.parseSpeed(args.SPEED);
            if (speed === 0)
                return;
            // Determine desired delta from keys
            let dx = 0;
            let dy = 0;
            const mode = (args.MODE === 'Left and Right' ? 'Left and Right' : 'All Direction');
            const left = this.getKeyDown('ArrowLeft') || this.getKeyDown(37);
            const right = this.getKeyDown('ArrowRight') || this.getKeyDown(39);
            const up = this.getKeyDown('ArrowUp') || this.getKeyDown(38);
            const down = this.getKeyDown('ArrowDown') || this.getKeyDown(40);
            if (left && !right)
                dx = -speed;
            else if (right && !left)
                dx = speed;
            if (mode === 'All Direction') {
                if (up && !down)
                    dy = speed; // Scratch Y increases upwards
                else if (down && !up)
                    dy = -speed;
                // Normalize diagonal to maintain consistent speed
                if (dx !== 0 && dy !== 0) {
                    const inv = 1 / Math.sqrt(2);
                    dx = dx * inv;
                    dy = dy * inv;
                }
            }
            if (dx === 0 && dy === 0)
                return;
            const x0 = Number(me.x) || 0;
            const y0 = Number(me.y) || 0;
            // Try X movement, block if colliding with color
            if (dx !== 0) {
                me.setXY(x0 + dx, y0);
                if (args.COLOR != null && this.isTouchingColor(me, args.COLOR)) {
                    me.setXY(x0, y0);
                }
            }
            // Try Y movement, block if colliding with color
            if (dy !== 0) {
                const cx = Number(me.x) || x0;
                const cy = Number(me.y) || y0;
                me.setXY(cx, cy + dy);
                if (args.COLOR != null && this.isTouchingColor(me, args.COLOR)) {
                    me.setXY(cx, cy);
                }
            }
        }
    }

    (function (Scratch) {
        if (!Scratch.extensions.unsandboxed || !Scratch.vm) {
            throw new Error('Must run unsandboxed (load via local file/paste or localhost URL).');
        }
        const runtime = Scratch.vm.runtime;
        class PochacodingExtension {
            constructor() {
                this.features = [];
                this.opcodeToHandler = {};
                this.timer = null;
                // Initialize features with access to runtime
                this.features = [
                    new ScenesFeature(runtime),
                    new MoveFeature(runtime),
                    new JumpFeature(runtime),
                    new GrabFeature(runtime)
                ];
                // Map handlers
                for (const feature of this.features) {
                    const handlers = feature.getHandlers();
                    for (const [opcode, handler] of Object.entries(handlers)) {
                        if (this.opcodeToHandler[opcode]) {
                            console.warn(`[pochacoding] duplicate opcode ${opcode} from feature ${feature.id}`);
                        }
                        this.opcodeToHandler[opcode] = handler;
                    }
                }
                // lifecycle
                // PROJECT_RUN_START fires before hats
                let clearedThisRun = false;
                runtime.on('PROJECT_RUN_START', () => {
                    clearedThisRun = false;
                    for (const f of this.features)
                        f.onProjectRunStart?.();
                });
                runtime.on('PROJECT_STOP_ALL', () => {
                    // Do not reset clearedThisRun here; stopping targets during scene changes
                    // should not cause a re-clear on next when-flag for a single target.
                    for (const f of this.features)
                        f.onProjectStopAll?.();
                });
                // Intercept green-flag start to guarantee pre-hat clearing
                const originalStartHats = runtime.startHats?.bind(runtime);
                if (originalStartHats) {
                    runtime.startHats = (hat, ...args) => {
                        if (hat === 'event_whenflagclicked' && !clearedThisRun) {
                            for (const f of this.features)
                                f.onBeforeGreenFlag?.();
                            clearedThisRun = true;
                        }
                        return originalStartHats(hat, ...args);
                    };
                }
                // tick loop ~60fps
                this.timer = setInterval(() => this.tick(), 16);
            }
            tick() {
                // Tick order: movement first, then attachment. Ensure jump runs before grab.
                for (const f of this.features)
                    f.tick?.();
            }
            // Debug helpers
            debugScenes() {
                const scenes = this.features.find((f) => f.debugLogSceneAssignments);
                return scenes?.debugLogSceneAssignments?.();
            }
            getInfo() {
                const blocks = this.features.flatMap((f) => [
                    // Section header label for each feature
                    {
                        blockType: Scratch.BlockType.LABEL,
                        text: `${f.displayName}`
                    },
                    ...f.getBlocks()
                ]);
                const mergedMenus = {};
                for (const f of this.features) {
                    const menus = f.getMenus?.();
                    if (!menus)
                        continue;
                    for (const [name, def] of Object.entries(menus)) {
                        if (!mergedMenus[name])
                            mergedMenus[name] = def;
                    }
                }
                return {
                    id: 'Pochacoding',
                    name: 'Pochacoding',
                    blocks,
                    menus: mergedMenus
                };
            }
        }
        const ext = new PochacodingExtension();
        // Proxy to dispatch opcodes to handlers to satisfy Scratch's expectations
        const handlerProxy = new Proxy(ext, {
            get(target, prop) {
                if (prop in target)
                    return target[prop];
                const handler = ext.opcodeToHandler?.[String(prop)];
                if (handler)
                    return handler;
                return undefined;
            }
        });
        Scratch.extensions.register(handlerProxy);
        Scratch.PochacodingExt = ext;
        globalThis.PochacodingExt = ext;
    })(Scratch);

})();
//# sourceMappingURL=pochacoding.js.map
