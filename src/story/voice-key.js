// The file name for a spoken line: lower case words joined by dashes, at most 60 characters.
// talk.js and tools/voices.mjs both use it, so a line always finds its file.
export const voiceKey = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
