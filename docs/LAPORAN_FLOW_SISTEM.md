# Laporan Flow Sistem — BMS (SPPG / MBG Supply Chain Engine)

> Disusun dari kode yang berjalan saat ini (branch `main`, commit `630faec`, 28 Nov 2026).
> Isi laporan ini adalah **apa yang benar-benar dilakukan kode**, bukan rencana di PRD. Jika ada beda dengan `docs/PRD.md`, yang berlaku di aplikasi adalah yang tertulis di sini.

---

## 1. Gambaran Umum

Koperasi berperan sebagai perantara antara **Dapur SPPG/MBG** (pembeli) dan **Supplier** (penjual). Alurnya dari ujung ke ujung:

```mermaid
flowchart LR
    A[Dapur buat Order] --> B{Cut-off Tier}
    B -->|Tier 1 / 3| C[Order masuk]
    B -->|Tier 2| R[Approval Revisi Ops] -->|Disetujui| C
    C --> K{Kategori barang}
    K -->|KERING| S[Daftar Belanja → Nota Kering → Stok Gudang FIFO]
    S --> SJ[Ops terbitkan SURAT JALAN]
    K -->|BASAH| TT[Ops terbitkan TANDA TERIMA]
    TT --> NB[Nota Basah per Supplier]
    SJ --> STT[Dapur isi STT + foto]
    NB --> STT
    TT --> STT
    STT --> V[Crosscheck H+1 Ops → VERIFIED]
    V --> INV[Invoice per Supplier ke Dapur]
    V --> AP[Tagihan Supplier / Utang]
    INV --> P1[Approve → ISSUED → PAID]
    AP --> P2[Approve → ISSUED → PAID]
```

### Status Order

| Status | Kapan terjadi |
|---|---|
| `DRAFT` | Order baru dibuat (1 Order per Dapur per tanggal kirim — unique `dapur_id + delivery_date`). |
| `SUBMITTED` | Item masuk lewat Tier 1 (auto-merge). |
| `LOCKED` | Begitu ada **satu saja** baris Order masuk ke dokumen pengiriman (SJ/TT). |
| `COMPLETED` | Semua invoice Order sudah final (ISSUED/OVERDUE/PAID) **dan** semua baris sudah terkirim. |
| `CANCELLED` | Order dibatalkan; dikecualikan dari pengiriman, belanja, dan penambahan item. |

---

## 2. Peran & Hak Akses (RBAC)

Sumber: `database/seeders/RoleAndPermissionSeeder.php`. Role dinamis (Spatie), bisa diubah di menu **Admin → Role & Permission**.

| Role | Permission default | Menu yang terlihat |
|---|---|---|
| **dapur** | `orders.manage` | Dapur → Order Saya |
| **ops** | `delivery-notes.manage`, `delivery-verifications.manage`, `revisions.approve`, `fleet.manage` | Ops (Pengiriman, Crosscheck H+1, Approval Revisi), Armada, Driver |
| **purchasing** | `pricing.manage`, `items.manage`, `suppliers.manage`, `satuans.manage`, `purchase-orders.manage`, `purchase-notes.manage` | Master (Barang, Satuan, Supplier, Harga Harian), Daftar Belanja Kering, Nota Pembelian |
| **finance** | `invoices.manage`, `supplier-bills.manage`, `bank-accounts.manage` | Invoice, Utang Supplier, Rekening Bank |
| **gudang** | `stock.manage` | Gudang → Stok Barang |
| **admin** | semua permission | semua menu |

**Catatan maker-checker:** `invoices.approve` dan `supplier-bills.approve` **tidak diberikan ke role finance** secara default — hanya admin. Artinya Finance = *Maker* (generate draft), dan approval + tandai lunas = *Checker* (role terpisah).

**Scoping data:** user Dapur hanya bisa melihat Order & dokumen miliknya (`dapur_id` user dicek di setiap aksi `Dapur/OrderController`, selain itu `403`).

---

## 3. Flow 1 — Master Data & Harga

