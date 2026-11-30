<div align="center">

# 🎧 VibeRoom

**Nền tảng Mạng xã hội Nghe nhạc Đồng bộ & Không gian Thư giãn Trực tuyến**

[![React](https://img.shields.io/badge/React-18+-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-Realtime-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16+-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-Cache-DC382D?style=for-the-badge&logo=redis&logoColor=white)](https://redis.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)

</div>

---

## 📖 Giới thiệu

**VibeRoom** là ứng dụng Web kết hợp giữa **mạng xã hội thời gian thực** và **tiện ích nghe nhạc thư giãn**. Nền tảng cho phép bạn bè và cộng đồng cùng nhau tạo các phòng nghe nhạc trực tuyến, thưởng thức danh sách phát đồng bộ khớp đến từng giây, tùy biến âm thanh môi trường và duy trì sự tập trung khi học tập hoặc làm việc.

---

## ✨ Tính năng nổi bật

* **Phòng nghe nhạc đồng bộ (Real-time Sync):** Chủ phòng (Host) điều khiển phát, tạm dừng hoặc tua nhạc và hệ thống tự động đồng bộ trạng thái tới toàn bộ thành viên trong phòng với độ trễ thấp.
* **Hàng chờ nhạc cộng tác (Collaborative Queue):** Thành viên tự do thêm link nhạc từ YouTube/SoundCloud vào hàng chờ chung và bình chọn (Upvote) bài hát tiếp theo.
* **Trình trộn âm thanh môi trường (Ambient Mixer):** Tùy biến độc lập các lớp âm thanh nền (*tiếng mưa rơi, quán cà phê, lửa trại, sóng biển, tiếng gõ phím*) ngay tại trình duyệt.
* **Đồng hồ tập trung chung (Shared Pomodoro):** Bộ đếm ngược phiên học tập/làm việc đồng bộ cho tất cả thành viên đang có mặt trong phòng.
* **Kết nối mạng xã hội (Live Feed):** Theo dõi hoạt động nghe nhạc của bạn bè theo thời gian thực, tham gia phòng nhanh chỉ với một cú nhấp chuột, trò chuyện trực tiếp và thả biểu cảm bay nổi.

---

## 🛠️ Công nghệ sử dụng

### 🎨 Frontend (Client)
* **Framework & Ngôn ngữ:** React 18, Vite, TypeScript
* **Giao diện & Styling:** Tailwind CSS, shadcn/ui, Lucide Icons
* **Quản lý State & Data Fetching:** Zustand, TanStack Query (React Query)
* **Xử lý Âm thanh & Media:** ReactPlayer (YouTube IFrame API & SoundCloud Widget API), Web Audio API (Ambient Mixer & Audio Visualizer)
* **Giao tiếp thời gian thực:** Socket.IO Client

### ⚙️ Backend & Real-time Engine
* **Runtime & Framework:** Node.js, Express.js / NestJS, TypeScript
* **Giao tiếp hai chiều:** Socket.IO (quản lý trạng thái phòng, đồng bộ tiến trình phát nhạc, chat & reaction)
* **Xác thực & Bảo mật:** JSON Web Token (JWT), Google OAuth 2.0, bcrypt, Helmet & Rate Limiting

### 🗄️ Database & Caching
* **Cơ sở dữ liệu chính:** PostgreSQL (lưu trữ người dùng, quan hệ bạn bè, cấu hình phòng, hàng chờ nhạc và lịch sử tin nhắn)
* **ORM:** Prisma ORM
* **Bộ nhớ đệm & Pub/Sub:** Redis (lưu trạng thái `Sync State` tốc độ cao và mở rộng kết nối WebSocket)

### 🚀 Triển khai & Công cụ phát triển
* **Containerization:** Docker & Docker Compose
* **Hosting / Cloud:** Vercel (Frontend), Render / Railway (Backend & Database)

---

## 🚀 Cài đặt và Chạy thử (Local Development)

### 1. Yêu cầu môi trường
* Node.js $\ge 18.x$
* PostgreSQL $\ge 15$ & Redis $\ge 7$ (hoặc chạy thông qua Docker)

### 2. Các bước khởi chạy

```bash
# Clone repository về máy
git clone https://github.com/your-username/viberoom.git
cd viberoom

# Cài đặt dependencies cho Backend
cd server
npm install
cp .env.example .env
npx prisma migrate dev
npm run dev

# Mở terminal mới và cài đặt dependencies cho Frontend
cd ../client
npm install
cp .env.example .env
npm run dev
```

---

## 📌 Trạng thái dự án

Dự án hiện đang ở giai đoạn **hoàn thiện tài liệu đặc tả (SRS, Use Case, ERD)** và chuẩn bị triển khai phát triển phiên bản **Web MVP v1.0**.

---

## 📄 Giấy phép

Dự án được phát hành dưới giấy phép [MIT License](LICENSE).