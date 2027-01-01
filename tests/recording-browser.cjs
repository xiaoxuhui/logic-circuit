const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
let pw;
try { pw = require('playwright'); }
catch { pw = require(path.resolve(path.dirname(process.execPath), '../node_modules/playwright')); }
process.env.PORT = '0';
const server = require('../scripts/serve.cjs');

(async () => {
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  const browser = await pw.chromium.launch({headless:true, executablePath:process.env.LOGIC_CHROMIUM});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    const buttons = page.locator('.record-screen');
    assert.equal(await buttons.count(), 6);
    const main = page.locator('.library .record-screen');
    const original = await page.evaluate(() => LogicApp.getState());
    // Isolate the system picker. Chromium encodes a changing test canvas with its real MediaRecorder.
    await page.evaluate(() => {
      navigator.mediaDevices.getDisplayMedia = async options => {
        window.options = options;
        if (window.cancelPicker) throw new DOMException('cancel', 'NotAllowedError');
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        const stream = canvas.captureStream(24);
        window.track = stream.getVideoTracks()[0];
        let t = 0;
        function paint() {
          context.fillStyle = ++t % 2 ? 'green' : 'blue';
          context.fillRect(0, 0, 300, 150);
          if (stream.active) requestAnimationFrame(paint);
        }
        paint();
        return stream;
      };
      window.cancelPicker = true;
    });
    await main.click();
    assert.equal(await main.getAttribute('aria-pressed'), 'false');
    await page.evaluate(() => window.cancelPicker = false);
    for (const external of [false, true]) {
      await main.click();
      await page.waitForFunction(() => document.querySelectorAll('.record-screen[aria-pressed=true]').length === 6);
      assert.equal(await page.evaluate(() => window.options.audio), false);
      await page.waitForTimeout(500);
      const download = page.waitForEvent('download', {timeout:5000});
      if (external) {
        await page.evaluate(() => { window.track.stop(); window.track.dispatchEvent(new Event('ended')); });
      } else {
        await page.locator('#domino-open').click();
        await page.locator('#domino-dialog .record-screen').click();
        await page.locator('#domino-close').click();
      }
      const file = await download;
      assert.match(file.suggestedFilename(), /\.(webm|mp4)$/);
      const bytes = fs.readFileSync(await file.path());
      assert.ok(bytes.length > 100);
      const dimensions = await page.evaluate(async data => {
        const video = document.createElement('video');
        video.muted = true;
        video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
        try {
          await video.play();
          return [video.videoWidth, video.videoHeight];
        } finally {
          video.pause();
          URL.revokeObjectURL(video.src);
        }
      }, bytes.toString('base64'));
      assert.deepEqual(dimensions, [300, 150]);
      assert.equal(await page.evaluate(() => window.track.readyState), 'ended');
      assert.equal(await main.getAttribute('aria-pressed'), 'false');
      assert.deepEqual(await page.evaluate(() => LogicApp.getState()), original);
    }
    await page.setViewportSize({width:390, height:844});
    for (const button of [main, page.locator('#domino-dialog .record-screen')]) {
      if (button !== main) await page.locator('#domino-open').click();
      await button.click({trial:true});
      const rect = await button.boundingBox();
      assert.ok(rect.x >= 0 && rect.x + rect.width <= 390);
    }
    assert.deepEqual(errors, []);
    console.log('PASS recording, cancellation, switching modes, native encoding, browser stop, mobile layout');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
