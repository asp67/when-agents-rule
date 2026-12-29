// Input handling for mouse interactions
class InputManager {
    constructor(renderer, game) {
        this.renderer = renderer;
        this.game = game;
        this.isDragging = false;
        this.isRightDragging = false;
        this.dragStartX = 0;
        this.dragStartY = 0;
        this.dragEndX = 0;
        this.dragEndY = 0;
        this.hasDragged = false;
        this.hasRightDragged = false;
        this.dragThreshold = 5;
        this.mouseDownPos = { x: 0, y: 0 };

        this.init();
    }

    init() {
        const canvas = this.renderer.renderer.domElement;

        canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
        window.addEventListener('mousemove', (e) => {
            if(e.target===canvas || this.isDragging || this.isRightDragging) this.onMouseMove(e);
        });
        window.addEventListener('mouseup', (e) => {
            try { if(e.target===canvas) this.onMouseUp(e); }
            finally { this.cancelGesture(); }
        });
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        // Touch gestures belong to the renderer in BOTH modes. It forwards only
        // completed taps/holds here, with an explicit button and release position.
    }

    cancelGesture() {
        this.isDragging=false;
        this.isRightDragging=false;
        this.hasDragged=false;
        this.hasRightDragged=false;
        this.pressed=null;
        this.renderer.hideSelectionBox();
        this.hideCoordFlag();
    }

    // Watching: show what was clicked, a unit, a building or a resource, and let the camera go
    // with it. Nothing under the pointer closes the card. (b1541: this was Game.spectatorPick,
    // which compared the pointer with the one point each thing stands on.)
    inspect(hit) {
        const game=this.game, ent=hit && hit.ent, unit=hit && hit.kind==='unit', building=hit && hit.kind==='building';
        const analyzer=document.getElementById('analyzeScreen');
        if(analyzer && analyzer.classList.contains('active')) return;   // picks for itself (anPickAt)
        game._clearSpectatorSelection();
        if(unit) ent.selected=true;
        if(building) game.selectedBuilding=ent;
        game._camFollow=unit ? {kind:'units',units:[ent]} : building ? {kind:'ent',ent} : null;
        if(hit && !unit && !building) game.ui.updateUnitInfo(null,null,ent);
        else game.ui.updateUnitInfo(unit ? ent : null,building ? ent : null);
    }

    // What a right click can be about, for the units chosen now: an enemy in sight; for workers
    // something of one's own to build or mend, a field, a resource.
    orderable(ent, kind) {
        const chosen=this.renderer.selectedUnits || [], fog=this.game.fogOfWar;
        const hands=chosen.filter(u=>u && u.owner==='player' && (u.type==='worker' || u.type==='engineer'));
        if(fog && !fog.isPositionVisible(ent.x,ent.z)) return false;
        if(kind==='node') return ent.amount>0 && hands.some(u=>u.type==='worker');
        if(ent.owner!=='player') return ent.owner!==undefined;
        const worn=ent.underConstruction || ent.health<ent.maxHealth;
        if(kind==='unit') return hands.length>0 && ent.unitType==='siege' && worn;
        return hands.length>0 && worn || ent.type==='farm' && hands.some(u=>u.type==='worker');
    }

    touchAction(clientX,clientY,command=false) {
        if(this.game.spectatorMode) return;
        const bounds=this.renderer.renderer.domElement.getBoundingClientRect();
        if(clientX<bounds.left || clientX>bounds.right || clientY<bounds.top || clientY>bounds.bottom) return;
        const event={clientX,clientY,button:command?2:0,fromTouch:true};
        this.cancelGesture();
        this.onMouseDown(event);
        try { this.onMouseUp(event); } finally { this.cancelGesture(); }
    }

