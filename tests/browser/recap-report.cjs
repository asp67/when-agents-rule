// Optional browser regression. Uses local files and synthetic results only.
// Set WAR_PLAYWRIGHT_PATH or WAR_CHROME_PATH if needed.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.WAR_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(__dirname,'../..');
const server=require('../../serve.cjs').createServer(root);

(async()=>{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    const out=fs.mkdtempSync(path.join(os.tmpdir(),'war-report-'));
    let browser;
    try {
        browser=await chromium.launch(process.env.WAR_CHROME_PATH ? {executablePath:process.env.WAR_CHROME_PATH} : {});
        const source=await browser.newPage(), offline=await browser.newPage();
        const errors=[];
        for (const page of [source,offline]) {
            page.setDefaultTimeout(5000);
            page.on('pageerror',e=>errors.push(String(e)));
            page.on('console',m=>{ if(m.type()==='error')errors.push(m.text()); });
        }
        await offline.route(/^https?:/,r=>{errors.push(r.request().url());r.abort();});
        await source.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:`<!doctype html>
            <meta charset="utf-8"><link rel="stylesheet" href="/css/styles.css">
            <script>const getUiLang=()=>document.documentElement.lang;</script>
            <script src="/js/eval/recap-report.js"></script><script src="/js/eval/recap.js"></script>
            <body><div class="bf-body" style="height:600px"></div>`}));
        await source.goto(base+'/fixture');
        const read=()=>Array.from(document.querySelectorAll('.wr-choice,.wr-side,.wr-group td,.wr-rounds td'),
            el=>[el.textContent,el.getAttribute('aria-description')]);
        const filename=path.join(out,'comparison.html');
        for (const [index,lang] of ['en','de','es','zh'].entries()) {
            const count=index%2?2:4;
            await source.evaluate(({lang,count})=>{
                document.documentElement.lang=lang;
                const models=Array.from({length:count},(_,seat)=>({
                    name:seat?'Model '+seat+' Long name for narrow screens':'A & B </script><img src=x onerror=alert(1)>',
                    matches:2, firsts:0, history:[1,2].map(round=>({round,seat,rank:seat+1,
                        scores:{grounding:round===1?98:87-seat,macro:0,tactical:null,spatial:67,strategy:62}}))
                }));
                const matches=[1,2].map(round=>({round,difficulty:round===1?'easy':'hard',
                    mapSeed:round===1?'excluded-map':'included-map',scale:'v4.1'}));
                document.querySelector('.bf-body').innerHTML=WarRecap.series({
                    escapeHtml:s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
                },{seed:'seed <example>',pooled:{models},matches});
                WarRecap.mount(document.querySelector('.bf-body'));
            },{lang,count});
            const view=(page,key)=>page.locator('.wr-nav [data-view="'+key+'"]');
            if(count===4) {
                assert.ok(await source.locator('.wr-group').isVisible());
                assert.ok(await source.locator('.wr-pick').isHidden());
                await view(source,'overview').click();
            }
            const picks=source.locator('.wr-pick select');
            await picks.first().selectOption(String(count-1));
            if(count===4) await picks.last().selectOption('0');
            if(count===4) await source.locator('[data-level=hard]').click();
            else await source.locator('.wr-filter select').selectOption('hard');
            const scope=await source.locator('.wr-levels [aria-pressed=true],.wr-filter option:checked').textContent();
            assert.equal(await view(source,'overview').getAttribute('aria-pressed'),'true');
            await view(source,'rounds').click();
            assert.ok(await source.locator('.wr-rounds tbody').isVisible());
            assert.ok(await source.locator('.wr-scores').isHidden());
            assert.equal(await picks.first().inputValue(),String(count-1));
            const before=await source.evaluate(read);
            const [file]=await Promise.all([source.waitForEvent('download'), source.locator('.wr-download').click()]);
            assert.match(file.suggestedFilename(),/^war-series-[\p{L}\p{N}._-]+\.html$/u);
            await file.saveAs(filename);
            await offline.goto(pathToFileURL(filename).href);
            assert.deepEqual(await offline.evaluate(read),before);
            assert.equal(await offline.locator('html').getAttribute('lang'),lang);
            assert.equal(await offline.locator('.wr-scope').textContent(),scope);
            assert.equal(await offline.locator('select,button:not(.wr-nav button),img,[onclick],[data-models],[data-x]').count(),0);
            assert.ok(!(await offline.content()).includes('excluded-map'));
            assert.equal(await offline.locator('.wr-axis').count(),5);
            await view(offline,'rounds').click();
            assert.ok(await offline.locator('.wr-rounds tbody').isVisible());
            await view(offline,'overview').click();
            assert.equal(await offline.locator('.wr-rounds tbody tr').count(),1);
            for (const width of [1200,390]) {
                await offline.setViewportSize({width,height:844});
                // Keep the pointer clear while scrolling to test keyboard dismissal.
                await offline.mouse.move(1,1);
                const side=offline.locator('.wr-side').last();
                await side.scrollIntoViewIfNeeded();
                await side.focus();
                assert.equal(await offline.locator('.wr-tooltip').textContent(),await side.getAttribute('aria-description'));
                await offline.keyboard.press('Escape');
                await side.blur();
                assert.equal(await offline.locator('.wr-tooltip').count(),0);
                assert.ok(await offline.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
                if(width===390) {
                    const pick=await offline.locator('.wr-pick').boundingBox();
                    assert.ok(pick.y>=-1 && pick.y+pick.height<=(await side.boundingBox()).y);
                }
            }
            assert.deepEqual(errors,[]);
        }
        await source.evaluate(()=>{
            document.documentElement.lang='en';
            const turns=[{turn:57,sec:121,homeThreat:{targets:[{type:'house',x:123,z:321}]},
                prompt:'PRIVATE-TRANSCRIPT'}, {turn:58,sec:129}];
            const seats=['left','right'].map((id,seat)=>({id,seat,decisions:2,
                grounding:{rated:2,okNonWait:1,errors:[{turn:57,code:'cannotAfford'}]},
                macro:{},spatial:{},efficiency:{},tactical:{judged:true,episodes:1,
                    list:[{kind:'attack',decision:1,turn:57,decisions:1,answer:{decision:2,turn:58,action:'move_units'}}]}}));
            const ledger={results:{ranking:[]},profile:()=>({seats}),seats:new Map([['left',{turns}]])};
            document.querySelector('.bf-body').innerHTML=WarRecap.html({escapeHtml:String},ledger);
            WarRecap.mount(document.querySelector('.bf-body'));
        });
        const [file]=await Promise.all([source.waitForEvent('download'),source.locator('.wr-download').click()]);
        const matchPath=path.join(out,'match.html');
        await file.saveAs(matchPath);
        await offline.goto(pathToFileURL(matchPath).href);
        assert.deepEqual(await offline.evaluate(read),await source.evaluate(read));
        assert.ok(await offline.locator('.wr-pressure').isHidden());
        await offline.locator('.wr-nav [data-view=pressure]').click();
        assert.ok(await offline.locator('.wr-pressure').isVisible());
        await offline.emulateMedia({media:'print'});
        assert.ok(await offline.locator('.wr-scores').isVisible());
        assert.ok(await offline.locator('.wr-nav').isHidden());
        assert.deepEqual(await offline.locator('.wr-pressure .wr-turn').allTextContents(),['Turn 57','Turn 58']);
        assert.doesNotMatch(await offline.content(),/PRIVATE-TRANSCRIPT|Select a turn|openRecap|data-models|data-x=/);
        assert.deepEqual(errors,[]);
        // Only a match summary has the player cards and the timeline.
        await source.evaluate(()=>{
            const body=document.querySelector('.bf-body');
            const recap=body.querySelector('.war-recap');
            body.className='summary-content';
            body.innerHTML='<div id="summaryProfile"><div class="bf-share">Chart</div></div>'+
                '<section id="summarySeatsSection">Players</section><div id="summaryChart">Timeline</div>';
            const profile=body.querySelector('#summaryProfile');
            profile.prepend(recap);
            WarRecap.mount(profile);
        });
        const first=source.locator('.wr-nav button').first();
        assert.equal(await first.getAttribute('data-view'),'players');
        assert.equal(await first.getAttribute('aria-pressed'),'true');
        assert.ok(await source.locator('#summaryChart').isVisible());
        assert.ok(await source.locator('.bf-share').isHidden());
        await source.locator('.wr-nav [data-view=share]').click();
        assert.ok(await source.locator('#summarySeatsSection').isHidden());
        assert.ok(await source.locator('.bf-share').isVisible());
        await source.evaluate(()=>{
            const profile=document.querySelector('#summaryProfile');
            const state=WarRecap.remember(profile);
            profile.innerHTML=profile.innerHTML;
            WarRecap.mount(profile,state);
        });
        assert.equal(await source.locator('.wr-nav [data-view=share]').getAttribute('aria-pressed'),'true');
        await first.click();
        assert.ok(await source.locator('#summarySeatsSection').isVisible());
        assert.deepEqual(errors,[]);
        console.log('Offline report checks passed in four languages.');
    } finally {
        if(browser) await browser.close();
        server.close();
        fs.rmSync(path.join(out,'comparison.html'),{force:true});
        fs.rmSync(path.join(out,'match.html'),{force:true});
        fs.rmdirSync(out);
    }
})().catch(err=>{console.error(err);process.exitCode=1;});
