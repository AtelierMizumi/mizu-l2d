# mizu-l2d

Đưa nhân vật Live2D lên làm hình nền desktop trên Wayland. Nhân vật nhìn theo con trỏ, phản ứng khi bấm, và tạm dừng khi có cửa sổ fullscreen che.

![Nhân vật Live2D làm hình nền trên niri](docs/screenshots/showcase-hero.png)

**[Trang giới thiệu](https://ateliermizumi.github.io/mizu-l2d/)** · [Đặc tả](SPECIFICATION.md) · [English](README.md)

- **Theo đúng luật tương tác của game:** chạm, giữ, kéo và đổi tư thế được chuyển từ cách Azur Lane xử lý. Xem [docs/GAME-LOGIC.md](docs/GAME-LOGIC.md).
- **Hai màn hình, render một lần:** màn hình thứ hai chỉ phản chiếu màn hình đầu. Trên máy tác giả, RAM giảm từ khoảng 970 MB xuống 342 MB.
- **Bị che thì nghỉ:** tạm dừng khi có cửa sổ fullscreen.
- **Đổi màu cả desktop:** dùng cùng [Mizu dotfiles](https://github.com/AtelierMizumi/dotfiles) thì bảng màu lấy từ nhân vật.

## Cài trên Arch Linux

```sh
sudo pacman -S --needed gtk4 gtk4-layer-shell webkitgtk-6.0 python-gobject
git clone https://github.com/AtelierMizumi/mizu-l2d
cd mizu-l2d
./scripts/fetch-web-deps.sh
python3 wall/mizu-l2d-wall.py
```

Bạn phải tự chuẩn bị **Live2D Cubism Core** (đặt tại `web/vendor/live2dcubismcore.min.js`) và **model**, vì cả hai có bản quyền riêng nên không nằm trong repo.

Dự án đang ở bản beta. Mã nguồn theo giấy phép [MIT](LICENSE).