**Menu:** Master → Barang / Satuan / Supplier / Dapur / Harga Harian / Template Dokumen / Armada / Driver / Rekening Bank.

- **Barang (`items`)** punya kategori `DRY_GOODS` (Kering) atau `WET_GOODS` (Basah), supplier default, `base_cost_price`, `base_selling_price`, dan margin (`PERCENTAGE` atau `NOMINAL`).
- **Harga Harian** (`PricingEngineService::processDailyPrices`), dalam satu transaksi:
  1. Simpan/update `daily_prices` (item + tanggal): harga modal dan harga jual hasil margin.
  2. Isi `final_cost_price` / `final_selling_price` pada baris Order **LOCKED** di tanggal kirim itu — **kecuali** baris yang sudah punya Nota Pembelian, baris yang harganya sudah sama, atau baris yang sudah tertagih final.
  3. Draft invoice/tagihan yang terdampak di-`VOID` agar tidak di-approve dengan angka lama.
  4. Update `items.base_cost_price` & `base_selling_price` (master sync).

---

## 4. Flow 2 — Order Dapur & Cut-off Multi-Tier

**Menu:** Dapur → Order Saya. **Service:** `RevisionGateService`.

1. Dapur memilih tanggal kirim, barang, supplier (default dari master), dan qty. Harga modal/margin **tidak dikirim ke browser Dapur**.
2. Jika Order untuk tanggal itu sudah ada, item ditambahkan ke Order yang sama (baris berikutnya ditandai `is_addon`). Order `CANCELLED`/`COMPLETED` tidak bisa ditambah.
3. Tier ditentukan dari jam sekarang (WIB):

| Tier | Kondisi | Efek |
|---|---|---|
| **Tier 1** | Sebelum hari-H, ≤ 17:00 WIB | Auto-merge; Order → `SUBMITTED`. |
| **Tier 2** | Sebelum hari-H, > 17:00 WIB | Item dibuat tapi **pending** (dicatat di `audit_logs`), tidak ikut pengiriman/belanja sampai disetujui Ops. |
| **Tier 3** | Pada hari-H pengiriman | Emergency override; langsung masuk, dicatat di log. |

4. **Approval Revisi (Ops):** menu Ops → Approval Revisi. *Approve* → item ikut alur normal. *Reject* → item batch itu dihapus.
5. Dapur boleh edit/hapus item **selama item belum masuk dokumen pengiriman** (`surat_jalan_id IS NULL`).

---

## 5. Flow 3 — Pengadaan Barang Kering (Daftar Belanja → Nota → Gudang)

**Menu:** Purchasing → Daftar Belanja Kering, Nota Pembelian; Gudang → Stok Barang.

```mermaid
flowchart LR
    O[Baris Order KERING<br/>belum terkirim] --> DB[Daftar Belanja<br/>butuh - stok = harus dibeli]
    DB --> NK[Nota Pembelian Kering]
    NK --> LOT[Lot stok baru<br/>harga = harga nota]
    LOT --> FIFO[Dipakai FIFO saat SJ terbit]
```

1. **Daftar Belanja Kering** (`PurchaseNoteService::shoppingList`): total qty semua baris DRY_GOODS yang belum punya SJ (Order ≤ tanggal yang dipilih, tidak termasuk Tier 2 pending) dikurangi stok Gudang → kolom *harus dibeli*.
2. **Nota Pembelian Kering**: barang yang dibeli langsung (mis. belanja Sabtu) masuk Gudang sebagai **lot FIFO baru** dengan harga nota. Lampiran file nota opsional. Nomor `NOTA/{YYYYMMDD}/{nn}`.
3. Harga nota terbaru (berdasarkan tanggal nota) menjadi harga acuan di master barang.
4. **Stok Gudang** (`StockService`): stok tidak disimpan sebagai saldo, selalu `SUM(stock_lots.qty_remaining)`. Ada riwayat pergerakan dan **Stok Opname** (selisih lebih → lot penyesuaian; selisih kurang → dipotong FIFO; tercatat `OPNAME_ADJUST`).
5. Nota kering tidak bisa dikoreksi jika stoknya sudah terpakai pengiriman atau sudah tertagih final.

