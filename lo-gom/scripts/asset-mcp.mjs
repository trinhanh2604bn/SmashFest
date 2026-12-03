import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { assetEditFields, suggestAssetEdit, validateAssetEdit } from '../src/editor/asset-edit.js';
import { buildVideoAssetGlb, videoAssetSpec } from './video-asset-glb.mjs';

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const result = (value, isError = false) => ({
  content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
  ...(isError ? { isError: true } : { structuredContent: value }),
});

const shape = {};
for (const [group, fields] of Object.entries(assetEditFields)) {
  shape[group] = z.strictObject(Object.fromEntries(Object.entries(fields).map(([name, rule]) => {
    const field = rule === 'boolean' ? z.boolean() : rule === 'hex' ? z.string().regex(/^#[0-9a-f]{6}$/i)
      : typeof rule[0] === 'number' ? z.number().min(rule[0]).max(rule[1]) : z.enum(rule);
    return [name, field.optional()];
  }))).optional();
}
function createAssetMcp(publishDownload) {
  const server = new McpServer({ name: 'smashfest-asset-workshop', version: '1.2.0' });
  server.registerTool('get_asset_edit_schema', {
    title: 'Read SmashFest asset edit fields',
    description: 'List supported material, lighting, and camera fields and their ranges. The user can paste a validated edit into SmashFest to preview it.',
    annotations: readOnly,
  }, () => result({ fields: assetEditFields }));
  server.registerTool('prepare_asset_edit', {
    title: 'Prepare edits for a SmashFest asset',
    description: 'Validate an edit for the user to preview in the workshop. Return the resulting JSON as a code block to the user. This tool creates a proposal and has no access to game state or files.',
    inputSchema: z.strictObject(shape),
    annotations: readOnly,
  }, edit => {
    try { return result(validateAssetEdit(edit)); }
    catch (error) { return result({ error: error.message }, true); }
  });
  server.registerTool('suggest_asset_preset', {
    title: 'Find a built-in SmashFest preset',
    description: 'Suggest color, material, light, or camera settings from a short Vietnamese or English description.',
    inputSchema: { prompt: z.string().trim().min(1).max(1000), supportsReskin: z.boolean() },
    annotations: readOnly,
  }, ({ prompt, supportsReskin }) => {
    try { return result(suggestAssetEdit(prompt, supportsReskin)); }
    catch (error) { return result({ error: error.message }, true); }
  });
  server.registerTool('build_video_asset', {
    title: 'Build a SmashFest 3D asset (GLB)',
    description: 'Build a real GLB from editable parts that describe one asset and one state. Analyze the supplied reference frames first. Use Y as up, local dimensions in width/height/depth, and set the bottom near Y=0. Use lathe for turned shapes and extrusion for clear silhouettes. Report parts inferred from hidden views. Give the user the returned download link and tell them they can import the GLB in the workshop.',
    inputSchema: videoAssetSpec,
    annotations: readOnly,
  }, async spec => {
    try {
      const { glb, ...summary } = await buildVideoAssetGlb(spec);
      if (publishDownload) return result({ ...summary, downloadUrl: publishDownload(summary.name, glb) });
      const output = result(summary);
      output.content.push({
        type: 'resource',
        resource: { uri: 'smashfest://asset-build/model.glb', mimeType: 'model/gltf-binary', blob: glb.toString('base64') },
      });
      return output;
    } catch (error) {
      return result({ error: error.message }, true);
    }
  });
  return server;
}

function startHttp() {
  const port = Number(process.env.SMASHFEST_MCP_PORT ?? 3197);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SMASHFEST_MCP_PORT');
  const host = '127.0.0.1';
  const authority = `${host}:${port}`;
  const downloadOrigin = new URL(process.env.SMASHFEST_PUBLIC_MCP_URL ?? `http://${authority}`);
  if (downloadOrigin.protocol !== 'https:' && downloadOrigin.origin !== `http://${authority}`) {
    throw new Error('SMASHFEST_PUBLIC_MCP_URL must be an HTTPS URL');
  }
  const downloads = new Map();
  const lifetime = 30 * 60 * 1000;
  function publishDownload(name, glb) {
    if (glb.byteLength > 3 * 1024 * 1024) throw new Error('Generated model exceeds the download size limit');
    for (const [id, entry] of downloads) if (entry.expires <= Date.now()) downloads.delete(id);
    if (downloads.size >= 16) downloads.delete(downloads.keys().next().value);
    const id = randomUUID();
    const filename = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'smashfest-asset';
    downloads.set(id, { glb, filename: filename + '.glb', expires: Date.now() + lifetime });
    return new URL(`/builds/${id}.glb`, downloadOrigin).href;
  }
  const httpServer = createServer({ requestTimeout: 15_000, headersTimeout: 8_000 }, async (request, response) => {
    if (request.headers.host !== authority) { response.writeHead(403).end(); return; }
    const downloadId = request.url?.match(/^\/builds\/([0-9a-f-]{36})\.glb$/)?.[1];
    if (downloadId && (request.method === 'GET' || request.method === 'HEAD')) {
      const entry = downloads.get(downloadId);
      if (!entry || entry.expires <= Date.now()) {
        downloads.delete(downloadId);
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'Content-Type': 'model/gltf-binary',
        'Content-Length': entry.glb.byteLength,
        'Content-Disposition': `attachment; filename="${entry.filename}"`,
        'Cache-Control': 'private, no-store',
      });
      response.end(request.method === 'HEAD' ? undefined : entry.glb);
      return;
    }
    if (request.url !== '/mcp') { response.writeHead(404).end(); return; }
    const origin = request.headers.origin;
    if (origin && origin !== `http://${authority}` && origin !== 'https://chatgpt.com') {
      response.writeHead(403).end();
      return;
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    const server = createAssetMcp(publishDownload);
    response.once('close', () => { void server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response);
    } catch {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
  httpServer.listen(port, host, () => process.stderr.write(`SmashFest MCP listening on http://${authority}/mcp\n`));
}

if (process.argv.includes('--http')) startHttp();
else await createAssetMcp().connect(new StdioServerTransport());
