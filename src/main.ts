import {
	App,
	Editor,
	MarkdownView,
	Menu,
	Notice,
	Plugin,
	TFile,
	normalizePath,
} from "obsidian";
import * as path from "path";
import { existsSync, mkdirSync } from "fs";

import { DEFAULT_SETTINGS, SocialDownloaderSettingTab } from "./settings";
import type { SocialDownloaderSettings } from "./settings";
import { extractSocialUrls, sanitizeFilename } from "./platforms";
import { downloadContent, buildNoteContent } from "./downloader";

export default class SocialContentDownloader extends Plugin {
	settings!: SocialDownloaderSettings;

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new SocialDownloaderSettingTab(this.app, this));

		// Command: download all social URLs in the active note
		this.addCommand({
			id: "download-social-content",
			name: "Download social media content from note",
			editorCallback: async (editor: Editor, view: MarkdownView) => {
				const content = editor.getValue();
				const found = extractSocialUrls(content);
				if (found.length === 0) {
					new Notice("No supported social media URLs found in this note.");
					return;
				}
				new Notice(`Found ${found.length} social URL(s). Starting download…`);
				await this.processUrls(found.map((f) => f.url), editor, view.file);
			},
		});

		// Command: download URL under cursor / from clipboard
		this.addCommand({
			id: "download-url-from-clipboard",
			name: "Download social content from clipboard",
			callback: async () => {
				const text = await navigator.clipboard.readText().catch(() => "");
				const found = extractSocialUrls(text);
				if (found.length === 0) {
					new Notice("No supported social media URL found in clipboard.");
					return;
				}
				await this.processUrls(
					found.map((f) => f.url),
					null,
					this.app.workspace.getActiveFile()
				);
			},
		});

		// Editor context menu
		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu: Menu, editor: Editor, view: MarkdownView) => {
				const sel = editor.getSelection().trim();
				const found = extractSocialUrls(sel || editor.getValue());

				if (found.length > 0) {
					menu.addItem((item) => {
						const label =
							found.length === 1
								? `Download content from ${found[0].platform.name}`
								: `Download ${found.length} social media posts`;
						item
							.setTitle(label)
							.setIcon("download-cloud")
							.onClick(async () => {
								await this.processUrls(found.map((f) => f.url), editor, view.file);
							});
					});
				}
			})
		);

		// Paste handler: detect social URLs on paste
		this.registerEvent(
			this.app.workspace.on("editor-paste", async (evt: ClipboardEvent, editor: Editor, view: MarkdownView) => {
				const text = evt.clipboardData?.getData("text/plain") ?? "";
				const found = extractSocialUrls(text);
				if (found.length === 0) return;

				// Let the default paste happen first, then download
				setTimeout(async () => {
					const notice = new Notice(
						`Social media URL detected. Downloading content in background…`,
						0
					);
					await this.processUrls(found.map((f) => f.url), editor, view.file);
					notice.hide();
				}, 100);
			})
		);
	}

	async processUrls(urls: string[], editor: Editor | null, activeFile: TFile | null): Promise<void> {
		const vault = this.app.vault;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const vaultRoot: string = (vault.adapter as any).basePath ?? "";

		const concurrency = this.settings.concurrentDownloads;
		const queue = [...urls];
		let running = 0;
		const results: Array<{ url: string; ok: boolean }> = [];

		await new Promise<void>((resolve) => {
			const next = () => {
				if (queue.length === 0 && running === 0) { resolve(); return; }
				while (running < concurrency && queue.length > 0) {
					const url = queue.shift()!;
					running++;
					this.downloadOne(url, vaultRoot, editor, activeFile)
						.then((ok) => { results.push({ url, ok }); })
						.catch(() => { results.push({ url, ok: false }); })
						.finally(() => { running--; next(); });
				}
			};
			next();
		});

		const succeeded = results.filter((r) => r.ok).length;
		const failed = results.length - succeeded;
		if (failed === 0) {
			new Notice(`Downloaded ${succeeded} post(s) successfully.`);
		} else {
			new Notice(`Downloaded ${succeeded} post(s). ${failed} failed — check the console for details.`);
		}
	}

	private async downloadOne(
		url: string,
		vaultRoot: string,
		editor: Editor | null,
		activeFile: TFile | null
	): Promise<boolean> {
		const found = extractSocialUrls(url);
		const platform = found[0]?.platform ?? { name: "Social Media", slug: "social" };

		const folderName = sanitizeFilename(platform.name);
		const destDir = path.join(vaultRoot, this.settings.downloadFolder, folderName);

		if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });

		const result = await downloadContent(url, platform.name, destDir, this.settings);

		if (!result.success && result.files.length === 0) {
			console.error(`[Social Downloader] Failed to download ${url}: ${result.error}`);
			new Notice(`Failed: ${result.error?.slice(0, 80) ?? "Unknown error"}`);
			return false;
		}

		// Build vault-relative paths for embeds
		const vaultRelFiles = result.files
			.filter((f) => {
				const ext = f.split(".").pop()?.toLowerCase() ?? "";
				return !["json", "description", "annotations"].includes(ext);
			})
			.map((f) => {
				// Compute path relative to vault root
				const rel = path.relative(vaultRoot, f);
				return rel.replace(/\\/g, "/");
			});

		if (this.settings.createSeparateNote) {
			await this.createArchiveNote(result, vaultRelFiles);
		}

		if (this.settings.embedInNote && editor) {
			this.embedInEditor(url, result, vaultRelFiles, editor);
		}

		return true;
	}

	private async createArchiveNote(
		result: ReturnType<typeof downloadContent> extends Promise<infer T> ? T : never,
		vaultRelFiles: string[]
	): Promise<void> {
		const vault = this.app.vault;
		const folderPath = normalizePath(
			`${this.settings.downloadFolder}/${sanitizeFilename(result.platform)}`
		);

		const noteName = sanitizeFilename(result.title) || "Untitled";
		const notePath = normalizePath(`${folderPath}/${noteName}.md`);

		// Ensure folder exists in vault
		if (!vault.getAbstractFileByPath(folderPath)) {
			await vault.createFolder(folderPath).catch(() => {});
		}

		const content = buildNoteContent(result, vaultRelFiles, this.settings.saveMetadata);

		const existing = vault.getAbstractFileByPath(notePath);
		if (existing instanceof TFile) {
			await vault.modify(existing, content);
		} else {
			await vault.create(notePath, content);
		}
	}

	private embedInEditor(
		originalUrl: string,
		result: { title: string; description: string; uploader: string; uploadDate: string },
		vaultRelFiles: string[],
		editor: Editor
	): void {
		const full = editor.getValue();
		const idx = full.indexOf(originalUrl);
		if (idx === -1) return;

		// Build replacement block
		const lines: string[] = [];

		// Keep the original link as a blockquote attribution
		lines.push(`> [${result.title}](${originalUrl})`);
		lines.push(`> **${result.uploader}** · ${result.uploadDate}`);

		if (result.description) {
			const cap = result.description.length > 280
				? result.description.slice(0, 280) + "…"
				: result.description;
			lines.push(`> ${cap.replace(/\n/g, "\n> ")}`);
		}

		for (const f of vaultRelFiles) {
			const ext = f.split(".").pop()?.toLowerCase() ?? "";
			if (["mp4", "webm", "mkv", "mov", "mp3", "m4a", "jpg", "jpeg", "png", "gif", "webp"].includes(ext)) {
				lines.push(`\n![[${f}]]`);
			}
		}

		const replacement = lines.join("\n");

		// Replace the bare URL with the rich block
		const before = full.slice(0, idx);
		const after = full.slice(idx + originalUrl.length);
		editor.setValue(before + replacement + after);
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
