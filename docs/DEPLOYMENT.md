# 🚀 Hướng dẫn Đóng gói Docker & Triển khai Production (VibeRoom)

Tài liệu này hướng dẫn chạy toàn bộ hệ thống **VibeRoom** bằng Docker cục bộ và triển khai Production lên **Render (Backend)** + **Vercel (Frontend)** kết nối tới **Supabase PostgreSQL** và (tùy chọn) **Upstash Redis**.

---

## 1. Chạy Full-Stack cục bộ bằng Docker

### Điều kiện trước khi chạy
1. Đã cài **Docker Desktop** (hỗ trợ `docker compose`).
2. Đã tạo tệp `server/.env` (copy từ `server/.env.example`) và điền `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`.

### Lệnh khởi chạy
Tại thư mục gốc `VibeRoom/`:

```bash
docker compose up --build
```

Sau khi container khởi động:
* **Frontend (Nginx):** `http://localhost:8080`
* **Backend API + Socket.IO:** `http://localhost:3001` (kiểm tra nhanh tại `http://localhost:3001/api/health`)
* **Redis:** `localhost:6379`

*(Để bật Google OAuth trên `http://localhost:8080`, truyền thêm `VITE_GOOGLE_CLIENT_ID` khi build hoặc thêm `http://localhost:8080` vào Authorized JavaScript origins trên Google Cloud Console).*

---

## 2. Triển khai Backend lên Render

1. Đẩy mã nguồn lên GitHub (đảm bảo `.env` và `client_secret_*.json` không nằm trong repo).
2. Vào **Render Dashboard → New → Blueprint** và chọn repository `VibeRoom` (Render sẽ tự động đọc tệp [`render.yaml`](../render.yaml)).
   * Hoặc tạo thủ công **Web Service** với `Root Directory: server`, `Build Command: npm ci && npx prisma generate && npm run build`, `Start Command: npx prisma migrate deploy && npm start`, `Health Check Path: /api/health`.
3. Điền các biến môi trường bảo mật trên Render:

| Biến môi trường | Giá trị / Mô tả |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `PORT` | `3001` |
| `DATABASE_URL` | Chuỗi **Transaction Pooler** của Supabase (port `6543`, có `?pgbouncer=true`) |
| `DIRECT_URL` | Chuỗi **Session / Direct** của Supabase (port `5432`) dùng cho Prisma Migrate |
| `JWT_SECRET` | Chuỗi bí mật ngẫu nhiên tối thiểu 32 ký tự |
| `CLIENT_URL` | Domain Frontend trên Vercel (VD: `https://viberoom.vercel.app`) — có thể nhập nhiều origin cách nhau bằng dấu phẩy |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Client ID |
| `REDIS_URL` | *(Tùy chọn)* Chuỗi kết nối **Upstash Redis** (`rediss://...`). Nếu bỏ trống, Backend tự fallback sang In-Memory Store |

4. *(Tùy chọn)* Seed 10 bài nhạc mẫu vào Supabase một lần duy nhất:
   ```bash
   cd server
   npm run prisma:seed
   ```

---

## 3. Triển khai Frontend lên Vercel

1. Vào **Vercel Dashboard → Add New Project** → chọn repository `VibeRoom`.
2. Đặt **Root Directory** là `client` (Framework Preset: **Vite**). Vercel sẽ tự đọc [`client/vercel.json`](../client/vercel.json) để bật SPA rewrites và header bảo mật.
3. Cấu hình biến môi trường trên Vercel:

| Biến môi trường | Giá trị mẫu |
| :--- | :--- |
| `VITE_API_BASE_URL` | `https://<ten-service-cua-ban>.onrender.com/api` |
| `VITE_SOCKET_URL` | `https://<ten-service-cua-ban>.onrender.com` |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth 2.0 Client ID (chỉ dùng Client ID công khai, **không** nhập secret) |

4. Nhấn **Deploy** và ghi nhận domain Vercel vừa cấp (VD: `https://viberoom.vercel.app`).

---

## 4. Đồng bộ CORS & Google OAuth sau khi Deploy

1. **Cập nhật Render (`CLIENT_URL`):**
   * Đặt `CLIENT_URL=https://viberoom.vercel.app` (hoặc `https://viberoom.vercel.app,http://localhost:5173` nếu muốn giữ cả môi trường local) rồi **Redeploy** Render.
   * Khi `NODE_ENV=production`, cookie `viberoom_token` tự động dùng `SameSite=None; Secure; HttpOnly` để hoạt động xuyên domain giữa `vercel.app` và `onrender.com`.
2. **Cập nhật Google Cloud Console:**
   * Vào **APIs & Services → Credentials → OAuth 2.0 Client ID**.
   * Thêm `https://viberoom.vercel.app` vào mục **Authorized JavaScript origins** và lưu lại.
