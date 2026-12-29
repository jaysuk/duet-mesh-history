/**
 * The optional mesh.g addition. Checked against RepRapFirmware source:
 *  - G29 S3 P{expr}: GCodes::SaveHeightMap reads P with GetQuotedString, which evaluates {...}
 *    (StringParser and, in SBC mode, BinaryParser). The path is relative to the system directory.
 *  - Missing folders are NOT created (FileStore::Open uses f_open), so the folder must exist.
 *  - state.time converts to "YYYY-MM-DDThh:mm:ss" (ExpressionValue::AppendAsString); ':' is not
 *    allowed in FAT file names, hence take/drop, which first appear in RRF 3.6.0.
 *  - state.time is null while the clock is not set (ExpressionValue(DateTime) with 0).
 */
export const SNIPPET_MIN_RRF = "3.6.0";
/** Start of the first line; how an earlier copy is found again. */
export const SNIPPET_MARKER = "; --- Mesh History";

export function buildSnippet(bedHeater: number | null): string {
	const lines = [
		`${SNIPPET_MARKER}: keep a dated copy of the height map (RRF 3.6 or later) ---`,
		"; Keep this straight after G29 S0. The folder 0:/sys/MeshHistory must exist.",
		"if state.time != null",
		"\tvar mhTime = \"\" ^ state.time",
		"\tvar mhName = take(var.mhTime, 10) ^ \"_\" ^ take(drop(var.mhTime, 11), 2) ^ \"-\" ^ take(drop(var.mhTime, 14), 2) ^ \"-\" ^ drop(var.mhTime, 17)",
	];
	if (bedHeater === null) {
		lines.push("\tG29 S3 P{\"MeshHistory/\" ^ var.mhName ^ \".csv\"}");
	} else {
		lines.push(`\tG29 S3 P{"MeshHistory/" ^ var.mhName ^ "_bed" ^ heat.heaters[${bedHeater}].current ^ ".csv"}`);
	}
	return lines.join("\n") + "\n";
}
