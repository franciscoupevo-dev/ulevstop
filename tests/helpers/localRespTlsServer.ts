import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tls, { type TLSSocket } from 'node:tls';

interface ClientSession {
  socket: TLSSocket;
  authenticated: boolean;
  respVersion: 2 | 3;
  channels: Set<string>;
  patterns: Set<string>;
  buffer: Buffer;
}

function encodeBulk(val: string | Buffer): Buffer {
  const payload = Buffer.isBuffer(val) ? val : Buffer.from(val, 'utf-8');
  return Buffer.concat([
    Buffer.from(`$${payload.length}\r\n`, 'utf-8'),
    payload,
    Buffer.from('\r\n', 'utf-8'),
  ]);
}

function encodeFrame(prefix: '*' | '>', items: Array<Buffer | string | number>): Buffer {
  const parts: Buffer[] = [Buffer.from(`${prefix}${items.length}\r\n`, 'utf-8')];
  for (const item of items) {
    if (typeof item === 'number') {
      parts.push(Buffer.from(`:${Math.trunc(item)}\r\n`, 'utf-8'));
    } else {
      parts.push(encodeBulk(item));
    }
  }
  return Buffer.concat(parts);
}

function patternToRegex(pattern: string): RegExp {
  let out = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') out += '.*';
    else if (ch === '?') out += '.';
    else if ('\\.^$+{}()|[]'.includes(ch)) out += `\\${ch}`;
    else out += ch;
  }
  out += '$';
  return new RegExp(out);
}

function tryParseRespArray(buf: Buffer): { args: Buffer[]; consumed: number } | null {
  if (buf.length === 0) return null;
  if (buf[0] !== 0x2a /* '*' */) {
    // Inline command fallback
    const lineEnd = buf.indexOf('\r\n');
    if (lineEnd === -1) return null;
    const line = buf.subarray(0, lineEnd).toString('utf-8').trim();
    const args = line ? line.split(/\s+/).map((s) => Buffer.from(s, 'utf-8')) : [];
    return { args, consumed: lineEnd + 2 };
  }

  let offset = 1;
  const countEnd = buf.indexOf('\r\n', offset);
  if (countEnd === -1) return null;
  const count = Number.parseInt(buf.subarray(offset, countEnd).toString('ascii'), 10);
  if (!Number.isFinite(count) || count < 0) return null;
  offset = countEnd + 2;

  const args: Buffer[] = [];
  for (let i = 0; i < count; i++) {
    if (offset >= buf.length || buf[offset] !== 0x24 /* '$' */) {
      return null;
    }
    const lenEnd = buf.indexOf('\r\n', offset + 1);
    if (lenEnd === -1) return null;
    const bulkLen = Number.parseInt(buf.subarray(offset + 1, lenEnd).toString('ascii'), 10);
    if (!Number.isFinite(bulkLen) || bulkLen < 0) return null;
    const dataStart = lenEnd + 2;
    const dataEnd = dataStart + bulkLen;
    if (dataEnd + 2 > buf.length) return null;
    args.push(Buffer.from(buf.subarray(dataStart, dataEnd)));
    offset = dataEnd + 2;
  }

  return { args, consumed: offset };
}

export interface LocalRespTlsServer {
  port: number;
  host: string;
  password: string;
  redissUrl: string;
  getCommandCounts: () => Record<string, number>;
  forceDropAllSockets: () => void;
  close: () => Promise<void>;
}

