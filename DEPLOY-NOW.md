# Neksoft Website + CMS — quick deployment

## 1. Run locally first

Requirements: Node.js 22 LTS (Node 20.9+ is the minimum for Next.js 16) and npm.

```bash
npm run setup
npm install
npm test
npm run build
npm start
```

Open:
- Website: `http://localhost:3000/`
- CMS: `http://localhost:3000/cms/`

`npm run setup` creates `.env.local` and prints a unique CMS administrator password. Save it securely. Do not share it with site visitors or commit `.env.local`.

## 2. Recommended production deployment

Vercel production stores CMS records in MongoDB Atlas and new uploaded files in Cloudflare R2. Local development keeps filesystem storage unless `CMS_MEDIA_STORAGE_PROVIDER=r2` is selected.

For a public HTTPS staging domain, configure `.env.local`:

```env
CMS_PASSWORD=use-a-long-unique-password
CMS_SECRET=use-a-random-secret-at-least-32-characters
APP_ORIGIN=https://staging.example.com
CMS_COOKIE_SECURE=true
SITE_INDEXABLE=false
MONGODB_URI=mongodb+srv://<rotated-user>:<rotated-password>@<atlas-cluster>/<database>
```

Add `MONGODB_URI` to Vercel as a server-only environment variable. Optionally set `MONGODB_DB` if the database name is not present in the URI. Also set `CMS_PASSWORD`, `CMS_SECRET`, `APP_ORIGIN` and `CMS_COOKIE_SECURE=true`. For new image and video uploads, set `CMS_MEDIA_STORAGE_PROVIDER=r2`, `CF_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and `R2_PUBLIC_BASE` as server-only variables. Use an R2 access key restricted to object read/write on the target bucket. `CF_API_TOKEN` and `CF_CUSTOMER_CODE` are not needed for uploads. Keep the CloudFront domain only if older media URLs still use it.

The app automatically selects MongoDB for CMS records on Vercel production. It stores documents in `neksoft_cms_records` and new image objects in the configured R2 bucket under `media/`. MongoDB remains required for content, leads and media metadata. Existing local/GridFS media continues to be served.

To migrate existing local CMS content and media, run `CMS_DATA_DIR=<old-data-directory> npm run migrate:mongodb` from a machine that can access the old files. Run this before switching traffic. The migration does not remove local files or overwrite existing MongoDB/GridFS records.

Then install, test, build and start:

```bash
npm install
npm test
npm run build
npm start
```

Put Nginx or Caddy with HTTPS in front of the app. Keep Atlas and R2 credentials private; back up the CMS records collection and media bucket together.

### Docker option

Create `.env.local` as above, then run:

```bash
docker compose up --build -d
```

The Compose file binds the app to `127.0.0.1:3000` and keeps CMS data in a named Docker volume. Configure an HTTPS reverse proxy to that local port. Do not expose port 3000 directly to the public internet.

## 3. Before switching the live domain

1. Open `/cms/`, sign in and confirm the website, page editor, layout presets and live side-by-side preview.
2. Review every page, image, logo, contact detail, event image, founder details and case-study permission.
3. Test save draft, private preview, publish, restore, media upload, redirects and CMS data persistence after restart.
4. Back up the existing live website and its media. Check the full WordPress URL inventory and add any missing redirects.
5. Set `APP_ORIGIN=https://neksoft.com`, `CMS_COOKIE_SECURE=true`, and `SITE_INDEXABLE=true` only when the production domain is ready to be indexed. Restart the app and verify `/robots.txt` and `/sitemap.xml`.

## Important

- The project contains the CMS and public website in one Next.js app. Do not deploy the standalone HTML preview as the live website.
- Vercel production uses MongoDB Atlas; local filesystem storage is retained only for development or explicitly configured non-Vercel local deployments.
- Contact enquiries can be stored in the private CMS inbox when enabled; email or CRM notifications are not configured by default.
- Run `npm test`, `npm run build` and a staging smoke test before DNS cutover.