> **Purchase Order (PO) sudah dipensiunkan** sejak 2026-11-05. Menunya dihapus; route/halaman masih ada untuk melihat PO lama. Pembuatan draft PO otomatis saat stok kurang juga sudah tidak dipanggil — kekurangan stok kini muncul di Daftar Belanja.

---

## 6. Flow 4 — Dokumen Pengiriman (Surat Jalan & Tanda Terima)

**Menu:** Ops → Pengiriman (SJ & TT). **Service:** `DeliveryNoteService::generateDocuments`.

| | **SURAT JALAN** (`SJ/…`) | **TANDA TERIMA** (`TT/…`) |
|---|---|---|
| Barang | DRY_GOODS (Kering) | WET_GOODS (Basah) |
| Dikirim oleh | Koperasi (dari Gudang) | Supplier langsung ke Dapur |
| Baris yang diambil | Semua baris kering Dapur dengan tanggal kirim **≤ tanggal pengiriman** (mis. kiriman mingguan hari Minggu menggabungkan beberapa Order harian) | Baris basah dengan tanggal kirim **= tanggal pengiriman** |
| Cek stok | Ya, FIFO | Tidak |

**Langkah generate (satu `DB::transaction`):**

1. Kunci baris Dapur (`lockForUpdate`) — menyerialkan semua pembuatan dokumen untuk Dapur itu.
2. Ambil kandidat: `order_items` dengan `surat_jalan_id IS NULL`, kategori sesuai, Order tidak `CANCELLED`/`COMPLETED`, bukan Tier 2 pending. Baris dan Order dikunci.
3. **Khusus SJ:** stok dibagi berurutan (tanggal kirim paling awal dulu, lalu urutan input). Baris yang stoknya tidak cukup penuh **ditahan** (tetap `NULL`) dan muncul di Daftar Belanja.
4. Buat **satu dokumen per Dapur** untuk semua supplier (`supplier_id = NULL`; supplier ada di tiap baris). Dokumen pertama untuk (Dapur, jenis, tanggal) = `PRIMARY`, berikutnya `ADDON`. Nomor: `SJ|TT/{YYYYMMDD}/{KODE_DAPUR}/{nn}`.
5. Setiap baris ditempel ke dokumen:
   - Kering → stok dipotong FIFO; `final_cost_price` = rata-rata tertimbang lot yang terpakai; `final_selling_price` = harga + margin.
   - Basah → jika sudah ada harga harian untuk tanggal itu, harga diisi.
6. Order yang terlibat → `LOCKED`.
7. PDF dibuat setelah commit (gagal PDF tidak membatalkan dokumen; dibuat ulang saat download).

Dokumen bisa memakai **Template Dokumen**, **Armada**, dan **Driver** yang dipilih Ops.

---

## 7. Flow 5 — Nota Pembelian Basah

**Menu:** Purchasing → Nota Pembelian (dari Tanda Terima). **Service:** `PurchaseNoteService::createWetNote`.

1. Satu nota per **(Tanda Terima, Supplier)**.
2. Setiap baris supplier tersebut di Tanda Terima harus diisi tepat sekali (qty & harga dari nota fisik).
3. Harga nota menjadi `final_cost_price` baris itu saja → dua Dapur bisa punya harga berbeda untuk barang yang sama di hari yang sama.
4. Harga harian & master barang ikut diperbarui sebagai acuan Order berikutnya.
5. Draft invoice/tagihan terkait di-`VOID`; ditolak jika sudah tertagih final.

---

## 8. Flow 6 — Penerimaan di Dapur (STT) & Crosscheck H+1

**Menu Dapur:** Order Saya → detail Order. **Menu Ops:** Crosscheck H+1.

