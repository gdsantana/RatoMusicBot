const playdl = require("play-dl");

function formatDuration(durationInSeconds) {
  if (!durationInSeconds && durationInSeconds !== 0) {
    return "desconhecida";
  }

  const minutes = Math.floor(durationInSeconds / 60);
  const seconds = Math.floor(durationInSeconds % 60)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${seconds}`;
}

async function resolveTrack(query, requestedBy) {
  const isUrl = playdl.validate(query) !== false;

  if (isUrl) {
    const info = await playdl.video_basic_info(query);
    const details = info.video_details;
    return {
      title: details.title,
      url: details.url,
      duration: formatDuration(details.durationInSec),
      requestedBy,
    };
  }

  const results = await playdl.search(query, { limit: 1 });
  const first = results[0];
  if (!first) {
    return null;
  }

  return {
    title: first.title,
    url: first.url,
    duration: formatDuration(first.durationInSec),
    requestedBy,
  };
}

module.exports = {
  resolveTrack,
};
