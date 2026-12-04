# ORI — Originals, Up Close

Interactive 3D sneaker & streetwear showcase. Academic prototype for UTS Generative AI: every price, product ID, verification and order is simulated.

## Run

```bash
npm ci
npm run dev        # http://localhost:5173
npm run build      # production bundle in dist/
npm run preview    # serve dist/ locally
```

## Jalankan dengan Docker

Dua container: `app` (bundle Vite + route `/api/*`, disajikan `vite preview`) dan `db` (Postgres 16). Start pertama mengisi schema, seed produk, dan data demo otomatis dari `db/*.sql`.

```bash
cp .env.example .env          # isi POSTGRES_PASSWORD & ORI_API_PASSWORD, mis. openssl rand -hex 24
docker compose up -d --build  # build image + nyalakan stack
docker compose ps             # kedua container harus (healthy)
```

Aplikasi berjalan di <http://127.0.0.1:4173>.

| Perlu | Perintah |
|---|---|
| Lihat log | `docker compose logs -f app` |
| Buat akun admin | `docker compose exec -e DATABASE_URL="postgresql://ori:<POSTGRES_PASSWORD>@db:5432/ori?sslmode=disable" app node scripts/db.mjs admin` |
| Masuk psql | `docker compose exec db psql -U ori -d ori` |
| Deploy ulang setelah ganti kode | `git pull && docker compose up -d --build` |
| Stop | `docker compose down` (tambah `-v` kalau mau hapus data juga) |

Port 4173 sengaja hanya dibuka ke `127.0.0.1`; di VPS nginx yang memegang domain + sertifikat TLS lalu mem-proxy ke port itu. Postgres tidak dipublikasikan ke host sama sekali, hanya bisa dihubungi lewat jaringan internal compose.

## Backend

Orders, live stock, verification history and newsletter sign-ups are stored in Postgres (Neon) through Vercel Functions in `api/`. Without `DATABASE_URL` the site runs in local mode. Setup and security notes: [`docs/BACKEND.md`](docs/BACKEND.md).

```bash
cp .env.example .env.local   # add your DATABASE_URL
npm run db:setup             # create tables, seed products
```

## Demo codes

| Valid | Invalid |
|---|---|
| `ORI-NK-AF1-001`, `ORI-AD-SMB-001`, `ORI-NB-550-001` | `ORI-XXXX-999` |

## How the 3D works

- `src/three/shoe.js` builds a procedural sneaker from a model description: last shape, collar line, throat, panels, stitching, laces with a bow, sole layers and decals. Geometry is cached per model, so a colorway only swaps materials.
- `src/three/models.js` holds the nine silhouettes (`af1`, `aj1`, `samba`, `yeezy`, `nb550`, `nb990`, `chuck`, `vans`, `mexico`).
- `src/three/textures.js` generates the leather, suede, canvas, knit and mesh maps plus the zebra knit pattern.
- Each product's `model3D` in `src/data/products.json` decides how it is shown:
  - `{ "model": "af1", "colors": { ... } }` → procedural shoe; colour roles are `base`, `toe`, `mudguard`, `heel`, `eyestay`, `collar`, `stripe`, `tab`, `tongue`, `tag`, `lace`, `mid`, `out`, `thread`, `lining`, `accent`
  - a string `"/models/x.glb"` → any GLB, auto-scaled to the same footprint
  - `null` → photos only
- Hotspots use `"at": "toe" | "laces" | "tongue" | "collar" | "heel" | "stripe" | "stitching" | "sole"` for procedural shoes, or `"position": [x, y, z]` for GLBs.
- The viewer and the photo renderer share one studio: key/fill/rim lights, room environment, ambient occlusion (N8AO) and ACES tone mapping.

## Product photos

Photos in `public/img/products/` and `public/og.webp` are rendered from the same models. After changing a model or colorway, run `npm run dev`, open `/render.html` and click **Download all**. Add `?debug` to colour every part differently, `?only=ORI-NK-AF1-001` for one product, `?views=1,2,back,above` for other angles. The page is dev-only and not part of the build.

## Structure

```text
src/
├── three/          procedural shoe + studio lighting (vanilla three.js)
├── components/     BrandShelf, ProductViewer, SceneKit, cards, navbar, dialogs
├── pages/          Home, Catalog, Product, Verify, Wishlist, Cart, Checkout, OrderSuccess
├── data/           products.json
├── api.js          client for /api with local fallback
└── store.js        cart, wishlist, order state, live inventory
api/                Vercel Functions: health, inventory, orders, verify, newsletter
db/                 schema.sql, seed.sql
scripts/db.mjs      npm run db:setup / db:seed-sql
```

`vercel.json` rewrites every route to `index.html` so `/verify/:code` links from QR codes work after a refresh.
