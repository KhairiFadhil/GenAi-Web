# ORI sebagai satu container: build bundle Vite, lalu `vite preview` menyajikannya.
# Preview juga melayani /api/* (apiRoutes() di vite.config.js) beserta header keamanan
# dari vercel.json, jadi tidak perlu server HTTP tersendiri.
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Layer dependency dipisah: npm ci hanya jalan ulang kalau lockfile berubah.
# --include=dev wajib: vite + @vitejs/plugin-react dibutuhkan saat build DAN saat preview.
COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .
RUN npm run build

# ponytail: satu stage, bukan multi-stage — karena preview butuh devDependencies,
# memisah tahap runtime tidak menghemat ukuran image sama sekali.
USER node
EXPOSE 4173
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4173/api/health || exit 1
CMD ["npm", "run", "preview", "--", "--host", "0.0.0.0", "--port", "4173"]
