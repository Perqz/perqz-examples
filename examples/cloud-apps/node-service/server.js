const http = require("node:http");

// standards-ok: env-documented runtime PORT injected by Perqz Cloud container runtime
const port = Number(process.env.PORT || 3000);
const server = http.createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true, service: "node-service" }));
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Listening on :${port}`);
});
