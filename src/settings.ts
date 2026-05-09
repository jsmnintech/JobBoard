import { App, PluginSettingTab, Setting, normalizePath } from "obsidian";
import type SocialContentDownloader from "./main";

export interface SocialDownloaderSettings {
	downloadFolder: string;
	ytDlpPath: string;
	downloadVideo: boolean;
	downloadAudio: boolean;
	downloadImages: boolean;
	preferredVideoQuality: "best" | "1080" | "720" | "480" | "360";
	embedInNote: boolean;
	createSeparateNote: boolean;
	saveMetadata: boolean;
	cookiesFile: string;
	concurrentDownloads: number;
}

export const DEFAULT_SETTINGS: SocialDownloaderSettings = {
	downloadFolder: "Social Media",
	ytDlpPath: "yt-dlp",
	downloadVideo: true,
	downloadAudio: false,
	downloadImages: true,
	preferredVideoQuality: "best",
	embedInNote: true,
	createSeparateNote: false,
	saveMetadata: true,
	cookiesFile: "",
	concurrentDownloads: 2,
};

export class SocialDownloaderSettingTab extends PluginSettingTab {
	plugin: SocialContentDownloader;

	constructor(app: App, plugin: SocialContentDownloader) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Social Content Downloader" });

		// --- Storage ---
		containerEl.createEl("h3", { text: "Storage" });

		new Setting(containerEl)
			.setName("Download folder")
			.setDesc("Vault folder where downloaded content will be saved. Created automatically if it doesn't exist.")
			.addText((text) =>
				text
					.setPlaceholder("Social Media")
					.setValue(this.plugin.settings.downloadFolder)
					.onChange(async (value) => {
						this.plugin.settings.downloadFolder = normalizePath(value) || "Social Media";
						await this.plugin.saveSettings();
					})
			);

		// --- yt-dlp ---
		containerEl.createEl("h3", { text: "yt-dlp" });

		containerEl.createEl("p", {
			text: "yt-dlp is required for downloading video content. Install it from https://github.com/yt-dlp/yt-dlp.",
			cls: "setting-item-description",
		});

		new Setting(containerEl)
			.setName("yt-dlp path")
			.setDesc('Path to the yt-dlp binary. Use "yt-dlp" if it\'s on your PATH, otherwise provide the full path.')
			.addText((text) =>
				text
					.setPlaceholder("yt-dlp")
					.setValue(this.plugin.settings.ytDlpPath)
					.onChange(async (value) => {
						this.plugin.settings.ytDlpPath = value.trim() || "yt-dlp";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Cookies file")
			.setDesc(
				"Optional path to a Netscape-format cookies file. Needed for private content or platforms that require login (e.g. Instagram, Twitter)."
			)
			.addText((text) =>
				text
					.setPlaceholder("/path/to/cookies.txt")
					.setValue(this.plugin.settings.cookiesFile)
					.onChange(async (value) => {
						this.plugin.settings.cookiesFile = value.trim();
						await this.plugin.saveSettings();
					})
			);

		// --- Content ---
		containerEl.createEl("h3", { text: "Content" });

		new Setting(containerEl)
			.setName("Download video")
			.setDesc("Download video files.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.downloadVideo).onChange(async (value) => {
					this.plugin.settings.downloadVideo = value;
					await this.plugin.saveSettings();
					this.display();
				})
			);

		if (this.plugin.settings.downloadVideo) {
			new Setting(containerEl)
				.setName("Preferred video quality")
				.setDesc("Maximum video resolution to download.")
				.addDropdown((dd) =>
					dd
						.addOptions({ best: "Best available", "1080": "1080p", "720": "720p", "480": "480p", "360": "360p" })
						.setValue(this.plugin.settings.preferredVideoQuality)
						.onChange(async (value) => {
							this.plugin.settings.preferredVideoQuality =
								value as SocialDownloaderSettings["preferredVideoQuality"];
							await this.plugin.saveSettings();
						})
				);

			new Setting(containerEl)
				.setName("Download audio only")
				.setDesc("Save as audio (MP3) instead of video when downloading video posts.")
				.addToggle((toggle) =>
					toggle.setValue(this.plugin.settings.downloadAudio).onChange(async (value) => {
						this.plugin.settings.downloadAudio = value;
						await this.plugin.saveSettings();
					})
				);
		}

		new Setting(containerEl)
			.setName("Download images")
			.setDesc("Download image attachments from posts.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.downloadImages).onChange(async (value) => {
					this.plugin.settings.downloadImages = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Save metadata")
			.setDesc("Save post metadata (title, description, author, date) as YAML frontmatter.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.saveMetadata).onChange(async (value) => {
					this.plugin.settings.saveMetadata = value;
					await this.plugin.saveSettings();
				})
			);

		// --- Notes ---
		containerEl.createEl("h3", { text: "Notes" });

		new Setting(containerEl)
			.setName("Embed downloaded content in note")
			.setDesc("Replace the original URL in the current note with embedded media.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.embedInNote).onChange(async (value) => {
					this.plugin.settings.embedInNote = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Create separate archive note")
			.setDesc("Create a dedicated note for the downloaded content alongside the media files.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.createSeparateNote).onChange(async (value) => {
					this.plugin.settings.createSeparateNote = value;
					await this.plugin.saveSettings();
				})
			);

		// --- Performance ---
		containerEl.createEl("h3", { text: "Performance" });

		new Setting(containerEl)
			.setName("Concurrent downloads")
			.setDesc("Number of URLs to download simultaneously (1–5).")
			.addSlider((slider) =>
				slider
					.setLimits(1, 5, 1)
					.setValue(this.plugin.settings.concurrentDownloads)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.concurrentDownloads = value;
						await this.plugin.saveSettings();
					})
			);
	}
}
