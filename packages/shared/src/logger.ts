export type LogLevel = "debug" | "info" | "warn" | "error";

export interface Logger {
    debug(message: string, meta?: Record<string, unknown>): void;
    info(message: string, meta?: Record<string, unknown>): void;
    warn(message: string, meta?: Record<string, unknown>): void;
    error(message: string, meta?: Record<string, unknown>): void;
}

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key/i;

/** Masque récursivement les clés sensibles pour ne jamais écrire de secret dans les logs. */
export function redact(value: unknown, depth = 0): unknown {
    if (depth > 5 || value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
    return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => [
            k,
            SENSITIVE_KEY.test(k) ? "[REDACTED]" : redact(v, depth + 1),
        ]),
    );
}

/** Logger JSON minimal (une ligne par évènement), sans dépendance externe. */
export function createLogger(service: string, level: LogLevel = "info"): Logger {
    const write = (lvl: LogLevel, message: string, meta?: Record<string, unknown>) => {
        if (ORDER[lvl] < ORDER[level]) return;
        const line = JSON.stringify({
            time: new Date().toISOString(),
            level: lvl,
            service,
            message,
            ...(meta ? (redact(meta) as Record<string, unknown>) : {}),
        });
        if (lvl === "error" || lvl === "warn") console.error(line);
        else console.log(line);
    };
    return {
        debug: (m, meta) => write("debug", m, meta),
        info: (m, meta) => write("info", m, meta),
        warn: (m, meta) => write("warn", m, meta),
        error: (m, meta) => write("error", m, meta),
    };
}

/** Logger silencieux pour les tests. */
export const silentLogger: Logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
};
