const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

(async () => {
  const root = path.resolve(__dirname, "../..");
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const files = { "/planner/": ["planner/index.html", "text/html"], "/foxchasetrading-fox-only.jpg": ["foxchasetrading-fox-only.jpg", "image/jpeg"], "/foxchase-favicon.png": ["foxchase-favicon.png", "image/png"] };
    if (!files[pathname]) { res.writeHead(404); res.end(); return; }
    try {
      res.setHeader("Content-Type", files[pathname][1]);
      res.end(await readFile(path.join(root, files[pathname][0])));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage({viewport:{width:1360,height:960}});
    const errors=[];
    page.on("pageerror", err => errors.push(err.message));
    await page.goto("http://127.0.0.1:"+server.address().port+"/planner/",{waitUntil:"load"});
    const text = id => page.locator("#"+id).textContent();
    const fill = (id,value) => page.locator("#"+id).fill(value);
    async function layout(width,height,mode) {
      await page.setViewportSize({width,height});
      const panel = page.locator("#"+mode+"-panel");
      assert.equal(await panel.isVisible(),true);
      const overflow = await page.evaluate(() => ({
        page:document.documentElement.scrollWidth>innerWidth,
        clipped:[...document.querySelectorAll("#planner-app input, #planner-app select, #planner-app button")].filter(el => {
          if (!el.getClientRects().length) return false;
          const r=el.getBoundingClientRect();
          return r.left < -1 || r.right > innerWidth+1;
        }).map(el=>el.id || el.textContent)
      }));
      assert.equal(overflow.page,false,JSON.stringify({width,mode,overflow}));
      assert.deepEqual(overflow.clipped,[],JSON.stringify({width,mode,overflow}));
      await page.screenshot({path:"planner-"+mode+"-"+width+".png",fullPage:true});
    }
    assert.equal(await text("recommendedContracts"),"36");
    await layout(1360,960,"long");
    await page.locator('[data-symbol="SPX"]').click();
    assert.equal(await text("recommendedContracts"),"3");
    await page.locator('[data-grade="A+"]').click();
    assert.equal(await text("recommendedContracts"),"6");
    assert.equal(await page.locator('[data-symbol="SPX"]').evaluate(el=>el.classList.contains("active")),true);
    await page.locator("#short-mode").click();
    assert.equal(await text("shortQty"),"1");
    assert.equal(await page.locator("#shortFee").inputValue(),"1.20");
    assert.equal(await text("shortFees"),"$4.80");
    assert.equal(await page.locator("#long-panel").isVisible(),false);
    await fill("shortEquity","500000"); await fill("shortWidth","25");
    assert.equal(await text("shortQty"),"4");
    assert.equal(await text("shortTotalLoss"),"$9,419.20");
    await page.locator("#shortStrategy").selectOption("call");
    assert.equal(await text("shortQty"),"4");
    await page.locator("#shortStrategy").selectOption("condor");
    await fill("shortCallWidth","30");
    assert.equal(await text("shortQty"),"3");
    assert.equal(await text("shortTotalLoss"),"$8,578.80");
    assert.equal(await text("shortFees"),"$28.80");
    await fill("shortSpot","7352"); await fill("shortEM","32");
    assert.equal(await text("shortPutStrikes"),"7,255 / 7,230");
    assert.equal(await text("shortCallStrikes"),"7,450 / 7,480");
    await layout(1360,960,"short");
    await fill("shortBP","0"); assert.equal(await text("shortQty"),"0");
    await fill("shortCredit",""); assert.equal(await text("shortQty"),"—");
    await page.locator("#long-mode").click();
    assert.equal(await text("recommendedContracts"),"6");
    assert.equal(await page.locator("#atmPremium").inputValue(),"12.50");
    await layout(390,844,"long");
    await page.locator("#short-mode").click();
    assert.equal(await page.locator("#shortCredit").inputValue(),"");
    await fill("shortCredit","1.5"); await fill("shortBP","");
    await layout(390,844,"short");
    await layout(320,720,"short");
    assert.deepEqual(errors,[]);
    console.log("PASS: desktop, mobile and narrow mobile browser rendering, layout bounds, inputs, strategy switching and retained state; no page errors.");
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
