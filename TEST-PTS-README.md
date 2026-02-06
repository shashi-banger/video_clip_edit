# HLS PTS Offset Detection Test

This is a standalone Node.js script to test PTS (Presentation Timestamp) offset detection from an HLS m3u8 stream using HLS.js.

## Installation

1. Install dependencies:
```bash
npm install --save puppeteer
```

Or if you want to use the separate package.json:
```bash
npm install --package-lock-only -f package-test-pts.json
```

## Usage

Run the test script:
```bash
node test-pts.js
```

## What It Does

1. Launches a headless Chrome browser using Puppeteer
2. Loads HLS.js library from CDN
3. Attempts to load your m3u8 URL
4. Listens for the `INIT_PTS_FOUND` event which contains:
   - Raw PTS value (in timescale units)
   - Timescale (typically 90000 for MPEG-TS)
   - Calculated offset in seconds
5. Also listens to `LEVEL_LOADED` as a fallback to show fragment information

## Expected Output

If successful, you should see:
```
========================================
INIT_PTS_FOUND EVENT RECEIVED!
========================================

Raw PTS (timescale units): 6216210
Timescale: 90000

Converted to seconds: 69.069
Formula: 6216210 / 90000 = 69.069

Full data object:
{
  "initPTS": 6216210,
  "timescale": 90000,
  ...
}
========================================
```

## Troubleshooting

If `INIT_PTS_FOUND` doesn't fire:
- Check the fallback `LEVEL_LOADED` output for fragment information
- The stream might not have PTS metadata in a detectable format
- You may need to manually configure the offset based on ffmpeg probe results

## Changing the URL

Edit the `M3U8_URL` constant at the top of `test-pts.js`:
```javascript
const M3U8_URL = 'your-m3u8-url-here';
```