export async function startLocalRespTlsServer(options?: {
  password?: string;
}): Promise<LocalRespTlsServer> {
  const password = options?.password || 'local_tls_test_password_9911';
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ulevo-resp-tls-'));
  const keyPath = path.join(tempDir, 'server.key');
  const certPath = path.join(tempDir, 'server.crt');

  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  );

  const key = fs.readFileSync(keyPath);
  const cert = fs.readFileSync(certPath);

  const kvStore = new Map<string, { value: Buffer; expiresAt: number | null }>();
  const hashStore = new Map<string, Map<string, Buffer>>();
  const sessions = new Set<ClientSession>();
  const commandCounts: Record<string, number> = {};

  const writeSafe = (session: ClientSession, chunk: Buffer | string) => {
    if (!session.socket.destroyed && session.socket.writable) {
      session.socket.write(chunk);
    }
  };

  const handleCommand = (session: ClientSession, args: Buffer[]) => {
    if (args.length === 0) return;
    const cmd = args[0].toString('ascii').toUpperCase();
    commandCounts[cmd] = (commandCounts[cmd] || 0) + 1;

    if (cmd === 'HELLO') {
      const requestedProto = args[1] ? Number(args[1].toString('ascii')) : 3;
      const proto: 2 | 3 = requestedProto === 2 ? 2 : 3;
      for (let i = 2; i < args.length; i++) {
        const flag = args[i].toString('ascii').toUpperCase();
        if (flag === 'AUTH' && i + 2 < args.length) {
          const providedPass = args[i + 2].toString('utf-8');
          if (providedPass !== password) {
            writeSafe(session, '-WRONGPASS invalid username-password pair.\r\n');
            return;
          }
          session.authenticated = true;
          i += 2;
        } else if (flag === 'SETNAME' && i + 1 < args.length) {
          i += 1;
        }
      }
      session.respVersion = proto;
      if (proto === 3) {
        writeSafe(
          session,
          '%2\r\n$6\r\nserver\r\n$5\r\nredis\r\n$5\r\nproto\r\n:3\r\n',
        );
      } else {
        writeSafe(
          session,
          encodeFrame('*', ['server', 'redis', 'proto', 2]),
        );
      }
      return;
    }

    if (cmd === 'AUTH') {
      const providedPass =
        args.length >= 3 ? args[2].toString('utf-8') : (args[1]?.toString('utf-8') ?? '');
      if (providedPass !== password) {
        writeSafe(session, '-WRONGPASS invalid username-password pair.\r\n');
        return;
      }
      session.authenticated = true;
      writeSafe(session, '+OK\r\n');
      return;
    }

    if (!session.authenticated) {
      writeSafe(session, '-NOAUTH Authentication required.\r\n');
      return;
    }

    if (cmd === 'PING') {
      if (args[1]) {
        writeSafe(session, encodeBulk(args[1]));
      } else {
        writeSafe(session, '+PONG\r\n');
      }
      return;
    }

    if (cmd === 'QUIT') {
      writeSafe(session, '+OK\r\n');
      session.socket.end();
      return;
    }

    if (cmd === 'CLIENT') {
      writeSafe(session, '+OK\r\n');
      return;
    }

    if (cmd === 'GET') {
      const keyName = args[1]?.toString('utf-8') || '';
      const entry = kvStore.get(keyName);
      if (!entry || (entry.expiresAt !== null && Date.now() > entry.expiresAt)) {
        if (entry) kvStore.delete(keyName);
        writeSafe(session, session.respVersion === 3 ? '_\r\n' : '$-1\r\n');
        return;
      }
      writeSafe(session, encodeBulk(entry.value));
      return;
    }

    if (cmd === 'SET') {
      const keyName = args[1]?.toString('utf-8') || '';
      const value = args[2] ? Buffer.from(args[2]) : Buffer.alloc(0);
      let expiresAt: number | null = null;
      for (let i = 3; i < args.length; i++) {
        const opt = args[i].toString('ascii').toUpperCase();
        if (opt === 'EX' && args[i + 1]) {
          const sec = Number(args[i + 1].toString('ascii'));
          if (Number.isFinite(sec) && sec > 0) expiresAt = Date.now() + sec * 1000;
          i += 1;
        } else if (opt === 'PX' && args[i + 1]) {
          const ms = Number(args[i + 1].toString('ascii'));
          if (Number.isFinite(ms) && ms > 0) expiresAt = Date.now() + ms;
          i += 1;
        }
      }
      kvStore.set(keyName, { value, expiresAt });
      writeSafe(session, '+OK\r\n');
      return;
    }

    if (cmd === 'DEL') {
      let deleted = 0;
      for (let i = 1; i < args.length; i++) {
        const keyName = args[i].toString('utf-8');
        if (kvStore.delete(keyName)) deleted += 1;
        if (hashStore.delete(keyName)) deleted += 1;
      }
      writeSafe(session, `:${deleted}\r\n`);
      return;
    }

    if (cmd === 'HSET') {
      const keyName = args[1]?.toString('utf-8') || '';
      let hash = hashStore.get(keyName);
      if (!hash) {
        hash = new Map<string, Buffer>();
        hashStore.set(keyName, hash);
      }
      let added = 0;
      for (let i = 2; i + 1 < args.length; i += 2) {
        const field = args[i].toString('utf-8');
        const val = Buffer.from(args[i + 1]);
        if (!hash.has(field)) added += 1;
        hash.set(field, val);
      }
      writeSafe(session, `:${added}\r\n`);
      return;
    }

    if (cmd === 'HGETALL') {
      const keyName = args[1]?.toString('utf-8') || '';
      const hash = hashStore.get(keyName);
      const entries = hash ? Array.from(hash.entries()) : [];
      if (session.respVersion === 3) {
        const parts: Buffer[] = [Buffer.from(`%${entries.length}\r\n`, 'utf-8')];
        for (const [field, val] of entries) {
          parts.push(encodeBulk(field));
          parts.push(encodeBulk(val));
        }
        writeSafe(session, Buffer.concat(parts));
      } else {
        const flat: Array<string | Buffer> = [];
        for (const [field, val] of entries) {
          flat.push(field, val);
        }
        writeSafe(session, encodeFrame('*', flat));
      }
      return;
    }

    if (cmd === 'HDEL') {
      const keyName = args[1]?.toString('utf-8') || '';
      const hash = hashStore.get(keyName);
      let deleted = 0;
      if (hash) {
        for (let i = 2; i < args.length; i++) {
          if (hash.delete(args[i].toString('utf-8'))) deleted += 1;
        }
        if (hash.size === 0) hashStore.delete(keyName);
      }
      writeSafe(session, `:${deleted}\r\n`);
      return;
    }

    const pushType: '*' | '>' = session.respVersion === 3 ? '>' : '*';

    if (cmd === 'SUBSCRIBE') {
      for (let i = 1; i < args.length; i++) {
        const ch = args[i].toString('utf-8');
        session.channels.add(ch);
        writeSafe(
          session,
          encodeFrame(pushType, ['subscribe', args[i], session.channels.size + session.patterns.size]),
        );
      }
      return;
    }

    if (cmd === 'UNSUBSCRIBE') {
      const targets = args.length > 1 ? args.slice(1) : Array.from(session.channels).map((c) => Buffer.from(c));
      for (const chBuf of targets) {
        const ch = chBuf.toString('utf-8');
        session.channels.delete(ch);
        writeSafe(
          session,
          encodeFrame(pushType, ['unsubscribe', chBuf, session.channels.size + session.patterns.size]),
        );
      }
      return;
    }

    if (cmd === 'PSUBSCRIBE') {
      for (let i = 1; i < args.length; i++) {
        const pat = args[i].toString('utf-8');
        session.patterns.add(pat);
        writeSafe(
          session,
          encodeFrame(pushType, ['psubscribe', args[i], session.channels.size + session.patterns.size]),
        );
      }
      return;
    }

    if (cmd === 'PUNSUBSCRIBE') {
      const targets = args.length > 1 ? args.slice(1) : Array.from(session.patterns).map((p) => Buffer.from(p));
      for (const patBuf of targets) {
        const pat = patBuf.toString('utf-8');
        session.patterns.delete(pat);
        writeSafe(
          session,
          encodeFrame(pushType, ['punsubscribe', patBuf, session.channels.size + session.patterns.size]),
        );
      }
      return;
    }

    if (cmd === 'PUBLISH') {
      const channelBuf = args[1] || Buffer.alloc(0);
      const channel = channelBuf.toString('utf-8');
      const messageBuf = args[2] || Buffer.alloc(0);
      let receivers = 0;

      for (const target of sessions) {
        const targetPush: '*' | '>' = target.respVersion === 3 ? '>' : '*';
        if (target.channels.has(channel)) {
          writeSafe(target, encodeFrame(targetPush, ['message', channelBuf, messageBuf]));
          receivers += 1;
        }
        for (const pat of target.patterns) {
          if (patternToRegex(pat).test(channel)) {
            writeSafe(target, encodeFrame(targetPush, ['pmessage', pat, channelBuf, messageBuf]));
            receivers += 1;
          }
        }
      }
      writeSafe(session, `:${receivers}\r\n`);
      return;
    }

    writeSafe(session, `-ERR unsupported command '${cmd}'\r\n`);
  };

  const server = tls.createServer({ key, cert }, (socket) => {
    const session: ClientSession = {
      socket,
      authenticated: false,
      respVersion: 2,
      channels: new Set<string>(),
      patterns: new Set<string>(),
      buffer: Buffer.alloc(0),
    };
    sessions.add(session);

    socket.on('data', (chunk) => {
      session.buffer = Buffer.concat([session.buffer, chunk]);
      while (session.buffer.length > 0) {
        const parsed = tryParseRespArray(session.buffer);
        if (!parsed) break;
        session.buffer = session.buffer.subarray(parsed.consumed);
        handleCommand(session, parsed.args);
      }
    });

    socket.on('close', () => {
      sessions.delete(session);
    });
    socket.on('error', () => {
      sessions.delete(session);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    port,
    host: '127.0.0.1',
    password,
    redissUrl: `rediss://default:${encodeURIComponent(password)}@127.0.0.1:${port}`,
    getCommandCounts: () => ({ ...commandCounts }),
    forceDropAllSockets: () => {
      for (const s of sessions) {
        s.socket.destroy();
      }
      sessions.clear();
    },
    close: async () => {
      for (const s of sessions) {
        s.socket.destroy();
      }
      sessions.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}