```mermaid
stateDiagram-v2
    [*] --> PENDING: dokumen terbit
    PENDING --> VERIFIED: Ops verifikasi (semua STT terisi)
    PENDING --> DISCREPANCY: Ops catat selisih
    DISCREPANCY --> VERIFIED
    VERIFIED --> DISCREPANCY: dibuka ulang (hanya jika belum tertagih final)
```

1. **STT (Surat Tanda Terima):** Dapur mengisi per baris `qty_received`, `qty_rejected`, dan alasan tolak.
   - `qty_received ≤ qty_ordered`, `qty_rejected ≤ qty_received`.
   - Tidak bisa diubah jika dokumen sudah `VERIFIED`.
   - PDF Tanda Terima berisi hasil STT dibuat ulang setiap simpan.
2. **Foto kedatangan:** Dapur mengunggah foto per dokumen (tidak bisa diubah setelah VERIFIED).
3. **Crosscheck H+1 (Ops):** Ops mencocokkan STT + foto, lalu:
   - **Verify** → `VERIFIED` (ditolak jika masih ada baris tanpa STT).
   - **Discrepancy** → `DISCREPANCY` dengan catatan. Membuka ulang dokumen VERIFIED ditolak bila invoice/tagihan sudah final; draft yang ada di-`VOID`.
4. Setiap perubahan status tercatat di `audit_logs`.

---

## 9. Flow 7 — Invoice ke Dapur (Piutang / AR)

**Menu:** Finance → Invoice. **Service:** `SplitInvoiceService`.

**Generate (Maker, `invoices.manage`)** — per Order:

1. Syarat:
   - Semua baris yang sudah dikirim sudah punya STT.
   - Semua dokumen pengiriman Order sudah `VERIFIED`.
   - Semua baris yang akan ditagih sudah punya `final_selling_price` (jika belum, error menyebut barang & tanggal yang belum punya Nota / Harga Harian).
2. Ditagih **dipisah per supplier**; nilai = Σ `(qty_received − qty_rejected) × final_selling_price`.
3. Nomor `INV/{YYYYMMDD}/{KODE_DAPUR}/{KODE_SUPPLIER}/{nn}`. Status awal `DRAFT`, belum ada PDF.
4. Generate ulang:
   - Total tidak berubah → invoice final dibiarkan.
   - Ada kiriman susulan → invoice ISSUED/OVERDUE kembali ke `DRAFT` dengan nomor yang sama dan total baru.
   - Invoice `PAID` tidak pernah dibuka ulang → sisa yang belum tertagih dibuat sebagai **invoice tambahan** (template wajib memuat `${total_barang}` dan `${sudah_dibayar}`).

**Approve / Reject / Bayar (Checker, `invoices.approve`):**

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Generate (Maker)
    DRAFT --> ISSUED: Approve (Checker) + PDF + jatuh tempo
    DRAFT --> VOID: Reject / data berubah
    ISSUED --> OVERDUE: lewat jatuh tempo (otomatis 00:05)
    ISSUED --> PAID: Tandai lunas
    OVERDUE --> PAID: Tandai lunas
