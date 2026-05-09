export interface PlatformInfo {
	name: string;
	slug: string;
	supportsVideo: boolean;
	supportsImages: boolean;
}

const PLATFORM_PATTERNS: Array<{ pattern: RegExp; info: PlatformInfo }> = [
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?(?:twitter\.com|x\.com)\/\S+\/status\/\d+/i,
		info: { name: "Twitter / X", slug: "twitter", supportsVideo: true, supportsImages: true },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[\w-]+/i,
		info: { name: "Instagram", slug: "instagram", supportsVideo: true, supportsImages: true },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?tiktok\.com\/@[\w.]+\/video\/\d+/i,
		info: { name: "TikTok", slug: "tiktok", supportsVideo: true, supportsImages: false },
	},
	{
		pattern: /(?:https?:\/\/)?(?:vm\.tiktok\.com|vt\.tiktok\.com)\/[\w]+/i,
		info: { name: "TikTok", slug: "tiktok", supportsVideo: true, supportsImages: false },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?youtube\.com\/(?:watch\?v=|shorts\/)[\w-]+/i,
		info: { name: "YouTube", slug: "youtube", supportsVideo: true, supportsImages: false },
	},
	{
		pattern: /(?:https?:\/\/)?(?:youtu\.be)\/[\w-]+/i,
		info: { name: "YouTube", slug: "youtube", supportsVideo: true, supportsImages: false },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?reddit\.com\/r\/\S+\/comments\/[\w]+/i,
		info: { name: "Reddit", slug: "reddit", supportsVideo: true, supportsImages: true },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?threads\.net\/@[\w.]+\/post\/[\w]+/i,
		info: { name: "Threads", slug: "threads", supportsVideo: true, supportsImages: true },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/posts\/[\w-]+/i,
		info: { name: "LinkedIn", slug: "linkedin", supportsVideo: true, supportsImages: true },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?twitch\.tv\/videos\/\d+/i,
		info: { name: "Twitch", slug: "twitch", supportsVideo: true, supportsImages: false },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?(?:clips\.twitch\.tv|twitch\.tv\/\S+\/clip)\/[\w-]+/i,
		info: { name: "Twitch", slug: "twitch", supportsVideo: true, supportsImages: false },
	},
	{
		pattern: /(?:https?:\/\/)?(?:www\.)?bluesky\.app\/profile\/[\w.]+\/post\/[\w]+/i,
		info: { name: "Bluesky", slug: "bluesky", supportsVideo: true, supportsImages: true },
	},
	{
		pattern: /(?:https?:\/\/)?(?:bsky\.app)\/profile\/[\w.@]+\/post\/[\w]+/i,
		info: { name: "Bluesky", slug: "bluesky", supportsVideo: true, supportsImages: true },
	},
];

export function detectPlatform(url: string): PlatformInfo | null {
	for (const { pattern, info } of PLATFORM_PATTERNS) {
		if (pattern.test(url)) return info;
	}
	return null;
}

export function extractUrls(text: string): string[] {
	const urlPattern = /https?:\/\/[^\s\])"']+/g;
	const matches = text.match(urlPattern) ?? [];
	return [...new Set(matches)];
}

export function extractSocialUrls(text: string): Array<{ url: string; platform: PlatformInfo }> {
	const urls = extractUrls(text);
	const results: Array<{ url: string; platform: PlatformInfo }> = [];
	for (const url of urls) {
		const platform = detectPlatform(url);
		if (platform) results.push({ url, platform });
	}
	return results;
}

export function sanitizeFilename(name: string): string {
	return name
		.replace(/[/\\?%*:|"<>]/g, "-")
		.replace(/\s+/g, "_")
		.substring(0, 100)
		.trim();
}
