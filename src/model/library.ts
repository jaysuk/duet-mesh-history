/** Combines the file listing, index and loaded maps into the rows the UI shows. */
import { parseFileName, type Index, type IndexEntry } from "./history";
import type { LibraryFile } from "./machine";
import type { LoadedMap } from "./heightMap";

export interface LoadState { map: LoadedMap | null; error: string | null }

export type DateSource = "header" | "modified" | "filename" | "unknown";
export type BedSource = "save" | "user" | "filename" | "none";

export interface MapRow {
	file: LibraryFile;
	entry: IndexEntry | null;
	map: LoadedMap | null;
	error: string | null;
	/** "YYYY-MM-DD HH:MM[:SS]", sortable. Empty when unknown. */
	date: string;
	dateSource: DateSource;
	bedTemp: number | null;
	bedSource: BedSource;
	note: string;
}

const pad = (n: number): string => String(n).padStart(2, "0");

export function formatDate(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildRow(file: LibraryFile, index: Index, load: LoadState | undefined): MapRow {
	const entry = file.folder === "history" ? index[file.name] ?? null : null;
	const named = parseFileName(file.name);
	const map = load?.map ?? null;
	let date = "", dateSource: DateSource = "unknown";
	if (map?.headerDate) { date = map.headerDate; dateSource = "header"; }
	else if (file.lastModified) { date = formatDate(file.lastModified); dateSource = "modified"; }
	else if (named.stamp) { date = named.stamp; dateSource = "filename"; }
	let bedTemp: number | null = null, bedSource: BedSource = "none";
	if (entry && entry.tempSource === "user") { bedTemp = entry.bedTemp; bedSource = entry.bedTemp === null ? "none" : "user"; }
	else if (named.bedTemp !== null && file.folder === "history") { bedTemp = named.bedTemp; bedSource = "filename"; }
	else if (entry && entry.bedTemp !== null) { bedTemp = entry.bedTemp; bedSource = "save"; }
	return { file, entry, map, error: load?.error ?? null, date, dateSource, bedTemp, bedSource, note: entry?.note ?? "" };
}

/** Newest first; files without any date go last, by name. */
export function sortRows(rows: Array<MapRow>): Array<MapRow> {
	return rows.slice().sort((a, b) => b.date.localeCompare(a.date) || b.file.name.localeCompare(a.file.name));
}

/**
 * The two most recent saved maps, newest first, judged from the listing alone (file name stamp,
 * else last modified) so nothing needs downloading to choose them.
 */
export function latestTwo(files: ReadonlyArray<LibraryFile>): Array<LibraryFile> {
	const key = (f: LibraryFile): string => parseFileName(f.name).stamp ?? (f.lastModified ? formatDate(f.lastModified) : "");
	return files.filter((f) => f.folder === "history")
		.sort((a, b) => key(b).localeCompare(key(a)) || b.name.localeCompare(a.name))
		.slice(0, 2);
}
