// Loopback-only disposable inbox. This module is imported only by the local
// fixture launcher; it never connects to a real mail provider.
import net from "node:net";
import { writeFile } from "node:fs/promises";

export async function startLocalSmtp(inboxPath) {
  const messages = [];
  const sockets = new Set();
  let saving = Promise.resolve();
  await writeFile(inboxPath, JSON.stringify({ messages }), { mode: 0o600 });
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    socket.setEncoding("utf8");
    socket.write("220 localhost preview SMTP\r\n");
    let buffer = "";
    let data = null;
    let recipient = "";
    socket.on("data", chunk => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data !== null) {
          if (line !== ".") { data.push(line.replace(/^\.\./, ".")); continue; }
          messages.push({ to: recipient, raw: data.join("\r\n"), at: new Date().toISOString() });
          data = null;
          const copy = JSON.stringify({ messages });
          saving = saving.then(() => writeFile(inboxPath, copy, { mode: 0o600 }));
          saving.then(() => socket.write("250 queued locally\r\n"));
        } else if (/^EHLO|^HELO/i.test(line)) socket.write("250 localhost\r\n");
        else if (/^MAIL FROM:/i.test(line)) socket.write("250 OK\r\n");
        else if (/^RCPT TO:/i.test(line)) {
          recipient = line.match(/<([^>]+)>/)?.[1] || "";
          socket.write(recipient === "fail@preview.invalid" ? "550 Fixture rejects recipient\r\n" : "250 OK\r\n");
        } else if (/^DATA$/i.test(line)) { data = []; socket.write("354 End with dot\r\n"); }
        else if (/^QUIT$/i.test(line)) socket.end("221 Bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    port: server.address().port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise(resolve => server.close(resolve));
      await saving;
    },
  };
}
