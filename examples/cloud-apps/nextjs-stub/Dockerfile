FROM node:20-alpine
WORKDIR /app
COPY package.json ./
EXPOSE 3000
CMD ["node", "-e", "require('http').createServer((_,r)=>{r.writeHead(200);r.end('ok')}).listen(3000)"]
