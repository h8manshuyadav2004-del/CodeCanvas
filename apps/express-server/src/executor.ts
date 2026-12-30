export type SupportedLanguage = "javascript" | "python" | "cpp" | "go";

const JDOODLE_TIMEOUT_MS = 25_000;
const WANDBOX_TIMEOUT_MS = 10_000;
const MAX_OUTPUT_CHARS = 16_000;

const JDOODLE_CONFIG: Record<SupportedLanguage, { language: string; versionIndex: string }> = {
    javascript: { language: "nodejs", versionIndex: "5" },
    python: { language: "python3", versionIndex: "5" },
    cpp: { language: "cpp17", versionIndex: "2" },
    go: { language: "go", versionIndex: "5" },
};

const WANDBOX_COMPILERS: Record<SupportedLanguage, string> = {
    javascript: "nodejs-head",
    python: "cpython-head",
    cpp: "gcc-head",
    go: "go-head",
};

function isSupportedLanguage(language: string): language is SupportedLanguage {
    return language === "javascript" || language === "python" || language === "cpp" || language === "go";
}

function formatOutput(raw: string): string {
    const text = raw || "(Program exited with no output)";
    if (text.length <= MAX_OUTPUT_CHARS) {
        return text;
    }
    return `${text.slice(0, MAX_OUTPUT_CHARS)}\n... [output truncated]`;
}

class FallbackError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "FallbackError";
    }
}

async function runWithJDoodle(code: string, language: SupportedLanguage, input: string): Promise<string> {
    const clientId = process.env.JDOODLE_CLIENT_ID?.trim();
    const clientSecret = process.env.JDOODLE_CLIENT_SECRET?.trim();

    if (!clientId || !clientSecret) {
        throw new FallbackError("JDoodle credentials not configured");
    }

    const target = JDOODLE_CONFIG[language];
    let response: Response;
    try {
        response = await fetch("https://api.jdoodle.com/v1/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                clientId,
                clientSecret,
                script: code,
                stdin: input,
                language: target.language,
                versionIndex: target.versionIndex,
            }),
            signal: AbortSignal.timeout(JDOODLE_TIMEOUT_MS),
        });
    } catch (err: any) {
        throw new FallbackError(`JDoodle network/timeout error: ${err?.message || String(err)}`);
    }

    if (!response.ok) {
        throw new FallbackError(`JDoodle HTTP ${response.status}`);
    }

    let data: any;
    try {
        data = await response.json();
    } catch {
        throw new FallbackError("JDoodle returned invalid JSON");
    }

    // Quota exhaustion, invalid credentials, or service errors must fall back;
    // user compile/runtime errors arrive with output and statusCode 200.
    if (data?.statusCode === 401 || data?.statusCode === 403 || data?.statusCode === 429) {
        throw new FallbackError(`JDoodle API status ${data.statusCode}: ${data.error || "quota/auth error"}`);
    }
    if (data?.error && data?.output === undefined) {
        throw new FallbackError(`JDoodle API error: ${data.error}`);
    }

    return formatOutput(typeof data?.output === "string" ? data.output : "");
}

async function runWithWandbox(code: string, language: SupportedLanguage, input: string): Promise<string> {
    const compiler = WANDBOX_COMPILERS[language];
    const response = await fetch("https://wandbox.org/api/compile.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            compiler,
            code,
            stdin: input,
            save: false,
        }),
        signal: AbortSignal.timeout(WANDBOX_TIMEOUT_MS),
    });

    if (!response.ok) {
        throw new Error(`Wandbox HTTP ${response.status}`);
    }

    const data: any = await response.json();
    const stdout = typeof data?.program_output === "string" ? data.program_output : "";
    const stderr = typeof data?.program_error === "string" ? data.program_error : "";
    const compileErr =
        typeof data?.compiler_error === "string"
            ? data.compiler_error
            : typeof data?.compiler_output === "string"
              ? data.compiler_output
              : "";

    if (stdout && stderr) {
        return formatOutput(`${stdout}${stdout.endsWith("\n") ? "" : "\n"}${stderr}`);
    }
    return formatOutput(stdout || stderr || compileErr);
}

export async function executeCode(params: {
    code: string;
    language: string;
    input?: string;
}): Promise<string> {
    try {
        const { code, language, input = "" } = params;
        if (!isSupportedLanguage(language)) {
            return `Error: Unsupported language "${language}"`;
        }

        try {
            return await runWithJDoodle(code, language, input);
        } catch (err: any) {
            if (!(err instanceof FallbackError)) {
                throw err;
            }
            console.warn(`Falling back to Wandbox (${err.message})`);
        }

        return await runWithWandbox(code, language, input);
    } catch (err: any) {
        console.error("Execution error:", err);
        return `Error: Code execution failed (${err?.message || "unknown error"})`;
    }
}
