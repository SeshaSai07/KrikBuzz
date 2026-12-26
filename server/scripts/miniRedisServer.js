import net from 'node:net';

function encodeBulkString(str) {
  const buf = Buffer.from(String(str), 'utf8');
  return `$${buf.length}\r\n${buf.toString('utf8')}\r\n`;
}

function encodeArray(items) {
  let out = `*${items.length}\r\n`;
  for (const item of items) {
    if (typeof item === 'number') out += `:${item}\r\n`;
    else out += encodeBulkString(item);
  }
  return out;
}

function parseRespCommands(bufferStr) {
  const commands = [];
  let idx = 0;
  while (idx < bufferStr.length) {
    if (bufferStr[idx] !== '*') break;
    const lineEnd = bufferStr.indexOf('\r\n', idx);
    if (lineEnd === -1) break;
    const count = Number.parseInt(bufferStr.slice(idx + 1, lineEnd), 10);
    let cursor = lineEnd + 2;
    const args = [];
    let complete = true;
    for (let i = 0; i < count; i += 1) {
      if (bufferStr[cursor] !== '$') {
        complete = false;
        break;
      }
      const lenEnd = bufferStr.indexOf('\r\n', cursor);
      if (lenEnd === -1) {
        complete = false;
        break;
      }
      const byteLen = Number.parseInt(bufferStr.slice(cursor + 1, lenEnd), 10);
      const dataStart = lenEnd + 2;
      const dataEnd = dataStart + byteLen;
      if (bufferStr.length < dataEnd + 2) {
        complete = false;
        break;
      }
      args.push(bufferStr.slice(dataStart, dataEnd));
      cursor = dataEnd + 2;
    }
    if (!complete) break;
    commands.push(args);
    idx = cursor;
  }
  return { commands, remaining: bufferStr.slice(idx) };
}

/**
 * Minimal in-process RESP2 TCP Pub/Sub server so real `ioredis` connections
 * can be verified end-to-end across two separate wsHub instances without requiring
 * an external redis-server daemon.
 */
export async function startMiniRedisServer() {
  const channelSubs = new Map();
  const sockets = new Set();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    const clientChannels = new Set();
    let pending = '';

    socket.on('data', (chunk) => {
      pending += chunk.toString('utf8');
      const { commands, remaining } = parseRespCommands(pending);
      pending = remaining;

      for (const args of commands) {
        const cmd = String(args[0] || '').toUpperCase();
        if (cmd === 'PING') {
          socket.write(args[1] ? encodeBulkString(args[1]) : '+PONG\r\n');
        } else if (cmd === 'HELLO') {
          socket.write("-ERR unknown command 'HELLO'\r\n");
        } else if (cmd === 'QUIT') {
          socket.write('+OK\r\n');
          socket.end();
        } else if (cmd === 'CLIENT' || cmd === 'SELECT') {
          socket.write('+OK\r\n');
        } else if (cmd === 'SUBSCRIBE') {
          for (const ch of args.slice(1)) {
            clientChannels.add(ch);
            let set = channelSubs.get(ch);
            if (!set) {
              set = new Set();
              channelSubs.set(ch, set);
            }
            set.add(socket);
            socket.write(encodeArray(['subscribe', ch, clientChannels.size]));
          }
        } else if (cmd === 'UNSUBSCRIBE') {
          const targets = args.length > 1 ? args.slice(1) : [...clientChannels];
          for (const ch of targets) {
            clientChannels.delete(ch);
            channelSubs.get(ch)?.delete(socket);
            socket.write(encodeArray(['unsubscribe', ch, clientChannels.size]));
          }
        } else if (cmd === 'PUBLISH') {
          const [ch, msg] = args.slice(1);
          const subs = channelSubs.get(ch);
          let count = 0;
          if (subs) {
            const frame = encodeArray(['message', ch, msg]);
            for (const subSocket of subs) {
              if (!subSocket.destroyed) {
                subSocket.write(frame);
                count += 1;
              }
            }
          }
          socket.write(`:${count}\r\n`);
        } else {
          socket.write('+OK\r\n');
        }
      }
    });

    const cleanup = () => {
      sockets.delete(socket);
      for (const ch of clientChannels) {
        channelSubs.get(ch)?.delete(socket);
      }
      clientChannels.clear();
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `redis://127.0.0.1:${port}`,
    close: async () => {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
