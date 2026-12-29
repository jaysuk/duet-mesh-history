import i18n from "@/i18n";

export function tr(key: string, named?: Record<string, unknown>): string {
	return i18n.global.t(`plugins.meshHistory.${key}`, named ?? {}) as string;
}