```

- Approve mengecek ulang verifikasi dokumen dan memastikan total draft masih sesuai data terbaru.
- Jatuh tempo = hari approve + `config('finance.invoice_due_days')`.
- Tandai lunas mencatat metode, referensi, dan tanggal bayar.
- Jika gagal membuat PDF, tersedia tombol *Regenerate PDF*.

---

## 10. Flow 8 — Tagihan Supplier (Utang / AP)

**Menu:** Finance → Utang Supplier. **Service:** `SupplierBillService`.

Cermin dari Invoice, tapi memakai **harga modal** (`final_cost_price`):

- Kering → harga lot FIFO yang terpakai saat SJ.
- Basah → harga Nota Basah (atau Harga Harian bila belum ada nota).
- Status & maker-checker sama: `DRAFT → ISSUED → OVERDUE → PAID` / `VOID`, permission `supplier-bills.manage` (Maker) dan `supplier-bills.approve` (Checker).

---

## 11. Aturan Penjaga Lintas Flow (`BillingGuard`)

Satu aturan dipakai di semua modul: **qty/harga baris Order tidak boleh berubah lagi setelah ada invoice atau tagihan supplier final (ISSUED/OVERDUE/PAID) yang menutupnya.** Jika baris berubah sebelum final, draft terkait otomatis di-`VOID` dan harus di-generate ulang.

Dipakai oleh: Harga Harian, Nota Basah/Kering (koreksi), buka ulang Crosscheck, Approve invoice/tagihan.

---

## 12. Laporan Keuangan & Dashboard

`FinanceAnalyticsService` (hanya baca):

- **Pendapatan / HPP / margin** diakui saat invoice ISSUED atau PAID, difilter berdasarkan `delivery_date` Order (basis akrual).
- **Arus kas** hanya dari yang PAID, difilter berdasarkan `paid_at`.
- Piutang & utang outstanding = status ISSUED + OVERDUE.

---

## 13. Fungsi Admin & Sistem

| Fitur | Keterangan |
|---|---|
| Role & Permission, Pengguna | RBAC dinamis; user Dapur/Supplier diikat ke `dapur_id` / `supplier_id`. Registrasi publik tidak tersedia. |
| Template Dokumen | Template .docx untuk SJ, TT, dan Invoice (dirender ke PDF via LibreOffice). |
| Rekening Bank | Dipilih saat generate invoice, tercetak di dokumen. |
| Tampilan | Logo/nama aplikasi (Appearance). |
| Backup | Ekspor backup database (`system.backup.manage`). |
| Log Aktivitas | `audit_logs` — revisi Order, verifikasi dokumen, dan lainnya. |
| Scheduler | `finance:mark-overdue` setiap hari 00:05 — ISSUED yang lewat jatuh tempo → OVERDUE. |
| Halaman error | 401, 403, 404, 500, 503. |

---

## 14. Ringkasan Satu Siklus (Contoh)

1. **Senin 15:00** — Dapur A membuat Order untuk Selasa: beras (kering) & ayam (basah) → Tier 1, `SUBMITTED`.
2. **Senin 19:00** — Dapur A menambah telur → Tier 2, menunggu Ops → Ops *approve*.
3. **Purchasing** cek Daftar Belanja: beras kurang 20 kg → beli, input Nota Kering → stok bertambah.
4. **Selasa pagi** — Ops generate **SJ** (beras, telur; stok dipotong FIFO) dan **TT** (ayam). Order → `LOCKED`.
5. Supplier ayam mengantar; Purchasing input **Nota Basah** supplier ayam → harga ayam terisi.
6. **Selasa** — Dapur isi STT (mis. ayam diterima 50, ditolak 2) + foto.
7. **Rabu (H+1)** — Ops crosscheck → `VERIFIED`.
8. **Finance** generate invoice (per supplier) & tagihan supplier → `DRAFT` → Checker approve → `ISSUED` + PDF.
9. Dapur bayar → **PAID**. Semua invoice final & semua baris terkirim → Order `COMPLETED`.

---

## 15. Catatan Temuan Saat Menyusun Laporan

Tidak ada kode yang diubah. Hal yang mungkin perlu diperhatikan:

1. **`PurchaseOrderService::generateDraftsForShortfall()` sudah tidak dipanggil di mana pun** — sisa alur PO lama. Bisa dihapus atau dibiarkan sebagai arsip.
2. **Gudang dianggap tunggal**: SJ dan Daftar Belanja memakai `Gudang::query()->firstOrFail()`. Jika nanti ada lebih dari satu gudang, logika ini perlu diubah.
3. **Role finance tidak punya `invoices.approve` / `supplier-bills.approve`** secara default. Ini disengaja (maker-checker), tapi pastikan ada user non-admin yang diberi role Checker jika admin tidak boleh menyetujui sendiri.
4. **`docs/LAPORAN_UPDATE_TERKINI.md` sepertinya berasal dari proyek lain** (menyebut `Penjualan`, `DaftarPembelanjaan`, `StokGudang`, `bms-new` yang tidak ada di repo ini). Perlu dicek apakah file itu memang milik repo ini.
