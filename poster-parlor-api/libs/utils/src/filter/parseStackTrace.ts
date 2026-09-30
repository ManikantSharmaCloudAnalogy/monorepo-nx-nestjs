import { stackFrame } from '@poster-parlor-api/shared';
export function formatStackTrace(error: Error, limit = 3): stackFrame[] {
    const stack = error.stack;
    if (typeof stack !== 'string') return [];

    const lines = stack.split('\n');
    const frames: stackFrame[] = [];

    for (let i = 1; i < lines.length && frames.length < limit; i++) {
        const line = lines[i].trim();
        const match = line.match(/^at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/);

        if (!match) continue;

        const [, functionName, filePath, lineNumber, columnNumber] = match;
        if (!filePath || !lineNumber || !columnNumber) continue;

        const cleanPath = filePath.split(/[\/\\]/).slice(-3).join('/');
        if (cleanPath.includes('node_modules')) continue;

        frames.push({
            function: functionName?.trim() || 'anonymous',
            file: cleanPath,
            line: parseInt(lineNumber, 10),
            column: parseInt(columnNumber, 10),
        });
    }

    return frames;
}
