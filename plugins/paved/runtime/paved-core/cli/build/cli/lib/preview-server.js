import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import MarkdownIt from "markdown-it";
import { atomicWriteFileSync } from "./atomic-write.js";
import { addComment, agentWatching, digest, previewTarget, readReview, reviewPath, targetDocument, unresolved, writeReview } from "./preview-review.js";
const markdown = new MarkdownIt({ html: false, linkify: true, breaks: false });
const defaultFence = markdown.renderer.rules.fence;
markdown.renderer.rules.fence = (tokens, index, options, env, renderer) => {
    const token = tokens[index];
    if (token.info.trim().split(/\s+/, 1)[0] === "mermaid") {
        return `<pre class="mermaid">${markdown.utils.escapeHtml(token.content)}</pre>\n`;
    }
    return defaultFence(tokens, index, options, env, renderer);
};
export function serverInfoPath(root, target) {
    return `${reviewPath(root, target)}.server.json`;
}
function serverInfo(root, target) {
    const path = serverInfoPath(root, target);
    if (!existsSync(path))
        return undefined;
    return JSON.parse(readFileSync(path, "utf8"));
}
/** The running preview server for a target, when one answers. */
export async function livePreview(root, target) {
    const value = serverInfo(root, target);
    if (value === undefined)
        return undefined;
    try {
        const response = await fetch(`http://127.0.0.1:${value.port}/api/state`, {
            headers: { authorization: `Bearer ${value.token}` }, signal: AbortSignal.timeout(1000),
        });
        return response.ok ? value : undefined;
    }
    catch {
        return undefined;
    }
}
/** Stops the target's preview server; true when one was running. */
export async function stopPreview(root, target) {
    const value = await livePreview(root, target);
    if (value === undefined)
        return false;
    await fetch(`http://127.0.0.1:${value.port}/api/stop`, {
        method: "POST", headers: { authorization: `Bearer ${value.token}` }, signal: AbortSignal.timeout(1000),
    });
    return true;
}
function json(response, code, value) {
    response.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    response.end(JSON.stringify(value));
}
function error(response, code, message) { json(response, code, { error: message }); }
function body(request) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        request.on("data", (chunk) => {
            size += chunk.length;
            if (size > 32768) {
                reject(new Error("Request is too large."));
                request.destroy();
                return;
            }
            chunks.push(chunk);
        });
        request.on("end", () => {
            try {
                const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
                if (!value || typeof value !== "object" || Array.isArray(value))
                    throw new Error("Expected a JSON object.");
                resolve(value);
            }
            catch (cause) {
                reject(cause);
            }
        });
        request.on("error", reject);
    });
}
function htmlDocument(coreRoot) { return readFileSync(join(coreRoot, "cli/assets/preview.html"), "utf8"); }
export async function servePreview(root, coreRoot, name) {
    const initial = previewTarget(root, name);
    readReview(root, coreRoot, initial);
    const token = randomBytes(24).toString("hex");
    const html = htmlDocument(coreRoot);
    const infoPath = serverInfoPath(root, initial.relative);
    let serverPort = 0;
    const server = createServer(async (request, response) => {
        response.setHeader("x-content-type-options", "nosniff");
        response.setHeader("referrer-policy", "no-referrer");
        response.setHeader("content-security-policy", "default-src 'none'; script-src 'self' https://cdn.jsdelivr.net/npm/mermaid@12.2.0/dist/mermaid.min.js; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'");
        // Report-only until Mermaid's own HTML writes are covered: the document itself already goes
        // through the paved-document policy in preview.js, so violations show up in the console only.
        response.setHeader("content-security-policy-report-only", "require-trusted-types-for 'script'; trusted-types paved-document");
        try {
            const url = new URL(request.url ?? "/", `http://127.0.0.1:${serverPort}`);
            const cookieName = `paved_preview_${serverPort}`;
            const authorized = request.headers.authorization === `Bearer ${token}` ||
                request.headers.cookie?.split(/;\s*/).includes(`${cookieName}=${token}`);
            if (url.pathname === "/" && request.method === "GET") {
                if (url.searchParams.get("token") !== token && !authorized)
                    return error(response, 403, "Invalid preview token.");
                response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
                    "set-cookie": `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/` });
                response.end(html);
                return;
            }
            if ((url.pathname === "/preview.css" || url.pathname === "/preview.js") && request.method === "GET") {
                if (!authorized)
                    return error(response, 403, "Invalid preview token.");
                const asset = url.pathname === "/preview.css" ? "preview.css" : "preview.js";
                response.writeHead(200, { "content-type": asset.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8", "cache-control": "no-store" });
                response.end(readFileSync(join(coreRoot, "cli/assets", asset)));
                return;
            }
            if (!authorized)
                return error(response, 403, "Invalid preview token.");
            if (request.method === "POST" && request.headers.origin !== `http://127.0.0.1:${serverPort}`
                && request.headers.authorization !== `Bearer ${token}`)
                return error(response, 403, "Invalid origin.");
            if (url.pathname === "/api/state" && request.method === "GET") {
                // Rescanned on every poll so documents the agent adds or removes appear without a restart.
                const target = previewTarget(root, initial.relative);
                const current = readReview(root, coreRoot, target);
                const pending = unresolved(current);
                const documents = target.documents.map((entry) => ({ path: entry.relative,
                    sha: digest(readFileSync(entry.path)), unresolved: pending.filter((comment) => comment.document === entry.relative).length }));
                return json(response, 200, { target: target.relative, kind: target.kind, documents, review: current,
                    watching: agentWatching(root, target.relative) });
            }
            if (url.pathname === "/api/document" && request.method === "GET") {
                const document = targetDocument(previewTarget(root, initial.relative), url.searchParams.get("path"));
                const source = readFileSync(document.path, "utf8");
                return json(response, 200, { path: document.relative, sha: digest(source), html: markdown.render(source) });
            }
            if (url.pathname === "/api/comments" && request.method === "POST") {
                const value = await body(request);
                const target = previewTarget(root, initial.relative);
                const current = readReview(root, coreRoot, target);
                const comment = addComment(current, target, value);
                writeReview(root, coreRoot, current);
                return json(response, 201, comment);
            }
            if (url.pathname === "/api/stop" && request.method === "POST" && request.headers.authorization === `Bearer ${token}`) {
                json(response, 200, { stopped: true });
                server.close();
                return;
            }
            error(response, 404, "Unknown preview endpoint.");
        }
        catch (cause) {
            error(response, 400, cause instanceof Error ? cause.message : "Preview request failed.");
        }
    });
    server.on("close", () => { if (existsSync(infoPath))
        rmSync(infoPath); });
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
    const address = server.address();
    if (!address || typeof address === "string")
        throw new Error("Preview server has no port.");
    serverPort = address.port;
    const info = { pid: process.pid, port: serverPort, token, target: initial.relative };
    mkdirSync(dirname(infoPath), { recursive: true });
    atomicWriteFileSync(infoPath, `${JSON.stringify(info)}\n`);
    return info;
}