    onMouseDown(event) {
        if(!event.fromTouch && Date.now()<(this.renderer._ignoreMouseUntil||0)) return;
        this.cancelGesture();
        // Spectator/arena: no unit selection or commands — don't start a drag-select
        // (camera pan/rotate/zoom is handled separately by the renderer). Right-click,
        // though, drops a coordinate flag so the spectator can read off map positions
        // (handy for giving models coordinate-based advice). Held until release.
        if (this.game.spectatorMode) {
            if (event.button === 2) this.showCoordFlag(event.clientX, event.clientY);
            return;
        }
        // Skip middle-mouse-button - let Renderer handle camera rotation
        if (event.button === 1 || (event.button===0 && this.renderer.panMode && !event.fromTouch)) return;

        const rect = this.renderer.renderer.domElement.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        if (event.button === 0) { // Left click - select
            this.isDragging = true;
            this.dragStartX = x;
            this.dragStartY = y;
            this.dragEndX = x;
            this.dragEndY = y;
            this.hasDragged = false;
            this.mouseDownPos = { x: event.clientX, y: event.clientY };
            // At the press: by the release somebody walking has walked on.
            this.pressed = this.renderer.pickAt(event.clientX, event.clientY, { for: 'own', touch: event.fromTouch,
                want: (ent, kind) => kind !== 'node' && ent.owner === 'player' });
        } else if (event.button === 2) { // Right click - move/attack
            // Reset left-click state so it doesn't interfere with right-click
            this.isDragging = false;
            this.isRightDragging = true;
            this.mouseDownPos = { x: event.clientX, y: event.clientY };
            this.hasRightDragged = false;
            if (!this.renderer.isPlacingBuilding) this.pressed = this.renderer.pickAt(event.clientX, event.clientY,
                { for: 'order', touch: event.fromTouch, want: (ent, kind) => this.orderable(ent, kind) });
        }
    }

