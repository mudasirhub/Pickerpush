# Rapid Catalog Entry (Standalone)

Standalone, phone-first rack-walking catalog entry website for adding 5,000+ physical products directly to your Supabase & Cloudflare endpoints **without** mixing into the Prince Picker app (`app/`).

## Features
- **Zero dependency on Prince Picker (`app/`)**: Pure static HTML/CSS/JS talking directly to Supabase PostgREST (`/rest/v1/products`, `/rest/v1/product_batches`, `/rest/v1/rpc/fn_verify_picker`) and Cloudflare Worker (`/health`).
- **Rack Walk Sticky Locks**: Lock Storage (`SHOP`/`WAREHOUSE`), Rack/Level/Bin, Brand, Category, and Low Stock Alert while walking shelves, plus `+1 Bin` / `+1 Level` quick steppers.
- **Scan-First + Duplicate Guard**: Uses USB/Bluetooth barcode scanners or phone camera (`BarcodeDetector` + `jsQR`). If a scanned barcode already exists in Supabase, offers `+ Add Qty & Location`, `+ Add New MRP Batch`, or `Load Full Edit`.
- **2-Tap Quick Chips & Clone Last**: Compose common spare-part + vehicle names in 2 taps, or clone the last saved item.
- **Paginated DB Fetch**: Fetches all rows beyond PostgREST's 1,000-row cap using `Range` pagination.
- **Offline Sync Queue**: Automatically queues saves locally if signal drops inside a warehouse and syncs when back online.
- **Bulk Paste Tab**: Paste multiple `Name | MRP | Qty | Location | Brand | Category | Barcode | SP` lines to batch-upsert in 200-row chunks.

## Deploy Separately (Cloudflare Pages / Static Host)
Deploy **only** the `` folder:
- **Cloudflare Pages**: Build command: *(none)*, Output directory: `.` (root)
- **Local / LAN phone testing**:
  ```bash
  npx serve . -p 4173
  ```
  (Note: Phone camera scanning requires `https://` or `http://localhost`.)
