/** In-memory SD card implementing the slice of the machine store the plugin uses. */
import type { FileItem, Machine } from "../src/model/machine";

const named = (name: string, message: string): Error => Object.assign(new Error(message), { name });

export class FakeMachine implements Machine {
	files: Map<string, string>;
	dirs = new Set<string>(["0:/sys"]);
	writes: Array<string> = [];
	deletes: Array<string> = [];
	reads: Array<string> = [];
	lists: Array<string> = [];
	made: Array<string> = [];
	failList = new Set<string>();
	failRead = new Set<string>();
	inFlight = 0;
	maxInFlight = 0;

	constructor(files: Record<string, string>) {
		this.files = new Map(Object.entries(files));
		for (const path of this.files.keys()) this.dirs.add(path.slice(0, path.lastIndexOf("/")));
	}

	private async busy<T>(f: () => T | Promise<T>): Promise<T> {
		this.maxInFlight = Math.max(this.maxInFlight, ++this.inFlight);
		try {
			await Promise.resolve();
			return await f();
		} finally {
			this.inFlight--;
		}
	}

	getFileList = (directory: string): Promise<Array<FileItem>> => this.busy(() => {
		this.lists.push(directory);
		if (this.failList.has(directory)) throw new Error("boom");
		if (!this.dirs.has(directory)) throw named("DirectoryNotFoundError", `Directory ${directory} not found`);
		return [...this.files]
			.filter(([p]) => p.slice(0, p.lastIndexOf("/")) === directory)
			.map(([p, text]) => ({ name: p.slice(directory.length + 1), isDirectory: false, size: text.length, lastModified: null }));
	});

	download = ({ filename }: { filename: string }): Promise<unknown> => this.busy(() => {
		this.reads.push(filename);
		const text = this.files.get(filename);
		if (text === undefined || this.failRead.has(filename)) throw named("FileNotFoundError", `File ${filename} not found`);
		return text;
	});

	upload = ({ filename, content }: { filename: string; content: Blob }): Promise<unknown> => this.busy(async () => {
		this.writes.push(filename);
		this.files.set(filename, await content.text());
	});

	delete = (filename: string): Promise<unknown> => this.busy(() => {
		this.deletes.push(filename);
		this.files.delete(filename);
	});

	makeDirectory = (directory: string): Promise<unknown> => this.busy(() => {
		this.made.push(directory);
		this.dirs.add(directory);
	});
}