    // Spectator helper: a small flag near the cursor showing the world (x, z) under
    // it, shown while right-click is held so the spectator can read map coordinates.
    showCoordFlag(clientX, clientY) {
        if (!this._coordFlag) {
            const el = document.createElement('div');
            el.className = 'coord-flag';
            el.style.display = 'none';
            document.body.appendChild(el);
            this._coordFlag = el;
        }
        const flag = this._coordFlag;
        const world = this.renderer.getWorldPositionFromScreen(clientX, clientY);
        if (!world) {
            flag.textContent = `🚩 ${t('cf.offMap')}`;
        } else {
            // The lit ground is every player's sight UNIONed and never fades, so it
            // can't tell you who KNOWS this spot — spell that out per player, since
            // node knowledge is exactly what a model's harvest/assign choices run on.
            // One row per knower, each wearing its SEAT badge: civ names alone are
            // ambiguous the moment two players field the same civilization.
            const d = this.game.discoveryAt ? this.game.discoveryAt(world.x, world.z) : null;
            const ui = this.game.ui;
            const civLabel = (civ) => {
                const k = 'civ.' + civ + '.name';
                return (typeof t === 'function' && t(k) !== k) ? t(k) : civ;
            };
            // What a recorded match says is here is a line of a file in the analyzer: its
            // civilization and resource names are shown as text, whatever they hold (b1281).
            const safe = v => (ui && ui.escapeHtml) ? ui.escapeHtml(v) : String(v == null ? '' : v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
            // discoveryAt reports WHAT is here (kind + resource type); the wording is
            // the UI's job, in the UI language — this flag is spectator furniture, not
            // part of the model-facing log.
            const whatLabel = (d && d.kind === 'node')
                ? t('cf.node', { res: safe(t('res.' + d.res)) })
                : t('cf.ground');
            // Both coordinate systems on one line: the tile is what explore() takes
            // and what map.exploration is keyed by, the raw position is what every
            // other action wants. Reading a spot off the map should answer both
            // without the spectator converting between them by hand.
            const tile = this.game.tileLabelAt ? this.game.tileLabelAt(world.x, world.z) : null;
            let html = `<span class="cf-pos">🚩 ${tile ? tile + ' / ' : ''}${Math.round(world.x)}, ${Math.round(world.z)}</span>`;
            if (d) {
                if (d.knowers.length) {
                    html += `<span class="cf-head">${whatLabel} — ${t('cf.discoveredBy')}</span>`;
                    html += d.knowers.map(k =>
                        `<span class="cf-row">${(ui && ui.teamDotHtml) ? ui.teamDotHtml(k.seat, 11) : ''}${safe(civLabel(k.civ))}</span>`
                    ).join('');
                } else {
                    html += `<span class="cf-head">${whatLabel} — ${t('cf.undiscovered')}</span>`;
                }
            }
            flag.innerHTML = html;
        }
        flag.style.left = (clientX + 14) + 'px';
        flag.style.top = (clientY - 12) + 'px';
        flag.style.display = 'block';
    }

    hideCoordFlag() {
        if (this._coordFlag) this._coordFlag.style.display = 'none';
    }

    onMouseMove(event) {
        if(this.game.spectatorMode) {
            if(this.isDragging || this.isRightDragging) this.cancelGesture();
            if(this._coordFlag && this._coordFlag.style.display!=='none') this.showCoordFlag(event.clientX,event.clientY);
            return;
        }
        const rect = this.renderer.renderer.domElement.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        // Update building placement preview if placing
        if (this.renderer.isPlacingBuilding) {
            const worldPos = this.renderer.getWorldPositionFromScreen(event.clientX, event.clientY);
            if (worldPos) {
                this.renderer.updateBuildingPreview(worldPos.x, worldPos.z);
            }
        }

        if (this.isDragging) {
            this.dragEndX = x;
            this.dragEndY = y;

            const dx = Math.abs(x - this.dragStartX);
            const dy = Math.abs(y - this.dragStartY);

            if (Math.hypot(dx,dy) >= this.dragThreshold) {
                this.hasDragged = true;
                this.renderer.showSelectionBox(
                    this.dragStartX, this.dragStartY,
                    this.dragEndX, this.dragEndY
                );
            }
        }

        if (this.isRightDragging) {
            const dx = Math.abs(event.clientX - this.mouseDownPos.x);
            const dy = Math.abs(event.clientY - this.mouseDownPos.y);
            if (Math.hypot(dx,dy) >= this.dragThreshold) {
                this.hasRightDragged = true;
                this.game.ui.closeFormationPicker?.();
            }
        }
    }

    onMouseUp(event) {
        if(!event.fromTouch && Date.now()<(this.renderer._ignoreMouseUntil||0)) { this.cancelGesture(); return; }
        // In spectator mode, disable all interactions (selection, movement, building)
        if (this.game.spectatorMode) {
            this.cancelGesture();
            return;
        }
        if(event.button===1) return;
        // Measure the release too: a browser can coalesce the final mousemove.
        if(this.isDragging || this.isRightDragging) this.onMouseMove(event);

        if (this.isDragging && !this.hasDragged) {
            // Single click - the unit or building of one's own that was under the pointer
            const hit = this.pressed;
            if (hit && hit.kind === 'unit') this.game.selectUnit(hit.ent);
            else if (hit) this.game.selectBuilding(hit.ent);
            else {
                // Clicked on empty ground - deselect all
                this.renderer.deselectAll();
                this.game.updateUnitInfo(null, null);
            }
        } else if (this.isDragging && this.hasDragged) {
            // Box selection in SCREEN space: a unit is selected when its projected
            // position falls inside the rectangle the player actually drew — which
            // holds under any camera rotation/tilt. (The old test built a world
            // X/Z bounding box from the two projected corners, which only matched
            // the drawn rectangle at the default camera orientation.)
            const minSX = Math.min(this.dragStartX, this.dragEndX);
            const maxSX = Math.max(this.dragStartX, this.dragEndX);
            const minSY = Math.min(this.dragStartY, this.dragEndY);
            const maxSY = Math.max(this.dragStartY, this.dragEndY);

            const selected = this.renderer.units.filter(unit => {
                if (unit.owner !== 'player') return false;
                // Project at torso height so the test matches the visible body,
                // not the spot on the ground under it.
                const p = this.renderer.worldToScreen(unit.x, 1.0, unit.z);
                return p && p.x >= minSX && p.x <= maxSX && p.y >= minSY && p.y <= maxSY;
            });

            if (selected.length > 0) {
                this.renderer.selectMultipleUnits(selected);
                this.game.updateUnitInfo(selected[0], null);
            } else {
                // No player units in box - deselect
                this.renderer.deselectAll();
                this.game.updateUnitInfo(null, null);
            }
        }

        if (this.isRightDragging && !this.hasRightDragged) {
            // If placing building, confirm placement
            if (this.renderer.isPlacingBuilding) {
                const worldPos = this.renderer.getWorldPositionFromScreen(event.clientX, event.clientY);
                if (worldPos) {
                    // Fix 2: Allow building in explored areas (not just visible)
                    if (this.game.fogOfWar && !this.game.fogOfWar.isPositionVisible(worldPos.x, worldPos.z)) {
                        this.game.ui.showErrorMessage(t('msg.fogBuild'));
                        this.game.cancelBuildingPlacement();
                        return;
                    }
                    this.game.confirmBuildingPlacement(worldPos.x, worldPos.z);
                } else {
                    this.game.cancelBuildingPlacement();
                }
                return;
            }

            // Right click - move or attack. What is under the pointer is meant itself; on open
            // ground, whatever stands close to that spot.
            const meant = this.pressed;
            const worldPos = meant ? { x: meant.ent.x, z: meant.ent.z } : this.renderer.getWorldPositionFromScreen(event.clientX, event.clientY);
            if (worldPos) {
                const hit = meant ? { units: meant.kind === 'unit' ? [meant.ent] : [], buildings: meant.kind === 'building' ? [meant.ent] : [], hidden: false } : {
                    units: this.renderer.getUnitsAtPosition(worldPos.x, worldPos.z, 4),
                    buildings: this.renderer.getBuildingsAtPosition(worldPos.x, worldPos.z, 7),
                    hidden: this.game.fogOfWar && !this.game.fogOfWar.isPositionVisible(worldPos.x, worldPos.z)
                };
                this.game.ui.choosePlayerFormation(event, (formation, units) =>
                    this.issueWorldCommand(worldPos, event, formation, units, hit));
            }
        }

        this.isDragging = false;
        this.isRightDragging = false;
        this.renderer.hideSelectionBox();
    }
    issueWorldCommand(worldPos, event, formation, orderedUnits, hit) {
        // Workers selected + right-click on one of YOUR buildings => send them
        // to finish its construction or repair it if it's damaged.
        const distance = o => Math.hypot(o.x-worldPos.x,o.z-worldPos.z);
        // Engineers too, for a trebuchet (b1110): they build it and mend it.
        const selWorkers = orderedUnits
            .filter(u => u && u.owner === 'player' && (u.type === 'worker' || u.type === 'engineer'));
        const ownBuilding=selWorkers.length?hit.buildings.filter(b=>b.owner==='player'&&b.health>0&&(b.underConstruction||b.health<b.maxHealth))
            // A trebuchet on wheels is repaired like a building (b1110).
            .concat((hit.units||[]).filter(u=>u.owner==='player'&&u.unitType==='siege'&&u.health>0&&u.health<u.maxHealth))
            // Engineers alone work only on trebuchets.
            .filter(b=>selWorkers.some(u=>u.type==='worker')||(typeof isTrebuchetBuilding==='function'&&isTrebuchetBuilding(b.type))||b.unitType==='siege')
            .sort((a,b)=>distance(a)-distance(b))[0]:null;
        const resource=selWorkers.some(u=>u.type==='worker')?this.game.findResourceNodeAtPosition?.(worldPos.x,worldPos.z):null;

        // Check if position is in undiscovered area
        const isUndiscovered = hit.hidden;

        const units = hit.units;

        // Check if clicking on enemy unit (attack) - only if visible
        const visibleNow = u => u.health > 0 && (!this.game.fogOfWar || this.game.fogOfWar.isPositionVisible(u.x, u.z));
        const enemyUnits = units.filter(u => u.owner !== 'player' && u.owner !== undefined && visibleNow(u)).sort((a,b)=>distance(a)-distance(b));

        // Check if clicking on enemy building (attack) - only if visible
        const enemyBuildings = hit.buildings
            .filter(b => b.owner !== 'player' && b.owner !== undefined && visibleNow(b) && !(typeof Game !== 'undefined' && Game.hiddenSite && Game.hiddenSite(b))).sort((a,b)=>distance(a)-distance(b));

        // Block attacking in undiscovered areas
        if (isUndiscovered && (enemyUnits.length > 0 || enemyBuildings.length > 0)) {
            return; // Can't attack in undiscovered areas
        }

        // Larger hit areas must not let a nearby object steal a more direct click.
        const candidates=[...enemyUnits,...enemyBuildings,ownBuilding,resource].filter(Boolean).sort((a,b)=>distance(a)-distance(b));
        const chosen=candidates[0];
        if(chosen&&chosen===ownBuilding) {
            const mode=this.game.assignWorkersToBuilding(selWorkers,ownBuilding);
            if(mode)this.game.sound?.notify('commandAction');
            if(mode==='building')this.game.ui.showInfoMessage(t('msg.assignBuild'));
            else if(mode==='repairing')this.game.ui.showInfoMessage(t('msg.assignRepair'));
        } else if(chosen&&chosen!==resource&&this.game.player.units.length>0) {
            this.game.attackTarget(chosen,formation,orderedUnits);
        } else {
            // Move units - allow movement into undiscovered areas
            this.game.moveUnits(worldPos.x, worldPos.z, formation, orderedUnits);

            // Move camera if clicking on edge of screen
            const rect = this.renderer.renderer.domElement.getBoundingClientRect();
            if (event.clientX - rect.left < 50) {
                this.renderer.moveCameraTo(worldPos.x - 10, worldPos.z);
            } else if (event.clientX - rect.left > rect.width - 50) {
                this.renderer.moveCameraTo(worldPos.x + 10, worldPos.z);
            }
            if (event.clientY - rect.top < 50) {
                this.renderer.moveCameraTo(worldPos.x, worldPos.z - 10);
            } else if (event.clientY - rect.top > rect.height - 50) {
                this.renderer.moveCameraTo(worldPos.x, worldPos.z + 10);
            }
        }
    }

}
