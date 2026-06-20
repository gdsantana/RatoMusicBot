# `/play` Stream Notes

## Summary

The bot does not use `play-dl` to open YouTube audio streams anymore.

Current split:

- `play-dl`: validation, search, and metadata
- `youtubei.js`: streaming data lookup
- `fetch` + `demuxProbe`: audio stream creation for Discord playback

## Why This Changed

`play-dl@1.9.7` started failing on newer YouTube responses.

Observed failures included:

- `Invalid URL`
- missing `format.url`
- internal retry crashes

Because of that, the stream path moved to `youtubei.js`.

## Current Behavior

Playback code now tries multiple client and format combinations before failing.

This makes the bot more resilient when one specific YouTube format is blocked.

## Known Limitation

YouTube may still return `403 Forbidden` for some videos, IPs, clients, or environments.

When every fallback returns `403`, the problem is usually external to this codebase.

## Before Changing Stream Logic

Check these assumptions first:

- the video is still public
- the IP is not blocked by YouTube
- the environment allows outbound media requests
- the failure happens across multiple videos, not just one

## Relevant File

- `apps/bot/src/music/queue-manager.ts`
