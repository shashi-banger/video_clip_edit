import puppeteer from 'puppeteer';

const M3U8_URL = 'https://recorder-cf.dev.eka.amagi.tv/amg76989/recordings/61262803-a0dd-420d-ab82-d0c11d92e841/playlists/main.m3u8';

(async () => {
  console.log('Starting PTS detection test...');
  console.log('M3U8 URL:', M3U8_URL);
  console.log('');

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page = await browser.newPage();

  // Enable console logging from the page
  page.on('console', msg => {
    const text = msg.text();
    if (text.includes('PTS_TEST:')) {
      console.log(text.replace('PTS_TEST: ', ''));
    }
  });

  // Create a simple HTML page with HLS.js
  await page.setContent(`
    <!DOCTYPE html>
    <html>
    <head>
      <script src="https://cdn.jsdelivr.net/npm/hls.js@latest"></script>
    </head>
    <body>
      <video id="video" muted></video>
      <script>
        const video = document.getElementById('video');
        const m3u8Url = '${M3U8_URL}';

        console.log('PTS_TEST: Initializing HLS.js...');

        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            maxBufferLength: 30,
          });

          // Listen for INIT_PTS_FOUND event
          hls.on(Hls.Events.INIT_PTS_FOUND, (event, data) => {
            console.log('PTS_TEST: ========================================');
            console.log('PTS_TEST: INIT_PTS_FOUND EVENT RECEIVED!');
            console.log('PTS_TEST: ========================================');
            console.log('PTS_TEST: ');
            console.log('PTS_TEST: Raw PTS (timescale units):', data.initPTS);
            console.log('PTS_TEST: Timescale:', data.timescale);
            console.log('PTS_TEST: ');

            if (data.initPTS !== undefined && data.timescale) {
              const ptsSeconds = data.initPTS / data.timescale;
              console.log('PTS_TEST: Converted to seconds:', ptsSeconds);
              console.log('PTS_TEST: Formula:', data.initPTS, '/', data.timescale, '=', ptsSeconds);
            }

            console.log('PTS_TEST: ');
            console.log('PTS_TEST: Full data object:');
            console.log('PTS_TEST:', JSON.stringify(data, null, 2));
            console.log('PTS_TEST: ');
            console.log('PTS_TEST: ========================================');

            // Signal completion
            window.ptsDetected = true;
          });

          // Listen for LEVEL_LOADED event as fallback
          hls.on(Hls.Events.LEVEL_LOADED, (event, data) => {
            if (!window.ptsDetected && data.details && data.details.fragments.length > 0) {
              const firstFragment = data.details.fragments[0];
              console.log('PTS_TEST: ========================================');
              console.log('PTS_TEST: LEVEL_LOADED EVENT (Fallback)');
              console.log('PTS_TEST: ========================================');
              console.log('PTS_TEST: ');
              console.log('PTS_TEST: First fragment start:', firstFragment.start);
              console.log('PTS_TEST: First fragment startPTS:', firstFragment.startPTS);
              console.log('PTS_TEST: First fragment startDTS:', firstFragment.startDTS);
              console.log('PTS_TEST: First fragment duration:', firstFragment.duration);
              console.log('PTS_TEST: PTSKnown:', data.details.PTSKnown);
              console.log('PTS_TEST: ');
              console.log('PTS_TEST: ========================================');
            }
          });

          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            console.log('PTS_TEST: Manifest parsed, duration:', video.duration);
          });

          hls.on(Hls.Events.ERROR, (event, data) => {
            if (data.fatal) {
              console.log('PTS_TEST: FATAL ERROR:', data.type, data.details);
              window.fatalError = true;
            }
          });

          // Load the source
          hls.loadSource(m3u8Url);
          hls.attachMedia(video);

        } else {
          console.log('PTS_TEST: HLS.js is not supported in this environment');
          window.notSupported = true;
        }
      </script>
    </body>
    </html>
  `);

  // Wait for PTS detection or timeout
  console.log('Waiting for PTS detection...');
  console.log('');

  await page.waitForFunction(
    () => window.ptsDetected || window.fatalError || window.notSupported,
    { timeout: 30000 }
  ).catch(() => {
    console.log('PTS_TEST: Timeout - INIT_PTS_FOUND event did not fire within 30 seconds');
  });

  // Wait a bit more to ensure all console logs are captured
  await new Promise(resolve => setTimeout(resolve, 2000));

  console.log('');
  console.log('Test complete. Closing browser...');

  await browser.close();
})();
