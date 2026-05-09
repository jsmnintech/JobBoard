import { spawn } from "child_process";
import { existsSync, mkdirSync } from "fs";
import * as path from "path";
import type { SocialDownloaderSettings } from "./settings";

export interface DownloadResult {
	success: boolean;
	files: string[];
	title: string;
	description: string;
	uploader: string;
	uploadDate: string;
	platform: string;
	url: string;
	error?: string;
}

export interface YtDlpMetadata {
	title?: string;
	description?: string;
	uploader?: string;
	uploader_id?: string;
	upload_date?: string;
	extractor?: string;
	webpage_url?: string;
	thumbnail?: string;
	duration?: number;
	view_count?: number;
	like_count?: number;
}

function formatDate(raw: string): string {
	// yt-dlp returns YYYYMMDD
	if (/^\d{8}$/.test(raw)) {
		return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
	}
	return raw;
}

function runProcess(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string; code: number }> {
	return new Promise((resolve) => {
		let stdout = "";
		let stderr = "";
		const proc = spawn(cmd, args, { shell: false });
		proc.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
		proc.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
		proc.on("close", (code) => resolve({ stdout, stderr, code: code ?? 1 }));
		proc.on("error", (err) => {
			stderr += err.message;
			resolve({ stdout, stderr, code: 1 });
		});
	});
}

export async function fetchMetadata(url: string, settings: SocialDownloaderSettings): Promise<YtDlpMetadata | null> {
	const args = ["--dump-json", "--no-playlist", "--skip-download", url];
	if (settings.cookiesFile) args.unshift("--cookies", settings.cookiesFile);

	const result = await runProcess(settings.ytDlpPath, args);
	if (result.code !== 0) return null;

	try {
		// yt-dlp may emit multiple JSON objects for playlists; take the first line
		const firstLine = result.stdout.trim().split("\n")[0];
		return JSON.parse(firstLine) as YtDlpMetadata;
	} catch {
		return null;
	}
}

function buildFormatSelector(settings: SocialDownloaderSettings): string {
	if (settings.downloadAudio) return "bestaudio/best";
	if (settings.preferredVideoQuality === "best") return "bestvideo+bestaudio/best";
	const h = settings.preferredVideoQuality;
	return `bestvideo[height<=${h}]+bestaudio/best[height<=${h}]/best`;
}

export async function downloadMedia(
	url: string,
	destDir: string,
	settings: SocialDownloaderSettings
): Promise<{ files: string[]; error?: string }> {
	if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });

	const args: string[] = [
		"--no-playlist",
		"--write-info-json",
		"--write-thumbnail",
		"--convert-thumbnails", "jpg",
		"-o", path.join(destDir, "%(title).80s.%(ext)s"),
	];

	if (settings.cookiesFile) args.unshift("--cookies", settings.cookiesFile);

	if (settings.downloadVideo && !settings.downloadAudio) {
		args.push("-f", buildFormatSelector(settings));
		args.push("--merge-output-format", "mp4");
	} else if (settings.downloadAudio) {
		args.push("-x", "--audio-format", "mp3");
	}

	if (settings.downloadImages) {
		args.push("--write-all-thumbnails");
	}

	args.push(url);

	// Collect files that existed before so we can diff
	const before = new Set(listDir(destDir));
	const result = await runProcess(settings.ytDlpPath, args);

	const after = listDir(destDir);
	const newFiles = after.filter((f) => !before.has(f));

	if (result.code !== 0 && newFiles.length === 0) {
		return { files: [], error: result.stderr || "yt-dlp exited with code " + result.code };
	}

	return { files: newFiles };
}

function listDir(dir: string): string[] {
	try {
		const fs = require("fs") as typeof import("fs");
		return fs.readdirSync(dir).map((f: string) => path.join(dir, f));
	} catch {
		return [];
	}
}

export async function downloadImageDirect(
	imageUrl: string,
	destPath: string
): Promise<{ success: boolean; error?: string }> {
	try {
		const https = require("https") as typeof import("https");
		const http = require("http") as typeof import("http");
		const fs = require("fs") as typeof import("fs");

		await new Promise<void>((resolve, reject) => {
			const file = fs.createWriteStream(destPath);
			const transport = imageUrl.startsWith("https") ? https : http;
			transport.get(imageUrl, (res: import("http").IncomingMessage) => {
				res.pipe(file);
				file.on("finish", () => { file.close(); resolve(); });
			}).on("error", reject);
		});

		return { success: true };
	} catch (e: unknown) {
		return { success: false, error: e instanceof Error ? e.message : String(e) };
	}
}

export async function downloadContent(
	url: string,
	platform: string,
	destDir: string,
	settings: SocialDownloaderSettings
): Promise<DownloadResult> {
	const meta = await fetchMetadata(url, settings);

	const title = meta?.title ?? "Untitled";
	const description = meta?.description ?? "";
	const uploader = meta?.uploader ?? meta?.uploader_id ?? "Unknown";
	const uploadDate = meta?.upload_date ? formatDate(meta.upload_date) : new Date().toISOString().slice(0, 10);

	if (!settings.downloadVideo && !settings.downloadImages) {
		return {
			success: true,
			files: [],
			title,
			description,
			uploader,
			uploadDate,
			platform,
			url,
		};
	}

	const { files, error } = await downloadMedia(url, destDir, settings);

	return {
		success: error === undefined,
		files,
		title,
		description,
		uploader,
		uploadDate,
		platform,
		url,
		error,
	};
}

export function buildNoteContent(result: DownloadResult, vaultRelativeFiles: string[], includeMetadata: boolean): string {
	const lines: string[] = [];

	if (includeMetadata) {
		lines.push("---");
		lines.push(`title: "${result.title.replace(/"/g, '\\"')}"`);
		lines.push(`source: "${result.url}"`);
		lines.push(`platform: ${result.platform}`);
		lines.push(`author: "${result.uploader.replace(/"/g, '\\"')}"`);
		lines.push(`date: ${result.uploadDate}`);
		lines.push(`archived: ${new Date().toISOString().slice(0, 10)}`);
		lines.push("---");
		lines.push("");
	}

	lines.push(`# ${result.title}`);
	lines.push("");
	lines.push(`**Source:** [${result.platform}](${result.url})  `);
	lines.push(`**Author:** ${result.uploader}  `);
	lines.push(`**Date:** ${result.uploadDate}`);
	lines.push("");

	if (result.description) {
		lines.push("## Caption / Description");
		lines.push("");
		lines.push(result.description);
		lines.push("");
	}

	if (vaultRelativeFiles.length > 0) {
		lines.push("## Media");
		lines.push("");
		for (const f of vaultRelativeFiles) {
			const ext = f.split(".").pop()?.toLowerCase() ?? "";
			const isVideo = ["mp4", "webm", "mkv", "mov", "avi"].includes(ext);
			const isAudio = ["mp3", "m4a", "ogg", "wav", "flac"].includes(ext);
			const isImage = ["jpg", "jpeg", "png", "gif", "webp", "avif"].includes(ext);

			if (isVideo || isAudio || isImage) {
				lines.push(`![[${f}]]`);
			} else if (!ext.match(/^(json|txt)$/)) {
				lines.push(`[[${f}]]`);
			}
		}
		lines.push("");
	}

	return lines.join("\n");
}
