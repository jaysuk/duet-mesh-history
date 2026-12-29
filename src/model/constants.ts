/** Shared plugin identifiers. Leaf module so any file can import them without pulling in index.ts. */
export const PLUGIN_MANIFEST_ID = "MeshHistory";
export const PLUGIN_ID = "meshHistory";
export const ROUTE_PATH = "/Plugins/MeshHistory";
export const EMBEDDABLE_ID = "MeshHistory.Widget";
export const DOCS_URL = "https://github.com/jaysuk/duet-mesh-history";

/** Folder (inside the system directory) that holds saved maps and the index. */
export const HISTORY_FOLDER = "MeshHistory";
export const INDEX_FILE = "index.json";
export const INDEX_BACKUP_FILE = "index.json.bak";
