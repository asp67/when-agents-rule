// The same evidence check runs before recording an order and when rescoring
// older transcripts. Only prices and prerequisites from the seat's own view
// count. Never substitute the rules or prices of the currently loaded match.
(function (root) {
    const types=['food','wood','stone','gold'];
    const spending=new Set(['train_unit','research_tech','upgrade_age','build_structure']);
    function listed(st,action,p,includeBlocked=false) {
        if (action==='upgrade_age') {
            const ep=st.epoch;
            return ep?.nextEpoch && ep.upgradeInProgress===null ? ep.nextEpochCost : null;
        }
        let items, wanted;
        if (action==='train_unit') {
            wanted=p.unitType;
            items=[];
            for (const byAge of Object.values(st.units?.trainable || {})) {
                for (const list of Object.values(byAge || {})) if (Array.isArray(list)) items.push(...list);
            }
        } else if (action==='research_tech') {
            wanted=p.techId;
            items=st.research?.available;
        } else if (action==='build_structure') {
            wanted=p.buildingType;
            items=st.buildings?.buildable;
        }
        if (!wanted || !Array.isArray(items)) return null;
        const matches=items.filter(v=>(v?.id ?? v?.type)===wanted && (includeBlocked || !v?.blockedBy?.length));
        const item=matches.length===1 ? matches[0] : null;
        return item?.cost;
    }
    function budget(st,action,params,prior) {
        // Even a blocked menu entry supplies a price. It can prove a
        // shortfall but cannot establish that the order was available.
        const price=listed(st,action,params,true);
        if (!price || !st.resources) return null;
        const stock={...st.resources};
        const amount=n=>Number.isFinite(n) && n>=0;
        function debit(cost) {
            if (!cost || !types.every(k=>amount(cost[k]) && amount(stock[k]) && stock[k]>=cost[k])) return false;
            for (const k of types) stock[k]-=cost[k];
            return true;
        }
        for (const order of prior) {
            if (order?.ok===false || !spending.has(order?.action)) continue;
            if (!debit(listed(st,order.action,order.params || {}))) return null;
        }
        if (!types.every(k=>amount(price[k]) && amount(stock[k]))) return null;
        const resource=types.find(k=>stock[k]<price[k]);
        return resource ? {resource,available:stock[resource],required:price[resource]}
            : {affordable:!!listed(st,action,params)};
    }
    const affordable=(...args)=>budget(...args)?.affordable===true;

    // A snapshot can prove an idle engineer was available. Silence about
    // a unit's task cannot. An earlier order may have committed that unit.
    function engineerAvailable(st,action,params,prior) {
        const site=p=>['trebuchet','trebuchet_advanced'].includes(p?.buildingType);
        if (!(action==='build_structure' && site(params)) && action!=='repair_building') return false;
        if (prior.some(c=>c.ok!==false && (
            (c.action==='build_structure' && site(c.params)) ||
            ['repair_building','attack_target','move_units','explore','delete_unit'].includes(c.action)))) return false;
        return Array.isArray(st.friendlyUnits) && st.friendlyUnits.some(u=>
            u?.type==='engineer' && u.action==='idle' && Number.isFinite(u.healthPct) && u.healthPct>0);
    }
    const api={affordable,budget,engineerAvailable};
    if (typeof module!=='undefined' && module.exports) module.exports=api;
    else root.WarSnapshot=api;
})(typeof window==='undefined'?globalThis:window);
