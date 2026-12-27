#!/usr/bin/env node
// Stands in for yt-dlp. What each video does comes from FAKE_YTDLP, set by support.cjs.
const { appendFileSync, createReadStream } = require('node:fs');

const { calls, videos } = JSON.parse(process.env.FAKE_YTDLP);
const args = process.argv.slice(2);
const id = args.at(-1).split('v=')[1];
const client = args.includes('youtube:player_client=visionos') ? 'visionos' : 'mweb';
const video = videos[id] ?? {};
appendFileSync(calls, `${JSON.stringify({ args, client, id, pid: process.pid })}\n`);

if (video.fails?.includes(client)) {
  process.stderr.write(`ERROR: ${video.error}\n`);
  process.exitCode = 1;
} else if (video.stalls) {
  setInterval(() => {}, 1000);
} else if (args.includes('--simulate')) {
  console.log(JSON.stringify({ url: video.mediaUrl ?? `https://media.googlevideo.com/${id}/${client}`, http_headers: { 'User-Agent': client } }));
} else {
  createReadStream(video.audio).pipe(process.stdout);
}
