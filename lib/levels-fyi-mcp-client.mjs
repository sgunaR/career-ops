/**
 * Minimal HTTP+SSE client for Levels.fyi hosted MCP (https://mcp.levels.fyi/).
 * No extra dependencies — uses global fetch.
 */

const DEFAULT_URL = 'https://mcp.levels.fyi/';

function parseSseMessages(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!line.startsWith('data: ')) continue;
    try {
      out.push(JSON.parse(line.slice(6)));
    } catch {
      // skip malformed chunk
    }
  }
  return out;
}

function toolResultPayload(result) {
  if (!result) return null;
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const text = result.content?.find((c) => c.type === 'text')?.text;
  if (typeof text === 'string') {
    try {
      return JSON.parse(text);
    } catch {
      return { rawText: text };
    }
  }
  return result;
}

export class LevelsFyiMcpClient {
  /** @param {{ url?: string, fetch?: typeof fetch }} [opts] */
  constructor(opts = {}) {
    this.url = (opts.url || process.env.CAREER_OPS_LEVELS_MCP_URL || DEFAULT_URL).replace(/\/?$/, '/');
    this.fetchFn = opts.fetch || globalThis.fetch;
    this._ready = false;
    this._id = 0;
    this._sessionHeaders = {};
  }

  async #rpc(method, params, { notification = false } = {}) {
    const id = notification ? `n${++this._id}` : ++this._id;
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    const res = await this.fetchFn(this.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...this._sessionHeaders,
      },
      body,
    });
    const session = res.headers.get('mcp-session-id');
    if (session) this._sessionHeaders['mcp-session-id'] = session;
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Levels MCP HTTP ${res.status}: ${text.slice(0, 240)}`);
    }
    const msgs = parseSseMessages(text);
    if (notification) return msgs;
    const msg = msgs.find((m) => m.id === id) || msgs.find((m) => m.result || m.error);
    if (msg?.error) {
      throw new Error(msg.error.message || JSON.stringify(msg.error));
    }
    return msg?.result;
  }

  async connect() {
    if (this._ready) return;
    await this.#rpc('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'career-ops', version: '2.0' },
    });
    await this.#rpc('notifications/initialized', {}, { notification: true });
    this._ready = true;
  }

  /** @param {string} name @param {Record<string, unknown>} [args] */
  async callTool(name, args = {}) {
    await this.connect();
    const result = await this.#rpc('tools/call', { name, arguments: args });
    return toolResultPayload(result);
  }
}